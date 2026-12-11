begin;
insert into auth.users (id,aud,role) values
  ('fed00000-0000-4000-8000-000000000001','authenticated','authenticated'),
  ('fed00000-0000-4000-8000-000000000002','authenticated','authenticated');
insert into public.weight_readings (id,user_id,measured_at,weight_kg,source) values
  ('fed00000-0000-4000-8000-000000000003','fed00000-0000-4000-8000-000000000001','2020-01-01T12:00:00Z',75,'health_export_kit'),
  ('fed00000-0000-4000-8000-000000000004','fed00000-0000-4000-8000-000000000002','2020-01-01T12:00:00Z',75,'health_export_kit'),
  ('fed00000-0000-4000-8000-000000000005','fed00000-0000-4000-8000-000000000001','2020-01-01T12:00:00Z',75,'manual');
set local role authenticated;
set local request.jwt.claims = '{"sub":"fed00000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}';
do $$
declare
  athlete constant uuid := 'fed00000-0000-4000-8000-000000000001';
  reading text;
begin
  insert into public.anthropometry (user_id,measured_at,weight_kg,other_measurements)
  values (athlete,'2020-01-01T12:00:00Z',75,'{"weight_reading_id":"fed00000-0000-4000-8000-000000000003"}');
  insert into public.anthropometry (user_id,measured_at,height_cm)
  values (athlete,'2020-01-02T12:00:00Z',180);
  foreach reading in array array[null,'fed00000-0000-4000-8000-000000000003',
    'fed00000-0000-4000-8000-000000000004','fed00000-0000-4000-8000-000000000005']
  loop
    begin
      insert into public.anthropometry (user_id,measured_at,weight_kg,other_measurements)
      values (athlete,'2020-01-03T12:00:00Z',
        case when reading = 'fed00000-0000-4000-8000-000000000003' then 76 else 75 end,
        jsonb_build_object('weight_reading_id',reading));
      raise exception 'invalid weight provenance accepted';
    exception when insufficient_privilege then null;
    end;
  end loop;
end
$$;
rollback;
