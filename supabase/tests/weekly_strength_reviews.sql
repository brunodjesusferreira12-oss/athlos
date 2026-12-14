begin;
insert into auth.users(id) values ('6e4a79fb-c36f-4bc9-a62d-bee200726a01'),('6e4a79fb-c36f-4bc9-a62d-bee200726a02');
insert into public.sisrun_weeks(id,user_id,starts_on,ends_on,revision,semantic_sha256,sessions) values
  ('6e4a79fb-c36f-4bc9-a62d-bee200726a10','6e4a79fb-c36f-4bc9-a62d-bee200726a01',
    current_date,current_date+6,1,repeat('a',64),'[]');
insert into public.weekly_planning_messages(id,user_id,week_id,kind,external_id,revision,sha256,document) values
  ('6e4a79fb-c36f-4bc9-a62d-bee200726a11','6e4a79fb-c36f-4bc9-a62d-bee200726a01','6e4a79fb-c36f-4bc9-a62d-bee200726a10',
    'weekly_plan','synthetic-week',1,repeat('b',64),'{"sessions":[{"id":"seg"},{"id":"qua"},{"id":"sex"}]}');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"6e4a79fb-c36f-4bc9-a62d-bee200726a01","role":"authenticated","is_anonymous":false}',true);
do $$
declare plan uuid:='6e4a79fb-c36f-4bc9-a62d-bee200726a11';
begin
  assert public.weekly_strength_session_is_current(plan,'seg');
  assert not public.weekly_strength_session_is_approved(plan,'seg');
  insert into public.weekly_strength_reviews(user_id,plan_id,session_id,decision)
    values (auth.uid(),plan,'seg','approved'),(auth.uid(),plan,'qua','approved');
  assert public.weekly_strength_session_is_approved(plan,'seg');
  assert public.weekly_strength_session_is_approved(plan,'qua');
  assert not public.weekly_strength_session_is_approved(plan,'sex');
end $$;

reset role;
insert into public.weekly_planning_messages(id,user_id,week_id,kind,external_id,revision,sha256,document) values
  ('6e4a79fb-c36f-4bc9-a62d-bee200726a12','6e4a79fb-c36f-4bc9-a62d-bee200726a01','6e4a79fb-c36f-4bc9-a62d-bee200726a10',
    'weekly_plan','synthetic-week',2,repeat('c',64),'{"sessions":[{"id":"qua"}]}');

set local role authenticated;
do $$
declare
  original uuid:='6e4a79fb-c36f-4bc9-a62d-bee200726a11';
  revised uuid:='6e4a79fb-c36f-4bc9-a62d-bee200726a12';
begin
  assert public.weekly_strength_session_is_approved(original,'seg');
  assert not public.weekly_strength_session_is_approved(original,'qua');
  assert not public.weekly_strength_session_is_approved(revised,'qua');
  begin
    insert into public.weekly_strength_reviews(user_id,plan_id,session_id,decision) values(auth.uid(),original,'qua','approved');
    raise exception 'Superseded session accepted';
  exception when insufficient_privilege then null;
  end;
  insert into public.weekly_strength_reviews(user_id,plan_id,session_id,decision) values(auth.uid(),original,'seg','in_review');
  assert not public.weekly_strength_session_is_approved(original,'seg');
  insert into public.weekly_strength_reviews(user_id,plan_id,session_id,decision) values(auth.uid(),revised,'qua','approved');
  assert public.weekly_strength_session_is_approved(revised,'qua');
end $$;

select set_config('request.jwt.claims','{"sub":"6e4a79fb-c36f-4bc9-a62d-bee200726a02","role":"authenticated","is_anonymous":false}',true);
do $$
declare plan uuid:='6e4a79fb-c36f-4bc9-a62d-bee200726a12';
begin
  assert (select count(*) from public.weekly_strength_reviews)=0;
  assert not public.weekly_strength_session_is_approved(plan,'qua');
  begin
    insert into public.weekly_strength_reviews(user_id,plan_id,session_id,decision) values(auth.uid(),plan,'qua','approved');
    raise exception 'Cross-account decision accepted';
  exception when insufficient_privilege then null;
  end;
end $$;

set local role service_role;
do $$ begin
  assert public.weekly_strength_session_is_approved('6e4a79fb-c36f-4bc9-a62d-bee200726a12','qua');
  assert not public.weekly_strength_session_is_approved('6e4a79fb-c36f-4bc9-a62d-bee200726a11','seg');
end $$;
rollback;
