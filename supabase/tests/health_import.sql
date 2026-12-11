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
rollback;
