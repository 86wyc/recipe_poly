import type { RecipeWithDetails, RecipeIngredient, IngredientSubstitutionResult } from '@/lib/api-client';

/** Recipe-level union allergens from the API (derived server-side). */
export function recipeAllergens(recipe: RecipeWithDetails): string[] {
  return [...new Set(recipe.allergens)].sort();
}

/** "Contains: Milk, Wheat" | "No tagged allergens" — never "safe"/"free". */
export function containsLine(allergens: string[], label: (tag: string) => string): string {
  if (allergens.length === 0) return 'No tagged allergens';
  return `Contains: ${allergens.map(label).join(', ')}`;
}

/** Ingredients whose own allergens overlap the avoided set. */
export function avoidedIngredients(
  ingredients: RecipeIngredient[],
  avoid: string[],
): RecipeIngredient[] {
  if (avoid.length === 0) return [];
  return ingredients.filter((i) => i.allergens.some((a) => avoid.includes(a)));
}

/**
 * Quantity to display for a swap: per-serving * current servings * ratio.
 * Assumes the substitute is used in the same unit as the original (the seed
 * substitutions are same-unit; a unit conversion is not modelled).
 */
export function swapQuantity(ing: RecipeIngredient, servings: number, ratio: number): number {
  return Math.round(ing.quantityBase * servings * ratio * 100) / 100;
}

/** Find the swap for one ingredient from a batch of substitution results. */
export function swapFor(
  ing: RecipeIngredient,
  subs: IngredientSubstitutionResult[],
): IngredientSubstitutionResult | undefined {
  return subs.find((s) => s.originalIngredientId === ing.ingredientId);
}
