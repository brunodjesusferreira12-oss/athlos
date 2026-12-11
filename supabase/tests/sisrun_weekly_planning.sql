begin;
insert into auth.users(id) values ('95abfe3d-1d1b-485d-91c8-10d36270fb81'),('95abfe3d-1d1b-485d-91c8-10d36270fb82');

do $$
declare
  athlete uuid:='95abfe3d-1d1b-485d-91c8-10d36270fb81';
  start_day date:=current_date+14;
  doc jsonb;
  first_receipt jsonb;
  replay jsonb;
  sem jsonb;
  revised jsonb;
  needs_review jsonb;
begin
  doc:=jsonb_build_object('starts_on',start_day,'ends_on',start_day+6,'sessions',jsonb_build_array(
    jsonb_build_object('date',start_day,'kind','coach','title','Corrida sintética')));
  first_receipt:=public.apply_sisrun_document(athlete,repeat('a',64),'syntheticDriveOne','message01',now(),doc,repeat('b',64),'{}');
  replay:=public.apply_sisrun_document(athlete,repeat('a',64),'syntheticDriveOne','message01',now(),doc,repeat('b',64),'{}');
  sem:=public.apply_sisrun_document(athlete,repeat('c',64),'syntheticDriveTwo','message02',now(),doc,repeat('b',64),'{}');
  revised:=public.apply_sisrun_document(athlete,repeat('d',64),'syntheticDriveThree','message03',now(),doc,repeat('e',64),'{}');
  needs_review:=public.apply_sisrun_document(athlete,repeat('f',64),'syntheticDriveFour','message04',now(),'{}',repeat('0',64),'{athlete_mismatch}');
  assert first_receipt->>'status'='imported';
  assert replay->>'idempotent'='true' and replay->>'receipt_id'=first_receipt->>'receipt_id';
  assert sem->>'status'='duplicate_prescription';
  assert revised->>'status'='imported';
  assert needs_review->>'status'='review';
  assert (select count(*) from public.sisrun_weeks where user_id=athlete)=2;
  assert (select count(*) from public.sisrun_documents where user_id=athlete)=4;
end $$;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"95abfe3d-1d1b-485d-91c8-10d36270fb82","role":"authenticated","is_anonymous":false}',true);
do $$ begin
  assert (select count(*) from public.sisrun_weeks where user_id='95abfe3d-1d1b-485d-91c8-10d36270fb81')=0;
  assert (select count(*) from public.sisrun_documents where user_id='95abfe3d-1d1b-485d-91c8-10d36270fb81')=0;
end $$;

select set_config('request.jwt.claims','{"sub":"95abfe3d-1d1b-485d-91c8-10d36270fb81","role":"authenticated","is_anonymous":false}',true);
do $$ begin
  assert (select count(*) from public.sisrun_weeks where user_id='95abfe3d-1d1b-485d-91c8-10d36270fb81')=2;
  assert (select count(*) from public.sisrun_documents where user_id='95abfe3d-1d1b-485d-91c8-10d36270fb81')=4;
end $$;
rollback;
