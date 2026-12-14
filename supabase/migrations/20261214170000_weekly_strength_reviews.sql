create table public.weekly_strength_reviews (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id uuid not null references public.weekly_planning_messages(id) on delete cascade,
  session_id text not null check (session_id ~ '^[\w-]{1,80}$'),
  decision text not null check (decision in ('in_review','approved')),
  recorded_at timestamptz not null default now()
);

create index weekly_strength_reviews_latest on public.weekly_strength_reviews(user_id,plan_id,session_id,id desc);
alter table public.weekly_strength_reviews enable row level security;
revoke all on public.weekly_strength_reviews from public,anon,authenticated,service_role;
grant select on public.weekly_strength_reviews to authenticated;
grant insert (user_id,plan_id,session_id,decision) on public.weekly_strength_reviews to authenticated;
grant select on public.weekly_strength_reviews to service_role;
grant select (revision) on public.sisrun_weeks to service_role;

create function public.weekly_strength_session_is_current(p_plan_id uuid, p_session_id text)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists (
    select 1
    from public.weekly_planning_messages plan
    join public.sisrun_weeks week on week.id=plan.week_id and week.user_id=plan.user_id
    where plan.id=p_plan_id and plan.kind='weekly_plan'
      and exists(
        select 1 from public.strength_adaptation_requests r
        where r.user_id=plan.user_id and r.week_id=plan.week_id
          and plan.document @> jsonb_build_object('sessions',jsonb_build_array(
            jsonb_build_object('id',p_session_id,'adaptation_request_id',r.id,'date',r.session_date)))
          and not exists(
            select 1 from public.strength_adaptation_requests newer_request
            where newer_request.user_id=r.user_id and newer_request.week_id=r.week_id
              and newer_request.session_index=r.session_index and newer_request.request_number>r.request_number
          )
      )
      and not exists (
        select 1 from public.weekly_planning_messages newer
        where newer.user_id=plan.user_id and newer.kind='weekly_plan' and newer.week_id=plan.week_id
          and newer.external_id=plan.external_id and newer.revision>plan.revision
          and newer.document @> jsonb_build_object('sessions',jsonb_build_array(jsonb_build_object('id',p_session_id)))
      )
      and not exists (
        select 1 from public.sisrun_weeks newer_week
        where newer_week.user_id=week.user_id and newer_week.starts_on=week.starts_on and newer_week.revision>week.revision
      )
  );
$$;
revoke all on function public.weekly_strength_session_is_current(uuid,text) from public,anon;
grant execute on function public.weekly_strength_session_is_current(uuid,text) to authenticated,service_role;

create policy own_strength_reviews_read on public.weekly_strength_reviews for select to authenticated using (
  user_id=(select auth.uid()) and (select auth.jwt()->>'is_anonymous')='false');
create policy own_strength_reviews_add on public.weekly_strength_reviews for insert to authenticated with check (
  user_id=(select auth.uid()) and (select auth.jwt()->>'is_anonymous')='false'
  and public.weekly_strength_session_is_current(plan_id,session_id));

create function public.weekly_strength_session_is_approved(p_plan_id uuid, p_session_id text)
returns boolean language sql stable security invoker set search_path='' as $$
  select public.weekly_strength_session_is_current(p_plan_id,p_session_id)
    and coalesce((
      select r.decision='approved'
      from public.weekly_strength_reviews r
      join public.weekly_planning_messages plan on plan.id=r.plan_id and plan.user_id=r.user_id
      where r.plan_id=p_plan_id and r.session_id=p_session_id
      order by r.id desc limit 1
    ),false);
$$;
revoke all on function public.weekly_strength_session_is_approved(uuid,text) from public,anon;
grant execute on function public.weekly_strength_session_is_approved(uuid,text) to authenticated,service_role;
