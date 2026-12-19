import { NEW_INGREDIENTS } from './ingredients';
import { SHOWCASE_RECIPES } from './showcase';
import { MAIN_RECIPES } from './mains';
import { LIGHT_RECIPES } from './light';

export const SEED_RECIPES = [...SHOWCASE_RECIPES, ...MAIN_RECIPES, ...LIGHT_RECIPES];
export { NEW_INGREDIENTS };
export type { SeedRecipe, SeedRecipeIngredient, SeedIngredient } from './types';
