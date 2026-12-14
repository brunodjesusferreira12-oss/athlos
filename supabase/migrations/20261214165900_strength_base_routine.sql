create table public.strength_base_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  base_id uuid not null,
  revision integer not null check (revision>0),
  source text not null check (source in ('manual','hypertro')),
  document jsonb not null,
  effective_on date not null,
  unique (user_id,id),
  unique (user_id,base_id,revision)
);

create table public.strength_routine_revisions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  base_id uuid,
  effective_on date not null
);
create index strength_routine_owner_latest on public.strength_routine_revisions(user_id,weekday,effective_on desc,id desc);

create table public.strength_adaptation_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  week_id uuid not null,
  session_index integer not null check (session_index>=0),
  session_date date not null,
  base_version_id uuid not null,
  request_number integer not null check (request_number>0),
  suggestion_id uuid,
  reason text not null check (length(reason) between 1 and 1000),
  requested_at timestamptz not null default now(),
  unique (user_id,week_id,session_index,request_number),
  foreign key (user_id,week_id) references public.sisrun_weeks(user_id,id),
  foreign key (user_id,base_version_id) references public.strength_base_versions(user_id,id)
);

alter table public.strength_base_versions enable row level security;
alter table public.strength_routine_revisions enable row level security;
alter table public.strength_adaptation_requests enable row level security;
revoke all on public.strength_base_versions,public.strength_routine_revisions,public.strength_adaptation_requests from public,anon,authenticated,service_role;
grant select on public.strength_base_versions,public.strength_routine_revisions,public.strength_adaptation_requests to authenticated;
grant select on public.strength_adaptation_requests to service_role;
grant select (user_id,timezone) on public.profiles to service_role;
create policy own_base_versions on public.strength_base_versions for select to authenticated using (
  user_id=(select auth.uid()) and (select auth.jwt()->>'is_anonymous')='false');
create policy own_routine_revisions on public.strength_routine_revisions for select to authenticated using (
  user_id=(select auth.uid()) and (select auth.jwt()->>'is_anonymous')='false');
create policy own_adaptation_requests on public.strength_adaptation_requests for select to authenticated using (
  user_id=(select auth.uid()) and (select auth.jwt()->>'is_anonymous')='false');

create function public.save_strength_bases(p_changes jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare
  athlete uuid:=auth.uid();
  v_day date;
  item jsonb;
  v_doc jsonb;
  v_base uuid;
  previous public.strength_base_versions;
  saved integer:=0;
begin
  if athlete is null or (auth.jwt()->>'is_anonymous') is distinct from 'false' then raise exception 'authentication_required'; end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) not between 1 and 40
    or octet_length(p_changes::text)>262144 then raise exception 'invalid_changes'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('strength-base:'||athlete::text,0));
  v_day:=(now() at time zone coalesce((select t.name from public.profiles p join pg_catalog.pg_timezone_names t on t.name=p.timezone where p.user_id=athlete),'America/Fortaleza'))::date;
  for item in select * from jsonb_array_elements(p_changes) loop
    v_doc:=item->'document';
    if jsonb_typeof(v_doc) is distinct from 'object' or length(trim(coalesce(v_doc->>'name',''))) not between 2 and 120
      or v_doc ?| array['session_id','status','source'] or jsonb_typeof(v_doc->'exercises') is distinct from 'array'
      or jsonb_array_length(v_doc->'exercises') not between 1 and 40 then raise exception 'invalid_prescription'; end if;
    v_base:=coalesce((item->>'base_id')::uuid,(item->>'hypertro_id')::uuid,gen_random_uuid());
    select * into previous from public.strength_base_versions v where v.user_id=athlete and v.base_id=v_base
      order by v.revision desc limit 1;
    if item ? 'hypertro_id' and previous.id is not null then
      if previous.source<>'hypertro' or previous.document<>v_doc then raise exception 'existing_base_requires_review'; end if;
      continue;
    end if;
    if item ? 'base_id' and (previous.id is null or previous.revision is distinct from (item->>'expected_revision')::integer)
      then raise exception 'base_revision_conflict'; end if;
    if previous.document=v_doc then continue; end if;
    insert into public.strength_base_versions(user_id,base_id,revision,source,document,effective_on)
      values(athlete,v_base,coalesce(previous.revision,0)+1,
        coalesce(previous.source,case when item ? 'hypertro_id' then 'hypertro' else 'manual' end),v_doc,v_day);
    saved:=saved+1;
  end loop;
  return saved;
end;
$$;
revoke all on function public.save_strength_bases(jsonb) from public,anon,service_role;
grant execute on function public.save_strength_bases(jsonb) to authenticated;

