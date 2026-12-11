begin;
insert into auth.users (id,aud,role) values
  ('fed00000-0000-4000-8000-000000000001','authenticated','authenticated'),
  ('fed00000-0000-4000-8000-000000000002','authenticated','authenticated');
insert into public.nutrition_plans (id,user_id,month_start,revision,content) values
  ('fed00000-0000-4000-8000-000000000003','fed00000-0000-4000-8000-000000000002','2020-01-01',1,'{}');
insert into public.calendar_events (id,user_id,event_date,kind,title) values
  ('fed00000-0000-4000-8000-000000000004','fed00000-0000-4000-8000-000000000002','2020-01-01','activity','Teste');
set local role authenticated;
set local request.jwt.claims = '{"sub":"fed00000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}';

do $$
declare
  owner constant uuid := 'fed00000-0000-4000-8000-000000000001';
  own_plan uuid;
  own_event uuid;
begin
  insert into public.nutrition_plans (user_id,month_start,revision,content)
  values (owner,'2020-01-01',1,'{}') returning id into own_plan;
  if exists (select from public.nutrition_approvals where plan_id=own_plan) then
    raise exception 'draft automatically approved';
  end if;
  insert into public.nutrition_approvals (user_id,plan_id) values (owner,own_plan);
  begin
    insert into public.nutrition_approvals (user_id,plan_id)
    values (owner,'fed00000-0000-4000-8000-000000000003');
    raise exception 'foreign nutrition plan approved';
  exception when insufficient_privilege then null;
  end;

  insert into public.calendar_events (user_id,event_date,kind,title)
  values (owner,'2020-01-01','goal','Teste') returning id into own_event;
  update public.calendar_events set completed=true,result='fixture' where id=own_event;
  if not found then raise exception 'own event blocked'; end if;
  update public.calendar_events set completed=true where id='fed00000-0000-4000-8000-000000000004';
  if found then raise exception 'foreign event updated'; end if;
end
$$;
set local request.jwt.claims = '{"sub":"fed00000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true}';
do $$
begin
  if exists (select from public.calendar_events) or exists (select from public.nutrition_plans) then
    raise exception 'anonymous access to planning';
  end if;
end
$$;
rollback;
