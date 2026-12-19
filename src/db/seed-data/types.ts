import type { StepDependencyNode, AllergenTag } from '../schema';

/**
 * Seed authoring types.
 *
 * Convention (option C):
 * - `quantityTotal` is the amount for the whole recipe at `baseServings`.
 * - The runner converts: quantityBase (per-serving) = quantityTotal / baseServings.
 * - `recipes.baseServings` stores the real yield (stew 6, pasta 4, mayo 8).
 * - The DB's recipe_ingredients.quantityBase is always per-serving, matching
 *   the repository's `scaledQuantity = quantityBase * targetServings`.
 */

export interface SeedIngredient {
  name: string;
  /** Nullable per schema: ingredients.category is varchar(100) with no NOT NULL */
  category: string | null;
  baseUnit: string;
  allergens?: AllergenTag[];
}

export interface SeedRecipeIngredient {
  /** Ingredient name, Title Case; must match an existing row or NEW_INGREDIENTS */
  name: string;
  /** Amount for the whole recipe at baseServings (runner divides by baseServings) */
  quantityTotal: number;
  unit: string;
  notes?: string;
  isOptional?: boolean;
}

export interface SeedRecipe {
  title: string;
  slug: string;
  description: string;
  baseServings: number;
  prepTimeMinutes: number;
  cookTimeMinutes: number;
  totalTimeMinutes: number;
  caloriesPerServing?: number;
  proteinGrams?: number;
  /** [speed, minimalPrep, protein, lowCalorie], each in [0,1] */
  attributeVector: [number, number, number, number];
  stepDependencyGraph: StepDependencyNode[];
  ingredients: SeedRecipeIngredient[];
}
