create table public.sisrun_weeks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  starts_on date not null,
  ends_on date not null check (ends_on = starts_on + 6),
  revision integer not null check (revision > 0),
  semantic_sha256 text not null check (semantic_sha256 ~ '^[a-f0-9]{64}$'),
  sessions jsonb not null check (jsonb_typeof(sessions) = 'array'),
  imported_at timestamptz not null default now(),
  unique (user_id, starts_on, revision),
  unique (user_id, id)
);

create table public.sisrun_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  drive_id text not null check (drive_id ~ '^[a-zA-Z0-9_-]{10,120}$'),
  message_id text not null check (message_id ~ '^[a-zA-Z0-9_-]{5,120}$'),
  received_at timestamptz not null,
  imported_at timestamptz not null default now(),
  status text not null check (status in ('imported','duplicate_prescription','review')),
  reasons text[] not null default '{}',
  week_id uuid,
  extracted jsonb not null,
  unique (user_id, sha256),
  foreign key (user_id,week_id) references public.sisrun_weeks(user_id,id)
);
create index sisrun_documents_owner_imported on public.sisrun_documents(user_id,imported_at desc);

alter table public.sisrun_weeks enable row level security;
alter table public.sisrun_documents enable row level security;
revoke all on public.sisrun_weeks,public.sisrun_documents from public,anon,authenticated;
grant select on public.sisrun_weeks,public.sisrun_documents to authenticated;
create policy own_sisrun_weeks on public.sisrun_weeks for select to authenticated
  using (user_id=(select auth.uid()) and (select auth.jwt()->>'is_anonymous')='false');
create policy own_sisrun_documents on public.sisrun_documents for select to authenticated
  using (user_id=(select auth.uid()) and (select auth.jwt()->>'is_anonymous')='false');

create function public.apply_sisrun_document(
  athlete uuid, digest text, drive_file text, gmail_message text, email_received timestamptz,
  parsed jsonb, semantic_digest text, exceptions text[]
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  prior public.sisrun_documents;
  latest public.sisrun_weeks;
  result public.sisrun_documents;
  linked_week uuid;
  revision_number integer;
  outcome text:='review';
  starts date:=(parsed->>'starts_on')::date;
  ends date:=(parsed->>'ends_on')::date;
  local_day date;
  old_past jsonb;
  new_past jsonb;
begin
  -- Serialize each athlete's revisions and hash replays in one transaction.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('sisrun:'||athlete::text,0));
  select * into prior from public.sisrun_documents where user_id=athlete and sha256=digest;
  if found then
    return jsonb_build_object('receipt_id',prior.id,'sha256',digest,'status',prior.status,'idempotent',true);
  end if;

  if cardinality(exceptions)=0 then
    if starts is null or ends is null or ends<>starts+6 then
      raise exception 'invalid_week' using errcode='22023';
    end if;
    if exists(select 1 from public.sisrun_weeks w where w.user_id=athlete and w.starts_on<>starts and
              daterange(w.starts_on,w.ends_on,'[]') && daterange(starts,ends,'[]')) then
      exceptions:=array_append(exceptions,'overlapping_week');
    end if;
    select * into latest from public.sisrun_weeks where user_id=athlete and starts_on=starts order by revision desc limit 1;
    if latest.id is not null and latest.semantic_sha256=semantic_digest then
      outcome:='duplicate_prescription';
      linked_week:=latest.id;
    elsif cardinality(exceptions)=0 then
      select (now() at time zone coalesce(
        (select p.timezone from public.profiles p join pg_catalog.pg_timezone_names t on t.name=p.timezone where p.user_id=athlete),
        'America/Fortaleza'
      ))::date into local_day;
      if latest.id is not null then
        select coalesce(jsonb_agg(s), '[]'::jsonb) into old_past
          from jsonb_array_elements(latest.sessions) s where s->>'kind'<>'synced' and (s->>'date')::date<=local_day;
        select coalesce(jsonb_agg(s), '[]'::jsonb) into new_past
          from jsonb_array_elements(parsed->'sessions') s where s->>'kind'<>'synced' and (s->>'date')::date<=local_day;
        if old_past<>new_past then exceptions:=array_append(exceptions,'revision_touches_started_days'); end if;
      end if;
      if cardinality(exceptions)=0 then
        revision_number:=coalesce(latest.revision,0)+1;
        insert into public.sisrun_weeks(user_id,starts_on,ends_on,revision,semantic_sha256,sessions)
          values(athlete,starts,ends,revision_number,semantic_digest,parsed->'sessions') returning id into linked_week;
        outcome:='imported';
      end if;
    end if;
  end if;
  insert into public.sisrun_documents(user_id,sha256,drive_id,message_id,received_at,status,reasons,week_id,extracted)
    values(athlete,digest,drive_file,gmail_message,email_received,outcome,exceptions,linked_week,parsed)
    returning * into result;
  return jsonb_build_object('receipt_id',result.id,'sha256',digest,'status',result.status,'idempotent',false);
end
$$;
revoke all on function public.apply_sisrun_document(uuid,text,text,text,timestamptz,jsonb,text,text[]) from public,anon,authenticated;
grant execute on function public.apply_sisrun_document(uuid,text,text,text,timestamptz,jsonb,text,text[]) to service_role;
