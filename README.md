# Health OS

Personal WHOOP dashboard. Static page (GitHub Pages) reading from a private Supabase project.

- **Data pipeline:** WHOOP API v2 → Supabase Edge Function `whoop-sync` (pg_cron, every 6h) → Postgres tables `whoop.*`
- **Access:** Supabase Auth magic link; row-level security allows reads only for signed-in users. The key in `index.html` is the public *publishable* key — safe to commit.
- **Dashboard:** `index.html` — Chart.js, no build step.

Source for the sync function and schema lives in the Supabase project (`supabase/` folder in this repo).

## App navigation

The mobile app has three persistent navigation destinations: **Overview**, **Nutrition**, and **Fitness**. Desktop uses the same destinations in the header. Each area shows only the selected section, with the rest kept mounted so an unfinished workout or form is preserved.

- **Overview** separates Today, Analytics, and Planning. Analytics has a compact view selector for recovery/sleep, vitals, training load, and healthspan; Planning contains existing goals, priorities, and the weekly protocol.
- **Nutrition** separates Today, Plan, and Progress. Today shows compact calorie/macro totals, collapsible meal rows, and water in fl oz. Plan keeps scheduled food separate from consumed food and stores reusable meals. Progress shows one metric at a time over 7 or 30 days, with missing days and incomplete nutrient entries labeled explicitly. Targets are optional and user-entered.
- **Fitness** separates Workouts from Morning Movement. Workouts retains Today, Plan, and History. Units, other sessions, teaching notes, and source details expand only when needed.

Existing section links still open the corresponding area, and browser Back restores navigation. Intellectual and spiritual features are outside this version.

**Fitness → Morning Movement** contains three adjustable starter sessions: Recovery (about 12 minutes), Skill (about 20 minutes), and Strength (about 25–30 minutes). They share a breathing, circulation, and mobility foundation. The default is gentle Recovery; exercise variants, pulling equipment, and strength dose remain user choices. The linked LeoMoves materials are learning references, not a claim that each variation or dose reproduces his videos.

Starting a morning session uses the existing workout tracker, preserving actual quantities, partial completion, history, and offline saves. It does not replace weekly templates. An open workout must be resumed or finished before another morning session starts. Without a suitable pulling setup, the row remains deferred and cannot receive bulk completion credit. Morning sessions and profile settings remain available when WHOOP data is missing.

The shell lives in `app.css` and `navigation.js`; generic routine content lives in `morning.js` and `morning.css`. The shell and morning routines need no migration. Nutrition uses `nutrition.js`, `nutrition.css`, and `nutrition-data.js`, with its own database migration and authenticated write endpoint described below. No additional browser runtime dependency is required.

### Checking UI changes

Run the dashboard syntax gate from `AGENTS.md`, then:

```bash
node --check navigation.js
node --check morning.js
node --check workout.js
node --check nutrition.js
node --check nutrition-data.js
node --test test/nutrition-data.test.cjs
node test/morning.test.cjs
node --test test/navigation.test.cjs
```

For a local preview using the current dashboard with entirely synthetic data:

```bash
python3 test/preview_server.py
```

Open `http://127.0.0.1:8765/test/mobile.html` for a 390-pixel layout, `/test/desktop.html` for 1280 pixels, or `/test/dashboard.html` for the full window. The preview swaps in a mock database and blocks outgoing API requests. `?empty=1` on the dashboard tests missing WHOOP data; `?offline=1` tests failed mock saves. Nutrition also supports `?nutritionEmpty=1` for an empty diary with unset targets and `?nutritionSetup=1` for a missing nutrition backend. Preview data is kept separate from the live app. The original workout-only harness remains at `/test/harness.html`.

The preview's **Print layout** button builds the sample health report and applies the app's print-only styles for visual inspection. Reload to return to the app; native browser PDF pagination still needs a normal print/export check.

## Nutrition diary & planning

The first nutrition version is manual entry. It borrows the supplied references' hierarchy, compact meal rows, and focused progress screens; no screenshot values, food history, or images are shipped as real data.

