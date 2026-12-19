import { allergenLabel } from '@/lib/allergens';
/** Returns the label fn for containsLine(), keeping the import surface small. */
export function getAllergenLabel(): (tag: string) => string {
  return allergenLabel;
}
