/**
 * Display-only mirror of the backend ALLERGEN_TAGS (src/db/schema.ts is the
 * single source; this copy exists because the backend schema is not bundled
 * to the frontend). Keep in sync with ALLERGEN_TAGS.
 */
export const ALLERGEN_TAGS = [
  'milk', 'egg', 'wheat', 'gluten', 'soy',
  'peanut', 'tree_nut', 'fish', 'shellfish', 'sesame', 'mustard',
] as const;
export type AllergenTag = (typeof ALLERGEN_TAGS)[number];

/** Grouped headings for the toggle UI (11 checkboxes under group labels). */
export const ALLERGEN_GROUPS: Array<{ label: string; tags: AllergenTag[] }> = [
  { label: 'Nuts', tags: ['peanut', 'tree_nut'] },
  { label: 'Gluten', tags: ['wheat', 'gluten'] },
  { label: 'Milk', tags: ['milk'] },
  { label: 'Egg', tags: ['egg'] },
  { label: 'Soy', tags: ['soy'] },
  { label: 'Fish', tags: ['fish'] },
  { label: 'Shellfish', tags: ['shellfish'] },
  { label: 'Sesame', tags: ['sesame'] },
  { label: 'Mustard', tags: ['mustard'] },
];

const LABELS: Record<AllergenTag, string> = {
  milk: 'Milk', egg: 'Egg', wheat: 'Wheat', gluten: 'Gluten', soy: 'Soy',
  peanut: 'Peanut', tree_nut: 'Tree nuts', fish: 'Fish', shellfish: 'Shellfish',
  sesame: 'Sesame', mustard: 'Mustard',
};
export function allergenLabel(tag: string): string {
  return LABELS[tag as AllergenTag] ?? tag;
}