create function public.set_strength_routine(p_slots jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  athlete uuid:=auth.uid();
  v_day date;
  slot jsonb;
  dow integer;
  v_base uuid;
  previous uuid;
begin
  if athlete is null or (auth.jwt()->>'is_anonymous') is distinct from 'false' then raise exception 'authentication_required'; end if;
  if jsonb_typeof(p_slots) is distinct from 'array' or jsonb_array_length(p_slots)<>7
    or octet_length(p_slots::text)>4096
    or (select count(distinct (s->>'weekday')::integer) from jsonb_array_elements(p_slots) s)<>7
    then raise exception 'invalid_routine'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('strength-base:'||athlete::text,0));
  v_day:=(now() at time zone coalesce((select t.name from public.profiles p join pg_catalog.pg_timezone_names t on t.name=p.timezone where p.user_id=athlete),'America/Fortaleza'))::date;
  for slot in select * from jsonb_array_elements(p_slots) loop
    dow:=(slot->>'weekday')::integer;
    v_base:=(slot->>'base_id')::uuid;
    if dow not between 0 and 6 or (v_base is not null and not exists(
      select 1 from public.strength_base_versions v where v.user_id=athlete and v.base_id=v_base)) then raise exception 'invalid_routine_slot'; end if;
    select r.base_id into previous from public.strength_routine_revisions r
      where r.user_id=athlete and r.weekday=dow and r.effective_on<=v_day order by r.effective_on desc,r.id desc limit 1;
    if previous is distinct from v_base then
      insert into public.strength_routine_revisions(user_id,weekday,base_id,effective_on) values(athlete,dow,v_base,v_day);
    end if;
  end loop;
end;
$$;
revoke all on function public.set_strength_routine(jsonb) from public,anon,service_role;
grant execute on function public.set_strength_routine(jsonb) to authenticated;

create function public.request_strength_adaptation(p_week_id uuid,p_index integer,p_reason text,p_suggestion_id uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  athlete uuid:=auth.uid();
  v_day date;
  session jsonb;
  v_date date;
  v_base uuid;
  v_version uuid;
  v_request uuid;
  previous public.strength_adaptation_requests;
begin
  if athlete is null or (auth.jwt()->>'is_anonymous') is distinct from 'false' then raise exception 'authentication_required'; end if;
  v_day:=(now() at time zone coalesce((select t.name from public.profiles p join pg_catalog.pg_timezone_names t on t.name=p.timezone where p.user_id=athlete),'America/Fortaleza'))::date;
  if p_index is null or p_index<0 or length(trim(coalesce(p_reason,''))) not between 1 and 1000
    then raise exception 'invalid_adaptation_request'; end if;
  select week.sessions->p_index into session from public.sisrun_weeks week
    where week.id=p_week_id and week.user_id=athlete and not exists(
      select 1 from public.sisrun_weeks newer where newer.user_id=athlete and newer.starts_on=week.starts_on and newer.revision>week.revision);
  v_date:=(session->>'date')::date;
  if session->>'kind' is distinct from 'strength_placeholder' or v_date is null or v_date<v_day
    then raise exception 'strength_session_unavailable'; end if;
  if p_suggestion_id is not null and not exists(
    select 1 from public.weekly_planning_messages m where m.id=p_suggestion_id and m.user_id=athlete and m.week_id=p_week_id
      and m.kind='exception' and m.document->>'session_id'=('sisrun-'||p_index::text))
    then raise exception 'suggestion_unavailable'; end if;
  select r.base_id into v_base from public.strength_routine_revisions r where r.user_id=athlete
    and r.weekday=extract(dow from v_date) and r.effective_on<=v_day order by r.effective_on desc,r.id desc limit 1;
  select b.id into v_version from public.strength_base_versions b where b.user_id=athlete and b.base_id=v_base
    and b.effective_on<=v_day order by b.revision desc limit 1;
  if v_version is null then raise exception 'routine_base_required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('strength-adaptation:'||athlete::text||':'||p_week_id::text||':'||p_index::text,0));
  select * into previous from public.strength_adaptation_requests r where r.user_id=athlete and r.week_id=p_week_id
    and r.session_index=p_index order by r.request_number desc limit 1;
  if previous.base_version_id=v_version and not exists(
    select 1 from public.weekly_planning_messages m where m.user_id=athlete and m.week_id=p_week_id
      and m.kind='weekly_plan' and m.external_id=previous.id::text
  ) then return previous.id; end if;
  insert into public.strength_adaptation_requests(user_id,week_id,session_index,session_date,base_version_id,request_number,suggestion_id,reason)
    values(athlete,p_week_id,p_index,v_date,v_version,coalesce(previous.request_number,0)+1,p_suggestion_id,trim(p_reason)) returning id into v_request;
  return v_request;
end;
$$;
revoke all on function public.request_strength_adaptation(uuid,integer,text,uuid) from public,anon,service_role;
grant execute on function public.request_strength_adaptation(uuid,integer,text,uuid) to authenticated;
