create table public.weekly_push_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  receipt_id uuid not null,
  source text not null check(source in ('sisrun','weekly_planning')),
  claimed_at timestamptz not null default now(),
  primary key(user_id,source,receipt_id)
);
alter table public.weekly_push_events enable row level security;
revoke all on public.weekly_push_events from public,anon,authenticated;
grant insert,select on public.weekly_push_events to service_role;
