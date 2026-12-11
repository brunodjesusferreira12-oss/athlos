# Aceite operacional ATHLOS

## Aceite do Apps Script e do iPhone

O proprietário confirmou diagnóstico HTTP 401 `unauthorized`, execução efetiva do Apps Script, relatório visível e reenvio HTTP 200 com `idempotent: true` e recibo `f8912697-8d3a-4283-be32-ed5f5c07427c`. O Drive confirmou a fixture em Recebidos e as filas Pendentes e Falhas vazias. O proprietário também confirmou instalação pela Tela de Início, login no app instalado e recebimento de Web Push com o app fechado e a tela bloqueada, com mensagem genérica. O [roteiro final](PREPARACAO-PRODUCAO.md) documenta as etapas restantes e a mudança de ícones.

## Ambiente e segurança verificados

- [Preview protegido](https://athlos-46di72g7h-brunodjesusferreira12-oss-projects.vercel.app/login), estado READY, deployment `dpl_98Qn24noNXUiujhHtVqtZ5v6vnY6`, código de aplicação `171612e`. O deploy automático mais recente antes desta rodada foi bloqueado pela configuração de colaboração da Vercel. O Preview foi publicado pelo conector na branch de desenvolvimento.
- `ATHLOS_SUPABASE_SERVER_KEY` consta como sensível no Preview. Os pares de owner e token dos quatro receptores foram conferidos ou provisionados para Preview de `feature/private-area`, com vínculo à conta de homologação já verificada. A allowlist foi ampliada somente com as duas fixtures versionadas desta rodada.
- A Vercel recusou o acesso anônimo ao Preview. O acesso temporário foi usado para testar diretamente os receptores e revogado após o teste. A autorização interna retornou HTTP 401 sem bearer. Os quatro endpoints também retornaram HTTP 422 para checksum incorreto e HTTP 403 para conteúdo fora da allowlist.
- O teste SQL remoto, com rollback, executou a mesma política RLS sob o papel autenticado. O UID de homologação leu as suas quatro fixtures. Outro UID não leu relatório, recibo, observação ou proposta dessa conta. A sessão com claim de anonimato não leu o relatório. Esse teste verifica o banco; a validação visual na interface continua como etapa separada.

## Recebimentos sintéticos verificados

Cada envio HTTP direto retornou 200. O reenvio dos mesmos bytes retornou o mesmo recibo. As quatro linhas e seus hashes foram conferidos no Supabase remoto.

| Receptor | Fixture | Recibo |
| --- | --- | --- |
| Relatórios | `athlos-fixture-daily`, revisão 1 | `f8912697-8d3a-4283-be32-ed5f5c07427c` |
| Apple Saúde | `athlos-health-synthetic-homologation` | `29c2ab3c-d2e8-4183-9036-800e43efd17b` |
| Hypertro | `athlos-synthetic-homologation`, revisão 1 | `71efe1e0-ee93-4894-bd40-a280eb554b73` |
| Proposta nutricional | `athlos-fixture-nutrition-2026-01`, revisão 1 | `3db5d173-8cc0-469c-a11f-1619e11fdc25` |

O banco contém as observações de saúde e Hypertro. A proposta nutricional foi persistida sem aprovação. A entrega do relatório foi feita pela rota HTTPS. Na rodada de prova direta, a fixture original ainda estava em Pendentes. A confirmação posterior verificou o mesmo SHA-256 em Recebidos. O navegador administrativo apresentou indisponibilidade, e os conectores disponíveis não executam Apps Script nem mostram suas autorizações. A etapa pelo Apps Script e a exibição visual foram confirmadas posteriormente pelo proprietário.

## Fechamento manual das quatro integrações

Em 11/12/2026, o proprietário confirmou a execução manual, sem erros, das quatro integrações no Apps Script após corrigir a propriedade `ATHLOS_NUTRITION_RECEIVED` na função `configureAthlosOtherIntegrationsPreview`. O ID correto consta no GitHub em `4397998` (desenvolvimento) e `982e5c2` (redesign).

Consulta somente leitura ao Supabase ATHLOS confirmou os quatro recibos da tabela acima, um por fixture, vinculados à conta de homologação. Os quatro SHA-256 registrados coincidem com os dos arquivos versionados em `integrations/fixtures`. Os recibos correspondem aos IDs já documentados para a prova direta. A execução manual posterior foi confirmada pelo proprietário.

No Drive, `athlos-nutrition-synthetic.json` está na pasta [Recebidos da nutrição](https://drive.google.com/drive/folders/12fQ34r4lWnXJdisxSAqG6p6vgJ4N5P8h) e Pendentes estava vazia na conferência. Os metadados confirmam a pasta pai e o SHA-256 `b7adefa92fc9816e52ceaa1936d5fc992e01c6959cf2fded1417b52693c6fe46`, igual ao do recibo nutricional.

## Roteiro usado no fechamento remoto pelo proprietário

1. No projeto Apps Script já autorizado, confirme que `ATHLOS_REPORTS_RECEIVER` aponta para `https://athlos-46di72g7h-brunodjesusferreira12-oss-projects.vercel.app/api/integrations/reports`. Preserve o token, o bypass e as pastas já configurados.
2. Execute `syncAthlosReports`. O receptor deve devolver `f8912697-8d3a-4283-be32-ed5f5c07427c` e arquivar a fixture original em Recebidos. O reenvio por `replayAthlosDailyFixture` deve devolver o mesmo ID. Se houver espera após falha anterior, limpe apenas a propriedade de retry dessa fixture conforme o [roteiro anterior](HOMOLOGACAO-CICLO-03.md#2-preview-apps-script-e-recibo-verificável).
3. No Preview, confirme o relatório diário na conta de homologação e a proposta em Nutrição, marcada como aguardando aprovação. Rode o [roteiro no iPhone](CONTINUIDADE-HOMOLOGACAO.md#roteiro-físico-no-iphone). Os valores administrativos de senha, rate limits e a entrega de recuperação por e-mail continuam dependentes de observação pelo proprietário.

## Integração futura com as automações do ChatGPT

- A automação produtora salva UTF-8 em `athlos-report-<report_id>-r<revision>.json`, na subpasta **Pendentes** da [fila privada](https://drive.google.com/drive/folders/1ZO7Wtv_0-1vos-r_9Pcwwc1BPBS-QmrS). O [schema de relatórios](../integrations/schemas/report-v1.schema.json) e os exemplos em [fixtures](../integrations/fixtures) definem o corpo. Use um ID estável por tipo e período, e incremente a revisão para publicar uma correção. Não altere bytes de uma revisão já entregue.
- O Apps Script usa o endpoint `/api/integrations/reports` com o bearer e o hash SHA-256 dos bytes. No Preview aplica-se também a lista de hashes sintéticos. O relatório só sai de Pendentes quando o receptor confirma o recibo e o hash. Falhas ficam na fila e são registradas em Falhas. Após a prova operacional, conecte as automações separadamente, começando por um relatório sintético. Esta rodada não alterou as três automações.
- Propostas seguem [nutrition-v1](../integrations/schemas/nutrition-v1.schema.json), com prefixo `athlos-nutrition-`, fila própria e `/api/integrations/nutrition`. Saúde e Hypertro seguem os receptores e o [procedimento de simulação](HOMOLOGACAO-CICLO-03.md#4-importação-histórica-em-etapas). Arquivos originais ficam onde estão.

## Backup, importação e liberação

O ensaio de backup usou Postgres 17 descartável. Executei as sete suítes SQL, fiz um backup lógico em formato customizado com dados sintéticos e restaurei em banco separado. A restauração conteve um relatório e um recibo, preservou RLS e passou nas suítes de isolamento e de recebimento. Esse ensaio cobre as migrations do ATHLOS com esquema mínimo de autenticação. O backup do projeto gerenciado, suas configurações de Auth e a restauração de produção precisam de autorização e armazenamento seguro próprios.

Antes de publicar, o proprietário deve vincular a conta definitiva e registrar o backup do ambiente gerenciado, mantendo as chaves somente no ambiente seguro. Na sequência, concluir as verificações de interface e iPhone ainda pendentes; aprovar a publicação; configurar os segredos próprios de produção; iniciar com um envio controlado e verificar os recibos. Faça a simulação da importação histórica em cópias locais e libere lotes por fonte apenas depois do aceite. Mantenha os gatilhos desligados em caso de regressão e preserve recibos e arquivos, conforme o [plano de rollback](HOMOLOGACAO-CICLO-03.md#5-liberação-backup-e-rollback).
