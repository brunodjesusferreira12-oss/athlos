create table public.weekly_session_updates (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  week_id uuid not null,
  session_index integer not null check (session_index >= 0),
  state text not null check (state in ('planned','done','partial','postponed','cancelled','missed','awaiting_link','review')),
  workout_source text,
  workout_kind text generated always as ('workout') stored,
  workout_id text,
  recorded_at timestamptz not null default now(),
  foreign key (user_id,week_id) references public.sisrun_weeks(user_id,id),
  foreign key (user_id,workout_source,workout_kind,workout_id)
    references public.sports_observations(user_id,source,kind,external_id),
  check ((workout_source is null) = (workout_id is null))
);
create index weekly_session_updates_latest on public.weekly_session_updates(user_id,week_id,session_index,id desc);
alter table public.weekly_session_updates enable row level security;
revoke all on public.weekly_session_updates from public,anon,authenticated;
grant select,insert on public.weekly_session_updates to authenticated;
create policy own_tracking_read on public.weekly_session_updates for select to authenticated using (
  user_id=(select auth.uid()) and (select auth.jwt()->>'is_anonymous')='false');
create policy own_tracking_add on public.weekly_session_updates for insert to authenticated with check (
  user_id=(select auth.uid()) and (select auth.jwt()->>'is_anonymous')='false' and exists (
    select 1 from public.sisrun_weeks w where w.id=week_id and w.user_id=weekly_session_updates.user_id
      and (w.sessions->session_index->>'kind') in ('coach','strength_placeholder')
  )
);

create table public.weekly_planning_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  week_id uuid not null,
  kind text not null check (kind in ('weekly_plan','exception','distribution_receipt')),
  external_id text not null check (external_id ~ '^[\w-]{1,80}$'),
  revision integer not null check (revision > 0),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  document jsonb not null,
  received_at timestamptz not null default now(),
  unique(user_id,kind,external_id,revision),
  foreign key(user_id,week_id) references public.sisrun_weeks(user_id,id)
);
create index weekly_planning_messages_owner_latest on public.weekly_planning_messages(user_id,received_at desc);
alter table public.weekly_planning_messages enable row level security;
revoke all on public.weekly_planning_messages from public,anon,authenticated;
grant select on public.weekly_planning_messages to authenticated;
grant select,insert on public.weekly_planning_messages to service_role;
create policy own_planning_read on public.weekly_planning_messages for select to authenticated using (
  user_id=(select auth.uid()) and (select auth.jwt()->>'is_anonymous')='false');
grant select (user_id,id,starts_on,ends_on) on public.sisrun_weeks to service_role;
