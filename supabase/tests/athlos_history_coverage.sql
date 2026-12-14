begin;
set local plpgsql.check_asserts=on;
insert into auth.users(id) values ('7fec1420-c894-4825-ae72-5fa5a66a2741'),('7fec1420-c894-4825-ae72-5fa5a66a2742');
insert into public.import_receipts(id,user_id,source,external_id,payload_sha256) values
  ('7fec1420-c894-4825-ae72-5fa5a66a2743','7fec1420-c894-4825-ae72-5fa5a66a2741','health_export_kit','synthetic-coverage-1',repeat('a',64)),
  ('7fec1420-c894-4825-ae72-5fa5a66a2744','7fec1420-c894-4825-ae72-5fa5a66a2742','health_export_kit','synthetic-coverage-2',repeat('b',64));
insert into public.sports_observations(user_id,source,kind,external_id,local_date,timezone,observed_at,revision,data,receipt_id) values
  ('7fec1420-c894-4825-ae72-5fa5a66a2741','health_export_kit','movement','fixture-1','2026-09-01','UTC',now(),1,'{"steps":0,"distanceKm":null}','7fec1420-c894-4825-ae72-5fa5a66a2743'),
  ('7fec1420-c894-4825-ae72-5fa5a66a2741','health_export_kit','movement','fixture-2','2026-09-05','UTC',now(),1,'{"steps":12}','7fec1420-c894-4825-ae72-5fa5a66a2743'),
  ('7fec1420-c894-4825-ae72-5fa5a66a2742','health_export_kit','movement','fixture-3','2026-09-02','UTC',now(),1,'{"distanceKm":2}','7fec1420-c894-4825-ae72-5fa5a66a2744');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"7fec1420-c894-4825-ae72-5fa5a66a2741","role":"authenticated","is_anonymous":false}',true);
do $$
declare result jsonb:=public.athlos_history_coverage();
begin
  assert result->'metrics' @> '[{"source":"health_export_kit","metric":"steps","first_day":"2026-09-01","last_day":"2026-09-05","days_observed":2}]';
  assert jsonb_array_length(result->'metrics')=1;
  assert result->'receipts' @> '[{"source":"health_export_kit","receipts":1}]';
end $$;
select set_config('request.jwt.claims','{"sub":"7fec1420-c894-4825-ae72-5fa5a66a2742","role":"authenticated","is_anonymous":false}',true);
do $$
declare result jsonb:=public.athlos_history_coverage();
begin
  assert result->'metrics' @> '[{"source":"health_export_kit","metric":"distance","first_day":"2026-09-02","last_day":"2026-09-02","days_observed":1}]';
  assert jsonb_array_length(result->'metrics')=1;
end $$;
rollback;
