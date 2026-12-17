-- Run as a database administrator. This transaction leaves no fixtures behind.
begin;

insert into auth.users (id, aud, role) values
  ('fed00000-0000-4000-8000-000000000011', 'authenticated', 'authenticated'),
  ('fed00000-0000-4000-8000-000000000012', 'authenticated', 'authenticated');

insert into public.shoes_inventory (id, user_id, slug, brand, model, status, role, baseline_km) values
  ('fed00000-0000-4000-8000-000000000101', 'fed00000-0000-4000-8000-000000000011', 'shoe-one', 'Test', 'Shoe One', 'active', 'daily_trainer', 100),
  ('fed00000-0000-4000-8000-000000000102', 'fed00000-0000-4000-8000-000000000012', 'shoe-two', 'Test', 'Shoe Two', 'active', 'daily_trainer', 200);

insert into public.shoe_assignments (user_id, shoe_id, local_date, distance_km) values
  ('fed00000-0000-4000-8000-000000000011', 'fed00000-0000-4000-8000-000000000101', date '2026-12-17', 5.5),
  ('fed00000-0000-4000-8000-000000000012', 'fed00000-0000-4000-8000-000000000102', date '2026-12-17', 8.0);

insert into public.body_composition_assessments (user_id, local_date, method, bf_pct_estimate) values
  ('fed00000-0000-4000-8000-000000000011', date '2026-12-17', 'us_navy', 14.2),
  ('fed00000-0000-4000-8000-000000000012', date '2026-12-17', 'us_navy', 19.5);

insert into public.nutrition_daily (user_id, local_date, log_level, calories_kcal) values
  ('fed00000-0000-4000-8000-000000000011', date '2026-12-17', 'estimated_text_photo', 2600),
  ('fed00000-0000-4000-8000-000000000012', date '2026-12-17', 'checklist', 1900);

set local role authenticated;
set local request.jwt.claims = '{"sub":"fed00000-0000-4000-8000-000000000011","role":"authenticated","is_anonymous":false}';

do $$
begin
  if (select array_agg(slug) from public.shoes_inventory) is distinct from array['shoe-one'] then
    raise exception 'owner select scope on shoes_inventory';
  end if;
  if (select array_agg(total_km) from public.v_shoes_mileage_summary) is distinct from array[105.50::numeric] then
    raise exception 'owner select scope on v_shoes_mileage_summary';
  end if;
  if (select array_agg(bf_pct_estimate) from public.body_composition_assessments) is distinct from array[14.20::numeric] then
    raise exception 'owner select scope on body_composition_assessments';
  end if;
  if (select array_agg(calories_kcal) from public.nutrition_daily) is distinct from array[2600.0::numeric] then
    raise exception 'owner select scope on nutrition_daily';
  end if;

  begin
    insert into public.shoe_assignments (user_id, shoe_id, local_date, distance_km)
    values ('fed00000-0000-4000-8000-000000000011', 'fed00000-0000-4000-8000-000000000102', date '2026-12-17', 3.0);
    raise exception 'cross-owner shoe reference permitted';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.body_composition_assessments (user_id, local_date, method, bf_pct_estimate)
    values ('fed00000-0000-4000-8000-000000000012', date '2026-12-16', 'us_navy', 18.0);
    raise exception 'foreign body_composition insert permitted';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.nutrition_daily (user_id, local_date, log_level, calories_kcal)
    values ('fed00000-0000-4000-8000-000000000012', date '2026-12-16', 'checklist', 2100);
    raise exception 'foreign nutrition_daily insert permitted';
  exception when insufficient_privilege then null;
  end;
end
$$;

set local request.jwt.claims = '{"sub":"fed00000-0000-4000-8000-000000000012","role":"authenticated","is_anonymous":false}';
do $$
begin
  if (select array_agg(slug) from public.shoes_inventory) is distinct from array['shoe-two'] then
    raise exception 'second owner select scope on shoes_inventory';
  end if;
end
$$;

set local request.jwt.claims = '{"sub":"fed00000-0000-4000-8000-000000000011","role":"authenticated","is_anonymous":true}';
do $$
declare target text;
declare accessible boolean;
begin
  foreach target in array array[
    'shoes_inventory', 'shoe_assignments', 'v_shoes_mileage_summary',
    'body_composition_assessments', 'nutrition_daily'
  ] loop
    execute format('select exists(select from public.%I)', target) into accessible;
    if accessible then raise exception 'anonymous session can read %', target; end if;
  end loop;
end
$$;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $$
declare target text;
begin
  foreach target in array array[
    'shoes_inventory', 'shoe_assignments', 'v_shoes_mileage_summary',
    'body_composition_assessments', 'nutrition_daily'
  ] loop
    if has_table_privilege('anon', format('public.%I', target), 'SELECT,INSERT,UPDATE,DELETE') then
      raise exception 'anon holds a data grant on %', target;
    end if;
  end loop;
end
$$;

rollback;
