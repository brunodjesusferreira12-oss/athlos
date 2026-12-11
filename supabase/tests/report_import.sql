begin;
insert into auth.users (id,aud,role)
values ('fed00000-0000-4000-8000-000000000001','authenticated','authenticated');

do $$
declare
  owner constant uuid := 'fed00000-0000-4000-8000-000000000001';
  ones constant text := repeat('1',64);
  twos constant text := repeat('2',64);
  report constant jsonb := '{"report_id":"report-test","revision":1,"kind":"daily","period_start":"2020-01-01","period_end":"2020-01-01","generated_at":"2020-01-02T12:00:00Z","title":"Fixture","body":"Fixture","indicators":{},"provenance":[],"recommendations":[],"gaps":[]}';
  receipt uuid;
begin
  if has_function_privilege('anon','public.apply_chatgpt_report(uuid,text,jsonb)','EXECUTE')
    or has_function_privilege('authenticated','public.apply_chatgpt_report(uuid,text,jsonb)','EXECUTE') then
    raise exception 'unprivileged import permitted';
  end if;
  receipt := public.apply_chatgpt_report(owner,ones,report);
  if receipt is null or receipt <> public.apply_chatgpt_report(owner,ones,report) then
    raise exception 'duplicate receipt';
  end if;
  perform public.apply_chatgpt_report(owner,twos,report || '{"revision":2}');
  begin
    perform public.apply_chatgpt_report(owner,twos,report);
    raise exception 'conflicting revision accepted';
  exception when unique_violation then null;
  end;
  begin
    perform public.apply_chatgpt_report(owner,twos,report || '{"revision":3,"kind":"weekly"}');
    raise exception 'report identity changed';
  exception when unique_violation then null;
  end;
  if (select count(*) from public.reports where user_id=owner) <> 2
    or (select count(*) from public.import_receipts where user_id=owner) <> 2 then
    raise exception 'incorrect persisted revisions or receipts';
  end if;
end
$$;
rollback;
