# Design Notes — planned work

Status: **design only**. Nothing in this file is implemented. The interim
freeze holds; these notes exist so the final phase starts from agreed
definitions instead of re-deciding them.

Each section: what the problem is, the proposed shape, what would need to
change, and what is explicitly *not* proposed.

---

## 1. `min_servings` — equipment / recipe constraint

**Problem.** Some recipes cannot be scaled down below a certain batch because
of the equipment, not because of the ingredient list. A blender needs a
minimum fill volume to circulate; a stand mixer needs enough in the bowl to
reach the whisk; a food processor needs the blade covered. `base_servings`
describes the recipe's yield, not this floor. Scaling the servings control to
0.5 on a mayonnaise recipe does not stop a user trying to make 1 tbsp of mayo
in a full-size blender, and the failure is silent (the machine just doesn't
emulsify).

**Proposed shape.**

- `recipes.min_servings` (int, nullable) — the smallest batch the recipe can
  be made at with its equipment, in servings. Null = no known floor (most
  recipes).
- Optional `min_servings_note` (text) — *why*: "blender needs at least ~250 ml
  in the jug", "stand mixer: whisk must touch the mixture".
- The servings input on the recipe page clamps to `min_servings` when set and
  shows the note. The recommendation query can optionally exclude recipes
  whose `min_servings` exceeds the requested servings.

**Not proposed.**

- No per-step equipment table. The constraint is a property of the recipe
  (its equipment is fixed by the steps), not something to resolve per step.
- No change to `quantityBase` or the scaling math — the clamp is a UI/query
  guard, not a different scaling rule.
