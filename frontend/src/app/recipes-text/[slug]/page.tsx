'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { getRecipeBySlug, type RecipeWithDetails } from '@/lib/api-client';

/**
 * SUS A condition fixture: text-only step list (the pre-step-card presentation).
 * Renders step.description (+ temp_celsius) as a plain <ol>; no plain_english,
 * no visual_cue, no duration_minutes, no StepCard. Temporary — delete before commit.
 */
export default function RecipeTextPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const [recipe, setRecipe] = useState<RecipeWithDetails | null>(null);
  const [servings, setServings] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getRecipeBySlug(slug, 1)
      .then((d) => { if (!cancelled) { setRecipe(d); setServings(d.recipe.baseServings); } })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load recipe'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [slug]);

  if (loading && !recipe) return <div className="p-8 text-center text-stone-500">Loading recipe...</div>;
  if (error || !recipe) return <div className="p-8 text-center text-red-600">Error: {error || 'Recipe not found'}</div>;

  const { recipe: r, ingredients, stepDependencyGraph } = recipe;

  return (
    <main className="min-h-screen bg-stone-50 p-6">
      <div className="mx-auto max-w-4xl bg-white rounded-xl shadow-sm border border-stone-200 p-6 md:p-8">
        <h1 className="text-3xl font-bold text-stone-900 mb-2">{r.title}</h1>
        {r.description && <p className="text-stone-600 mb-6">{r.description}</p>}

        <div className="flex flex-wrap gap-4 text-sm text-stone-500 mb-6">
          <span>Prep: {r.prepTimeMinutes} min</span>
          <span>Cook: {r.cookTimeMinutes} min</span>
          <span>Total: {r.totalTimeMinutes} min</span>
        </div>

        <h2 className="text-xl font-semibold text-stone-900 mb-4">Ingredients</h2>
        <ul className="space-y-2 mb-8">
          {ingredients.map((ing) => (
            <li key={ing.id} className="flex justify-between text-stone-700">
              <span>
                {ing.isOptional && <span className="text-stone-400">(optional) </span>}
                {ing.name}
              </span>
              <span className="font-medium">{Math.round(ing.quantityBase * servings * 100) / 100} {ing.unit}</span>
            </li>
          ))}
        </ul>

        <h2 className="text-xl font-semibold text-stone-900 mb-4">Steps</h2>
        {stepDependencyGraph.length === 0 ? (
          <p className="text-stone-500 italic mb-8">No steps yet for this recipe.</p>
        ) : (
          <ol className="list-decimal list-inside space-y-2 mb-8">
            {stepDependencyGraph.map((step) => (
              <li key={step.step_id} className="text-stone-700">
                {step.description}
                {step.temp_celsius && (
                  <span className="text-sm text-stone-500"> ({step.temp_celsius}°C)</span>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </main>
  );
}
