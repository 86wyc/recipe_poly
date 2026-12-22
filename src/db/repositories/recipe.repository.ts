import { eq, inArray, asc, aliasedTable, and, sql, type SQL } from 'drizzle-orm';
import { db } from '../connection';
import {
  recipes,
  recipeIngredients,
  ingredients,
  recipeVariants,
  recipeVectors,
  ingredientSubstitutions,
  type StepDependencyNode,
  type AllergenTag,
} from '../schema';
import type { InferSelectModel } from 'drizzle-orm';
import { uuidParam } from '../helpers/sql';

export type RecipeRecord = InferSelectModel<typeof recipes>;
export type RecipeVectorRecord = InferSelectModel<typeof recipeVectors>;

export interface RecipeListItem {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  heroImageUrl: string | null;
  baseServings: number;
  totalTimeMinutes: number;
  caloriesPerServing: number | null;
  proteinGrams: string | null;
  allergens: string[];
  attributeVector: [number, number, number, number] | null;
  ingredientCount: number;
}

export interface ListRecipesParams {
  q?: string;
  avoidAllergens?: AllergenTag[];
  page?: number;
  limit?: number;
}

export async function listRecipes(params: ListRecipesParams): Promise<{
  items: RecipeListItem[];
  total: number;
  page: number;
  limit: number;
}> {
  const page = params.page ?? 1;
  const limit = Math.min(params.limit ?? 12, 50);
  const offset = (page - 1) * limit;
  const q = params.q?.trim();
  const pattern = q ? `%${q.replace(/[%_\\]/g, '\\$&')}%` : null;
  const avoid = params.avoidAllergens ?? [];

  const baseRows = await db
    .select({
      id: recipes.id,
      title: recipes.title,
      slug: recipes.slug,
      description: recipes.description,
      heroImageUrl: recipes.heroImageUrl,
      baseServings: recipes.baseServings,
      totalTimeMinutes: recipes.totalTimeMinutes,
      caloriesPerServing: recipes.caloriesPerServing,
      proteinGrams: recipes.proteinGrams,
      attributeVector: recipeVectors.attributeVector,
      total: sql<number>`count(*) over()`,
    })
    .from(recipes)
    .leftJoin(recipeVectors, eq(recipeVectors.recipeId, recipes.id))
    .where(and(
      pattern ? sql`(${recipes.title} ILIKE ${pattern} OR ${recipes.description} ILIKE ${pattern})` : undefined,
      avoid.length
        ? sql`NOT EXISTS (
            SELECT 1 FROM recipe_ingredients ri
            JOIN ingredients i ON i.id = ri.ingredient_id
            WHERE ri.recipe_id = ${recipes.id}
              AND i.allergens && ARRAY[${sql.join(avoid.map((a) => sql`${a}`), sql`, `)}]::text[]
          )`
        : undefined,
    ))
    .orderBy(asc(recipes.title))
    .limit(limit)
    .offset(offset);

  if (baseRows.length === 0) {
    return { items: [], total: 0, page, limit };
  }

  const ids = baseRows.map((r) => r.id);

  const allergenRows = await db
    .selectDistinct({
      recipeId: recipeIngredients.recipeId,
      allergen: sql<string>`unnest(${ingredients.allergens})`,
    })
    .from(recipeIngredients)
    .innerJoin(ingredients, eq(recipeIngredients.ingredientId, ingredients.id))
    .where(inArray(recipeIngredients.recipeId, ids));
  const allergensByRecipe = new Map<string, string[]>();
  for (const a of allergenRows) {
    if (!allergensByRecipe.has(a.recipeId)) allergensByRecipe.set(a.recipeId, []);
    allergensByRecipe.get(a.recipeId)!.push(a.allergen);
  }

  const countRows = await db
    .select({ recipeId: recipeIngredients.recipeId, n: sql<number>`count(*)::int` })
    .from(recipeIngredients)
    .where(inArray(recipeIngredients.recipeId, ids))
    .groupBy(recipeIngredients.recipeId);
  const countByRecipe = new Map(countRows.map((c) => [c.recipeId, c.n]));

  const total = baseRows[0].total;
  const items = baseRows.map((r) => ({
    id: r.id,
    title: r.title,
    slug: r.slug,
    description: r.description,
    heroImageUrl: r.heroImageUrl,
    baseServings: r.baseServings,
    totalTimeMinutes: r.totalTimeMinutes,
    caloriesPerServing: r.caloriesPerServing,
    proteinGrams: r.proteinGrams,
    allergens: (allergensByRecipe.get(r.id) ?? []).sort(),
    attributeVector: (r.attributeVector ?? null) as [number, number, number, number] | null,
    ingredientCount: countByRecipe.get(r.id) ?? 0,
  }));

  return { items, total, page, limit };
}

