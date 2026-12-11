# Inteligência esportiva

## Contexto e recebimento

`GET /area/weekly-context` exporta contexto v1 após autenticação do atleta e somente para a semana vigente. O contexto traz a prescrição, registros observados com campos selecionados, exercícios e cargas disponíveis, diário, metas e competições. Disponibilidade e plano de médio prazo são lacunas explícitas. O arquivo é de revisão privada e deve seguir para o ChatGPT somente com os campos necessários. Não use o identificador da conta, dados do Gmail nem segredos em mensagens do ChatGPT.

`POST /api/integrations/weekly-planning` recebe JSON UTF-8, bearer específico e SHA-256. O [schema v1](../integrations/schemas/weekly-planning-v1.schema.json) descreve o envelope. Campos comuns são `schema_version=1`, `kind`, `week_id` da revisão original, `id` estável e `revision` crescente. Mensagens de mesma identidade e mesmos bytes recebem o mesmo recibo. Bytes diferentes para a mesma revisão retornam conflito.

| Tipo | Campos |
| --- | --- |
| `weekly_plan` | `notes` e `sessions` com `id`, `date`, `objective`, `muscle_groups`, `exercises` em ordem. Cada exercício contém `name`, `sets`, `repetitions`, `rest_seconds`, `rir`, `load_guidance` e `notes`. |
| `exception` | `session_id`, `reason`, `evidence`, `proposal`, `impact`. É recomendação, sem mutação do planejamento ou do treino executado. |
| `distribution_receipt` | `session_id`, `athlos_receipt`, `hypertro_receipt` ou `null`. Declara o resultado informado pelo produtor. A autenticidade dos recibos do Hypertro ainda depende de reconciliação operacional. |

Relatórios e propostas nutricionais continuam nos contratos já homologados. Fichas ATHLOS são complementares ao treinador. Antes de gerar uma ficha executável, o produtor precisa verificar disponibilidade, objetivo, sessão intensa próxima, continuidade de exercícios e lacunas de segurança. Se faltarem dados essenciais, envie uma recomendação de revisão.

## Distribuição e monitoramento a homologar

A conta do proprietário deve demonstrar leitura da fila privada e publicação dos resultados antes da rotina automática. Apps Script captura e transporta arquivos. Nenhum fluxo desta etapa inicia uma conversa com o ChatGPT. A rotina diária às 9h, a semanal e a mensal continuam como estão. A primeira validação da nova rotina deve ocorrer com pelo menos um ciclo completo sintético e um reenvio.

A entrega ao Hypertro deve usar a integração de prescrições existente, com IDs de semana e sessão estáveis, catálogo de exercícios e recibo real. Se somente um destino confirmar, o produtor informa a distribuição parcial e repete apenas o destino pendente. A automação de distribuição, validação do recibo do Hypertro e reconciliação automática aguardam acesso e homologação do contrato operacional. Nenhum receptor ou sincronizador do Hypertro foi alterado.

## Fila privada complementar e monitoramento diário

O arquivo [weekly-queue.gs](../integrations/sisrun/weekly-queue.gs) integra o projeto independente do SisRUN. Execute `configureAthlosWeeklyQueue` para preparar a área de contexto revisado e as pastas Pendentes, Recebidos e Falhas. Configure `WEEKLY_RECEIVER`, `WEEKLY_TOKEN` e, quando exigido, `WEEKLY_VERCEL_BYPASS` nas propriedades seguras. Use a convenção `athlos-weekly-<id>-r<revisão>.json`. A fila conserva o arquivo e só o move para Recebidos após validar o recibo do ATHLOS e o SHA-256. Conflitos ficam em Falhas. Falhas transitórias aguardam nova tentativa.

Mantenha `WEEKLY_DELIVERY_ENABLED` desativada até comprovar, na conta Google, que o projeto com escopo `drive.file` consegue ler um arquivo criado pelo ChatGPT. Se a visibilidade não funcionar, valide o compartilhamento específico da fila e o mecanismo de escrita antes de considerar qualquer ampliação de permissões.

O contexto semanal inclui `daily_monitoring` com sessões de hoje, próximas sessões e estados anteriores. Identifica associações explícitas, pendências de importação, sessões marcadas para revisão e cobertura observada. O contrato conserva lacunas e não classifica uma sessão como realizada pela mera presença de uma amostra de treino. A rotina existente das 9h poderá consumir esse recorte depois da homologação da fila.

O receptor confere o recibo ATHLOS da distribuição com a ficha realmente persistida para o mesmo atleta, revisão da semana e sessão. O recibo Hypertro continua sendo uma declaração do produtor até a verificação com o sistema externo.

## Ficha compatível com a fila do Hypertro

O contrato de prescrições foi conferido em leitura no Hypertro, branch `feature/chatgpt-prescriptions`, commit `23aa1d0`. Minha Semana oferece o download privado `prescription-<uuid>-r<revisão>.json` para sessões com `estimated_duration_minutes` informada. O UUID permanece estável para o atleta, semana, plano e sessão. A revisão do plano é preservada. Séries, repetições e intervalos incompatíveis com o contrato retornam pendência. RIR e orientação de carga são preservados nas notas. A carga numérica permanece ausente como `null` quando o plano não traz valor verificável, e o catálogo é resolvido pela revisão do Hypertro.

O arquivo passou pelo parser original do Hypertro em ensaio local. A publicação na fila privada e a leitura do recibo real ainda aguardam confirmação do ambiente de prescrições e do Apps Script existente. Um recibo da fila Hypertro significa ficha recebida para revisão, conforme o contrato desse sistema.
