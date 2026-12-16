begin;
insert into auth.users (id,aud,role)
values ('fed00000-0000-4000-8000-000000000001','authenticated','authenticated');

do $$
declare
  owner constant uuid := 'fed00000-0000-4000-8000-000000000001';
  ones constant text := repeat('1',64);
  twos constant text := repeat('2',64);
  valid_weight constant jsonb := '[{"measured_at":"2020-01-01T12:00:00Z","weight_kg":75}]';
  valid_energy constant jsonb := '[{"local_date":"2020-01-01","timezone":"America/Fortaleza","active_kcal":400,"exported_at":"2020-01-02T12:00:00Z"}]';
  receipt uuid;
begin
  if has_function_privilege('anon','public.apply_health_export(uuid,text,text,jsonb,jsonb)','EXECUTE')
    or has_function_privilege('authenticated','public.apply_health_export(uuid,text,text,jsonb,jsonb)','EXECUTE') then
    raise exception 'unprivileged import permitted';
  end if;
  receipt := public.apply_health_export(owner,'test-1',ones,valid_weight,valid_energy);
  if receipt is null or receipt <> public.apply_health_export(owner,'test-1',ones,valid_weight,valid_energy) then
    raise exception 'idempotence failure';
  end if;
  perform public.apply_health_export(owner,'test-2',ones,valid_weight,valid_energy);
  if (select count(*) from public.weight_readings where user_id=owner) <> 1 then
    raise exception 'duplicate weight';
  end if;
  if not exists (select from public.daily_energy where user_id=owner and resting_kcal is null and coverage='unknown') then
    raise exception 'missing energy coerced or coverage assumed';
  end if;
  begin
    perform public.apply_health_export(owner,'test-1',twos,valid_weight,valid_energy);
    raise exception 'conflicting revision accepted';
  exception when unique_violation then null;
  end;
  begin
    perform public.apply_health_export(owner,'test-3',twos,
      '[{"measured_at":"2020-01-02T12:00:00Z","weight_kg":75},{"measured_at":"2020-01-01T12:00:00Z","weight_kg":76}]',
      '[]');
    raise exception 'conflicting reading accepted';
  exception when unique_violation then null;
  end;
  if (select count(*) from public.weight_readings where user_id=owner) <> 1 or
     (select count(*) from public.import_receipts where user_id=owner) <> 2 then
    raise exception 'failed import wrote rows or receipt';
  end if;
  perform public.apply_health_export(owner,'test-4',ones,'[]',
    '[{"local_date":"2020-01-01","timezone":"America/Fortaleza","active_kcal":1,"exported_at":"2020-01-01T18:00:00Z"}]');
  if not exists (select from public.daily_energy where user_id=owner and active_kcal=400) then
    raise exception 'older export overwrote recent energy';
  end if;
end
$$;

do $$
declare
  owner constant uuid := 'fed00000-0000-4000-8000-000000000001';
  workout constant jsonb := '[{"kind":"workout","external_id":"morning-run","local_date":"2020-01-03",
    "timezone":"America/Fortaleza","started_at":"2020-01-03T08:43:00Z","ended_at":"2020-01-03T09:15:03Z",
    "observed_at":"2020-01-03T11:00:14Z","revision":1,"data":{"type":"Running","distanceKm":6.158}}]';
  partial constant jsonb := '[{"local_date":"2020-01-03","timezone":"America/Fortaleza","active_kcal":300,
    "exported_at":"2020-01-03T11:00:14Z","coverage":"partial","coverage_start_at":"2020-01-01T03:00:00Z",
    "coverage_end_at":"2020-01-03T11:00:00Z"}]';
  receipt uuid;
begin
  insert into public.daily_energy (user_id,local_date,timezone,active_kcal,coverage,exported_at)
  values (owner,'2020-01-03','America/Fortaleza',500,'unknown','2020-01-03T11:00:14Z');
  receipt := public.apply_sports_export(owner,'current-day',repeat('3',64),'[]',partial,workout);
  if receipt <> public.apply_sports_export(owner,'current-day',repeat('3',64),'[]',partial,workout) or not exists (
    select from public.sports_observations where user_id=owner and kind='workout' and receipt_id=receipt
  ) then raise exception 'Aggregate overlap blocked a completed workout or broke replay'; end if;
  if not exists (select from public.daily_energy where user_id=owner and local_date='2020-01-03' and active_kcal=500)
    then raise exception 'Partial export overwrote the existing aggregate'; end if;
  if not public.health_daily_snapshot_is_preferred('2020-01-03','America/Fortaleza',
      '2020-01-03T18:00:00Z','partial','2020-01-03T03:00:00Z','2020-01-03T11:00:00Z',
      '2020-01-03T18:00:00Z','partial','2020-01-01T03:00:00Z','2020-01-03T17:00:00Z') or
    public.health_daily_snapshot_is_preferred('2020-01-03','America/Fortaleza',
      '2020-01-03T18:00:00Z','partial','2020-01-03T03:00:00Z','2020-01-03T17:00:00Z',
      '2020-01-03T19:00:00Z','partial','2020-01-03T10:00:00Z','2020-01-03T18:00:00Z')
    then raise exception 'Daily interval preference does not require a wider or equivalent range'; end if;
end
$$;
rollback;