export interface RecipeWithDetails {
  recipe: RecipeRecord;
  ingredients: Array<{
    id: string;
    /** ingredients.id — needed by the frontend to look up substitutions */
    ingredientId: string;
    name: string;
    category: string | null;
    quantityBase: number;
    scaledQuantity: number;
    unit: string;
    notes: string | null;
    isOptional: boolean;
    /** per-ingredient allergen tags (from ingredients.allergens) */
    allergens: string[];
  }>;
  stepDependencyGraph: StepDependencyNode[];
  /** Derived at read time: union of ingredient allergens; never stored on recipes */
  allergens: string[];
  vector: RecipeVectorRecord | null;
  childVariants: Array<{ id: string; title: string; slug: string; variantType: string; notes: string | null }>;
  parentVariant: { id: string; title: string; slug: string; variantType: string; notes: string | null } | null;
}

export interface CreateRecipeInput {
  title: string;
  slug: string;
  description?: string;
  heroImageUrl?: string;
  baseServings?: number;
  prepTimeMinutes?: number;
  cookTimeMinutes?: number;
  totalTimeMinutes?: number;
  caloriesPerServing?: number;
  proteinGrams?: number;
  stepDependencyGraph: StepDependencyNode[];
  ingredients: Array<{ ingredientId: string; quantityBase: number; unit: string; notes?: string; isOptional?: boolean }>;
  attributeVector: [number, number, number, number];
}

export interface IngredientSubstitutionResult {
  originalIngredientId: string;
  originalIngredientName: string;
  substituteIngredientId: string;
  substituteIngredientName: string;
  substituteAllergens: string[];
  conversionRatio: number;
  dietaryTags: string[];
}

// ============================================================================
// Validation
// ============================================================================

export function validateStepDependencyGraph(graph: StepDependencyNode[]): void {
  if (!Array.isArray(graph)) throw new Error('[Recipe] stepDependencyGraph must be an array');
  const stepIds = new Set<string>();
  for (const node of graph) {
    if (!node.step_id || typeof node.step_id !== 'string' || node.step_id.length > 255) throw new Error('[Recipe] invalid step_id');
    if (!node.action_type || typeof node.action_type !== 'string') throw new Error('[Recipe] invalid action_type');
    if (typeof node.description !== 'string') throw new Error('[Recipe] invalid description');
    if (typeof node.is_passive !== 'boolean') throw new Error('[Recipe] invalid is_passive');
    if (!Array.isArray(node.depends_on_step_ids)) throw new Error('[Recipe] invalid depends_on_step_ids');
    if (stepIds.has(node.step_id)) throw new Error(`[Recipe] duplicate step_id ${node.step_id}`);
    stepIds.add(node.step_id);
    if (node.temp_celsius != null) {
      if (typeof node.temp_celsius !== 'number' || !Number.isFinite(node.temp_celsius)) throw new Error('[Recipe] invalid temp_celsius');
      if (node.temp_celsius < -273.15 || node.temp_celsius > 500) throw new Error('[Recipe] temp_celsius out of range');
    }
  }
  for (const node of graph) {
    for (const depId of node.depends_on_step_ids) {
      if (!stepIds.has(depId)) throw new Error(`[Recipe] step ${node.step_id} references missing ${depId}`);
      if (depId === node.step_id) throw new Error(`[Recipe] step ${node.step_id} self-dependency`);
    }
  }
  const visiting = new Set<string>(); const visited = new Set<string>();
  function hasCycle(id: string): boolean {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    const node = graph.find((n) => n.step_id === id);
    if (node) for (const d of node.depends_on_step_ids) if (hasCycle(d)) return true;
    visiting.delete(id); visited.add(id); return false;
  }
  for (const node of graph) if (hasCycle(node.step_id)) throw new Error('[Recipe] cycle detected');
}

