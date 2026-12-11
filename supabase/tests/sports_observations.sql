begin;
insert into auth.users(id,aud,role) values
 ('fed00000-0000-4000-8000-000000000001','authenticated','authenticated'),
 ('fed00000-0000-4000-8000-000000000002','authenticated','authenticated');
set local role service_role;
do $$
declare
  a constant uuid := 'fed00000-0000-4000-8000-000000000001';
  b constant uuid := 'fed00000-0000-4000-8000-000000000002';
  digest constant text := repeat('a',64);
  sample constant jsonb := '[{"kind":"movement","external_id":"fixture","local_date":"2026-01-01","timezone":"UTC","observed_at":"2026-01-02T00:00:00Z","revision":1,"data":{"steps":200}}]';
  workout constant jsonb := '{"kind":"workout","external_id":"strength-fixture","local_date":"2026-01-01","timezone":"UTC","observed_at":"2026-01-02T00:00:00Z","revision":1,"data":{"volumeKg":250}}';
  receipt uuid;
begin
  receipt := public.apply_sports_export(a,'synthetic-1',digest,'[]','[]',sample);
  if receipt is null or receipt is distinct from public.apply_sports_export(a,'synthetic-1',digest,'[]','[]',sample) then
    raise exception 'Duplicate export changed receipt';
  end if;
  begin
    perform public.apply_sports_export(a,'synthetic-2',digest,'[]','[]',jsonb_set(sample,'{0,data,steps}','300'));
    raise exception 'Expected conflict';
  exception when unique_violation then null;
  end;
  begin
    perform public.apply_sports_export(a,'synthetic-2',digest,'[]','[]',jsonb_set(jsonb_set(sample,'{0,external_id}','"invalid"'),'{0,revision}','0'));
    raise exception 'Expected persistence failure';
  exception when check_violation then null;
  end;
  if exists (select from public.import_receipts where user_id=a and external_id='synthetic-2') then
    raise exception 'Receipt survived failed persistence';
  end if;
  perform public.apply_sports_export(a,'synthetic-2',digest,'[]','[]',sample);
  perform public.apply_sports_export(b,'synthetic-1',digest,'[]','[]',sample);
  receipt := public.apply_hypertro_export(a,'drive-1',digest,workout);
  if receipt is distinct from public.apply_hypertro_export(a,'drive-2',digest,workout) then
    raise exception 'Hypertro duplicated a revision under a different Drive id';
  end if;
end
$$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"fed00000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}';
do $$
begin
  if (select count(*) from public.sports_observations) <> 2 then raise exception 'Owner isolation'; end if;
  if has_function_privilege('authenticated','public.apply_sports_export(uuid,text,text,jsonb,jsonb,jsonb)','EXECUTE') then
    raise exception 'Athlete allowed to run receiver RPC';
  end if;
  insert into public.recovery_entries(user_id,local_date,fatigue)
  values ('fed00000-0000-4000-8000-000000000001','2026-01-01',4);
  insert into public.push_subscriptions(user_id,endpoint,p256dh,auth)
  values ('fed00000-0000-4000-8000-000000000001','https://web.push.apple.com/fixture',repeat('a',87),repeat('b',22));
  begin
    insert into public.recovery_entries(user_id,local_date,fatigue)
    values ('fed00000-0000-4000-8000-000000000002','2026-01-01',3);
    raise exception 'Foreign diary write accepted';
  exception when insufficient_privilege then null;
  end;
end
$$;
set local request.jwt.claims = '{"sub":"fed00000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}';
do $$
begin
  if (select count(*) from public.sports_observations)<>1 or exists(select from public.recovery_entries)
    or exists(select from public.push_subscriptions) then raise exception 'Foreign row exposed'; end if;
end
$$;
set local request.jwt.claims = '{"sub":"fed00000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true}';
do $$
begin
  if exists(select from public.sports_observations) or exists(select from public.recovery_entries)
    or exists(select from public.push_subscriptions) then raise exception 'Anonymous session sees data'; end if;
end
$$;
rollback;
