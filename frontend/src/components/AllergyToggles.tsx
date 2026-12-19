'use client';
import { ALLERGEN_GROUPS, allergenLabel, type AllergenTag } from '@/lib/allergens';

export function AllergyToggles({
  avoid,
  onChange,
}: {
  avoid: AllergenTag[];
  onChange: (next: AllergenTag[]) => void;
}) {
  const toggle = (tag: AllergenTag) => {
    onChange(avoid.includes(tag) ? avoid.filter((t) => t !== tag) : [...avoid, tag]);
  };
  return (
    <fieldset className="mb-6 rounded-lg border border-stone-300 bg-stone-100 p-4">
      <legend className="text-sm font-semibold text-stone-900 px-1">
        Avoid allergens
      </legend>
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        {ALLERGEN_GROUPS.map((g) => (
          <div key={g.label} className="flex flex-col gap-1">
            <span className="text-xs font-medium uppercase tracking-wide text-stone-700">
              {g.label}
            </span>
            <div className="flex gap-3">
              {g.tags.map((tag) => (
                <label key={tag} className="flex items-center gap-1 text-sm text-stone-800">
                  <input
                    type="checkbox"
                    checked={avoid.includes(tag)}
                    onChange={() => toggle(tag)}
                  />
                  {allergenLabel(tag)}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-stone-500">
        Always check ingredient labels — this is not medical advice.
      </p>
    </fieldset>
  );
}
