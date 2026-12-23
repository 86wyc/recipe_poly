'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Image from 'next/image';
import {
  getRecipeBySlug,
  type RecipeWithDetails,
  type StepDependencyNode,
} from '@/lib/api-client';
import { MermaidChart } from '@/components/MermaidChart';
import { StepCard } from '@/components/StepCard';
import { AllergyToggles } from '@/components/AllergyToggles';
import { SwapSuggestion } from '@/components/SwapSuggestion';
import { containsLine, avoidedIngredients, recipeAllergens } from '@/lib/allergy';
import { getAllergenLabel } from '@/lib/allergen-label';
import { getSubstitutions, type IngredientSubstitutionResult } from '@/lib/api-client';
import type { AllergenTag } from '@/lib/allergens';

function buildMermaidChart(steps: StepDependencyNode[]): string {
  if (!steps.length) return 'graph TD\n  A[No steps]';
  let chart = 'graph TD\n';
  steps.forEach((step) => {
    const id = step.step_id.replace(/[^a-zA-Z0-9_]/g, '_');
    const raw = (step.title ?? step.description).replace(/"/g, "'");
    const label = raw.length > 60 ? raw.slice(0, 57) + '…' : raw;
    chart += `  ${id}["${label}"]\n`;
  });
  steps.forEach((step) => {
    const targetId = step.step_id.replace(/[^a-zA-Z0-9_]/g, '_');
    step.depends_on_step_ids.forEach((depId) => {
      const sourceId = depId.replace(/[^a-zA-Z0-9_]/g, '_');
      chart += `  ${sourceId} --> ${targetId}\n`;
    });
  });
  return chart;
}

export default function RecipeDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [recipe, setRecipe] = useState<RecipeWithDetails | null>(null);
  const [servings, setServings] = useState(1);
  const [servingsTouched, setServingsTouched] = useState(false);
  const [avoid, setAvoid] = useState<AllergenTag[]>([]);
  const [swaps, setSwaps] = useState<IngredientSubstitutionResult[]>([]);
  const [swapError, setSwapError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch recipe only once (at servings = 1)
  const fetchRecipe = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getRecipeBySlug(slug, 1);
      setRecipe(data);
      if (!servingsTouched) {
        setServings(data.recipe.baseServings);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load recipe');
      setRecipe(null);
    } finally {
      setLoading(false);
    }
  }, [slug, servingsTouched]);

  useEffect(() => {
    fetchRecipe();
  }, [fetchRecipe]);

  // Look up swaps for every ingredient carrying an avoided allergen.
  useEffect(() => {
    setSwapError(false);
    if (!recipe || avoid.length === 0) { setSwaps([]); return; }
    const ids = avoidedIngredients(recipe.ingredients, avoid).map((i) => i.ingredientId);
    if (ids.length === 0) { setSwaps([]); return; }
    let cancelled = false;
    getSubstitutions(ids, avoid)
      .then((r) => { if (!cancelled) setSwaps(r); })
      .catch(() => { if (!cancelled) { setSwaps([]); setSwapError(true); } });
    return () => { cancelled = true; };
  }, [recipe, avoid]);

  const handleServingsChange = (newServings: number) => {
    if (newServings > 0) {
      setServingsTouched(true);
      setServings(newServings);
    }
  };

  if (loading && !recipe) {
    return <div className="p-8 text-center text-stone-500">Loading recipe...</div>;
  }

  if (error || !recipe) {
    return (
      <div className="p-8 text-center text-red-600">
        Error: {error || 'Recipe not found'}
      </div>
    );
  }

  const { recipe: r, ingredients, stepDependencyGraph } = recipe;

  return (
    <main className="min-h-screen bg-stone-50 p-6">
      <div className="mx-auto max-w-4xl bg-white rounded-xl shadow-sm border border-stone-200 overflow-hidden">
        {r.heroImageUrl && (
          <div className="relative w-full h-72">
            <Image
              src={r.heroImageUrl}
              alt={r.title}
              fill
              sizes="100vw"
              className="object-cover"
            />
          </div>
        )}

        <div className="p-6 md:p-8">
          <h1 className="text-3xl font-bold text-stone-900 mb-2">{r.title}</h1>
          {r.description && <p className="text-stone-600 mb-6">{r.description}</p>}

          <div className="flex flex-wrap gap-4 text-sm text-stone-500 mb-6">
            <span>Prep: {r.prepTimeMinutes} min</span>
            <span>Cook: {r.cookTimeMinutes} min</span>
            <span>Total: {r.totalTimeMinutes} min</span>
            {r.caloriesPerServing && <span>{r.caloriesPerServing} kcal/serving</span>}
            {r.proteinGrams && <span>{r.proteinGrams}g protein</span>}
          </div>

          <div className="flex items-center gap-3 mb-8 bg-stone-100 p-4 rounded-lg">
            <label htmlFor="servings" className="font-medium text-stone-900">
              Servings:
            </label>
            <input
              id="servings"
              type="number"
              min={0.5}
              step={0.5}
              value={servings}
              onChange={(e) => handleServingsChange(Number(e.target.value))}
              className="w-24 px-3 py-2 border border-stone-300 rounded-md text-stone-900"
            />
          </div>

          <h2 className="text-xl font-semibold text-stone-900 mb-4">Ingredients</h2>
          <p className="text-sm text-stone-600 mb-2">
            {containsLine(recipeAllergens(recipe), getAllergenLabel())}
          </p>
          <AllergyToggles avoid={avoid} onChange={setAvoid} />
          <ul className="space-y-2 mb-8">
            {ingredients.map((ing) => {
              // Client-side scaling — instant update, no API call
              const scaled = Math.round(ing.quantityBase * servings * 100) / 100;
              const isAvoided = ing.allergens.some((a) => avoid.includes(a as AllergenTag));
              const swap = swaps.find((s) => s.originalIngredientId === ing.ingredientId);
              return (
                <li key={ing.id} className="text-stone-700">
                  <div className="flex justify-between">
                    <span>
                      {ing.isOptional && <span className="text-stone-400">(optional) </span>}
                      {ing.name}
                      {ing.allergens.length > 0 && (
                        <span className={`ml-2 text-xs ${isAvoided ? 'text-red-600 font-medium' : 'text-stone-600'}`}>
                          [{ing.allergens.join(', ')}]
                        </span>
                      )}
                    </span>
                    <span className="font-medium">
                      {scaled} {ing.unit}
                    </span>
                  </div>
                  {isAvoided && (
                    <SwapSuggestion
                      ingredient={ing}
                      swap={swap}
                      servings={servings}
                      lookupError={swapError}
                    />
                  )}
                </li>
              );
            })}
          </ul>

          <h2 className="text-xl font-semibold text-stone-900 mb-4">Steps</h2>
          {stepDependencyGraph.length === 0 ? (
            <p className="text-stone-500 italic mb-8">No steps yet for this recipe.</p>
          ) : (
            <ol className="space-y-3 mb-8">
              {stepDependencyGraph.map((step, i) => (
                <StepCard key={step.step_id} step={step} index={i} />
              ))}
            </ol>
          )}

          {stepDependencyGraph.some((s) => s.depends_on_step_ids.length > 0) && (
            <>
              <h2 className="text-xl font-semibold text-stone-900 mb-4">Step Flow</h2>
              <MermaidChart graphDefinition={buildMermaidChart(stepDependencyGraph)} />
            </>
          )}
        </div>
      </div>
    </main>
  );
}
