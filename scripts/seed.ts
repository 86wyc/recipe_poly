#!/usr/bin/env tsx
/**
 * Idempotent seed for recipe_poly.
 *
 * Default: dry-run (no writes). Prints host/port/db, existing slugs, and a
 * per-slug INSERT/UPDATE plan with a sample total -> per-serving conversion.
 *
 * Writes only with --apply. Against a *.pooler.supabase.com host, --apply
 * additionally requires --confirm-prod.
 *
 * Convention (option C): seed data authors quantityTotal for baseServings;
 * this script writes recipe_ingredients.quantityBase = quantityTotal / baseServings.
 */
import 'dotenv/config';
import { db } from '../src/db/connection';
import {
  recipes,
  ingredients,
  recipeIngredients,
  recipeVectors,
  ingredientSubstitutions,
} from '../src/db/schema';
import { eq, inArray } from 'drizzle-orm';
import { SEED_RECIPES, NEW_INGREDIENTS } from '../src/db/seed-data';
import { ALLERGENS_BY_NAME } from '../src/db/seed-data/allergens';
import { CATEGORY_BY_NAME } from '../src/db/seed-data/categories';
import { SEED_SUBSTITUTIONS } from '../src/db/seed-data/substitutions';
import { StepDependencyNodeSchema } from '../src/api/validation/schemas';
import {
  validateStepDependencyGraph,
  validateAttributeVector,
} from '../src/db/repositories/recipe.repository';
import { closeDatabaseConnection } from '../src/db/connection';

const APPLY = process.argv.includes('--apply');
const CONFIRM_PROD = process.argv.includes('--confirm-prod');

