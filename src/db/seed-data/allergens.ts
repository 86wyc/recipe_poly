import type { AllergenTag } from '../schema';

/**
 * Allergen tags per ingredient name (the 68 existing + 6 new substitutes).
 * Only ingredients that carry a tagged allergen are listed; unlisted = [].
 *
 * Policy: tag only what the generic ingredient is known to contain.
 * No speculative tags. Cross-contact ("may contain") is covered by the
 * check-labels disclaimer in the UI, not by tags.
 * Coconut Milk / Coconut Cream are NOT tree_nut.
 * Fettuccine and Bread are wheat+gluten only (egg/milk not assumed).
 */
export const ALLERGENS_BY_NAME: Record<string, AllergenTag[]> = {
  'All-Purpose Flour': ['wheat', 'gluten'],
  'Bread': ['wheat', 'gluten'],
  'Fettuccine': ['wheat', 'gluten'],
  'Tortillas': ['wheat', 'gluten'],
  'Soy Sauce': ['soy', 'wheat', 'gluten'],
  'Dijon Mustard': ['mustard'],
  'Butter': ['milk'],
  'Heavy Cream': ['milk'],
  'Milk': ['milk'],
  'Parmesan': ['milk'],
  'Feta Cheese': ['milk'],
  'Whey Protein': ['milk'],
  'Egg': ['egg'],
  'Egg Yolk': ['egg'],
  'Chocolate Chips': ['milk', 'soy'],
  'Salmon Fillet': ['fish'],
  'Shrimp': ['shellfish'],
  // 6 new substitute ingredients (must not carry the allergen they replace)
  'Oat Milk': [],
  'Coconut Cream': [],
  'Flax Egg': [],
  'GF Flour': [],
  'Coconut Aminos': [],
  'Nutritional Yeast': [],
};

/** Names that should exist in the ingredients table after seeding (68 + 6). */
export const ALLERGEN_MAPPING_NAMES = Object.keys(ALLERGENS_BY_NAME);
