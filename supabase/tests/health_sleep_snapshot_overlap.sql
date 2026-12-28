begin;
do $test$
declare
  owner uuid := gen_random_uuid();
  base jsonb := '{"kind":"sleep","external_id":"synthetic-sleep","local_date":"2020-01-02","timezone":"America/Fortaleza","started_at":"2020-01-02T01:00:00Z","ended_at":"2020-01-02T08:00:00Z","observed_at":"2020-01-02T12:00:00Z","revision":1,"data":{"asleepSec":24000,"durationSec":25200,"stages":[{"stage":"core"}]}}';
  full_session jsonb;
  other_obs jsonb := '{"kind":"resting_hr","external_id":"synthetic-rest","local_date":"2020-01-02","timezone":"America/Fortaleza","started_at":"2020-01-02T10:00:00Z","observed_at":"2020-01-02T12:00:00Z","revision":1,"data":{"value":55,"unit":"bpm"}}';
  r uuid;
begin
  insert into auth.users(id,aud,role) values(owner,'authenticated','authenticated');
  full_session := base || '{"ended_at":"2020-01-02T09:00:00Z","data":{"asleepSec":27000,"durationSec":28800,"stages":[{"stage":"core"},{"stage":"rem"}]}}';
  perform public.apply_sports_export(owner,'test-short',repeat('1',64),'[]','[]',jsonb_build_array(base));
  perform public.apply_sports_export(owner,'test-long',repeat('2',64),'[]','[]',jsonb_build_array(full_session));
  r := public.apply_sports_export(owner,'test-short-again',repeat('3',64),'[]','[]',jsonb_build_array(base,other_obs));
  if not exists(select 1 from public.sports_observations where user_id=owner and kind='sleep' and ended_at='2020-01-02T09:00:00Z' and data->>'asleepSec'='27000') then raise exception 'Longer sleep was not retained'; end if;
  if not exists(select 1 from public.sports_observations where user_id=owner and kind='resting_hr' and receipt_id=r) then raise exception 'Valid independent observation was lost'; end if;
  if r<>public.apply_sports_export(owner,'test-short-again',repeat('3',64),'[]','[]',jsonb_build_array(base,other_obs)) then raise exception 'Replay failed'; end if;
  if (select count(*) from public.sports_observations where user_id=owner and kind='sleep')<>1 then raise exception 'Duplicate sleep'; end if;
  begin
    perform public.apply_sports_export(owner,'test-conflict',repeat('4',64),'[]','[]',jsonb_build_array(jsonb_set(full_session,'{data,asleepSec}','26000')));
    raise exception 'Equal-interval conflicting sleep accepted';
  exception when unique_violation then null; end;
  begin
    perform public.apply_sports_export(owner,'test-other-conflict',repeat('5',64),'[]','[]',jsonb_build_array(jsonb_set(other_obs,'{data,value}','56')));
    raise exception 'Resting HR conflict accepted';
  exception when unique_violation then null; end;
  if (select count(*) from public.import_receipts where user_id=owner)<>3 then raise exception 'Incorrect receipt count'; end if;
  if has_function_privilege('anon','public.save_sports_observations(uuid,text,uuid,jsonb)','EXECUTE') or has_function_privilege('authenticated','public.save_sports_observations(uuid,text,uuid,jsonb)','EXECUTE') then raise exception 'Unprivileged import permitted'; end if;
end
$test$;
rollback;