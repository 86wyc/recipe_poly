/**
 * Ingredient substitution rows.
 * Ratio semantics: substitute qty = original qty * conversionRatio
 * (ratio = substitute/original). 1.0 = 1:1 swap.
 *
 * Each substitute carries NO allergen tag overlapping the allergen it
 * replaces — the allergen-aware filter in getIngredientSubstitutions
 * relies on this (a substitute carrying an avoided allergen is excluded).
 */
export interface SeedSubstitution {
  original: string;
  substitute: string;
  conversionRatio: number;
  dietaryTags: string[];
}

export const SEED_SUBSTITUTIONS: SeedSubstitution[] = [
  // dairy -> plant
  { original: 'Milk', substitute: 'Oat Milk', conversionRatio: 1.0, dietaryTags: ['dairy-free', 'vegan'] },
  // butter ~80% fat, oil 100% -> 0.8 (use less oil than butter by weight)
  { original: 'Butter', substitute: 'Olive Oil', conversionRatio: 0.8, dietaryTags: ['dairy-free', 'vegan'] },
  { original: 'Heavy Cream', substitute: 'Coconut Cream', conversionRatio: 1.0, dietaryTags: ['dairy-free', 'vegan'] },
  { original: 'Parmesan', substitute: 'Nutritional Yeast', conversionRatio: 1.0, dietaryTags: ['dairy-free', 'vegan'] },
  // egg -> flax
  { original: 'Egg', substitute: 'Flax Egg', conversionRatio: 1.0, dietaryTags: ['egg-free', 'vegan'] },
  { original: 'Egg Yolk', substitute: 'Flax Egg', conversionRatio: 1.0, dietaryTags: ['egg-free', 'vegan'] },
  // wheat/gluten -> GF
  { original: 'All-Purpose Flour', substitute: 'GF Flour', conversionRatio: 1.0, dietaryTags: ['gluten-free', 'wheat-free'] },
  // soy -> coconut aminos (also wheat/gluten free)
  { original: 'Soy Sauce', substitute: 'Coconut Aminos', conversionRatio: 1.0, dietaryTags: ['soy-free', 'gluten-free', 'wheat-free'] },
];
