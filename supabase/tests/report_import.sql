begin;
insert into auth.users (id,aud,role)
values ('fed00000-0000-4000-8000-000000000001','authenticated','authenticated');

do $$
declare
  owner constant uuid := 'fed00000-0000-4000-8000-000000000001';
  ones constant text := repeat('1',64);
  twos constant text := repeat('2',64);
  report constant jsonb := '{"report_id":"report-test","revision":1,"kind":"daily","period_start":"2020-01-01","period_end":"2020-01-01","generated_at":"2020-01-02T12:00:00Z","title":"Fixture","body":"Fixture","indicators":{},"provenance":[],"recommendations":[],"gaps":[]}';
  publication constant jsonb := '{"version":1,"summary":"Resumo da análise","series":[{"title":"Frequência","unit":"bpm","style":"line","points":[{"date":"2020-01-01","value":60},{"date":"2020-01-02","value":null}]}]}';
  canonical constant text := E'## Treino\n\n| Bloco | Ritmo |\n| --- | --- |\n| Leve | 5:30 min/km |\n\n> Controle o esforço.\n';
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
  perform public.apply_chatgpt_report(owner,twos,report || jsonb_build_object('revision',2,'body',canonical,'presentation',publication));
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
  if not exists(select from public.reports where user_id=owner and revision=2 and body=canonical
    and details->'presentation'=publication) or not exists(select from public.reports where user_id=owner and revision=1
    and body='Fixture' and not(details?'presentation')) then
    raise exception 'canonical text or structured supplement lost';
  end if;
end
$$;
rollback;
