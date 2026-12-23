import { Hono } from 'hono';
import {
  getRecipeById,
  getRecipeBySlug,
  createRecipe,
  getIngredientSubstitutions,
  getRecipesByIds,
  listRecipes,
  type RecipeWithDetails,
} from '../../db/repositories/recipe.repository';
import {
  findSimilarRecipes,
  calculateEffectiveVector,
} from '../../db/repositories/vector.repository';
import {
  CreateRecipeInputSchema,
  ListRecipesQuerySchema,
  RecommendationInputSchema,
  SubstitutionInputSchema,
} from '../validation/schemas';
import { ApiError } from '../errors';

// ============================================================================
// Server-Timing helpers (client-observed vs server-side timing for the eval)
// ============================================================================

function setServerTiming(c: { header: (k: string, v: string) => void }, metrics: Array<[string, number]>): void {
  const value = metrics.map(([name, ms]) => `${name};dur=${ms.toFixed(1)}`).join(', ');
  c.header('Server-Timing', value);
}

// ============================================================================
// Recipe CRUD Router (mounted at /api/recipes)
// ============================================================================


export const recipesRouter = new Hono();

function parseServings(query: string | undefined): number {
  const raw = query ?? '1';
  const servings = Number(raw);
  if (!Number.isFinite(servings) || servings <= 0) {
    throw new ApiError(400, 'servings must be a positive number');
  }
  return servings;
}

function parseUuid(id: string): string {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(id)) {
    throw new ApiError(400, 'Invalid recipe ID format. Expected UUID.');
  }
  return id;
}

recipesRouter.get('/', async (c) => {
  const t0 = performance.now();
  const parsed = ListRecipesQuerySchema.safeParse({
    q: c.req.query('q'),
    allergen: c.req.queries('allergen'),
    page: c.req.query('page'),
    limit: c.req.query('limit'),
  });
  if (!parsed.success) {
    return c.json(
      { success: false, error: { message: parsed.error.issues[0]?.message ?? 'Invalid query' } },
      400,
    );
  }
  const result = await listRecipes({
    q: parsed.data.q,
    avoidAllergens: parsed.data.allergen,
    page: parsed.data.page,
    limit: parsed.data.limit,
  });
  setServerTiming(c, [['app', performance.now() - t0]]);
  return c.json({
    success: true,
    data: {
      items: result.items,
      page: result.page,
      limit: result.limit,
      total: result.total,
      totalPages: Math.max(1, Math.ceil(result.total / result.limit)),
    },
  });
});

recipesRouter.get('/:id', async (c) => {
  const t0 = performance.now();
  const id = parseUuid(c.req.param('id'));
  const servings = parseServings(c.req.query('servings'));

  const recipe = await getRecipeById(id, servings);
  if (!recipe) {
    throw new ApiError(404, 'Recipe not found');
  }

  setServerTiming(c, [['app', performance.now() - t0]]);
  return c.json({ success: true, data: recipe });
});

recipesRouter.get('/slug/:slug', async (c) => {
  const t0 = performance.now();
  const slug = c.req.param('slug');
  const servings = parseServings(c.req.query('servings'));

  const recipe = await getRecipeBySlug(slug, servings);
  if (!recipe) {
    throw new ApiError(404, 'Recipe not found');
  }

  setServerTiming(c, [['app', performance.now() - t0]]);
  return c.json({ success: true, data: recipe });
});

recipesRouter.post('/', async (c) => {
  const payload = CreateRecipeInputSchema.parse(await c.req.json());
  const recipeId = await createRecipe(payload);

  return c.json({ success: true, recipeId }, 201);
});

// ============================================================================
// Recommendation & Substitution Router (mounted at /api)
// ============================================================================

export const recommendationRouter = new Hono();

recommendationRouter.post('/recommendations', async (c) => {
  const t0 = performance.now();
  const body = RecommendationInputSchema.parse(await c.req.json());

  const effectiveVector = calculateEffectiveVector(
    body.primaryVector,
    body.guestVector,
    body.guestWeight,
  );

  const tSearch0 = performance.now();
  const similarResults = await findSimilarRecipes(
    effectiveVector,
    body.limit,
    body.excludeRecipeIds,
  );
  const tSearch1 = performance.now();

  const recipeIds = similarResults.map((r) => r.recipeId);
  const details = await getRecipesByIds(recipeIds);
  const tHydrate1 = performance.now();
  const byId = new Map(details.map((d) => [d.recipe.id, d]));

  const finalResults = similarResults
    .map(({ recipeId, similarityScore }) => {
      const recipe = byId.get(recipeId);
      return recipe ? { recipeId, similarityScore, recipe } : null;
    })
    .filter((x): x is { recipeId: string; similarityScore: number; recipe: RecipeWithDetails } => x !== null);

  setServerTiming(c, [
    ['app', performance.now() - t0],
    ['search', tSearch1 - tSearch0],
    ['hydrate', tHydrate1 - tSearch1],
  ]);
  return c.json({ success: true, data: finalResults });
});

recommendationRouter.post('/substitutions', async (c) => {
  const body = SubstitutionInputSchema.parse(await c.req.json());
  const substitutions = await getIngredientSubstitutions(body.ingredientIds, body.avoidAllergens);

  return c.json({ success: true, data: substitutions });
});
