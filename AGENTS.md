# Health OS — guide for coding agents

Read this before changing anything. It is the shared brief for every assistant that works on this repo (Claude, ChatGPT/Codex, or anyone else), so the project stays coherent no matter who touches it. Keep it short and current; update it when the architecture or conventions change.

## What this is

Health OS is David Toledo's personal health dashboard. It pulls his WHOOP data into a database he owns, rebuilds the analytics WHOOP charges for (and more) in-house, and presents them as a dark, modern web app that also installs as a phone app.

- Live app: https://dtoledo22.github.io/health-os/ (GitHub Pages, deploys from `main` within ~1 minute of a push)
- Repo: https://github.com/DToledo22/health-os
- Owner / only user: David. He approves feature lists and visible changes **before** they are built.

## Architecture

```
WHOOP API v2 ──(OAuth refresh token)──▶ Supabase Edge Function `whoop-sync`
                                            │  every 6 h via pg_cron + pg_net
                                            ▼
                                   Postgres schema `whoop`
                              (raw tables + views + settings/notes)
                                            │  PostgREST, RLS, user JWT
                                            ▼
                      index.html (single-file dashboard, GitHub Pages)
                                            │
                              "Get insights" panel ──▶ Edge Function `whoop-chat`
                                                       (LLM + read-only SQL tool)
```

- **Supabase project**: the URL and publishable (anon) key are in `index.html` under the config block. The project ref is the subdomain of that URL.
- **Edge Functions** (`supabase/functions/`):
  - `whoop-sync` — modes `incremental`, `backfill`, `authorize`; guarded by an `x-sync-secret` header. Refreshes the WHOOP token, pages through cycles / recovery / sleep / workouts / profile / body measurements, upserts.
  - `whoop-chat` — the in-app insights chat. Calls an LLM with one tool, `run_sql`, which executes `whoop.run_readonly(q, max_rows)` (a security-definer, read-only SQL function). Verifies the caller's Supabase JWT, has a CORS allowlist, logs to `whoop.chat_log`.
- **Scheduled assistant tasks** (run outside this repo, write into the DB): a weekly coach's note (Mondays) into `whoop.notes`, and a daily morning vitals check that pushes an alert to David's phone.
- **Auth**: Supabase Auth, sign-ups disabled. Magic link on the web, email + password on the phone app (the free tier can't customize magic-link emails).

## Data model (schema `whoop`)

- Raw: `cycles`, `recovery`, `sleep`, `workouts`, `profile`, `body`, `tokens` (tokens are unreadable to app users by RLS), `sync_log`.
- `daily` — one row per **wake-up date in the cycle's own timezone** (not calendar date; WHOOP cycles start at sleep onset). Recovery belongs to the sleep at the cycle's start. Includes `bedtime_min` (minutes after 18:00 local) and `waketime_min`.
- `daily_with_baselines` — `daily` plus 7-day / 30-day baselines for HRV, RHR, recovery.
- `weekly` — Mon–Sun rollups.
- `health_monitor` — per-vital status vs the prior 30 days (p5–p95 band, direction-aware; `watch` / `alert`).
- `settings` — one row: goals (jsonb, ordered), event name/date, birth date, sex.
- `notes` — coach's notes; `chat_log` — insights-panel transcript.
- Gotcha: WHOOP's `need_from_recent_nap_ms` is **negative**; add it, don't subtract.

## Conventions (non-negotiable)

- **US customary units everywhere**: lb, °F, ft/in. VO₂ max stays in ml/kg/min. Convert at display time; the DB stays in WHOOP's native units.
- **No AI-vendor names in the UI.** The chat button says "Get insights"; never "Ask Claude", "ChatGPT", etc. Vendor names are fine in code comments and this file.
- **Single-file front end.** `index.html` holds markup, CSS and JS. No build step, no framework. Chart.js 4.5 (cdnjs) and supabase-js v2 UMD (jsdelivr) are the only runtime dependencies.
- **Dark, modern, minimal.** CSS variables for theme; cards; Inter. Don't reintroduce dense "spreadsheet" layouts.
- **Brand mark** is the heavy golden spiral in `icons/` (`mark.svg`, `mark-grid.svg`, PNG app icons). Orange `#EFA411` on black. Use it as-is; don't redraw it.
- **Personal baselines, not population norms.** Every status, flag and target compares David to his own history.
- Keep analytics honest: show confidence (sample sizes, effect sizes), prefer diminishing-returns sums over naive stacking, and never present an estimate (VO₂ max, healthspan) as a measurement.

## How to work in this repo

1. **Propose before you build.** For anything David will see — a new section, a removed section, a changed number, an icon — list the change and wait for his OK. Small bug fixes and copy typos don't need approval.
2. **Open a pull request** against `main` for code changes; one topic per PR; describe what changed and how you checked it. Don't reformat or reorder unrelated parts of `index.html`.
3. **Syntax-check before pushing** (the page is a single script block, so one error blanks the whole app):
   ```
   node -e "const h=require('fs').readFileSync('index.html','utf8');new Function(h.split('<script>')[1].split('</script>')[0]);console.log('syntax ok')"
   ```
4. **Mind the shadowing trap.** The script has global helpers named `F` (°C→°F), `LB`, `ftin`, `$`, `css`, `hm`, `f0`. Don't declare locals with those names.
5. **Never commit secrets.** This repo is public. Secrets live only in Supabase Edge Function secrets and in David's local `.env`. The service-role key must never reach the client or any chat tool. The publishable key in `index.html` is fine — RLS is what protects the data.
6. **Database changes** go in `supabase/` as dated SQL files and are applied by David or the assistant with DB access. Keep RLS: authenticated users read; only `service_role` writes.
7. **Check on both viewports** — desktop and ~390 px wide. Tables must scroll inside their card, never widen the page.
8. **Print matters.** `#reportPrint` is the printable health report; test with print media emulation after touching it.

## Where things live

```
index.html              the entire app (config block near the top of <script>)
manifest.webmanifest    PWA manifest
icons/                  app icons + SVG marks
supabase/schema.sql     base schema
supabase/*.sql          dated migrations (views, chat/notes, health monitor, settings)
supabase/functions/     whoop-sync, whoop-chat (Deno)
README.md               human-facing overview and the story behind the mark
```

## Open roadmap (ask David before starting any of these)

- Nutrition logging (verbal / photo / Apple Health bridge). MyFitnessPal has no public API.
- VO₂ max trend tile.
- Apple Health bridge for steps and continuous HR.
