-- Ensaio de remoção. O ROLLBACK final é deliberado.
-- Antes de uma execução efetiva, pause os emissores, remova os hashes das fixtures
-- do Preview, valide o backup e obtenha autorização explícita para esta seleção.
begin;
set local lock_timeout = '5s';

do $$
declare
  owner_id uuid;
  affected integer;
begin
  select user_id into strict owner_id from public.import_receipts
  where id='f8912697-8d3a-4283-be32-ed5f5c07427c' and source='chatgpt_report'
    and external_id='athlos-fixture-daily:1'
    and payload_sha256='eb0cc4e68b7131fb6211fa25e868d6f0d5396a239f04f9a119dab3e282fb9f66'
  for update;

  perform id from public.import_receipts
  where user_id=owner_id and (id,source,external_id,payload_sha256) in (
    ('29c2ab3c-d2e8-4183-9036-800e43efd17b'::uuid,'health_export_kit','athlos-health-synthetic-homologation','4753a70110c7d5a91b5cdca5aac4befdc5a09f15a23c0d92a133d587020c6985'),
    ('71efe1e0-ee93-4894-bd40-a280eb554b73'::uuid,'hypertro','athlos-synthetic-homologation:1','9ec353386208824efde99507d9d7ba5170ac77e0c2a790ef60ec8ffc9148a074'),
    ('3db5d173-8cc0-469c-a11f-1619e11fdc25'::uuid,'chatgpt_nutrition','athlos-fixture-nutrition-2026-01:1','b7adefa92fc9816e52ceaa1936d5fc992e01c6959cf2fded1417b52693c6fe46')
  ) for update;
  get diagnostics affected = row_count;
  if affected<>3 then raise exception 'Recibos divergentes: limpeza abortada'; end if;

  if (select count(*) from public.sports_observations
      where user_id=owner_id and (receipt_id,kind,external_id) in (
        ('29c2ab3c-d2e8-4183-9036-800e43efd17b'::uuid,'movement','UTC/2026-01-14'),
        ('29c2ab3c-d2e8-4183-9036-800e43efd17b'::uuid,'workout','2026-01-14T08:00:00.000Z/Running'),
        ('71efe1e0-ee93-4894-bd40-a280eb554b73'::uuid,'workout','athlos-synthetic-homologation')
      ))<>3 or (select count(*) from public.sports_observations
      where receipt_id in ('29c2ab3c-d2e8-4183-9036-800e43efd17b','71efe1e0-ee93-4894-bd40-a280eb554b73'))<>3 then
    raise exception 'Observações divergentes: limpeza abortada';
  end if;

  delete from public.daily_energy where user_id=owner_id and local_date='2026-01-14' and timezone='UTC'
    and active_kcal=350 and resting_kcal is null and exported_at='2026-01-14T20:00:00Z';
  get diagnostics affected = row_count;
  if affected<>1 then raise exception 'Energia divergente: limpeza abortada'; end if;

  delete from public.reports where user_id=owner_id and id='e61f928d-21f0-4e2e-abe1-c2dd8da22e76'
    and external_id='athlos-fixture-daily' and revision=1;
  get diagnostics affected = row_count;
  if affected<>1 then raise exception 'Relatório divergente: limpeza abortada'; end if;

  delete from public.nutrition_plans where user_id=owner_id and id='d93e129b-cddc-467e-9884-560d7425bd4f'
    and content->>'proposal_id'='athlos-fixture-nutrition-2026-01' and revision=1;
  get diagnostics affected = row_count;
  if affected<>1 then raise exception 'Plano divergente: limpeza abortada'; end if;

  delete from public.import_receipts where user_id=owner_id and id in (
    'f8912697-8d3a-4283-be32-ed5f5c07427c','29c2ab3c-d2e8-4183-9036-800e43efd17b',
    '71efe1e0-ee93-4894-bd40-a280eb554b73','3db5d173-8cc0-469c-a11f-1619e11fdc25'
  );
  get diagnostics affected = row_count;
  if affected<>4 then raise exception 'Contagem final divergente: limpeza abortada'; end if;

  if not exists(select from auth.users where id=owner_id) then raise exception 'Conta do proprietário ausente'; end if;
  raise notice 'Seleção conferida: quatro recibos, um relatório, uma proposta, um registro de energia e três observações vinculadas. A conta foi preservada.';
end
$$;

rollback;