- **Today:** select a local calendar day; log a food or whole meal with a portion description, calories, and whichever macros are known. Calories stay independent of the macro calculation. Edit and remove entries from the expanded meal row. Water uses fluid ounces and can be corrected separately.
- **Plan:** schedule a food or reusable meal for a chosen day. Planned items do not affect diary totals or trends. Explicitly logging a planned meal changes that item's status, using the same ID so a retry cannot duplicate it. Saved meals are snapshots: editing one does not change an earlier log.
- **Progress:** select calories, protein, carbs, fat, or water, and 7 or 30 calendar days. Averages cover days with values for the selected metric. Missing days are gaps, and unknown macros remain unknown. A partial total is labeled; an explicit zero is a valid entry. A logged day is not automatically a complete food diary.
- **Targets:** optional values the user chooses; no calorie or macro prescription is prefilled. Nutrients use grams as on food labels, water uses fl oz, and body measurements elsewhere retain US customary units.

The add-food dialog searches only the user's loaded recent entries and saved meals. Barcode scanning, meal-photo analysis, voice logging, recipe imports, and a food-database/coach integration are not implemented. The WHOOP insights service is not connected to this diary.

### Nutrition storage and release

The migration `supabase/migrations/20261213034536_nutrition.sql` creates `nutrition_entries`, `nutrition_meals`, and `nutrition_targets` in `public`. Authenticated clients can read only their own records through RLS. The `nutrition-save` Edge Function verifies the session, derives the owner from the verified user, validates an allowlisted operation, and writes with the server's service role. The client never receives a service-role key. Composite owner/record keys keep retries scoped to the caller.

**Release requires both the nutrition migration and the `nutrition-save` function.** They are prepared for review with this change; adding frontend files alone does not configure the backend. Missing setup is shown clearly in the app. Deployment must follow the project's publication approval rather than applying schema changes automatically on page load. Deploy the function from the repository tree, including its `../../../nutrition-data.js` dependency so server and browser validation stay identical.

Writes are acknowledged by the backend before the UI reports success. A failed save leaves the dialog and entered values available for retry. Nutrition has no offline queue or local health-data mirror in this version, so an unsaved form is not durable across closing or reloading the app. This differs from the existing workout autosave behavior.

The local preview uses synthetic rows and an in-memory endpoint stand-in. The 18 Node tests verify calculations, dates, validation, failed saves, account scoping, and the actual endpoint handler with a synthetic SDK. The endpoint harness uses built-in TypeScript stripping and was run on Node 24. The shared validator also imports successfully in Deno. A full Deno check with the remote Supabase SDK could not finish because the SDK download was blocked in the test environment. Live RLS and Edge Function checks are release gates after approval; a mock preview cannot establish that production storage is configured.

## Workout planner & tracker

**Fitness → Workouts** turns the app into a gym companion:

- **Today** — the session planned for today (by weekday), its exercises in order with start/finish photos, two technique cues, the prescription and your last result. Big checkboxes record each set; edit reps or weight inline; *Complete exercise as planned* / *Complete workout as planned* finish the remaining sets without touching anything you already edited, and *Undo* reverses a bulk completion. Finish as a full or **partial** session — unchecked sets stay incomplete.
- **Plan** — editable templates: name, days, exercises from an 880-movement library (plus your own), prescriptions per modality (sets × reps × weight, holds, treadmill incline/speed/minutes, intervals, duration). Editing a template changes future sessions only.
- **History** — every logged session (reopen and correct it) next to your WHOOP activities, with a one-way link so a workout is counted once.

Every tap autosaves to your database and to the phone's local storage, so you can close the app mid-workout and resume. Units toggle between lb/kg and mph/km/h. Exercise photos and instructions come from free-exercise-db (public domain); curated entries link to their sources.

## Why the spiral

The Health OS mark is a golden spiral, drawn from the golden ratio.

The golden ratio is a proportion that shows up all over nature — in seashells, flowers, and the human body. Its defining quality is balance: every part is in proportion to the whole. Nothing is too much, nothing is too little, and the spiral grows turn by turn without ever losing its shape.

We chose it because that is how health works.

**Health is a whole, not a single number.** Sleep, recovery, training, and stress all affect one another. Push too hard on one and another pays for it. Progress comes from keeping them in proportion, not from maxing out any one of them.

**The right proportion is personal.** Every seashell follows the same ratio, but no two are the same size. In the same way, your sleep need, your recovery pace, and how much training you can absorb are specific to you. That's why Health OS measures you against your own baseline — not an average, and not anyone else.

The spiral is the reminder: look at the whole picture, find the balance that fits your body, and let it grow one turn at a time.
