import type { RecipeIngredient, IngredientSubstitutionResult } from '@/lib/api-client';
import { swapQuantity } from '@/lib/allergy';

export function SwapSuggestion({
  ingredient,
  swap,
  servings,
  lookupError,
}: {
  ingredient: RecipeIngredient;
  swap?: IngredientSubstitutionResult;
  servings: number;
  lookupError: boolean;
}) {
  if (lookupError) {
    return (
      <p className="mt-1 text-xs text-red-600">
        Swap lookup failed — check labels before cooking.
      </p>
    );
  }
  if (!swap) {
    return (
      <p className="mt-1 text-xs text-stone-500">
        No tagged substitute available for this ingredient.
      </p>
    );
  }
  const qty = swapQuantity(ingredient, servings, swap.conversionRatio);
  return (
    <p className="mt-1 text-xs text-emerald-700">
      Swap: {swap.substituteIngredientName}{' '}
      <span className="font-medium">{qty} {ingredient.unit}</span>
      <span className="text-stone-500"> ({swap.conversionRatio}×)</span>
      {swap.dietaryTags.length > 0 && (
        <span className="text-stone-500"> · {swap.dietaryTags.join(', ')}</span>
      )}
    </p>
  );
}
