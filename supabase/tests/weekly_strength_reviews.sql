begin;
insert into auth.users(id) values ('6e4a79fb-c36f-4bc9-a62d-bee200726a01'),('6e4a79fb-c36f-4bc9-a62d-bee200726a02');
insert into public.sisrun_weeks(id,user_id,starts_on,ends_on,revision,semantic_sha256,sessions) values
  ('6e4a79fb-c36f-4bc9-a62d-bee200726a10','6e4a79fb-c36f-4bc9-a62d-bee200726a01',current_date,current_date+6,1,repeat('a',64),
    jsonb_build_array(jsonb_build_object('kind','strength_placeholder','date',current_date+1),
      jsonb_build_object('kind','strength_placeholder','date',current_date+3)));
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"6e4a79fb-c36f-4bc9-a62d-bee200726a01","role":"authenticated","is_anonymous":false}',true);
do $$
declare
  source_id uuid:='6e4a79fb-c36f-4bc9-a62d-bee200726a20';
  doc jsonb:='{"name":"Ficha base sintética","exercises":[{"name":"Exercício sintético","sets":2,"rest_seconds":90}]}';
  slots jsonb;
  week uuid:='6e4a79fb-c36f-4bc9-a62d-bee200726a10';
  request_one uuid;
  request_two uuid;
begin
  assert public.save_strength_bases(jsonb_build_array(jsonb_build_object('hypertro_id',source_id,'document',doc)))=1;
  assert public.save_strength_bases(jsonb_build_array(jsonb_build_object('hypertro_id',source_id,'document',doc)))=0;
  begin
    perform public.save_strength_bases(jsonb_build_array(
      jsonb_build_object('document',doc),
      jsonb_build_object('document','{"name":"Sessão sintética","exercises":[{"name":"Item","sets":"2","rest_seconds":90}]}'::jsonb)
    ));
    raise exception 'Malformed exercise accepted';
  exception when raise_exception then
    if sqlerrm<>'invalid_prescription' then raise; end if;
  end;
  assert (select count(*) from public.strength_base_versions)=1;
  begin
    perform public.save_strength_bases(jsonb_build_array(jsonb_build_object('base_id',source_id,'expected_revision',1,
      'document',jsonb_set(doc,'{exercises,0}', '{"name":"Item","sets":2,"rest_seconds":90,"reps_min":12,"reps_max":8}'))));
    raise exception 'Reversed repetitions accepted';
  exception when raise_exception then
    if sqlerrm<>'invalid_prescription' then raise; end if;
  end;
  select jsonb_agg(jsonb_build_object('weekday',n,'base_id',source_id)) into slots from generate_series(0,6) n;
  begin
    perform public.set_strength_routine(jsonb_set(slots,'{1,weekday}','"1"'));
    raise exception 'Non-numeric weekday accepted';
  exception when raise_exception then
    if sqlerrm<>'invalid_routine' then raise; end if;
  end;
  perform public.set_strength_routine(slots);
  assert (select count(*) from public.strength_adaptation_requests)=0;
  request_one:=public.request_strength_adaptation(week,0,'Ajuste sintético solicitado');
  request_two:=public.request_strength_adaptation(week,1,'Outro ajuste sintético solicitado');
  assert request_one<>request_two;
  assert public.request_strength_adaptation(week,0,'Reenvio sintético')=request_one;
  perform set_config('athlos.test_request_one',request_one::text,true);
  perform set_config('athlos.test_request_two',request_two::text,true);
  assert public.save_strength_bases(jsonb_build_array(jsonb_build_object('base_id',source_id,'expected_revision',1,
    'document',jsonb_set(doc,'{name}','"Segunda versão sintética"'))))=1;
  assert (select count(*) from public.strength_base_versions where base_id=source_id and source='hypertro')=2;
  assert (select v.revision from public.strength_adaptation_requests r join public.strength_base_versions v on v.id=r.base_version_id where r.id=request_one)=1;
end $$;
reset role;

do $$
declare
  athlete uuid:='6e4a79fb-c36f-4bc9-a62d-bee200726a01';
  week uuid:='6e4a79fb-c36f-4bc9-a62d-bee200726a10';
  request_one uuid:=current_setting('athlos.test_request_one')::uuid;
  request_two uuid:=current_setting('athlos.test_request_two')::uuid;
  doc_one jsonb:=jsonb_build_object('sessions',jsonb_build_array(
    jsonb_build_object('id',request_one,'adaptation_request_id',request_one,'date',current_date+1)));
  doc_two jsonb:=jsonb_build_object('sessions',jsonb_build_array(
    jsonb_build_object('id',request_two,'adaptation_request_id',request_two,'date',current_date+3)));
