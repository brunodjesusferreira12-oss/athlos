create table public.push_subscriptions (
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null check (length(endpoint) <= 2048 and endpoint ~ '^https://(web[.]push[.]apple[.]com|fcm[.]googleapis[.]com|updates[.]push[.]services[.]mozilla[.]com)/'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  created_at timestamptz not null default now(),
  primary key (user_id,endpoint)
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public,anon,authenticated;
grant select,insert,update,delete on public.push_subscriptions to authenticated;
create policy own_subscription on public.push_subscriptions for all to authenticated
  using ((select auth.uid())=user_id and (select auth.jwt()->>'is_anonymous')='false')
  with check ((select auth.uid())=user_id and (select auth.jwt()->>'is_anonymous')='false');
