# Health OS

Personal WHOOP dashboard. Static page (GitHub Pages) reading from a private Supabase project.

- **Data pipeline:** WHOOP API v2 → Supabase Edge Function `whoop-sync` (pg_cron, every 6h) → Postgres tables `whoop.*`
- **Access:** Supabase Auth magic link; row-level security allows reads only for signed-in users. The key in `index.html` is the public *publishable* key — safe to commit.
- **Dashboard:** `index.html` — Chart.js, no build step.

Source for the sync function and schema lives in the Supabase project (`supabase/` folder in this repo).

## App navigation

The mobile app has three persistent navigation destinations: **Overview**, **Nutrition**, and **Fitness**. Desktop uses the same destinations in the header. Each area shows only the selected section, with the rest kept mounted so an unfinished workout or form is preserved.

- **Overview** separates Today, Analytics, and Planning. Analytics has a compact view selector for recovery/sleep, vitals, training load, and healthspan; Planning contains existing goals, priorities, and the weekly protocol.
- **Nutrition** has its own clearly labeled setup space. Food logging, nutrition targets, and meal planning are not implemented or connected yet; there are no fabricated nutrition totals or new nutrition records. Its detailed workflow will follow the supplied design references.
- **Fitness** separates Workouts from Morning Movement. Workouts retains Today, Plan, and History. Units, other sessions, teaching notes, and source details expand only when needed.

Existing section links still open the corresponding area, and browser Back restores navigation. Intellectual and spiritual features are outside this version.

**Fitness → Morning Movement** contains three adjustable starter sessions: Recovery (about 12 minutes), Skill (about 20 minutes), and Strength (about 25–30 minutes). They share a breathing, circulation, and mobility foundation. The default is gentle Recovery; exercise variants, pulling equipment, and strength dose remain user choices. The linked LeoMoves materials are learning references, not a claim that each variation or dose reproduces his videos.

Starting a morning session uses the existing workout tracker, preserving actual quantities, partial completion, history, and offline saves. It does not replace weekly templates. An open workout must be resumed or finished before another morning session starts. Without a suitable pulling setup, the row remains deferred and cannot receive bulk completion credit. Morning sessions and profile settings remain available when WHOOP data is missing.

The shell lives in `app.css` and `navigation.js`; generic routine content lives in `morning.js` and `morning.css`. No database migration or additional runtime dependency is required.

### Checking UI changes

Run the dashboard syntax gate from `AGENTS.md`, then:

```bash
node --check navigation.js
node --check morning.js
node --check workout.js
node test/morning.test.cjs
node --test test/navigation.test.cjs
```

For a local preview using the current dashboard with entirely synthetic data:

```bash
python3 test/preview_server.py
```

Open `http://127.0.0.1:8765/test/mobile.html` for a 390-pixel layout, `/test/desktop.html` for 1280 pixels, or `/test/dashboard.html` for the full window. The preview swaps in a mock database and blocks outgoing API requests. `?empty=1` on the dashboard tests missing WHOOP data; `?offline=1` tests failed mock saves. Preview data is kept separate from the live app. The original workout-only harness remains at `/test/harness.html`.

The preview's **Print layout** button builds the sample health report and applies the app's print-only styles for visual inspection. Reload to return to the app; native browser PDF pagination still needs a normal print/export check.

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
