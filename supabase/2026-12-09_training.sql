-- Health OS · workout planner & tracker
-- Tables live in `public` (already exposed through PostgREST) with a `training_` prefix.
-- Plan (templates) and actual performance (sessions) are separate records; a session
-- snapshots the prescription when it starts, so editing a template never rewrites history.

create extension if not exists pgcrypto;

-- ---------- exercise catalogue ----------
-- Shared rows (user_id null) come from free-exercise-db (Unlicense / public domain) plus
-- a few curated entries. Users can add their own (user_id = auth.uid()).
create table if not exists public.training_exercises (
  id                text primary key,                 -- slug: free-exercise-db id or custom
  name              text not null,
  category          text not null,                    -- strength | calisthenics | mobility | fascia | incline_walk | run | sprint | plyometrics | cardio | stretching | other
  modality          text not null default 'sets_reps',-- sets_reps | hold | treadmill | intervals | duration
  equipment         text,
  level             text,
  mechanic          text,
  force             text,
  primary_muscles   text[] default '{}',
  secondary_muscles text[] default '{}',
  cues              text[] default '{}',              -- 1–2 concise technique cues
  instructions      text[] default '{}',
  images            text[] default '{}',              -- absolute URLs (start, finish)
  media_source      text,                             -- e.g. 'free-exercise-db'
  media_license     text,                             -- e.g. 'Unlicense (public domain)'
  source_url        text,                             -- where the instructions come from
  variation_note    text,                             -- how this differs from similar movements
  is_custom         boolean not null default false,
  user_id           uuid references auth.users(id) on delete cascade,
  created_at        timestamptz not null default now()
);
create index if not exists training_exercises_name_idx on public.training_exercises (lower(name));
create index if not exists training_exercises_cat_idx  on public.training_exercises (category);

-- ---------- templates (the prescription) ----------
create table if not exists public.training_templates (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null,
  weekdays    int[] not null default '{}',            -- 0 = Sunday … 6 = Saturday
  notes       text,
  is_example  boolean not null default false,         -- shipped example; shown with an "Example" label
  position    int not null default 0,
  archived    boolean not null default false,
  -- items: [{ exercise_id, name, modality, prescription: { sets, reps, weight_lb, rest_s, hold_s, side,
  --           incline_pct, speed_mph, duration_min, intervals, work_s, work_mi, recovery_s, distance_mi }, note }]
  items       jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists training_templates_user_idx on public.training_templates (user_id, archived, position);

-- ---------- sessions (what actually happened) ----------
create table if not exists public.training_sessions (
  id               uuid primary key,                  -- generated on the client so retries are idempotent
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  template_id      uuid references public.training_templates(id) on delete set null,
  name             text not null,
  started_at       timestamptz not null default now(),
  finished_at      timestamptz,
  status           text not null default 'in_progress'
                   check (status in ('in_progress','completed','partial','discarded')),
  plan             jsonb not null default '[]'::jsonb,   -- snapshot of template items at start
  -- exercises: [{ exercise_id, name, modality, note,
  --   sets: [{ i, prescribed: {...}, actual: {...}, status: 'pending'|'done'|'skipped', done_at, note }] }]
  exercises        jsonb not null default '[]'::jsonb,
  discomfort       text check (discomfort in ('none','mild','notable')),
  note             text,
  units            jsonb not null default '{"weight":"lb","speed":"mph","distance":"mi"}'::jsonb,
  whoop_workout_id uuid,                              -- link to whoop.workouts.id (one-way; WHOOP has no write API)
  client_rev       int not null default 0,            -- bumps on every client save; server keeps the highest
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists training_sessions_user_idx   on public.training_sessions (user_id, started_at desc);
create index if not exists training_sessions_status_idx on public.training_sessions (user_id, status);
create index if not exists training_sessions_whoop_idx  on public.training_sessions (whoop_workout_id);

-- updated_at maintenance
create or replace function public.training_touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists training_templates_touch on public.training_templates;
create trigger training_templates_touch before update on public.training_templates for each row execute function public.training_touch();
drop trigger if exists training_sessions_touch on public.training_sessions;
create trigger training_sessions_touch before update on public.training_sessions for each row execute function public.training_touch();

-- ---------- security ----------
alter table public.training_exercises enable row level security;
alter table public.training_templates enable row level security;
alter table public.training_sessions  enable row level security;

revoke all on public.training_exercises, public.training_templates, public.training_sessions from anon;
grant select, insert, update, delete on public.training_exercises, public.training_templates, public.training_sessions to authenticated;
grant all on public.training_exercises, public.training_templates, public.training_sessions to service_role;

drop policy if exists ex_read   on public.training_exercises;
drop policy if exists ex_insert on public.training_exercises;
drop policy if exists ex_update on public.training_exercises;
drop policy if exists ex_delete on public.training_exercises;
create policy ex_read   on public.training_exercises for select to authenticated using (user_id is null or user_id = auth.uid());
create policy ex_insert on public.training_exercises for insert to authenticated with check (user_id = auth.uid() and is_custom);
create policy ex_update on public.training_exercises for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy ex_delete on public.training_exercises for delete to authenticated using (user_id = auth.uid());

drop policy if exists tp_all on public.training_templates;
create policy tp_all on public.training_templates for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists ts_all on public.training_sessions;
create policy ts_all on public.training_sessions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Let the insights chat (whoop.run_readonly) see training data too: it runs as the function owner,
-- which already has access to public.
comment on table public.training_sessions is 'Manually logged workouts (Health OS workout tracker). plan = prescription snapshot; exercises = actual sets.';
comment on table public.training_templates is 'Editable workout templates (the plan). Editing affects future sessions only.';
comment on table public.training_exercises is 'Exercise catalogue: free-exercise-db (public domain) + curated entries + user customs.';