export function validateAttributeVector(v: number[]): void {
  if (v.length !== 4) throw new Error(`[Recipe] attributeVector must be 4D, got ${v.length}`);
  for (const x of v) {
    if (typeof x !== 'number' || !Number.isFinite(x)) throw new Error(`[Recipe] non-finite vector value ${x}`);
    if (x < 0 || x > 1) throw new Error(`[Recipe] vector values must be in [0,1], got ${x}`);
  }
}

// ============================================================================
// Single-recipe hydration (unchanged semantics)
// ============================================================================

async function buildRecipeWithDetails(whereClause: SQL, targetServings: number): Promise<RecipeWithDetails | null> {
  // recipe + vector in one query (LEFT JOIN); allergens derived from ingredient rows.
  const [row] = await db
    .select({ recipe: recipes, vector: recipeVectors })
    .from(recipes)
    .leftJoin(recipeVectors, eq(recipeVectors.recipeId, recipes.id))
    .where(whereClause)
    .limit(1);
  if (!row) return null;
  const recipe = row.recipe;

  const [ingRows, childRows, parentRows] = await Promise.all([
    db.select({
      id: recipeIngredients.id,
      ingredientId: recipeIngredients.ingredientId,
      name: ingredients.name,
      category: ingredients.category,
      quantityBase: recipeIngredients.quantityBase,
      unit: recipeIngredients.unit,
      notes: recipeIngredients.notes,
      isOptional: recipeIngredients.isOptional,
      allergens: ingredients.allergens,
    })
      .from(recipeIngredients)
      .innerJoin(ingredients, eq(recipeIngredients.ingredientId, ingredients.id))
      .where(eq(recipeIngredients.recipeId, uuidParam(recipe.id)))
      .orderBy(asc(ingredients.name)),
    db.select({ id: recipes.id, title: recipes.title, slug: recipes.slug, variantType: recipeVariants.variantType, notes: recipeVariants.notes })
      .from(recipeVariants)
      .innerJoin(recipes, eq(recipeVariants.variantRecipeId, recipes.id))
      .where(eq(recipeVariants.baseRecipeId, uuidParam(recipe.id)))
      .orderBy(asc(recipes.title)),
    db.select({ id: recipes.id, title: recipes.title, slug: recipes.slug, variantType: recipeVariants.variantType, notes: recipeVariants.notes })
      .from(recipeVariants)
      .innerJoin(recipes, eq(recipeVariants.baseRecipeId, recipes.id))
      .where(eq(recipeVariants.variantRecipeId, uuidParam(recipe.id)))
      .limit(1),
  ]);

  const allergenSet = new Set<string>();
  for (const i of ingRows) for (const a of i.allergens) allergenSet.add(a);

  return {
    recipe,
    ingredients: ingRows.map((i) => ({ ...i, scaledQuantity: i.quantityBase * targetServings })),
    stepDependencyGraph: recipe.stepDependencyGraph,
    allergens: [...allergenSet].sort(),
    vector: row.vector && row.vector.recipeId ? row.vector : null,
    childVariants: childRows,
    parentVariant: parentRows[0] ?? null,
  };
}

// ============================================================================
// BATCH hydration: 5 queries total for N recipes (P0 fix)
// ============================================================================