begin
  insert into public.weekly_planning_messages(id,user_id,week_id,kind,external_id,revision,sha256,document) values
    ('6e4a79fb-c36f-4bc9-a62d-bee200726a11',athlete,week,'weekly_plan',request_one::text,1,repeat('b',64),doc_one),
    ('6e4a79fb-c36f-4bc9-a62d-bee200726a12',athlete,week,'weekly_plan',request_two::text,1,repeat('c',64),doc_two),
    ('6e4a79fb-c36f-4bc9-a62d-bee200726a14',athlete,week,'weekly_plan','old-proposal',1,repeat('d',64),'{"sessions":[{"id":"manual"}]}');
end $$;
set local role authenticated;
do $$
declare
  first_plan uuid:='6e4a79fb-c36f-4bc9-a62d-bee200726a11';
  second_plan uuid:='6e4a79fb-c36f-4bc9-a62d-bee200726a12';
  first_session text:=current_setting('athlos.test_request_one');
  second_session text:=current_setting('athlos.test_request_two');
begin
  assert not public.weekly_strength_session_is_current('6e4a79fb-c36f-4bc9-a62d-bee200726a14','manual');
  assert public.weekly_strength_session_is_current(first_plan,first_session);
  assert not public.weekly_strength_session_is_approved(first_plan,first_session);
  insert into public.weekly_strength_reviews(user_id,plan_id,session_id,decision) values(auth.uid(),first_plan,first_session,'approved');
  assert public.weekly_strength_session_is_approved(first_plan,first_session);
  assert not public.weekly_strength_session_is_approved(second_plan,second_session);
  insert into public.weekly_strength_reviews(user_id,plan_id,session_id,decision) values(auth.uid(),second_plan,second_session,'approved');
end $$;
reset role;
insert into public.weekly_planning_messages(id,user_id,week_id,kind,external_id,revision,sha256,document)
  select '6e4a79fb-c36f-4bc9-a62d-bee200726a13',user_id,week_id,kind,external_id,2,repeat('e',64),document
  from public.weekly_planning_messages where id='6e4a79fb-c36f-4bc9-a62d-bee200726a12';
set local role authenticated;
do $$
declare
  first_plan uuid:='6e4a79fb-c36f-4bc9-a62d-bee200726a11';
  second_plan uuid:='6e4a79fb-c36f-4bc9-a62d-bee200726a12';
  revised_plan uuid:='6e4a79fb-c36f-4bc9-a62d-bee200726a13';
  first_session text:=current_setting('athlos.test_request_one');
  second_session text:=current_setting('athlos.test_request_two');
begin
  assert public.weekly_strength_session_is_approved(first_plan,first_session);
  assert not public.weekly_strength_session_is_approved(second_plan,second_session);
  assert not public.weekly_strength_session_is_approved(revised_plan,second_session);
  insert into public.weekly_strength_reviews(user_id,plan_id,session_id,decision) values(auth.uid(),revised_plan,second_session,'approved');
  assert public.weekly_strength_session_is_approved(revised_plan,second_session);
  assert public.request_strength_adaptation('6e4a79fb-c36f-4bc9-a62d-bee200726a10',1,'Novo pedido sintético')::text<>second_session;
  assert not public.weekly_strength_session_is_approved(revised_plan,second_session);
  assert public.weekly_strength_session_is_approved(first_plan,first_session);
  insert into public.weekly_strength_reviews(user_id,plan_id,session_id,decision) values(auth.uid(),first_plan,first_session,'in_review');
  assert not public.weekly_strength_session_is_approved(first_plan,first_session);
end $$;
select set_config('request.jwt.claims','{"sub":"6e4a79fb-c36f-4bc9-a62d-bee200726a02","role":"authenticated","is_anonymous":false}',true);
do $$ begin
  assert (select count(*) from public.weekly_strength_reviews)=0;
  assert (select count(*) from public.strength_base_versions)=0;
  assert (select count(*) from public.strength_adaptation_requests)=0;
  begin
    insert into public.weekly_strength_reviews(user_id,plan_id,session_id,decision)
      values(auth.uid(),'6e4a79fb-c36f-4bc9-a62d-bee200726a13',current_setting('athlos.test_request_two'),'approved');
    raise exception 'Cross-account decision accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
