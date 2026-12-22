'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { listRecipes, type RecipeListResponse } from '@/lib/api-client';
import { RecipeCard } from '@/components/RecipeCard';
import { AllergyToggles } from '@/components/AllergyToggles';
import { useDebounce } from '@/lib/useDebounce';
import type { AllergenTag } from '@/lib/allergens';

const PAGE_SIZE = 12;

export default function RecipesBrowsePage() {
  const [q, setQ] = useState('');
  const [avoid, setAvoid] = useState<AllergenTag[]>([]);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<RecipeListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const debouncedQ = useDebounce(q, 250);

  useEffect(() => { setPage(1); }, [debouncedQ, avoid]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    listRecipes({
      q: debouncedQ || undefined,
      avoidAllergens: avoid.length ? avoid : undefined,
      page,
      limit: PAGE_SIZE,
    })
      .then((d) => { if (!cancelled) setData(d); })
      .catch((e) => { if (!cancelled) { setError(e instanceof Error ? e.message : 'Failed'); setData(null); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [debouncedQ, avoid, page]);

  return (
    <main className="min-h-screen bg-stone-50 p-6">
      <div className="mx-auto max-w-7xl">
        <div className="flex items-center justify-between mb-2">
          <h1 className="text-4xl font-bold text-stone-900">Browse recipes</h1>
          <Link href="/" className="text-sm text-stone-600 hover:text-stone-900 underline">
            ← Recommendations
          </Link>
        </div>
        <p className="text-stone-600 mb-6">Search all recipes or filter by allergens.</p>

        <div className="bg-white rounded-lg border border-stone-200 p-4 mb-6">
          <input
            type="search"
            placeholder="Search recipes…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="w-full px-3 py-2 border border-stone-300 rounded-md text-stone-900 mb-4"
          />
          <AllergyToggles avoid={avoid} onChange={setAvoid} />
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-lg mb-6">
            Error: {error}
          </div>
        )}

        {loading && !data ? (
          <div className="p-12 text-center text-stone-500">Loading recipes…</div>
        ) : data && data.items.length === 0 ? (
          <div className="bg-white border border-dashed border-stone-300 rounded-lg p-12 text-center">
            <h3 className="text-xl font-semibold text-stone-900 mb-2">No recipes match</h3>
            <p className="text-stone-600">Try a different search or clear an allergen filter.</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {data?.items.map((item) => (
                <RecipeCard
                  key={item.id}
                  recipe={{
                    title: item.title,
                    slug: item.slug,
                    description: item.description,
                    heroImageUrl: item.heroImageUrl,
                    totalTimeMinutes: item.totalTimeMinutes,
                    caloriesPerServing: item.caloriesPerServing,
                    attributeVector: item.attributeVector,
                    ingredientCount: item.ingredientCount,
                  }}
                />
              ))}
            </div>
            {data && data.totalPages > 1 && (
              <div className="flex items-center justify-center gap-4 mt-8">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="px-4 py-2 bg-white border border-stone-300 rounded-md text-sm disabled:opacity-40"
                >← Prev</button>
                <span className="text-sm text-stone-600">
                  Page {data.page} of {data.totalPages} ({data.total} recipes)
                </span>
                <button
                  disabled={page >= data.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-4 py-2 bg-white border border-stone-300 rounded-md text-sm disabled:opacity-40"
                >Next →</button>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
