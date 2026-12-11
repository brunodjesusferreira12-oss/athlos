begin;
insert into auth.users(id,aud,role) values
 ('fed00000-0000-4000-8000-000000000001','authenticated','authenticated'),
 ('fed00000-0000-4000-8000-000000000002','authenticated','authenticated');
set local role service_role;
do $$
declare
  athlete constant uuid := 'fed00000-0000-4000-8000-000000000001';
  other constant uuid := 'fed00000-0000-4000-8000-000000000002';
  document constant jsonb := '{"schema_version":1,"proposal_id":"monthly-fixture","month_start":"2026-01-01","starts_on":"2026-01-02","ends_on":"2026-01-30","revision":1,"hydration":"test"}';
  receipt uuid;
begin
  receipt := public.apply_nutrition_proposal(athlete,repeat('a',64),document);
  if receipt is null or receipt is distinct from public.apply_nutrition_proposal(athlete,repeat('a',64),document) then
    raise exception 'Expected stable nutrition receipt';
  end if;
  if exists(select from public.nutrition_approvals where user_id=athlete) then raise exception 'Premature approval'; end if;
  begin
    perform public.apply_nutrition_proposal(athlete,repeat('b',64),document);
    raise exception 'Expected conflict';
  exception when unique_violation then null;
  end;
  if public.claim_report_push(athlete,receipt) then raise exception 'Nutrition receipt approved for report push'; end if;
  insert into public.import_receipts(user_id,source,external_id,payload_sha256)
    values(athlete,'chatgpt_report','synthetic-push',repeat('c',64)) returning id into receipt;
  if public.claim_report_push(other,receipt) then raise exception 'Foreign receipt claimed'; end if;
  if not public.claim_report_push(athlete,receipt) then raise exception 'First claim missing'; end if;
  if public.claim_report_push(athlete,receipt) then raise exception 'Duplicate claimed'; end if;
end
$$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"fed00000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}';
do $$
begin
  if exists(select from public.nutrition_plans) then raise exception 'Foreign plan exposed'; end if;
  if has_function_privilege('authenticated','public.apply_nutrition_proposal(uuid,text,jsonb)','execute')
    or has_function_privilege('anon','public.claim_report_push(uuid,uuid)','execute')
  then raise exception 'An internal RPC can be used externally'; end if;
end
$$;
rollback;
