create function public.apply_nutrition_proposal(athlete uuid, digest text, document jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  proposal_id text := document->>'proposal_id';
  proposed_revision integer := (document->>'revision')::integer;
  month date := (document->>'month_start')::date;
  receipt_key text := proposal_id || ':' || proposed_revision;
  prior_digest text;
  receipt uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(athlete::text,4104));
  select id,payload_sha256 into receipt,prior_digest from public.import_receipts
  where user_id=athlete and source='chatgpt_nutrition' and external_id=receipt_key;
  if found then
    if prior_digest=digest then return receipt; end if;
    raise exception 'Proposal revision conflict' using errcode='23505';
  end if;

  if exists (
    select from public.nutrition_plans where user_id=athlete and
    ((content->>'proposal_id'=proposal_id and month_start<>month)
      or (month_start=month and content->>'proposal_id' is not null and content->>'proposal_id'<>proposal_id))
  ) then raise exception 'Proposal identity conflict' using errcode='23505'; end if;

  insert into public.nutrition_plans(user_id,month_start,revision,content)
  values (athlete,month,proposed_revision,document - 'month_start' - 'revision');
  insert into public.import_receipts(user_id,source,external_id,payload_sha256)
  values(athlete,'chatgpt_nutrition',receipt_key,digest) returning id into receipt;
  return receipt;
end
$$;
revoke all on function public.apply_nutrition_proposal(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.apply_nutrition_proposal(uuid,text,jsonb) to service_role;

create table public.report_push_dispatches (
  receipt_id uuid primary key references public.import_receipts(id) on delete cascade,
  claimed_at timestamptz not null default now()
);
alter table public.report_push_dispatches enable row level security;
revoke all on public.report_push_dispatches from public,anon,authenticated;
grant select,insert on public.report_push_dispatches to service_role;
grant select,delete on public.push_subscriptions to service_role;

create function public.claim_report_push(athlete uuid, receipt uuid)
returns boolean language sql security invoker set search_path='' as $$
  with claimed as (
    insert into public.report_push_dispatches(receipt_id)
    select id from public.import_receipts where id=receipt and user_id=athlete and source='chatgpt_report'
    on conflict do nothing returning receipt_id
  ) select exists(select from claimed)
$$;
revoke all on function public.claim_report_push(uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_report_push(uuid,uuid) to service_role;

alter table public.sports_observations drop constraint sports_observations_kind_check;
alter table public.sports_observations add constraint sports_observations_kind_check
  check (kind in ('workout','sleep','movement','resting_hr','hrv','hrv_sample'));