export async function getRecipesByIds(
  ids: string[],
  targetServings: number = 1,
): Promise<RecipeWithDetails[]> {
  if (ids.length === 0) return [];
  if (targetServings <= 0) throw new Error('[Recipe] targetServings must be > 0');

  // 1) base recipes + vectors (LEFT JOIN)
  const baseRows = await db
    .select({ recipe: recipes, vector: recipeVectors })
    .from(recipes)
    .leftJoin(recipeVectors, eq(recipeVectors.recipeId, recipes.id))
    .where(inArray(recipes.id, ids));
  const recipeRows = baseRows.map((b) => b.recipe);
  const vecByRecipeFromJoin = new Map(
    baseRows.filter((b) => b.vector && b.vector.recipeId).map((b) => [b.recipe.id, b.vector!]),
  );

  if (recipeRows.length === 0) return [];

  // 2) ingredients for ALL recipes
  const ingRows = await db.select({
    recipeId: recipeIngredients.recipeId,
    id: recipeIngredients.id,
    ingredientId: recipeIngredients.ingredientId,
    name: ingredients.name,
    category: ingredients.category,
    quantityBase: recipeIngredients.quantityBase,
    unit: recipeIngredients.unit,
    notes: recipeIngredients.notes,
    isOptional: recipeIngredients.isOptional,
    allergens: ingredients.allergens,
  })
    .from(recipeIngredients)
    .innerJoin(ingredients, eq(recipeIngredients.ingredientId, ingredients.id))
    .where(inArray(recipeIngredients.recipeId, ids))
    .orderBy(asc(ingredients.name));

  // 3) vectors are folded into the base query above (vecByRecipeFromJoin)

  // 4) child variants for ALL recipes
  const childRows = await db.select({
    baseRecipeId: recipeVariants.baseRecipeId,
    id: recipes.id,
    title: recipes.title,
    slug: recipes.slug,
    variantType: recipeVariants.variantType,
    notes: recipeVariants.notes,
  })
    .from(recipeVariants)
    .innerJoin(recipes, eq(recipeVariants.variantRecipeId, recipes.id))
    .where(inArray(recipeVariants.baseRecipeId, ids))
    .orderBy(asc(recipes.title));

  // 5) parent variant for ALL recipes
  const parentRows = await db.select({
    variantRecipeId: recipeVariants.variantRecipeId,
    id: recipes.id,
    title: recipes.title,
    slug: recipes.slug,
    variantType: recipeVariants.variantType,
    notes: recipeVariants.notes,
  })
    .from(recipeVariants)
    .innerJoin(recipes, eq(recipeVariants.baseRecipeId, recipes.id))
    .where(inArray(recipeVariants.variantRecipeId, ids));

  // Group in memory
  const ingByRecipe = new Map<string, typeof ingRows>();
  for (const r of ingRows) {
    const k = r.recipeId;
    if (!ingByRecipe.has(k)) ingByRecipe.set(k, []);
    ingByRecipe.get(k)!.push(r);
  }
  const vecByRecipe = vecByRecipeFromJoin;
  const childByRecipe = new Map<string, typeof childRows>();
  for (const r of childRows) {
    const k = r.baseRecipeId;
    if (!childByRecipe.has(k)) childByRecipe.set(k, []);
    childByRecipe.get(k)!.push(r);
  }
  const parentByRecipe = new Map(parentRows.map((p) => [p.variantRecipeId, p]));
  // allergens derived from the ingredient rows fetched above (each row has allergens)
  const allergensByRecipe = new Map<string, string[]>();
  for (const i of ingRows) {
    if (!allergensByRecipe.has(i.recipeId)) allergensByRecipe.set(i.recipeId, []);
    allergensByRecipe.get(i.recipeId)!.push(...i.allergens);
  }
  for (const [rid, list] of allergensByRecipe) allergensByRecipe.set(rid, [...new Set(list)]);

  return recipeRows.map((recipe) => {
    const ings = (ingByRecipe.get(recipe.id) ?? []).map((i) => ({
      id: i.id,
      ingredientId: i.ingredientId,
      name: i.name,
      category: i.category,
      quantityBase: i.quantityBase,
      scaledQuantity: i.quantityBase * targetServings,
      unit: i.unit,
      notes: i.notes,
      isOptional: i.isOptional,
      allergens: i.allergens,
    }));
    const kids = (childByRecipe.get(recipe.id) ?? []).map((c) => ({
      id: c.id, title: c.title, slug: c.slug, variantType: c.variantType, notes: c.notes,
    }));
    const parent = parentByRecipe.get(recipe.id);
    return {
      recipe,
      ingredients: ings,
      stepDependencyGraph: recipe.stepDependencyGraph,
      allergens: (allergensByRecipe.get(recipe.id) ?? []).sort(),
      vector: vecByRecipe.get(recipe.id) ?? null,
      childVariants: kids,
      parentVariant: parent
        ? { id: parent.id, title: parent.title, slug: parent.slug, variantType: parent.variantType, notes: parent.notes }
        : null,
    };
  });
}

