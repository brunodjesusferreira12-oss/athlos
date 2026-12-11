-- Run as a database administrator. This transaction leaves no fixtures behind.
begin;
insert into auth.users (id, aud, role) values
  ('fed00000-0000-4000-8000-000000000001', 'authenticated', 'authenticated'),
  ('fed00000-0000-4000-8000-000000000002', 'authenticated', 'authenticated');
insert into public.profiles (user_id, height_cm) values
  ('fed00000-0000-4000-8000-000000000001', 180),
  ('fed00000-0000-4000-8000-000000000002', 170);
insert into public.reports (id,user_id,kind,period_start,period_end,revision,title,body,generated_at)
values ('fed00000-0000-4000-8000-000000000003','fed00000-0000-4000-8000-000000000002',
        'daily','2020-01-01','2020-01-01',1,'Teste de isolamento','Fixture sintética',now());
set local role authenticated;
set local request.jwt.claims = '{"sub":"fed00000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}';

do $$
begin
  if (select array_agg(height_cm) from public.profiles) is distinct from array[180::numeric] then
    raise exception 'owner select scope';
  end if;
  update public.profiles set height_cm=181 where user_id='fed00000-0000-4000-8000-000000000001';
  if not found then raise exception 'owner update blocked'; end if;
  update public.profiles set height_cm=181 where user_id='fed00000-0000-4000-8000-000000000002';
  if found then raise exception 'foreign update permitted'; end if;
  begin
    insert into public.anthropometry (user_id,measured_at) values ('fed00000-0000-4000-8000-000000000002',now());
    raise exception 'foreign insert permitted';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.report_reads (user_id,report_id)
    values ('fed00000-0000-4000-8000-000000000001','fed00000-0000-4000-8000-000000000003');
    raise exception 'foreign report read receipt permitted';
  exception when insufficient_privilege then null;
  end;
end
$$;

set local request.jwt.claims = '{"sub":"fed00000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}';
do $$
begin
  if (select array_agg(height_cm) from public.profiles) is distinct from array[170::numeric] then
    raise exception 'second owner select scope';
  end if;
end
$$;

set local request.jwt.claims = '{"sub":"fed00000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true}';
do $$
declare target text;
declare accessible boolean;
begin
  foreach target in array array[
    'profiles', 'weight_readings', 'anthropometry', 'daily_energy', 'reports',
    'report_reads', 'nutrition_plans', 'nutrition_approvals', 'import_receipts'
  ] loop
    execute format('select exists(select from public.%I)',target) into accessible;
    if accessible then raise exception 'anonymous session can read %', target; end if;
  end loop;
  update public.profiles set height_cm=182 where user_id='fed00000-0000-4000-8000-000000000001';
  if found then raise exception 'anonymous update permitted'; end if;
end
$$;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $$
declare target text;
begin
  foreach target in array array[
    'profiles', 'weight_readings', 'anthropometry', 'daily_energy', 'reports',
    'report_reads', 'nutrition_plans', 'nutrition_approvals', 'import_receipts'
  ] loop
    if has_table_privilege('anon',format('public.%I',target),'SELECT,INSERT,UPDATE,DELETE') then
      raise exception 'anon holds a data grant on %', target;
    end if;
  end loop;
end
$$;
rollback;
