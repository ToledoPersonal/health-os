-- Nutrition diary, reusable meals, and optional user-entered targets.
-- Review/deploy migration; contains no personal data and changes no WHOOP/training policy.
-- Authenticated users read only their rows. The authenticated nutrition-save function
-- derives user_id from a verified JWT and writes with service_role on the server.
begin;

create table public.nutrition_entries (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  day date not null check (day between date '1900-01-01' and date '2200-12-31'),
  kind text not null check (kind in ('food', 'water')),
  status text not null check (status in ('logged', 'planned')),
  meal text check (meal in ('breakfast', 'lunch', 'dinner', 'snacks')),
  name text not null check (char_length(btrim(name)) between 1 and 200),
  portion text not null default '' check (char_length(portion) <= 120),
  calories numeric(10,2) check (calories between 0 and 100000),
  protein_g numeric(10,2) check (protein_g between 0 and 10000),
  carbs_g numeric(10,2) check (carbs_g between 0 and 10000),
  fat_g numeric(10,2) check (fat_g between 0 and 10000),
  water_oz numeric(10,2) check (water_oz > 0 and water_oz <= 2048),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint nutrition_entry_shape check (
    (kind = 'food' and meal is not null and water_oz is null)
    or (kind = 'water' and status = 'logged' and meal is null and water_oz is not null
        and calories is null and protein_g is null and carbs_g is null and fat_g is null)
  )
);
create index nutrition_entries_user_day_idx on public.nutrition_entries(user_id, day);
comment on table public.nutrition_entries is 'Manual food and water entries. Planned food never contributes to consumed totals. Null nutrition is unknown, not zero.';

create table public.nutrition_meals (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 200),
  portion text not null default '' check (char_length(portion) <= 120),
  calories numeric(10,2) check (calories between 0 and 100000),
  protein_g numeric(10,2) check (protein_g between 0 and 10000),
  carbs_g numeric(10,2) check (carbs_g between 0 and 10000),
  fat_g numeric(10,2) check (fat_g between 0 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
comment on table public.nutrition_meals is 'User-entered reusable meals. Logging or planning copies values into an independent diary entry.';

create table public.nutrition_targets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  calories numeric(10,2) check (calories > 0 and calories <= 100000),
  protein_g numeric(10,2) check (protein_g > 0 and protein_g <= 10000),
  carbs_g numeric(10,2) check (carbs_g > 0 and carbs_g <= 10000),
  fat_g numeric(10,2) check (fat_g > 0 and fat_g <= 10000),
  water_oz numeric(10,2) check (water_oz > 0 and water_oz <= 2048),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.nutrition_targets is 'Optional user-chosen daily targets; null means unset. No targets are inferred from exercise calories or seeded defaults.';

create function public.nutrition_touch_updated_at() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.nutrition_touch_updated_at() from public, anon, authenticated;
grant execute on function public.nutrition_touch_updated_at() to service_role;
create trigger nutrition_entries_touch before update on public.nutrition_entries
for each row execute function public.nutrition_touch_updated_at();
create trigger nutrition_meals_touch before update on public.nutrition_meals
for each row execute function public.nutrition_touch_updated_at();
create trigger nutrition_targets_touch before update on public.nutrition_targets
for each row execute function public.nutrition_touch_updated_at();

alter table public.nutrition_entries enable row level security;
alter table public.nutrition_meals enable row level security;
alter table public.nutrition_targets enable row level security;

revoke all on public.nutrition_entries, public.nutrition_meals, public.nutrition_targets from public, anon, authenticated;
grant select on public.nutrition_entries, public.nutrition_meals, public.nutrition_targets to authenticated;
grant select, insert, update, delete on public.nutrition_entries, public.nutrition_meals, public.nutrition_targets to service_role;

create policy nutrition_entries_owner_read on public.nutrition_entries
for select to authenticated using ((select auth.uid()) = user_id);
create policy nutrition_meals_owner_read on public.nutrition_meals
for select to authenticated using ((select auth.uid()) = user_id);
create policy nutrition_targets_owner_read on public.nutrition_targets
for select to authenticated using ((select auth.uid()) = user_id);

commit;
