grant insert on public.nutrition_plans to authenticated;
create policy own_insert on public.nutrition_plans for insert to authenticated
  with check ((select auth.uid()) = user_id);

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_date date not null,
  kind text not null check (kind in ('activity','competition','assessment','goal','nutrition')),
  title text not null check (length(title) between 1 and 160),
  objective text check (length(objective) <= 2000),
  completed boolean not null default false,
  result text check (length(result) <= 2000),
  created_at timestamptz not null default now(),
  check (completed or result is null)
);

alter table public.calendar_events enable row level security;
revoke all on public.calendar_events from public,anon,authenticated;
grant select,insert on public.calendar_events to authenticated;
grant update (completed,result) on public.calendar_events to authenticated;
grant select,insert,update,delete on public.calendar_events to service_role;

create index calendar_events_athlete_date_idx on public.calendar_events(user_id,event_date,id);
create policy own_read on public.calendar_events for select to authenticated
  using ((select auth.uid()) = user_id and (select auth.jwt()->>'is_anonymous') = 'false');
create policy own_insert on public.calendar_events for insert to authenticated
  with check ((select auth.uid()) = user_id and (select auth.jwt()->>'is_anonymous') = 'false');
create policy own_update on public.calendar_events for update to authenticated
  using ((select auth.uid()) = user_id and (select auth.jwt()->>'is_anonymous') = 'false')
  with check ((select auth.uid()) = user_id and (select auth.jwt()->>'is_anonymous') = 'false');