// ============================================================================
// Public single-recipe lookups (unchanged)
// ============================================================================

export async function getRecipeById(id: string, targetServings: number = 1): Promise<RecipeWithDetails | null> {
  if (targetServings <= 0) throw new Error('[Recipe] targetServings must be > 0');
  return buildRecipeWithDetails(eq(recipes.id, uuidParam(id)), targetServings);
}

export async function getRecipeBySlug(slug: string, targetServings: number = 1): Promise<RecipeWithDetails | null> {
  if (targetServings <= 0) throw new Error('[Recipe] targetServings must be > 0');
  return buildRecipeWithDetails(eq(recipes.slug, slug), targetServings);
}

export async function getIngredientSubstitutions(
  ingredientIds: string[],
  avoidAllergens: AllergenTag[] = [],
): Promise<IngredientSubstitutionResult[]> {
  if (ingredientIds.length === 0) return [];
  const o = aliasedTable(ingredients, 'original_ingredients');
  const s = aliasedTable(ingredients, 'substitute_ingredients');
  return db.select({
    originalIngredientId: ingredientSubstitutions.originalIngredientId,
    originalIngredientName: o.name,
    substituteIngredientId: ingredientSubstitutions.substituteIngredientId,
    substituteIngredientName: s.name,
    substituteAllergens: s.allergens,
    conversionRatio: ingredientSubstitutions.conversionRatio,
    dietaryTags: ingredientSubstitutions.dietaryTags,
  })
    .from(ingredientSubstitutions)
    .innerJoin(o, eq(ingredientSubstitutions.originalIngredientId, o.id))
    .innerJoin(s, eq(ingredientSubstitutions.substituteIngredientId, s.id))
    .where(
      avoidAllergens.length
        ? and(
            inArray(ingredientSubstitutions.originalIngredientId, ingredientIds),
            sql`NOT (${s.allergens} && ARRAY[${sql.join(avoidAllergens.map((a) => sql`${a}`), sql`, `)}]::text[])`,
          )
        : inArray(ingredientSubstitutions.originalIngredientId, ingredientIds),
    );
}

export async function createRecipe(input: CreateRecipeInput): Promise<string> {
  validateStepDependencyGraph(input.stepDependencyGraph);
  validateAttributeVector(input.attributeVector);
  if (!input.title || input.title.length === 0 || input.title.length > 255) throw new Error('[Recipe] title invalid');
  if (!input.slug || input.slug.length === 0 || input.slug.length > 255) throw new Error('[Recipe] slug invalid');
  if (input.ingredients.length === 0) throw new Error('[Recipe] need >=1 ingredient');

  return db.transaction(async (tx) => {
    const [inserted] = await tx.insert(recipes).values({
      title: input.title,
      slug: input.slug,
      description: input.description,
      heroImageUrl: input.heroImageUrl,
      baseServings: input.baseServings ?? 1,
      prepTimeMinutes: input.prepTimeMinutes ?? 0,
      cookTimeMinutes: input.cookTimeMinutes ?? 0,
      totalTimeMinutes: input.totalTimeMinutes ?? 0,
      caloriesPerServing: input.caloriesPerServing,
      proteinGrams: input.proteinGrams?.toString(),
      stepDependencyGraph: input.stepDependencyGraph,
    }).returning({ id: recipes.id });
    const recipeId = inserted.id;
    await tx.insert(recipeIngredients).values(input.ingredients.map((ing) => ({
      recipeId, ingredientId: ing.ingredientId, quantityBase: ing.quantityBase,
      unit: ing.unit, notes: ing.notes, isOptional: ing.isOptional ?? false,
    })));
    await tx.insert(recipeVectors).values({ recipeId, attributeVector: input.attributeVector });
    return recipeId;
  });
}
