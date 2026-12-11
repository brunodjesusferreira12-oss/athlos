create table public.sports_observations (
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null check (source in ('health_export_kit','hypertro')),
  kind text not null check (kind in ('workout','sleep','movement','resting_hr','hrv')),
  external_id text not null check (length(external_id) between 1 and 400),
  local_date date not null,
  timezone text not null,
  started_at timestamptz,
  ended_at timestamptz,
  observed_at timestamptz not null,
  revision integer not null check (revision > 0),
  data jsonb not null check (jsonb_typeof(data)='object'),
  receipt_id uuid not null references public.import_receipts(id) on delete cascade,
  primary key (user_id,source,kind,external_id),
  check (ended_at is null or (started_at is not null and ended_at >= started_at))
);
create index sports_observations_calendar_idx on public.sports_observations(user_id,local_date desc);
create index sports_observations_receipt_idx on public.sports_observations(receipt_id);
alter table public.sports_observations enable row level security;
revoke all on public.sports_observations from public,anon,authenticated;
grant select on public.sports_observations to authenticated;
grant select,insert,update,delete on public.sports_observations to service_role;
create policy own_read on public.sports_observations for select to authenticated
  using ((select auth.uid())=user_id and (select auth.jwt()->>'is_anonymous')='false');

create function public.save_sports_observations(athlete uuid, origin text, receipt uuid, observations jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  entry public.sports_observations%rowtype;
  saved public.sports_observations%rowtype;
begin
  for entry in select * from jsonb_populate_recordset(null::public.sports_observations,observations)
  loop
    select * into saved from public.sports_observations
    where user_id=athlete and source=origin and kind=entry.kind and external_id=entry.external_id;

    if found then
      if (origin='hypertro' and saved.revision=entry.revision)
        or (origin='health_export_kit' and saved.observed_at=entry.observed_at)
      then
        if (saved.data,saved.local_date,saved.timezone,saved.started_at,saved.ended_at)
           is distinct from (entry.data,entry.local_date,entry.timezone,entry.started_at,entry.ended_at)
        then raise exception 'Sports observation conflict' using errcode='23505';
        end if;
        continue;
      end if;
      if (origin='hypertro' and saved.revision>entry.revision)
        or (origin='health_export_kit' and saved.observed_at>entry.observed_at) then continue;
      end if;
    end if;

    insert into public.sports_observations
      (user_id,source,kind,external_id,local_date,timezone,started_at,ended_at,observed_at,revision,data,receipt_id)
    values (athlete,origin,entry.kind,entry.external_id,entry.local_date,entry.timezone,
      entry.started_at,entry.ended_at,entry.observed_at,entry.revision,entry.data,receipt)
    on conflict (user_id,source,kind,external_id) do update set
      local_date=excluded.local_date,timezone=excluded.timezone,started_at=excluded.started_at,
      ended_at=excluded.ended_at,observed_at=excluded.observed_at,revision=excluded.revision,
      data=excluded.data,receipt_id=excluded.receipt_id;
  end loop;
end
$$;

create function public.apply_sports_export(
  athlete uuid, export_id text, digest text, weights jsonb, energy jsonb, observations jsonb
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare receipt uuid;
begin
  -- The weight/energy function holds the per-athlete transaction lock.
  receipt := public.apply_health_export(athlete,export_id,digest,weights,energy);
  perform public.save_sports_observations(athlete,'health_export_kit',receipt,observations);
  return receipt;
end
$$;

create function public.apply_hypertro_export(athlete uuid, export_id text, digest text, observation jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  receipt uuid;
  prior_digest text;
  stable_id text := (observation->>'external_id') || ':' || (observation->>'revision');
begin
  perform pg_advisory_xact_lock(hashtextextended(athlete::text,4103));
  select id,payload_sha256 into receipt,prior_digest from public.import_receipts
  where user_id=athlete and source='hypertro' and external_id=stable_id;
  if found then
    if prior_digest=digest then return receipt; end if;
    raise exception 'Hypertro revision conflict' using errcode='23505';
  end if;
  insert into public.import_receipts (user_id,source,external_id,payload_sha256)
  values (athlete,'hypertro',stable_id,digest) returning id into receipt;
  perform public.save_sports_observations(athlete,'hypertro',receipt,jsonb_build_array(observation));
  return receipt;
end
$$;

revoke all on function public.save_sports_observations(uuid,text,uuid,jsonb) from public,anon,authenticated;
revoke all on function public.apply_sports_export(uuid,text,text,jsonb,jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.apply_hypertro_export(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.save_sports_observations(uuid,text,uuid,jsonb) to service_role;
grant execute on function public.apply_sports_export(uuid,text,text,jsonb,jsonb,jsonb) to service_role;
grant execute on function public.apply_hypertro_export(uuid,text,text,jsonb) to service_role;

create table public.recovery_entries (
  user_id uuid not null references auth.users(id) on delete cascade,
  local_date date not null,
  fatigue smallint check (fatigue between 1 and 5),
  exertion smallint check (exertion between 1 and 10),
  discomfort text check (length(discomfort) between 1 and 1000),
  primary key (user_id,local_date),
  check (fatigue is not null or exertion is not null or discomfort is not null)
);
alter table public.recovery_entries enable row level security;
revoke all on public.recovery_entries from public,anon,authenticated;
grant select,insert,update on public.recovery_entries to authenticated;
create policy own_recovery on public.recovery_entries for all to authenticated
  using ((select auth.uid())=user_id and (select auth.jwt()->>'is_anonymous')='false')
  with check ((select auth.uid())=user_id and (select auth.jwt()->>'is_anonymous')='false');
