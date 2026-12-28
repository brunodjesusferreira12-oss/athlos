-- Handle simultaneous, nested Apple Health sleep snapshots without discarding valid observations.
CREATE OR REPLACE FUNCTION public.save_sports_observations(athlete uuid, origin text, receipt uuid, observations jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  entry public.sports_observations%rowtype;
  saved public.sports_observations%rowtype;
begin
  for entry in select * from jsonb_populate_recordset(null::public.sports_observations,observations)
  loop
    select * into saved from public.sports_observations
    where user_id=athlete and source=origin and kind=entry.kind and external_id=entry.external_id;

    if found and origin='health_export_kit' and entry.kind in ('movement','hrv')
      and entry.data ? 'coverage_start_at' and entry.data ? 'coverage_end_at' then
      if not public.health_daily_snapshot_is_preferred(entry.local_date,entry.timezone,
          saved.observed_at,coalesce(saved.data->>'coverage','unknown'),
          (saved.data->>'coverage_start_at')::timestamptz,(saved.data->>'coverage_end_at')::timestamptz,
          entry.observed_at,coalesce(entry.data->>'coverage','unknown'),
          (entry.data->>'coverage_start_at')::timestamptz,(entry.data->>'coverage_end_at')::timestamptz) then
        continue;
      end if;
    elsif found and origin='health_export_kit' and entry.kind='sleep'
      and saved.observed_at=entry.observed_at
      and saved.started_at=entry.started_at and saved.timezone=entry.timezone
      and saved.local_date=entry.local_date and saved.ended_at<>entry.ended_at then
      -- Two exports generated simultaneously may contain nested versions of the same sleep session.
      -- Retain the longer, at least equally complete observation; do not weaken other conflict checks.
      if saved.ended_at>entry.ended_at
        and (saved.data->>'durationSec')::numeric >= (entry.data->>'durationSec')::numeric
        and (saved.data->>'asleepSec')::numeric >= (entry.data->>'asleepSec')::numeric
        and jsonb_typeof(saved.data->'stages')='array' and jsonb_typeof(entry.data->'stages')='array'
        and jsonb_array_length(saved.data->'stages') >= jsonb_array_length(entry.data->'stages') then
        raise log 'ATHLOS Health sleep overlap: retained stored session';
        continue;
      elsif entry.ended_at>saved.ended_at
        and (entry.data->>'durationSec')::numeric >= (saved.data->>'durationSec')::numeric
        and (entry.data->>'asleepSec')::numeric >= (saved.data->>'asleepSec')::numeric
        and jsonb_typeof(saved.data->'stages')='array' and jsonb_typeof(entry.data->'stages')='array'
        and jsonb_array_length(entry.data->'stages') >= jsonb_array_length(saved.data->'stages') then
        raise log 'ATHLOS Health sleep overlap: preferred more complete session';
      else
        raise exception 'Sports observation conflict' using errcode='23505';
      end if;
    elsif found then
      if (origin='hypertro' and saved.revision=entry.revision)
        or (origin='health_export_kit' and saved.observed_at=entry.observed_at)
      then
        if (saved.data,saved.local_date,saved.timezone,saved.started_at,saved.ended_at)
           is distinct from (entry.data,entry.local_date,entry.timezone,entry.started_at,entry.ended_at)
        then raise exception 'Sports observation conflict' using errcode='23505';
        end if;
        continue;
      end if;
      if (origin='hypertro' and saved.revision>entry.revision)
        or (origin='health_export_kit' and saved.observed_at>entry.observed_at) then continue;
      end if;
    end if;

    insert into public.sports_observations
      (user_id,source,kind,external_id,local_date,timezone,started_at,ended_at,observed_at,revision,data,receipt_id)
    values (athlete,origin,entry.kind,entry.external_id,entry.local_date,entry.timezone,
      entry.started_at,entry.ended_at,entry.observed_at,entry.revision,entry.data,receipt)
    on conflict (user_id,source,kind,external_id) do update set
      local_date=excluded.local_date,timezone=excluded.timezone,started_at=excluded.started_at,
      ended_at=excluded.ended_at,observed_at=excluded.observed_at,revision=excluded.revision,
      data=excluded.data,receipt_id=excluded.receipt_id;
  end loop;
end
$function$
;