- Not a `base_servings` filter. `base_servings` is yield; `min_servings` is
  the equipment floor. A recipe can have base 8 and min 2 (mayo: base 8, but
  you can't go below ~2 servings in a blender).

**Data needed for the current recipes.** Only a few of the 21 seeded
recipes plausibly have a floor: `homemade-mayonnaise` (blender/whisk).
Worth a pass when implemented, but the default is null for everything.

**Effort.** Migration + seed field + UI clamp + note. Small.

---

## 2. Taste — substitution taste impact, with ranking

**Problem.** When the app suggests a swap (e.g. Butter → Olive Oil), the
swap is safe for the allergen but it *changes how the dish tastes*: olive
oil is fruity/peppery, butter is rich/neutral; coconut cream is sweeter than
heavy cream; nutritional yeast is savoury/cheesy but not the same as
Parmesan. The current substitution row carries `conversionRatio` and
`dietaryTags` (safety/preference), not the taste consequence.

**Proposed shape.**

- Taste information belongs on the **substitution**, not on the recipe and
  not as a taste dimension of the recipe vector. A recipe's taste is a
  property of its ingredient list; the *impact* of a swap is a property of
  the pair.
- Add to `ingredient_substitutions`:
  - `taste_note` (text, nullable) — short free-text, e.g. "fruity, peppery;
    use a light olive oil", "sweeter than cream".
  - `taste_rank` (int, nullable, 1–3) — how close the swap's taste is to the
    original: `1` similar/neutral, `2` mild change, `3` flavour-changing.
    The swap list sorts by `taste_rank` ascending, so the closest-tasting
    swap is offered first and flavour-changing swaps are flagged.
- The swap UI shows the rank and the note: `Swap: Olive Oil 24 g (0.8×) ·
  dairy-free, vegan · similar taste` (rank 1) vs `Swap: Coconut Cream … ·
  flavour-changing (sweeter)` (rank 3). The existing disclaimer still
  applies.

**Not proposed.**

- No recipe-level taste vector. Widening `recipe_vectors.attribute_vector`
  from 4D would invalidate the existing 21 vectors, the `vector(4)` column
  type, and the IVFFlat index — and taste is not a slider the recommendation
  engine scores; it's a per-swap consequence.
- No taste-based ranking in the recommender. The recommendation vector stays
  `[speed, minimalPrep, protein, lowCalorie]`.
- No per-ingredient taste table; the impact is per swap pair because that's
  the unit the user is choosing.
- No numeric "taste similarity score" beyond the ordinal `taste_rank` — an
  exact score would pretend to a precision the data doesn't have.

**Effort.** Migration (two columns on `ingredient_substitutions`), seed values
for the 8 existing substitution rows, UI line. Small.

---

## 3. Dietary preference filters — separate from allergens

**Problem.** The allergen toggles answer "is this safe for me?" (milk, egg,
wheat, gluten, soy, peanut, tree_nut, fish, shellfish, sesame, mustard — the
11-tag set). They do not answer "do I eat pork / beef / fish / animal
products at all?". Those are **preferences**, not safety: a vegetarian does
not want a beef stew recommended, but it is not an allergen problem; a
pescatarian wants fish but not meat.

**Proposed shape.**

- A second, separate filter set: `pork`, `beef`, `meat` (covers poultry +
  red meat), `fish`, `shellfish`, `animal_products` (dairy + egg + honey) —
  expressed as *preferences* the user toggles on the recommendation/browse
  side, independent of the allergen toggles.
- **Explicit ingredient tag**, not derived from name or category:
  `ingredients.dietary_tags text[]` (e.g. `['meat', 'pork']`,
  `['animal_products']`, `['fish']`), seeded per ingredient like `allergens`.
  Derivation from names ("Beef Chuck" → beef) is brittle and would be wrong
  for processed or ambiguous names; an explicit tag is the same pattern as
  the allergen tags and stays auditable.
- The recipe page can show "contains meat" as a preference flag, not as an
  allergen warning, and the recommendation request can take
  `dietaryPrefs: string[]`.
- The wording is distinct from allergens: allergens say "contains tagged
  milk — swap available"; preferences say "not vegetarian (beef)". No
  "safe" language for either.

**Not proposed.**

- Not merged into the 11 allergen tags. Allergens are a fixed, safety-critical
  set with a DB CHECK constraint; preferences are open-ish and lower-stakes.
- Not a free-text dietary field on recipes; explicit per-ingredient tags.
- Not part of the interim evaluation (no SUS participant is asked about
  dietary preference filters).

**Effort.** New ingredient-level `dietary_tags` column + seed values + query
filter + UI. Medium.

---

## 4. UI layout modes

**Problem.** The recipe page renders steps as a single `<ol>` of `StepCard`s,
with a Mermaid "Step Flow" diagram below. Some recipes (a 7-step stew with
a real DAG) would read better as the flowchart with captions; some readers
want the plain cards. The data (the DAG) is already there.

**Proposed shape.**

- A user-selectable **two-mode toggle** on the recipe page:
  **Cards** (current `<ol>` of `StepCard`s — plain-English instruction, cue,
  time, temp) vs **Flow** (the Mermaid DAG view with the same step captions
  carried on the nodes — duration + visual cue — so the flowchart is readable
  on its own, not just a dependency skeleton).
- Flow mode is the Mermaid diagram promoted to the primary step view, with
  the step captions (title · duration · visual cue) on the nodes; the card
  list is hidden in that mode (not duplicated). The Mermaid source is
  generated from `stepDependencyGraph` as today, extended to carry the
  captions.
- Preference persisted locally (`localStorage` only — no account system
  exists) or per session; default is Cards.
- Print/CSS: both modes collapse sanely on small screens.

**Not proposed.**

- No new step fields, no new diagram syntax beyond captions on the nodes.
- No interactive DAG editor (view-only).
- No third "grid" mode — cards vs flowchart is the axis; a grid adds layout
  without adding a different reading of the data.

**Effort.** Frontend-only; small–medium.

---

## 5. Recommendation notes

- **Cosine scoring: ranking is sound; the displayed score is compressed — a
  presentation issue, not a formula bug.** `findSimilarRecipes` computes
  `similarity = 1 - cosine_distance(attribute_vector, user_vector)` and orders
  by distance ascending. With three very different probe vectors the top-5
  sets differ (speed/prep-high → mug cake/mayonnaise/cookies; protein/lowCal-high
  → grilled chicken salad/salmon/roast chicken; neutral → risotto/smoothie/shrimp),
  so the ranking discriminates. Scores cluster at 0.79–1.00 because cosine
  similarity of non-negative `[0,1]^4` vectors is inherently high — the
  `% match` pill (e.g. "99% match") overstates. No formula change is planned;
  the display moves to a label ("Best match" / "Good match") rather than an
  arbitrary rescale.
- **Local p95 ≈ 922 ms with 0/50 errors is remote-DB round-trip latency, not
  the formula and not the 500.** The harness baseline against localhost
  (`docs/eval/out/p95-*.json`, gitignored) shows p50 = 921.7, p95 = 924.3,
  p99 = 929.3 ms — a flat ~920 ms per request with no errors. `DATABASE_URL`
  points at the Supabase pooler in `ap-southeast-2`; the local→Sydney round
  trips dominate. The p95 <300 ms target applies **on Vercel**, measured with
  `--allow-remote --n 20`, not on localhost. The intermittent 500 remains a
  separate serverless/pooler-port question and is unchanged by this.
- **Prod baseline (Vercel) p50 1934 ms / p95 2153 ms, 0/20 errors — worse
  than local; target FAIL.** The recommendations path is 7 sequential
  round-trips (1 vector search + 6 hydration queries) through a `max: 1`
  pool. 7 × cross-region RTT ≈ 2.1 s matches the measurement, so the dominant
  factor is cross-region latency (Vercel function region vs Supabase
  `ap-southeast-2`), not any single slow query. Open: confirm the Vercel
  function region and `DATABASE_URL` port, pin the region if it is not
  `syd1`, then re-baseline.
- The vector stays 4D `[speed, minimalPrep, protein, lowCalorie]`; the guest
  overlay (`guestVector`, `guestWeight`) is the only "personalization" today.
- Dietary preference filters (section 3) would be an *additional* query
  filter on recommendations, not a vector dimension.
- p95 <300 ms is the evaluation target (harness: `scripts/bench-recommendations.mjs`,
  sequential requests, localhost default). The pooler port (session 5432 vs
  transaction 6543) is the unverified P0 suspect — see `agent.md` §12 and
  `docs/API.md` Known issue.
- `min_servings` (section 1) can optionally filter recommendations ("can't
  make this for 2 people with that equipment"), but that is a filter, not a
  scoring change.

---

## 6. Recent and saved recipes

**Problem.** There is no way to get back to a recipe you looked at or to keep
one for later. Browsing and the recommendation grid are the only discovery
paths; a recipe is reachable only by re-searching or re-running the sliders.

**Proposed shape (interim).** `localStorage` only — there is no account
system, so nothing server-side.

- **Recent**: on visiting `/recipes/[slug]`, push the slug to a capped list
  (last 10, most recent first, de-duplicated). Show a "Recently viewed" row
  on the home page / browse page when non-empty; clear button.
- **Saved**: a bookmark toggle on the recipe page header and on `RecipeCard`
  (star icon); `localStorage` list of slugs. A "Saved" filter/row on the
  browse page. Un-save from the same control.
- Both lists store slugs only (no data snapshots — the recipe page fetches
  fresh).
- No sync across devices, no expiry on saved, recent capped at 10.

**Not proposed (now).** Server-side persistence — that needs accounts (auth
is not built). A `saved_recipes(user_id, recipe_id)` table and a
`recent_views` table are the natural schema when accounts land; design note
only, no migration now.

**Effort.** Frontend-only localStorage; small.
