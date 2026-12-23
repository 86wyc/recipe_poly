# SUS Evaluation Protocol — Recipe Poly (M5, final phase)

Status: **protocol only, not yet run.** Participants: 5–8 cooks. Within-subjects
A/B, counterbalanced order. Target: SUS mean > 80 for the step-card condition.

## What is compared

Same recipe (`hearty-beef-stew`), two presentations:

- **A — Text-only**: the step list as plain `description` text (the old `<ol>`
  of `step.description`, plus `temp_celsius` when present). No `plain_english`,
  no `visual_cue`, no `duration_minutes`, no step cards. Rendered from a
  temporary fixture page (`frontend/src/app/recipes-text/[slug]/page.tsx`,
  deleted before commit like earlier fixtures) or, for remote participants, a
  deployed static page.
- **B — Step cards**: the current `/recipes/[slug]` page — `StepCard`s with
  plain-English instruction, "Done when: …" cue, duration and temp meta,
  jargon term where present, allergen toggles and swap suggestions.

Recipe choice: `hearty-beef-stew` both ways (has jargon — fond/deglaze; a
doneness cue; a braise temperature; 7 steps). One recipe both ways keeps the
comparison clean; order is counterbalanced to control learning effects.

## Procedure (in-person; remote variant noted)

1. **Consent + brief** (2 min): purpose is to compare two recipe step displays;
   no right answers; think aloud optional; can stop at any time. No personal
   data recorded beyond a participant ID.
2. **Condition A or B** (counterbalanced — half start with A, half with B):
   participant reads the recipe and answers 3 comprehension questions; the
   facilitator records time-to-find the doneness cue.
3. **SUS** (10 items, 5-point) for the condition just seen.
4. **Repeat 2–3 with the other condition** (other presentation; different
   comprehension prompts, same page).
5. **Preference**: "Which would you rather cook from, and why?" (free text).
6. **Debrief**: thank, explain purpose; no spoilers before both conditions.

Remote variant: form (e.g. Google Form) with the two page links, SUS items,
comprehension questions; comprehension answers typed; timing self-reported or
omitted (note it).

## Measures

- **SUS** per condition. Standard 10 items (odd positive, even negative),
  5-point scale 1 = strongly disagree … 5 = strongly agree:
  1. I think that I would like to use this system frequently.
  2. I found the system unnecessarily complex.
  3. I thought the system was easy to use.
  4. I think that I would need the support of a technical person to be able to
     use this system.
  5. I found the various functions in this system were well integrated.
  6. I thought there was too much inconsistency in this system.
  7. I would imagine that most people would learn to use this system very
     quickly.
  8. I found the system very cumbersome to use.
  9. I felt very confident using the system.
  10. I needed to learn a lot of things before I could get going with this
      system.

  Score per participant: `((odd_sum - 5) + (25 - even_sum)) * 2.5` →
  0–100. Report mean across participants per condition.
- **Comprehension** (3 per condition) — for the stew:
  - q1: "What should the beef look like after searing?" (cue: deep brown
    crust, fond on the pot)
  - q2: "How long do you braise, and at about what temperature?" (90 min,
    88 °C)
  - q3: "What does 'deglaze' mean here?" (add liquid and scrape up the fond)
  Scored correct / partial / incorrect by the facilitator.
- **Time-to-find the doneness cue** (seconds): from question shown to answer
  given; in-person facilitator times; remote optional.
- **Preference**: B vs A vs no preference + free-text reason.

## Scoring sheet

`docs/eval/sus_template.csv` (committed) — header + example row; filled
sheets go under `docs/eval/out/` (gitignored). Two rows per participant
(condition A and B).

## Honest limits

Small n (5–8), within-subjects, same recipe, counterbalanced order; the
text-only condition is a simplified fixture, not a real blog page; no
blinding. Results are indicative, not a controlled trial.

## Artefacts

- `docs/eval/SUS.md` (this file, committed).
- `docs/eval/sus_template.csv` (committed) — scoring sheet.
- `frontend/src/app/recipes-text/[slug]/page.tsx` — temporary text-only
  fixture (deleted before commit; in-person). Remote needs a deployed static
  page.