function hostShape(): { host: string; port: string; dbname: string } {
  const u = new URL(process.env.DATABASE_URL!);
  return { host: u.hostname, port: u.port || '5432', dbname: u.pathname.replace(/^\//, '') };
}

function isPoolerHost(host: string): boolean {
  return /\.pooler\.supabase\.com$/.test(host);
}

async function main() {
  const shape = hostShape();
  console.log(`DATABASE: host=${shape.host} port=${shape.port} db=${shape.dbname}`);

  if (APPLY && isPoolerHost(shape.host) && !CONFIRM_PROD) {
    console.error('REFUSING: --apply against a Supabase pooler host requires --confirm-prod');
    process.exit(1);
  }

  // ---- Validate seed data before any DB access ----
  const recipeSlugs = new Set<string>();
  for (const r of SEED_RECIPES) {
    if (recipeSlugs.has(r.slug)) {
      throw new Error(`duplicate seed slug: ${r.slug}`);
    }
    recipeSlugs.add(r.slug);
    if (!Number.isInteger(r.baseServings) || r.baseServings <= 0) {
      throw new Error(`[${r.slug}] baseServings must be a positive integer`);
    }
    validateAttributeVector(r.attributeVector);
    // parse every step through the Zod schema, then the DAG validator
    for (const step of r.stepDependencyGraph) {
      StepDependencyNodeSchema.parse(step);
    }
    validateStepDependencyGraph(r.stepDependencyGraph);
    for (const ing of r.ingredients) {
      if (!Number.isFinite(ing.quantityTotal) || ing.quantityTotal <= 0) {
        throw new Error(`[${r.slug}] invalid quantityTotal for ${ing.name}`);
      }
    }
  }

  // ---- Resolve ingredient names: existing rows + NEW_INGREDIENTS ----
  const existingIngs = await db.select({ id: ingredients.id, name: ingredients.name }).from(ingredients);
  const existingNames = new Set(existingIngs.map((i) => i.name));
  const newNames = new Set(NEW_INGREDIENTS.map((i) => i.name));

  const referenced = new Set<string>();
  for (const r of SEED_RECIPES) for (const ing of r.ingredients) referenced.add(ing.name);

  const undefinedRefs: string[] = [];
  for (const name of referenced) {
    if (!existingNames.has(name) && !newNames.has(name)) undefinedRefs.push(name);
  }
  if (undefinedRefs.length) {
    console.error('REFERENCED-BUT-UNDEFINED ingredients: ' + JSON.stringify(undefinedRefs));
    process.exit(1);
  }

  // guard: every name in ALLERGENS_BY_NAME must exist as an ingredient row
  const mappedMissing = Object.keys(ALLERGENS_BY_NAME).filter(
    (n) => !existingNames.has(n) && !newNames.has(n),
  );
  if (mappedMissing.length) {
    console.error('ALLERGENS_BY_NAME names missing from ingredients: ' + JSON.stringify(mappedMissing));
    process.exit(1);
  }

  const unusedNew = [...newNames].filter((n) => !referenced.has(n));
  if (unusedNew.length) {
    console.warn('WARNING: defined-but-unused NEW_INGREDIENTS: ' + JSON.stringify(unusedNew));
  }

  // ---- Plan ----
  const existingRecipes = await db.select({
    id: recipes.id, slug: recipes.slug, base: recipes.baseServings, title: recipes.title,
  }).from(recipes);
  const existingBySlug = new Map(existingRecipes.map((r) => [r.slug, r]));

  // substitution guard: both sides must resolve to known ingredients
  const subMissing = SEED_SUBSTITUTIONS.filter(
    (x) => !existingNames.has(x.original) && !newNames.has(x.original)
      || !existingNames.has(x.substitute) && !newNames.has(x.substitute),
  );
  if (subMissing.length) {
    console.error('SUBSTITUTIONS reference unknown ingredients: ' + JSON.stringify(subMissing));
    process.exit(1);
  }
  const existingSubs = await db.select({
    o: ingredientSubstitutions.originalIngredientId,
    s: ingredientSubstitutions.substituteIngredientId,
  }).from(ingredientSubstitutions);
  const existingPairs = new Set(existingSubs.map((x) => `${x.o}|${x.s}`));

  console.log(`ALLERGEN TAG UPDATES: ${Object.keys(ALLERGENS_BY_NAME).length} ingredient names`);
  console.log(`CATEGORY UPDATES: ${Object.keys(CATEGORY_BY_NAME).length} ingredient names`);
  console.log(`SUBSTITUTION ROWS: ${SEED_SUBSTITUTIONS.length}`);
  console.log(`EXISTING RECIPE SLUGS (${existingRecipes.length}): ${JSON.stringify([...existingBySlug.keys()].sort())}`);
  console.log(`SEED TARGETS (${SEED_RECIPES.length}):`);
  for (const r of SEED_RECIPES) {
    const ex = existingBySlug.get(r.slug);
    const kind = ex ? (ex.base !== r.baseServings ? 'UPDATE (showcase enrich)' : 'UPDATE') : 'INSERT';
    const baseInfo = ex ? `${ex.base}->${r.baseServings}` : `new=${r.baseServings}`;
    const sample = r.ingredients[0];
    const per = Math.round((sample.quantityTotal / r.baseServings) * 10000) / 10000;
    console.log(
      `  ${kind.padEnd(26)} ${r.slug.padEnd(30)} base ${baseInfo.padEnd(10)} ` +
      `sample: ${sample.name} ${sample.quantityTotal}${sample.unit} -> ${per}${sample.unit}/serving`,
    );
  }

  // substitution plan (insert vs update by (original, substitute) pair; resolve ids by name)
  const nameToId = new Map(existingIngs.map((i) => [i.name, i.id]));
  for (const x of SEED_SUBSTITUTIONS) {
    const oid = nameToId.get(x.original);
    const sid = nameToId.get(x.substitute);
    const kind = oid && sid && existingPairs.has(`${oid}|${sid}`) ? 'UPDATE' : 'INSERT';
    console.log(`  ${kind.padEnd(8)} substitution ${x.original} -> ${x.substitute} (x${x.conversionRatio})`);
  }

  if (!APPLY) {
    console.log('\nDRY-RUN: no writes. Re-run with --apply (and --confirm-prod on pooler) to write.');
    return;
  }

  // ---- Apply: one transaction ----
  console.log('\nAPPLYING...');
  await db.transaction(async (tx) => {
    // 1) upsert NEW_INGREDIENTS by name (with allergens from mapping)
    for (const ing of NEW_INGREDIENTS) {
      const allergens = ALLERGENS_BY_NAME[ing.name] ?? [];
      await tx
        .insert(ingredients)
        .values({ name: ing.name, category: ing.category, baseUnit: ing.baseUnit, allergens })
        .onConflictDoUpdate({
          target: ingredients.name,
          set: { category: ing.category, baseUnit: ing.baseUnit, allergens },
        });
    }
    // 1b) update allergens + canonical category on existing ingredients by name
    for (const [name, allergens] of Object.entries(ALLERGENS_BY_NAME)) {
      await tx
        .update(ingredients)
        .set({ allergens })
        .where(eq(ingredients.name, name));
    }
    for (const [name, category] of Object.entries(CATEGORY_BY_NAME)) {
      await tx
        .update(ingredients)
        .set({ category })
        .where(eq(ingredients.name, name));
    }

    // 2) re-read ids (existing + just-upserted)
    const allIngs = await tx.select({ id: ingredients.id, name: ingredients.name }).from(ingredients);
    const idByName = new Map(allIngs.map((i) => [i.name, i.id]));

    // 3) per recipe: upsert recipe, replace its ingredients, upsert its vector
    for (const r of SEED_RECIPES) {
      const perServing = r.ingredients.map((ing) => ({
        ingredientId: idByName.get(ing.name)!,
        quantityBase: Math.round((ing.quantityTotal / r.baseServings) * 10000) / 10000,
        unit: ing.unit,
        notes: ing.notes,
        isOptional: ing.isOptional ?? false,
      }));

      const [up] = await tx
        .insert(recipes)
        .values({
          title: r.title,
          slug: r.slug,
          description: r.description,
          baseServings: r.baseServings,
          prepTimeMinutes: r.prepTimeMinutes,
          cookTimeMinutes: r.cookTimeMinutes,
          totalTimeMinutes: r.totalTimeMinutes,
          caloriesPerServing: r.caloriesPerServing,
          proteinGrams: r.proteinGrams?.toString(),
          stepDependencyGraph: r.stepDependencyGraph,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: recipes.slug,
          set: {
            // preserve existing title if row exists (showcase enrich keeps title)
            description: r.description,
            baseServings: r.baseServings,
            prepTimeMinutes: r.prepTimeMinutes,
            cookTimeMinutes: r.cookTimeMinutes,
            totalTimeMinutes: r.totalTimeMinutes,
            caloriesPerServing: r.caloriesPerServing,
            proteinGrams: r.proteinGrams?.toString(),
            stepDependencyGraph: r.stepDependencyGraph,
            updatedAt: new Date(),
            // heroImageUrl intentionally not set: preserve existing value
          },
        })
        .returning({ id: recipes.id });
      const recipeId = up.id;

      await tx.delete(recipeIngredients).where(eq(recipeIngredients.recipeId, recipeId));
      await tx.insert(recipeIngredients).values(
        perServing.map((x) => ({ recipeId, ...x })),
      );

      await tx
        .insert(recipeVectors)
        .values({ recipeId, attributeVector: r.attributeVector, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: recipeVectors.recipeId,
          set: { attributeVector: r.attributeVector, updatedAt: new Date() },
        });
    }

    // 4) upsert substitutions on the (original, substitute) unique pair
    for (const x of SEED_SUBSTITUTIONS) {
      const oid = idByName.get(x.original);
      const sid = idByName.get(x.substitute);
      if (!oid || !sid) {
        throw new Error(`[seed] substitution references unknown ingredient: ${x.original} -> ${x.substitute}`);
      }
      await tx
        .insert(ingredientSubstitutions)
        .values({
          originalIngredientId: oid,
          substituteIngredientId: sid,
          conversionRatio: x.conversionRatio,
          dietaryTags: x.dietaryTags,
        })
        .onConflictDoUpdate({
          target: [
            ingredientSubstitutions.originalIngredientId,
            ingredientSubstitutions.substituteIngredientId,
          ],
          set: { conversionRatio: x.conversionRatio, dietaryTags: x.dietaryTags },
        });
    }
  });
  console.log('APPLIED.');
}

main()
  .catch((e) => {
    console.error('SEED FAILED:', e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabaseConnection();
  });
