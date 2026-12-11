alter table public.reports
  add column external_id text check (external_id ~ '^[a-zA-Z0-9_-]{1,80}$'),
  add column details jsonb not null default '{}' check (jsonb_typeof(details) = 'object'),
  add constraint reports_owner_external_revision_key unique (user_id,external_id,revision);

create function public.apply_chatgpt_report(athlete uuid, digest text, document jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  external text := document->>'report_id';
  report_revision integer := (document->>'revision')::integer;
  receipt_key text := external || ':' || report_revision;
  receipt uuid;
  prior_digest text;
begin
  perform pg_advisory_xact_lock(hashtextextended(athlete::text,4102));

  select id,payload_sha256 into receipt,prior_digest
    from public.import_receipts
    where user_id=athlete and source='chatgpt_report' and external_id=receipt_key;
  if found then
    if prior_digest=digest then return receipt; end if;
    raise exception 'Report revision conflict' using errcode='23505';
  end if;

  if exists (
    select from public.reports
    where user_id=athlete and external_id=external and
      (kind,period_start,period_end) is distinct from
      (document->>'kind',(document->>'period_start')::date,(document->>'period_end')::date)
  ) then
    raise exception 'Report identity conflict' using errcode='23505';
  end if;

  insert into public.reports (
    user_id,external_id,kind,period_start,period_end,revision,title,body,indicators,provenance,generated_at,details
  ) values (
    athlete,external,document->>'kind',(document->>'period_start')::date,(document->>'period_end')::date,
    report_revision,document->>'title',document->>'body',document->'indicators',document->'provenance',
    (document->>'generated_at')::timestamptz,
    jsonb_build_object('schema_version',document->'schema_version','recommendations',document->'recommendations','gaps',document->'gaps')
  );

  insert into public.import_receipts (user_id,source,external_id,payload_sha256)
  values (athlete,'chatgpt_report',receipt_key,digest)
  returning id into receipt;
  return receipt;
end
$$;

revoke all on function public.apply_chatgpt_report(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.apply_chatgpt_report(uuid,text,jsonb) to service_role;
