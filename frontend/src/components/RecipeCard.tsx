'use client';

import Image from 'next/image';

export type BadgeMode = 'why+rank' | 'rank' | 'why' | 'tier' | 'score';

export interface CardRecipe {
  title: string;
  slug: string;
  description: string | null;
  heroImageUrl: string | null;
  totalTimeMinutes: number;
  caloriesPerServing: number | null;
  attributeVector: number[] | null;
  ingredientCount: number;
}

function matchLabel(score: number): string | null {
  if (score >= 0.95) return 'Best match';
  if (score >= 0.85) return 'Good match';
  return null;
}

function getDietaryTags(attributeVector: number[] | null | undefined): string[] {
  if (!attributeVector) return [];
  const tags: string[] = [];
  const [speed, minimalPrep, protein, lowCalorie] = attributeVector;
  if (protein > 0.7) tags.push('High Protein');
  if (lowCalorie > 0.7) tags.push('Low Calorie');
  if (speed > 0.7) tags.push('Quick');
  if (minimalPrep > 0.7) tags.push('Easy Prep');
  return tags;
}

export function RecipeCard({
  recipe,
  similarityScore,
  rank,
  badgeMode = 'why+rank',
}: {
  recipe: CardRecipe;
  similarityScore?: number;
  rank?: number;
  badgeMode?: BadgeMode;
}) {
  const tags = getDietaryTags(recipe.attributeVector);
  const showWhy = badgeMode === 'why' || badgeMode === 'why+rank';
  const showRank = rank !== undefined && (badgeMode === 'rank' || badgeMode === 'why+rank');
  const tierLabel =
    badgeMode === 'tier' && similarityScore !== undefined
      ? matchLabel(similarityScore)
      : null;
  const showScore = badgeMode === 'score' && similarityScore !== undefined;

  return (
    <a
      href={`/recipes/${recipe.slug}`}
      className="block bg-white rounded-lg shadow-sm border border-stone-200 overflow-hidden hover:shadow-md transition-shadow"
    >
      {recipe.heroImageUrl && (
        <div className="relative w-full h-48">
          <Image
            src={recipe.heroImageUrl}
            alt={recipe.title}
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
            className="object-cover"
          />
        </div>
      )}
      <div className="p-4">
        <div className="flex justify-between items-start mb-2">
          <h2 className="text-lg font-semibold text-stone-900 leading-tight">
            {recipe.title}
          </h2>
          <div className="flex items-center gap-1 ml-2 whitespace-nowrap">
            {showRank && (
              <span className="px-2 py-1 bg-stone-900 text-white text-xs rounded-full">
                #{rank}
              </span>
            )}
            {tierLabel && (
              <span className="px-2 py-1 bg-stone-900 text-white text-xs rounded-full">
                {tierLabel}
              </span>
            )}
            {showScore && (
              <span className="px-2 py-1 bg-stone-900 text-white text-xs rounded-full">
                {similarityScore!.toFixed(2)}
              </span>
            )}
          </div>
        </div>

        {showWhy && tags.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-2">
            {tags.map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 bg-stone-100 text-stone-700 text-xs rounded-full"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        <p className="text-sm text-stone-600 line-clamp-2 mb-3">
          {recipe.description || 'No description available.'}
        </p>
        <div className="flex flex-wrap gap-2 text-xs text-stone-500">
          <span>{recipe.totalTimeMinutes} min</span>
          <span>•</span>
          <span>{recipe.caloriesPerServing ?? '?'} kcal</span>
          <span>•</span>
          <span>{recipe.ingredientCount} ingredients</span>
        </div>
      </div>
    </a>
  );
}
