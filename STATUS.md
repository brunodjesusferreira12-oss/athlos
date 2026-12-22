# ATHLOS — Status de desenvolvimento

## Geração automática de relatórios via Gemini e Vercel Cron em 17/12/2026

- **Baseline de tênis (2026-12-20), matriz de rodízio e profundidade comparativa (22/12/2026):** atualizados `public.shoes_inventory` e [`supabase/seeds/seed_shoes_2026_12_17.sql`](supabase/seeds/seed_shoes_2026_12_17.sql) (`km_as_of = 2026-12-20`, total `688,06 km` nos 4 pares ativos de corrida: GT 2.0 `56,51`, TG 1.0 `213,65`, C202 7 `281,60`, Adios Pro 4 `136,30`), refinados `physical_context` em [`src/domain/analysis-context.ts`](src/domain/analysis-context.ts), instruções comparativas/matriz por sessão/estabilidade ITB e compactação `daily` em [`src/domain/gemini-report-generator.ts`](src/domain/gemini-report-generator.ts) (corridas dos últimos 14 dias com `splits` nos últimos 4 dias + `exercise_trends` filtrado apenas aos exercícios das últimas 3 sessões de musculação, mantendo `weekly`, `monthly` e `buildDeterministicSeries` intactos), com testes atualizados em [`tests/gemini-report-generator.test.mjs`](tests/gemini-report-generator.test.mjs).
- **Web Push e observabilidade (21/12/2026):** ativada `ATHLOS_REPORT_PUSH_ENABLED=true` apenas em Production (Preview segue `false`), mantida a ordem `gemini-3.8-flash,gemini-3.5-flash-lite` e adicionado `console.error(...)` estruturado sem dados pessoais/segredos em [`app/api/internal/generate-report/route.ts`](app/api/internal/generate-report/route.ts) quando `anyFailed === true` (`report_id`, `kind`, `status`, `receiver_http`, resumo de `attempts` e `error_summary`).
- **Refino após `dryRun=true` (18/12/2026):** cabeçalhos limpos e acentuados nas três cadências (`daily`, `weekly`, `monthly`), formatação numérica brasileira, termo `"séries com carga registrada"`, destaque prioritário para a sessão concluída mais recente em `## Sessão anterior` e para o principal desvio/lacuna em `presentation_summary`, compactação de payload exclusivamente para `kind === 'daily'` (10 dias em `daily_recent_14d` e corridas, 4 semanas em `weekly_volume_90d`, sem `exercise_trends`/`habitual_bases`/`habitual_routine` nem `splits` com mais de 3 dias, preservando a série completa de 14 dias nos gráficos), e exclusão de sessões puras de mobilidade/alongamento (`known_volume_sets === 0`) de `has_lower_body`/`recent_lower_body_48h` em [`src/domain/analysis-context.ts`](src/domain/analysis-context.ts). Verificados 111 testes (`npm test`), `npm run typecheck` e `npm run build` após os ajustes.
- **Loader e publicação compartilhados:** extraído o carregamento consolidado para [`src/server/load-analysis-context.ts`](src/server/load-analysis-context.ts) (reutilizado tanto por [`app/api/integrations/analysis-context/route.ts`](app/api/integrations/analysis-context/route.ts) quanto pela geração de relatórios, mantendo a paginação de `sports_observations` e os ajustes ao schema real) e extraída a persistência transacional + Web Push para [`src/integrations/reports.ts`](src/integrations/reports.ts) (`publishReport`), reutilizada por [`app/api/integrations/reports/route.ts`](app/api/integrations/reports/route.ts) sem loopback HTTP.
- **Gerador Gemini (`report-v1`):** criado [`src/domain/gemini-report-generator.ts`](src/domain/gemini-report-generator.ts) usando `fetch` nativo (sem SDK adicional), `responseJsonSchema`, descarte de blocos `thought`, omissão de `temperature`/`topP`/`topK`, fallback entre modelos (`gemini-3.8-flash`, `gemini-3.5-flash-lite`), sanitização de chaves de indicadores (incluindo prefixo `m_` quando iniciam com dígito), limite de `gaps` (50 × 1000 chars), geração determinística de `presentation.series` e validação final pelo contrato [`parseChatGPTReport`](src/domain/report-import.mjs).
- **Rota agendável e Vercel Cron:** criada [`app/api/internal/generate-report/route.ts`](app/api/internal/generate-report/route.ts) (`GET`/`POST`, `maxDuration = 300`, autenticação via `CRON_SECRET` ou `ATHLOS_GENERATE_REPORT_TOKEN`, consulta de revisão corrigida por `external_id` e por `(kind, period_start, period_end)` em `public.reports`) e configurado [`vercel.json`](vercel.json) para `0 12 * * *` (09h00 `America/Fortaleza`) com `?kind=auto`. As flags de produção (`ATHLOS_GENERATE_REPORT_ENABLED`, `ATHLOS_GEMINI_WEEKLY_ENABLED`, `ATHLOS_GEMINI_MONTHLY_ENABLED`) permanecem `false` por padrão em [`.env.example`](.env.example).
- **Verificações locais na branch `feature/planejamento-semanal`:** `npm test` (109 testes aprovados, incluindo [`tests/gemini-report-generator.test.mjs`](tests/gemini-report-generator.test.mjs)), `npm run typecheck` e `npm run build` concluídos com sucesso (`/api/internal/generate-report`, `/api/integrations/analysis-context` e `/api/integrations/reports` presentes no build).

## Espelho analítico consolidado (`analysis-context-v1`) em 17/12/2026

- **Banco e isolamento (pendente de aplicação remota no Supabase):** versionadas as migrations aditivas [`20261217123000_shoes_rotation.sql`](supabase/migrations/20261217123000_shoes_rotation.sql), [`20261217123500_body_composition_and_nutrition_daily.sql`](supabase/migrations/20261217123500_body_composition_and_nutrition_daily.sql) e [`20261217124000_analysis_context_grants.sql`](supabase/migrations/20261217124000_analysis_context_grants.sql) (concedendo `SELECT` mínimo a `service_role` nas colunas consultadas de `sisrun_weeks.sessions`, `sisrun_documents`, `recovery_entries`, `strength_base_versions` e `strength_routine_revisions`), além do seed [`seed_shoes_2026_12_17.sql`](supabase/seeds/seed_shoes_2026_12_17.sql) e do teste SQL [`analysis_context_tables.sql`](supabase/tests/analysis_context_tables.sql). As políticas RLS das novas tabelas foram alinhadas ao padrão `(select auth.jwt()->>'is_anonymous') = 'false'`.
- **Domínio puro e rota HTTPS somente leitura:** criado [`src/domain/analysis-context.ts`](src/domain/analysis-context.ts) (`buildAnalysisContext`, fuso `America/Fortaleza`, esquema `analysis-context-v1`) e o endpoint [`app/api/integrations/analysis-context/route.ts`](app/api/integrations/analysis-context/route.ts) com flag dedicada (`ATHLOS_ANALYSIS_CONTEXT_ENABLED`), `ATHLOS_ANALYSIS_CONTEXT_OWNER_ID`, token Bearer comparado com `timingSafeEqual`, paginação de `sports_observations` (até 10.000 linhas com aviso explícito em caso de corte) e remoção de `user_id` na resposta JSON + cabeçalho `X-Athlos-Sha256`. Os parsers foram ajustados ao schema real do repositório (`external_id`, `exercises[].id`, `sets[].type`, sobreposição ≥ 70% entre Hypertro e Apple Saúde, estágios de sono em `stages`, conversão de `weight_readings.measured_at` filtrando apenas `health_export_kit`, `daily_energy.resting_kcal` e `steps` de `movement`).
- **Apps Script (`2026-12-17.1`):** adicionada `syncAthlosAnalysisContext()` e o gancho isolado ao final de `syncAthlosSportsHistory()` em [`integrations/drive-sync.gs`](integrations/drive-sync.gs), conferindo pasta privada, HTTP 200, SHA-256 e `schema_version` antes de atualizar um único arquivo `athlos-analysis-context.json`.
- **Verificações locais na branch `feature/planejamento-semanal`:** `npm ci`, `npm audit --audit-level=moderate` (0 vulnerabilidades), `npm test` (105 testes aprovados, incluindo [`tests/analysis-context.test.mjs`](tests/analysis-context.test.mjs) e os novos casos de [`tests/drive-sync.test.mjs`](tests/drive-sync.test.mjs)), `npm run typecheck` e `npm run build` concluídos sem erros. O motor permanece em `node: 22.x` no `package.json`.
- **Pendências operacionais e próximas etapas:** aplicar as 3 migrations e o seed no Supabase do ATHLOS (junto do teste SQL), configurar `ATHLOS_ANALYSIS_CONTEXT_*` e confirmar Node `22.x` no Vercel, atualizar o projeto `ATHLOS — Sincronização` no Apps Script com as 4 Script Properties + pasta privada no Drive, criar as 3 Ações Agendadas no Gemini e, após o primeiro espelho validado, implementar o card de check-in ≤ 60 s no PWA.

## Atualidade do Apple Saúde e dos relatórios de 15–16/12/2026

- A exportação de 15/12 com corte às 8h continha a corrida concluída das 5h43 às 6h15min03s. O parser de produção já reconhecia a sessão. A auditoria do SHA-256 mostrou que o arquivo estava sem recibo e que os agregados de energia de 15/12 divergiam para o mesmo horário de geração. A RPC original rejeitava toda a transação nesse caso. As janelas de exportação à meia-noite e às 8h são independentes e podem compartilhar o mesmo horário de geração.
- A migration `20261216122500_health_export_freshness.sql`, registrada no Supabase como `20261216122759`, preserva o agregado de maior cobertura, registra sobreposições de energia sem valores pessoais no log e permite persistir atividades válidas do arquivo. O importador registra o recorte de agregados diários e importa sessões concluídas no dia local. As duas exportações das 8h foram recuperadas com o SHA-256 original e recibos do titular. A consulta posterior encontrou uma única corrida de 6,158 km, o sono de 23.129 s com despertar em 15/12, FC de repouso de 15 e 16/12 e VFC parcial de 16/12. A sessão de sono com despertar em 16/12 não apareceu nas duas exportações consultadas.
- A versão consolidada `2026-12-16.1` do Apps Script reserva três dos cinco envios de Saúde para as exportações mais recentes e dois para o histórico. Mantém deduplicação, retentativa, alertas e tratamento independente de Hypertro e relatórios. A atualização depende do proprietário colar o código completo no projeto Saúde e Hypertro. [Código consolidado](integrations/drive-sync.gs).
- A consulta aos logs Postgres encontrou dez ocorrências de `Daily energy conflict` entre a tarde de 15/12 e a manhã de 16/12. O Apps Script passa a registrar o prefixo do SHA-256, quando conseguiu ler o arquivo rejeitado, junto da etapa, motivo e código HTTP. O domínio definitivo serve `43f493f` no deployment `dpl_HxDhuznigAFXVnF9k761TLs1Ehpe`. Os receptores Saúde e Relatórios responderam 401 sem credencial e o build de produção passou. Node.js 22, `npm ci`, 95 testes, auditoria sem vulnerabilidades, TypeScript, build e os testes SQL de Saúde, isolamento, relatórios e consulta restrita foram verificados.
- O acionador de 16/12 às 9h36 registrou cinco chamadas Apple Saúde e duas chamadas de relatórios, todas HTTP 200 no Supabase. Depois desse ciclo havia 69 recibos de Saúde, 41 de Hypertro e cinco de relatórios para o titular. A corrida de 15/12 continuava com uma ocorrência e o sono com despertar em 16/12 seguia ausente.
- A revisão 3 de 15/12 e a primeira revisão de 16/12 foram recebidas às 9h36 de 16/12 em Fortaleza, com as revisões 1 e 2 de 15/12 preservadas. O Supabase e a pasta privada Recebidos confirmaram SHA-256 idêntico para o JSON e o Supabase confirmou os hashes dos corpos canônicos de 12.783 e 8.720 bytes. A comparação em Chromium a 393 px conferiu títulos, parágrafos e células das tabelas contra o Markdown integral de cada recuperação, usando sessão de teste. A revisão 3 compara 5:39, 5:15 e 4:43 min/km estimados nas janelas de 12, 10 e 10 min com as faixas do SisRUN. A revisão de 16/12 marca a ausência do sono daquele despertar e preserva a última noite disponível. A consulta em produção com corte às 9h de 15/12 retornou uma corrida do próprio dia e suas sete parciais.
- A execução agendada de 16/12 relatou que a operação Supabase foi identificada e ficou sem chamada concluída. O fallback Drive, o JSON e a fila também ficaram sem execução verificada. O resultado disponível não contém um erro de autorização nem comprova indisponibilidade de conectores. A consulta diária passou a detalhar o dia anterior e o atual até o corte da análise. A tarefa diária recebeu instruções para executar a consulta na primeira ação, verificar frescor e tentar o Drive privado diante de lacuna ou falha. A próxima prova regular é em 17/12 às 9h de Fortaleza. A possibilidade de executar a diária no Codex depende de o ambiente agendado expor os conectores. O verificador Codex já conseguiu lê-los e a aprovação da diária segue separada das rotinas semanal e mensal. [Procedimento operacional](docs/INTELIGENCIA_ESPORTIVA.md#atualidade-do-relatório-das-9h).

## Restabelecimento da qualidade das análises

- O Apps Script arquivou a revisão 1 de 15/12 e o Supabase registrou a ingestão às 10h36 em America/Fortaleza. O SHA-256 do Drive permaneceu igual ao do arquivo validado. O corpo da recuperação parcial tem 1.975 bytes. Preservar a revisão como evidência de transporte.
- A análise de perdas encontrou redução na elaboração manual, janela limitada e ausência de estágio de sono e de histórico por exercício na consulta inicial, além do corpo recolhido na tela. A consulta revisada usa 28 dias para tendências e inclui ficha habitual, sessões planejadas, estágios de sono, fisiologia e detalhes do treino anterior. O Drive complementa campos ausentes, como despertares e eficiência informada pelo exportador.
- A referência original acessível foi o relatório semanal de 14/12. O conector confirmou as execuções de 05, 10 e 11/12, com acesso ao conteúdo apenas do último resultado de cada tarefa. [Auditoria e comparação](docs/INTELIGENCIA_ESPORTIVA.md#publicação-integral-e-critérios-de-qualidade).
- O corpo canônico em Markdown permanece integral no campo `body`, com suplemento opcional e versionado no contrato v1. O leitor privado mostra a análise completa, o sumário e as tabelas. O aceite da qualidade da diária depende do proprietário e precede a migração semanal e mensal. O verificador existente mantém os horários e fica restrito à leitura.
- Na leitura de produção de 15/12, a consulta ampliada encontrou 28 dias de contexto, 29 comparações por exercício e sete sessões SisRUN. A revisão 2 recuperada tem 11 seções, seis tabelas, 12 exercícios detalhados e três séries suplementares. A prova privada em Chromium a 393 px comparou o conteúdo canônico desta revisão com o leitor, incluindo os 11 títulos, as 37 linhas das tabelas e os parágrafos. As capturas de comparação usam uma mesma amostra sintética.
- A Vercel publicou o commit `d094881` no deployment `dpl_33yzhdVYn1sdSL871Eq19MaKCW5Y`. O domínio definitivo respondeu em login e manifesto, redirecionou a área privada sem expor o relatório e rejeitou o receptor sem credencial. O Supabase registrou `report_publication` como `20261215175345`; somente `service_role` mantém execução da RPC de importação. Passaram 93 testes Node, build, TypeScript, auditoria npm sem vulnerabilidades e o round-trip SQL com as duas revisões, corpo integral e idempotência. Chromium validou 320, 393 e 1440 px, navegação no sumário, tabelas, gráfico e bloqueio de HTML e links executáveis.
- A automação diária recebeu a consulta e as regras de publicação canônica. A leitura posterior da tarefa confirmou as instruções analíticas originais preservadas, o estado ativo e a próxima execução em 16/12 às 9h em America/Fortaleza. Semanal e mensal aguardam a execução diária efetiva e o aceite do proprietário.
- A revisão 2 de 15/12 foi enfileirada no Drive privado às 14h58 em America/Fortaleza, com os 18.333 bytes e o SHA-256 do JSON completo conferidos. O corpo canônico tem 11.074 bytes. O acionador entregou a revisão 2 às 15h36 e a revisão 1 foi preservada.
- O acabamento do sumário está em produção no commit `a1295cc` e deployment `dpl_7RYhW9V23HB1drsu7Q6iTyVLGfy2`, confirmado no domínio definitivo. O verificador de recibos verificará também a revisão 2, os dois hashes e a preservação da revisão 1 no próximo marco de 21/12 às 11h, com a agenda mantida.
- Na conferência operacional em modo somente leitura, Saúde teve 28 de 29 arquivos da pasta com recibo por SHA-256, com 57 recibos totais e um HTTP 409 observado. Hypertro teve 41 de 41 arquivos com recibo. SisRUN tem semanas de 13/07, 07/12 e 14/12 importadas na revisão 1 e um PDF de 07/12 deduplicado semanticamente. Os quatro PDFs originais privados têm SHA-256 coincidente e os quatro controles estão em Processados.

## Migração da análise diária para a fonte consolidada

- Em 15/12, a automação Análise diária dos treinos passou a consultar o Supabase ATHLOS em modo somente leitura antes de recorrer aos JSON brutos do Drive. A atualização preservou o texto analítico anterior, o estado ativo, a cadência, o fuso America/Fortaleza e o horário de 9h. A próxima execução regular da tarefa é 16/12 às 9h.
- A consulta foi executada em produção em sessão interativa com o escopo do atleta usado pela rotina. Ela retornou a semana SisRUN vigente, a execução de musculação de 14/12 e a cobertura dos indicadores. A verificação com um recibo de escopo ausente retornou listas vazias. A consulta está versionada com um marcador inerte no lugar da referência privada. [Consulta de contexto diário](integrations/queries/daily-report-context.sql).
- O relatório parcial de 15/12 foi recuperado em JSON v1 com identidade `athlos-daily-2026-12-15`, revisão 1. Antes do envio, a consulta a Pendentes, Recebidos e ao Supabase retornou zero duplicidades. O Drive confirmou a entrada em Pendentes às 9h56min41s, arquivo privado com 4.700 bytes e SHA-256 igual ao da versão validada pelo parser. Esta revisão foi recebida e arquivada conforme a conferência acima.
- A conferência existente de 11h comprovou a leitura efetiva do Supabase e do Drive, o recibo do backfill e o arquivamento. Essa verificação é separada da execução agendada da própria tarefa diária. A migração das fontes semanal e mensal aguarda a prova completa da tarefa diária e a avaliação de qualidade pelo proprietário. [Operação dos relatórios](docs/INTELIGENCIA_ESPORTIVA.md#ativação-da-consulta-diária-e-recuperação-de-1512).

## Entrega recorrente de relatórios em 15/12/2026

- A tarefa diária de 9h concluiu às 9h05, em America/Fortaleza. O registro da própria execução indicou que a leitura das fontes e a consulta às filas ficaram sem conclusão. O JSON ficou sem produção e enfileiramento. O último recibo ChatGPT permaneceu em 14/12 às 14h36. Houve cinco recebimentos Apple Saúde às 9h36 de 15/12.
- O Supabase ATHLOS respondeu em modo somente leitura. Já existia um recibo Apple Saúde às 8h36, anterior à tarefa. A cobertura da consulta mostrou um treino registrado em 14/12, a semana SisRUN vigente e lacunas de sono com despertar em 15/12, HRV e frequência de repouso atuais. A leitura consolidada pode substituir o reprocessamento diário dos JSON, condicionada à verificação do conector na execução agendada.
- A conferência de recibos existente continua sendo o ponto de verificação em segundo plano. As três tarefas de análise e seu contrato JSON seguem na configuração vigente. [Diagnóstico e solução](docs/INTELIGENCIA_ESPORTIVA.md#diagnóstico-da-primeira-entrega-diária-agendada).

## Refinamento integrado da interface

- Minha Semana prioriza navegação, treino do dia e agenda. A Central de Fichas Base tem tela própria, mantendo edição, importação, versões e rotina. O comparativo em Chromium a 393 px deslocou o início da agenda semanal de 882 px para 572 px com a mesma semana sintética, uma redução de 310 px.
- Agenda mensal, semanal e em lista usa as referências de Minha Semana, as execuções Apple Saúde e Hypertro e os compromissos manuais. A leitura mensal é privada, paginada e sob RLS. A conferência somente de leitura em produção da semana real de 14/12 encontrou três prescrições de corrida, três sessões de força vinculadas à rotina e um descanso. A execução observada daquela semana continuava sem associação explícita.
- A solicitação de adaptação fica na sessão, com motivos rápidos, comparação e aprovação individual. O recebimento na fila do Hypertro aparece separadamente da execução. O contexto privado pode ser revisado e encaminhado ao ChatGPT. A elaboração imediata de adaptações continua assistida. Nenhuma tarefa ChatGPT ou acionador foi alterado.
- Início e Recuperação expõem datas de observação e o diário separa registros subjetivos de medidas. O Desempenho exibe ritmo em min/km, busca de exercício e última execução. A Evolução exibe cobertura antes de comparar períodos. Relatórios, Nutrição e Sincronização destacam o que se aplica ao dia ou requer atenção. [Interface](docs/INTERFACE.md) · [Circuito assistido](docs/INTELIGENCIA_ESPORTIVA.md#circuito-assistido-de-adaptação).

- Publicado em produção no commit `31c24be` e deployment `dpl_8vAvaWwX3MdwbV7bNsdNcdU9xYqW`. A reversão do aplicativo pode retornar a `dpl_As5GK4vZFafSVpLSPzkfpuzCEGwF`. O login e o manifesto responderam 200 no domínio definitivo. Agenda, sincronização e exportação do contexto retornaram 307 sem sessão. O HTML anônimo de `/area` enviou o redirecionamento do Next.js no fluxo de renderização, sem conteúdo da área privada. O receptor de adaptações retornou 401 sem credencial.
- Passaram 92 testes Node, build, TypeScript, auditoria npm e os testes SQL de planejamento, revisão e cobertura. Chromium com duas contas sintéticas validou as jornadas de planejamento, solicitação e aprovação, registro voluntário, falha temporária da Agenda e isolamento, além de login e manifesto. As telas principais foram verificadas a 320, 375, 390, 393, 430 e 1440 px. As capturas comparativas usam somente dados sintéticos. O teste físico do PWA pertence à homologação anterior.

## Consolidação operacional e histórico

- Às 20h36 de 14/12 (America/Fortaleza), o Supabase tinha 22 recibos de Apple Saúde e 20 de Hypertro. O acionador entregou cinco arquivos por fonte às 19h36 e novamente às 20h36. As 20 chamadas dessas duas janelas retornaram HTTP 200. O cruzamento dos SHA-256 do inventário atual com os recibos confirmou 20 de 27 exportações Apple Saúde e 20 de 41 Hypertro. Faltavam sete e 21, respectivamente.
- A RPC que abastece a Central de Sincronização retornou as contagens atualizadas em produção, sob o papel autenticado e em transação somente leitura. Saúde tinha 18 dias com passos e energia desde 27/11, sono até 12/12 e HRV e FC de repouso até 13/12. O Hypertro passou a cobrir 19 datas de treino, de 08/06 a 14/12. Naquela verificação, o domínio definitivo servia o deployment `dpl_As5GK4vZFafSVpLSPzkfpuzCEGwF`.
- A conferência de integridade retornou zero observações com recibo de origem ou titular inconsistentes e zero documentos SisRUN importados com vínculo de semana inconsistente. Os 22 recibos de Saúde representam 22 identificadores de exportação e 21 hashes distintos. Os 20 recibos Hypertro têm chaves lógicas e hashes distintos.
- O proprietário atualizou `capture.gs` e configurou `SISRUN_HISTORY_START_AT`, preservando o acionador horário. A conclusão da busca anterior ao corte será confirmada pela execução automática e pelos recibos remotos. O SHA-256 e o arquivamento em Processados da semana real de 14 a 20/12 foram conferidos diretamente no Drive.
- O acionador horário de Saúde e Hypertro está processando dados reais com `ATHLOS_SPORTS_HISTORY_ENABLED=true`. Em 14/12/2026 foram confirmados dois lotes com 10 novos recibos de Apple Saúde e nove de Hypertro. No primeiro, cinco chamadas Hypertro retornaram HTTP 200 e quatro criaram recibos. A RPC reutiliza recibo somente quando sessão, revisão e SHA-256 coincidem. Isso confirma a deduplicação sem reenvio. Até a conferência, 27 exportações de Saúde e 41 de Hypertro foram identificadas no Drive. Os recibos são contagens de entregas únicas e não medem a fila restante.
- Até 18h36 (America/Fortaleza), Saúde tinha dias de movimento de 27/11 a 14/12 e registros de sono até 12/12. O primeiro treino Hypertro carregado era de 19/10 e o último de 14/12. A disponibilidade de exportações anteriores continua sujeita às pastas de origem e aos ciclos restantes do acionador. Os arquivos originais são conservados, inclusive em reenvios.
- As três tarefas migradas estão ativas às 9h em America/Fortaleza. As primeiras execuções previstas após a migração são a diária em 15/12, a semanal em 21/12 e a mensal em 01/01/2027. O relatório real de 14/12 já foi arquivado e antecede essas primeiras execuções agendadas.
- `ATHLOS_HYPERTRO_ADAPTATIONS_ENABLED=true` foi confirmado pelo proprietário. O acionador terminou sem erro com o processamento habilitado e o banco continuou sem solicitação de adaptação. As cinco fichas base e os três vínculos habituais seguem como referência. Nenhuma ficha foi produzida para testar o fluxo em produção.
- Desempenho, Recuperação e Evolução têm períodos de 7, 28, 90, 180 e 365 dias, histórico completo e período personalizado. A Central de Sincronização informa os recibos por origem e a primeira e última observação por indicador. Datas de observação, horários de origem quando disponíveis e recebimento aparecem separados. [Agregação dos indicadores](docs/ARQUITETURA.md#indicadores-históricos-e-cobertura).
- O cursor histórico SisRUN usa o mesmo controle de origem e hash que a captura recorrente. O backup integral aguarda `ATHLOS_SOURCE_DATABASE_URL` no cofre deste executor. [Histórico SisRUN](docs/INTEGRACAO_SISRUN.md#histórico-oficial-anterior-ao-corte).
- O commit `464a622` está em produção no deployment `dpl_As5GK4vZFafSVpLSPzkfpuzCEGwF`. A migration aditiva `20261214214444_athlos_history_coverage.sql` foi registrada no Supabase como `20261214215253`. A função consulta sob as permissões do usuário autenticado. Os papéis `anon` e `service_role` não têm `EXECUTE`.
- Foram aprovados 88 testes, TypeScript, build Node 22, auditoria npm com zero vulnerabilidades reportadas e o teste SQL de isolamento entre dois usuários. Chromium validou os filtros e a cobertura em 320, 393 e 1440 px com sessão sintética local. No domínio de produção, login e manifesto responderam 200, as rotas privadas redirecionaram chamadas sem sessão e o receptor de adaptações respondeu 401 sem credencial. A reversão do aplicativo pode retornar a `dpl_2yMbegRyfDgeXDET6GmYq7ceQowo`, mantendo a função de cobertura sem uso.
- Uma verificação temporária de leitura ficou programada para 15/12, 21/12 e 01/01, por volta das 11h em America/Fortaleza. A primeira também confere a evolução do inventário de Saúde e Hypertro e a chegada de semanas SisRUN anteriores ao corte. Os acionadores e as três tarefas existentes mantêm seus horários.

## Fichas base e adaptações de musculação

As três propostas iniciais foram suspensas e os arquivos foram preservados na pasta privada. A Central de Fichas Base do commit `ad1c024` está em produção desde 14/12/2026, deployment `dpl_8pPBRjZTg6BtsS1WfJ6wanyLyATi`. A rotina habitual dispensa aprovação. A aprovação individual libera apenas adaptação solicitada. As funções privilegiadas estão em schema privado e validam os documentos no banco. Em produção, a verificação transacional confirmou validação, isolamento entre proprietários e limpeza das fixtures sintéticas.

Cinco fichas originais e 53 exercícios foram recuperados do cadastro do Hypertro em transação de leitura vinculada ao proprietário. O Supabase confirmou a importação das cinco fichas e os vínculos de segunda, quarta e sexta, correspondentes às datas de musculação da semana SisRUN. A credencial semanal de Production foi carregada no deployment `dpl_2yMbegRyfDgeXDET6GmYq7ceQowo`. Os receptores de planejamento e adaptações respondem HTTP 401 a chamadas anônimas. [Operação das fichas base](docs/INTELIGENCIA_ESPORTIVA.md#fichas-base-e-adaptações-temporárias).

O Supabase registrou `strength_base_routine` como `20261214202717` e `weekly_strength_reviews` como `20261214202723` ao aplicar os arquivos locais `20261214165900_strength_base_routine.sql` e `20261214170000_weekly_strength_reviews.sql`. A revisão automática recusou a renumeração direta. O conteúdo validado permanece aplicado e a correspondência está registrada para a próxima manutenção de migrations.

## Aceite visual definitivo

O proprietário aprovou os 12 critérios do ATHLOS 1.0 em 11/12/2026, incluindo Relatórios e Nutrição, sem observações adicionais. Referências `2e11bf0` e `5e08433`. [Registro formal](docs/REDESIGN_ACCEPTANCE.md#aceite-visual-definitivo--athlos-10).

## Homologação HTTPS SisRUN aprovada

A prova ponta a ponta concluiu recebimento, persistência, reenvio idempotente e arquivamento. O Supabase confirmou um recibo importado e uma semana sintética com quatro sessões. O Drive confirmou o PDF em Originais e o item em Processados. O registro da primeira tentativa em revisão foi preservado. [Evidências da prova](docs/JANELA_ATHLOS_1_0.md#aceite-da-prova-https-sintética-sisrun).

## ATHLOS 1.0 publicado

Em 14/12/2026, o domínio definitivo passou a servir o commit homologado `093e363` de `main`. As seis rotas de ingestão retornaram `integration_disabled`. Login público, proteção sem sessão e manifesto foram verificados. No primeiro acesso, o proprietário encontrou registros legados da homologação e relatou dificuldades com a sessão e a apresentação no iPhone. A fila não contém o PDF real de 14 a 20/12. [Operação e reversão](docs/JANELA_ATHLOS_1_0.md#publicação-definitiva-em-14122026).

### Correções após o primeiro uso no iPhone

- Com uma sessão válida, a rota de login encaminha para a área privada, inclusive quando o ícone instalado abre um endereço de login antigo. A renovação do Supabase roda nas requisições da área e ao retornar ao primeiro plano. Falhas temporárias permitem tentar novamente sem apagar os cookies. A autenticação preserva `HttpOnly`, `Secure`, `SameSite=Lax` e a proteção da área privada.
- O manifesto mantém a identidade da instalação, usa `/area` como entrada e exibe em modo standalone. O service worker de escopo raiz continua sem cache de páginas privadas. A interface respeita as áreas seguras e evita zoom automático ao focar formulários no iPhone. O login e as configurações explicam a instalação em Safari quando abertos fora do modo standalone.
- Chromium com autenticação sintética validou persistência em perfil reaberto, renovação com token expirado, retorno ao primeiro plano, falha transitória e logout. Foram conferidas 108 combinações de tela e largura, incluindo retrato a partir de 320 px e paisagem com margens seguras simuladas. A validação de instalação, bloqueio e retorno no iPhone físico permanece com o proprietário.
- A limpeza autorizada excluiu somente as quatro fixtures legadas identificadas por origem e hash, seus registros vinculados e a leitura do relatório de teste. A cópia seletiva foi cifrada e a recuperação dos bytes foi conferida por SHA-256 antes da transação. A verificação pós-limpeza retornou zero registros correspondentes na conta do proprietário e confirmou o recibo SisRUN preservado no UID sintético.

### Diagnóstico de abertura no iPhone

O proprietário aprovou a persistência do login e relatou que o ícone ainda abre com as barras do navegador. Em produção, o manifesto foi servido com `id: /`, `start_url: /area`, `scope: /` e `display: standalone`. O login inclui `apple-mobile-web-app-capable=yes`, e as rotas de autenticação permanecem na origem do ATHLOS. A navegação interna usa fragmentos, caminhos do mesmo domínio e links de download.

Em **Mais → Sincronização → Modo de abertura**, o diagnóstico lê `navigator.standalone` e `matchMedia('(display-mode: standalone)')` no dispositivo. Se qualquer sinal indicar standalone, a tela mostra modo instalado e exibe os dois valores. A origem exibida ajuda a distinguir o domínio definitivo de um ícone de Preview. A escolha de abrir um ícone como app ou como favorito é do iOS. Um ícone antigo que ainda abre no navegador precisa ser conferido e, se necessário, adicionado novamente pelo Safari com **Abrir como App da Web**, quando disponível. A ativação pode ser conferida pelo novo ícone antes de remover o anterior. [Comportamento no Safari](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/#every-site-can-be-a-web-app-on-ios-and-ipados)

**Aceite físico registrado em 14/12/2026.** O proprietário abriu o ATHLOS na janela que ainda mostrava as barras, usou **Compartilhar → Adicionar à Tela de Início** e abriu o novo ícone. O aplicativo passou a abrir sem as barras superior e inferior do navegador. A persistência do login já estava aprovada. A investigação foi encerrada com a solução confirmada no aparelho. [Procedimento operacional](docs/JANELA_ATHLOS_1_0.md#instalação-do-athlos-no-iphone).

### Primeiro envio real de Apple Saúde e Hypertro

**Pilotos reais aprovados.** O Supabase confirmou 61 observações Apple Saúde e um treino Hypertro, ambos na conta da primeira semana real SisRUN. A simulação pós-correção aceitou 27 exportações do Apple Saúde e 40 do Hypertro. O acionador histórico está configurado na conta Google, com lotes de até cinco arquivos por fonte. A primeira verificação após a configuração ainda não encontrou recibos adicionais. [Recibos e instalação](docs/JANELA_ATHLOS_1_0.md#aceite-dos-pilotos-reais-de-apple-saúde-e-hypertro).

### Primeira captura real do SisRUN

**Primeira importação real aprovada.** O Supabase confirmou a semana de 14 a 20/12/2026, revisão 1, sete registros sem ressalvas e o recibo `2706afed-ab09-44a7-921c-2f4872fd51cb`. A entrada está em Processados. A janela temporária foi encerrada no domínio definitivo e o proprietário desligou a entrega no Apps Script. A entrega recorrente está preparada na branch de desenvolvimento e depende da primeira execução assistida com uma nova mensagem autenticada. [Primeira semana assistida](docs/JANELA_ATHLOS_1_0.md#aceite-da-primeira-importação-real-sisrun) · [Ativação recorrente](docs/INTEGRACAO_SISRUN.md#entrega-recorrente).

## Infraestrutura verificada

- GitHub privado com `main` e `feature/private-area` inicialmente no commit `9119f0e3434f7d9f1a98914b69bab4528f095fbd`.
- Supabase ATHLOS ativo em São Paulo. Nove tabelas iniciais com RLS por proprietário, grants por operação e sem grants de dados ao papel `anon`. Não foram encontrados views públicos ou funções SECURITY DEFINER no esquema público na auditoria inicial.
- Vercel `athlos` respondeu em `https://athlos-lake.vercel.app`. O projeto informava Node.js 26 no início do ciclo. O projeto de código requer Node.js 22.
- Google Drive autorizado para ler a pasta existente. Um JSON real foi inspecionado somente pela estrutura, sem copiar dados pessoais para o Git ou banco. Health Export Kit v2 tem `activity.daily/workouts/hourly`, `additional.body.readings.bodyMass` em kg, `additional.heart` e `sleep.sessions/streams`.

## Implementação

- Login por senha em conta Supabase pré-existente, sessão em cookies protegidos, logout, rota privada e perfil individual.
- Migração de fundação sincronizada com o histórico remoto. Políticas restritivas de conta permanente e proveniência de peso aplicadas ao Supabase ATHLOS.
- Avaliações antropométricas persistidas com data e offset, protocolo, medidas originais, resultados versionados e histórico comparável por método. YMCA aguarda revisão científica.
- Manifesto e ícones para instalação, service worker sem cache de dados e mensagem genérica de push. Inscrição, entrega efetiva e instalação em iPhone dependem de implementação ou validação posterior.
- Planos mensais, calendário, relatórios de automações, painéis esportivos e sincronização contínua seguem no roadmap. Nenhuma automação ou recurso do Hypertro foi alterado.

## Validação do primeiro ciclo

- Teste de navegador Chromium com viewport iPhone 13 e conta sintética no Supabase ATHLOS. Redirecionamento anônimo, no-store, senha incorreta, login, cookies protegidos, recarga, perfil, avaliação com pesagem sincronizada, persistência e logout passaram.
- Testes SQL transacionais para isolamento de proprietário, grants anônimos, sessões anônimas e proveniência de peso.
- Node.js 22.24.0. Build e TypeScript passaram. Auditoria npm sem vulnerabilidades após atualizar Next/React e corrigir PostCSS por override versionado.

## Integrações e planejamento

- Receptores privados para peso e energia diária do Health Export Kit e relatórios versionados do ChatGPT. Transações com recibos, idempotência, rejeição de conflitos e vínculo do atleta pelo servidor.
- Parser de peso e energia aceitou uma exportação real do Drive em leitura, sem persistir dados pessoais. O Apps Script versionado mantém os arquivos na pasta original e só registra recebimento com recibo confirmado. Sincronização contínua ainda desativada.
- As três automações do ChatGPT foram localizadas e continuam ativas. Os resultados disponíveis não comprovaram gravação na fila privada de relatórios.
- A área privada exibe histórico de peso e energia, caixa de entrada com revisões e marcação de leitura, planos nutricionais mensais com aprovação explícita e calendário com metas, avaliações, compromissos e resultados.
- Migrations de ingestão e planejamento aplicadas ao Supabase ATHLOS após testes transacionais sintéticos. O Security Advisor sinalizou proteção de senhas vazadas desativada. Nenhuma configuração paga foi ativada.
- O Vercel bloqueou o deploy automático inicial por configuração de colaboração. Um Preview manual do primeiro commit chegou a READY. As variáveis publicáveis do Supabase foram configuradas apenas para Preview da branch de desenvolvimento.

## Evidências de homologação

- Checkout limpo de `e60bfb0` com Node.js 22.24.0. `npm ci`, auditoria npm com zero vulnerabilidades, 21 testes Node, TypeScript e build completos.
- Cinco suítes SQL transacionais cobrindo isolamento, proveniência antropométrica, ingestão de saúde, relatórios e planejamento. Os receptores HTTP passaram testes de autenticação, integridade e recibo com banco simulado; as transações foram exercitadas separadamente no Supabase.
- Teste Chromium em viewport iPhone 13 com conta sintética. Login, logout, perfil, avaliação, relatório, nutrição, calendário, manifesto e service worker passaram. O cache do service worker permaneceu vazio.
- Preview manual do commit `e60bfb0` em [Vercel](https://athlos-5c22r44yd-brunodjesusferreira12-oss-projects.vercel.app/login), estado READY. Login HTTP 200 e rota privada sem sessão encaminhada ao login. `main` permanece no commit inicial.
- Sessão sintética encerrada e conta bloqueada por tempo indeterminado. A confirmação do Supabase para exclusão definitiva expirou, portanto os registros de teste permanecem até a remoção manual.
- Pendente a validação de instalação e Web Push no iPhone, homologação real de Apps Script e automações, ampliação de métricas e painéis, processamento de exportações do Hypertro e validação científica do YMCA.

## Ciclo 02 — Integrações e desempenho

- Conta sintética do Ciclo 01 excluída após autorização. Contagens pós-exclusão confirmaram que usuário, sessões e registros associados foram removidos.
- Configuração pública do Supabase retornou `disable_signup: false`. Desativação no painel permanece pendente. Proteção nativa de senhas vazadas exige Pro. Nenhum plano pago foi contratado.
- Migrations `20261211185223_sports_observations` e `20261211185233_web_push` aplicadas ao ATHLOS. Testes SQL com dados sintéticos executados com rollback, cobrindo recibos, falha de persistência e isolamento.
- Health Export Kit e Hypertro validados em memória com amostras de exportação. Dados pessoais não foram persistidos. O parser de saúde mantém sessões e estágios do sono, HRV diária, FC de repouso, passos, distância, dados de corrida e FC em atividade.
- Painéis de desempenho e recuperação com comparação entre janelas, histórico, dados de musculação, calendário e registro voluntário. Inscrição, cancelamento e teste Web Push autenticado implementados. VAPID configurado somente no Preview da branch.
- Fila própria criada no Drive com acesso exclusivo do proprietário. Um relatório sintético está em Pendentes. Gatilhos continuam desativados. A entrega real do Apps Script para o Preview depende de configuração protegida e autorização Google.
- A publicação de Preview mantém Deployment Protection. Pendentes: cadastro público, credenciais de ingestão de Preview, execução do Apps Script e validação em iPhone físico. Ver [runbook](docs/HOMOLOGACAO-CICLO-02.md).

### Evidências finais do Ciclo 02

- Commit funcional `68bb844`. Node.js 22.24.0, `npm ci`, 28 testes Node, auditoria com zero vulnerabilidades reportadas, TypeScript e build aprovados. As seis suítes SQL passaram no Postgres local. A suíte nova também rodou no projeto Supabase ATHLOS após as migrations, em transação revertida.
- Receptores HTTP testados com Postgres 17, GoTrue e PostgREST reais em ambiente local isolado. Saúde e relatórios passaram por token válido/inválido, checksum incorreto, carga incompleta, falha de persistência sem recibo, reenvio, repetição, conflito e RLS entre dois atletas sintéticos. Hypertro foi persistido pelo receptor local e exibido na área privada.
- Chromium com viewport de iPhone confirmou acesso anônimo bloqueado, resposta privada `no-store`, login, histórico de corrida, exercício Hypertro, diário de recuperação, relatório, manifesto, service worker sem cache e logout.
- [Preview protegido](https://athlos-9uo0m11vr-brunodjesusferreira12-oss-projects.vercel.app/login) do commit funcional em READY. O acesso externo recebeu redirecionamento de proteção da Vercel. Uma consulta autorizada pela Vercel a `/area` sem sessão ATHLOS chegou ao login. A configuração de ingestão real no Preview e o fluxo Google Apps Script ainda aguardam credenciais e autorização Google.

## Ciclo 03 — Homologação operacional

- Cadastro público ainda habilitado no Supabase remoto (`disable_signup: false`). Configuração de anonimato, política de senha e rate limits efetivos requerem o painel. Recuperação por código implementada com opt-in, dependente do template e entrega do e-mail.
- Fila privada preservada. O relatório diário sintético está em Pendentes; SHA-256 confere com a fixture versionada e o banco remoto retornou zero recibos para ela. O Preview tem allowlist dos hashes sintéticos. Ainda faltam chave de ingestão, mapeamento do atleta sintético, token e autorização Google para o fluxo remoto.
- Migration `20261211192053_operational_intake` aplicada e suíte transacional validada no Supabase. Foram acrescentados receptor de nutrição com aprovação separada, reivindicação deduplicada de Push para relatórios e suporte a HRV pontual.
- Contratos de relatório e nutrição, download privado de contexto, central de sincronização, resumo inicial de indicadores e modo de simulação histórica disponíveis.
- Em Postgres, GoTrue e PostgREST locais, as sete suítes SQL e os testes HTTP com dados sintéticos passaram. Chromium em viewport iPhone confirmou login, logout, recepção local de proposta, download privado e service worker sem cache. A homologação de Apps Script com o banco remoto e a instalação e entrega real de Push em iPhone permanecem pendentes.
- Roteiro único e critérios de produção em [HOMOLOGACAO-CICLO-03.md](docs/HOMOLOGACAO-CICLO-03.md).

### Evidências finais do Ciclo 03

- Commit funcional `918fe6f`. Node.js 22.24.0, instalação limpa, 31 testes Node, auditoria npm sem vulnerabilidades, build e TypeScript aprovados. Sete suítes SQL em Postgres local e suíte do Ciclo 03 também em transação revertida no Supabase remoto.
- [Preview protegido](https://athlos-m3onwhwpa-brunodjesusferreira12-oss-projects.vercel.app/login) em READY. Login e POST do receptor de relatórios receberam HTTP 302 sob a proteção Vercel sem autorização. Acesso com conector autorizado a `/area` sem sessão ATHLOS rendeu o login. O Preview não tem credenciais de ingestão provisionadas.
- Security Advisor informou RLS sem política em `report_push_dispatches`. A tabela de controle de despacho é interna com grants exclusivamente para `service_role` e bloqueio deliberado de clientes.
- Três exportações do Health Export Kit foram lidas em memória para verificar o formato de HRV pontual. O banco remoto permanece sem recibo para o relatório sintético e a fixture continua em Pendentes. Nenhuma importação pessoal foi autorizada nesta fase.

## Continuidade da homologação

- Supabase confirmou cadastro público e anonimato desligados. Ambos os fluxos foram rejeitados com HTTP 422. Conta de homologação conferida por e-mail e UID, com e-mail confirmado e login registrado. Política efetiva de senha e rate limits aguardam leitura do painel.
- Novo Preview protegido `athlos-o3pzn5yft-brunodjesusferreira12-oss-projects.vercel.app` com vínculo da conta e token de relatórios restritos à branch. Bypass de automação criado e testado: HTTP 401 sem bypass e HTTP 503 `integration_disabled` com bypass. A chave de servidor do Supabase é a configuração de execução restante nesse receptor.
- Apps Script tem manifesto, configuração da fila existente, diagnóstico e replay controlado do recibo. A fixture permanece em Pendentes, sem relatórios e recibos remotos. Autorização do Apps Script, prova remota, recuperação e teste físico de iPhone permanecem pendentes.
- [Evidências e intervenções do proprietário](docs/CONTINUIDADE-HOMOLOGACAO.md).

## Aceite operacional — prova remota parcial

- Preview protegido READY com chave sensível do Supabase e quatro receptores ativos. Apple Saúde, Hypertro, proposta nutricional e relatório diário sintéticos foram validados por POST direto e reenvio idempotente. Os quatro recibos, hashes e o isolamento por UID foram comprovados no Supabase remoto.
- O relatório original ainda está em Pendentes. A execução do Apps Script, o arquivamento e a confirmação visual pelo proprietário permanecem pendentes. O Preview novo já consta no configurador do Apps Script.
- Foram executados 7 testes SQL, backup lógico e restauração local de um relatório e recibo sintéticos. As políticas RLS e duas suítes SQL foram verificadas após restaurar.
- [Evidências, próximos passos e formatos definitivos](docs/ACEITE-OPERACIONAL.md).

## Preparação final

- Proprietário confirmou a execução manual das quatro integrações no Apps Script após corrigir o destino nutricional. Os quatro recibos sintéticos foram reconferidos no Supabase. A proposta está em Recebidos no Drive com SHA-256 igual ao do recibo. [Evidências](docs/ACEITE-OPERACIONAL.md#fechamento-manual-das-quatro-integrações).

- Apps Script autorizado e executado segundo o proprietário. Diagnóstico HTTP 401, replay HTTP 200 idempotente e exibição do relatório confirmados. Drive verificado com Pendentes e Falhas vazias e fixture em Recebidos. Recibo original conferido no Supabase.
- Proprietário confirmou instalação pela Tela de Início, login e entrega Web Push no iPhone fechado e bloqueado com mensagem genérica. Código e testes cobrem cancelamento, reativação e ícones declarados. Repetição física dessas etapas permanece no roteiro.
- Supabase confirmou bloqueios de cadastro e anonimato. Definições de senha/rate limits aguardam conferência do painel. Preparados procedimento administrativo de recuperação, backup gerenciado, limpeza sintética com rollback padrão e confirmação da conta definitiva.
- Vercel recebeu variáveis próprias de produção, mantendo ingestão, Push automático e recuperação desativados. Os UIDs definitivos não foram vinculados. O domínio existente foi reservado como referência de publicação, sem promoção.
- Fixtures das outras fontes em fila privada separada. Função de gatilho com opt-in global e por fonte. [Procedimento completo](docs/PREPARACAO-PRODUCAO.md).
- Ensaio local do script de limpeza passou com rollback, mantendo quatro recibos, três observações e uma conta após a execução. Nenhuma limpeza remota foi realizada.
- Regressão final: 39 testes Node, sete suítes SQL, auditoria npm sem vulnerabilidades reportadas, TypeScript e build em Node 22. Chromium móvel confirmou o novo Apple Touch Icon, manifesto e service worker sem cache. [Preview visual protegido](https://athlos-7ztxvfi2q-brunodjesusferreira12-oss-projects.vercel.app/login) em READY no commit `5201daf`, com manifesto verificado via acesso autorizado.

## Redesign premium esportivo

- Branch `feature/premium-redesign` criada a partir de `f6ec2c0`.
- Reconstrução da camada de apresentação com navegação móvel de cinco destinos, sidebar, séries observadas, fluxos de medidas, planejamento e relatórios.
- Escopo visual isolado da preparação operacional. Documentação em [REDESIGN_ATHLOS.md](docs/REDESIGN_ATHLOS.md) e [DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md).
- Validação do redesign em Node 22 com 42 testes, sete suítes SQL, TypeScript, build e auditoria sem vulnerabilidades reportadas. Chromium verificou 88 combinações de largura e tela com dados sintéticos e executou os fluxos de login, sessão, leitura de relatório, registro de avaliação e diário.
- [Galeria com 34 capturas](docs/redesign/GALERIA.md) e [resultado de aceite](docs/REDESIGN_ACCEPTANCE.md). [Preview protegido para avaliação](https://athlos-git-feature-pr-264570-brunodjesusferreira12-oss-projects.vercel.app/login). Aceite visual e validação física no iPhone pendentes.

## Candidata visual ATHLOS 1.0

- Dez critérios aprovados pelo proprietário. Relatórios e Nutrição receberam o refinamento solicitado no commit `2e11bf0`. A [galeria comparativa](docs/redesign/refinamento/README.md) e o [aceite visual](docs/REDESIGN_ACCEPTANCE.md#refinamento-para-a-candidata-athlos-10) registram a candidata e os critérios finais.

## Minha Semana

- Receptores e migrations versionadas em branch própria derivada da candidata visual. Captura Gmail/Drive preparada em projeto separado. Prescrição, planejamento complementar e acompanhamento têm históricos separados.
- Ativação operacional bloqueada até homologação com amostras privadas, banco isolado, Google e conta ChatGPT. [Evidências e critérios](docs/HOMOLOGACAO_PLANEJAMENTO.md).

- Após o aceite visual definitivo, a fila semanal complementar ganhou conferência de checksum e recibo, tentativas espaçadas, comprovante parcial vinculado à ficha persistida e contexto diário com lacunas. A ficha de revisão para o Hypertro foi validada contra o parser de `23aa1d0`. O circuito externo continua condicionado à homologação Google, ChatGPT e Hypertro.

- Homologação SisRUN preparada com pasta privada de amostras, auditor offline, diagnóstico Apps Script sem persistência, prova local de backup/restauração das três migrations e ensaio sintético de distribuição parcial e recuperação. O roteiro agrupa a conferência de PDFs autorizados e as intervenções no Google, Supabase isolado, ChatGPT e Hypertro staging.

- Quatro semanas originais SisRUN e um comprovante Gmail conferidos em leitura local. O parser tabular reconheceu 12 treinos prescritos, 12 marcações de musculação, quatro descansos e sete registros sincronizados. Evidências agregadas e fixture de regressão sintética foram versionadas. [Conferência privada](docs/HOMOLOGACAO_PLANEJAMENTO.md#conferência-privada-dos-quatro-pdfs-sisrun-e-do-comprovante-gmail).

- Apps Script independente autorizado pelo proprietário. As 11 pastas e o diagnóstico Gmail com dois anexos elegíveis e DMARC alinhado foram confirmados. As correções na criação de pastas e em `application/octet-stream` agora constam no Git e têm regressão automatizada. O ensaio remoto aguarda a identificação do Supabase isolado e a configuração dos segredos dos receptores.

## Backup definitivo do ATHLOS

- A imagem oficial Supabase 17.12 com Vault 0.3.2 passou na prova sintética complementar de dump custom, criptografia e restauração em rede isolada. O papel `supabase_read_only_user` apresentou leitura de 61 de 61 objetos examinados no projeto, incluindo Auth e sequências.
- Próxima janela depende do estado de Database Token Access, revogação seletiva e aprovação da guarda persistente do arquivo cifrado. O dump definitivo e sua restauração seguem pendentes. [Evidências e decisão](docs/HOMOLOGACAO_BACKUP_DEFINITIVO.md).

## Janela ATHLOS 1.0

- Em 14/12/2026, as três migrations de planejamento foram aplicadas no ATHLOS e registradas como `20261214001847`, `20261214001919` e `20261214001945`. As cinco tabelas novas estavam vazias e com RLS. A comparação do manifesto confirmou as contagens, definições e permissões das 17 relações anteriores inventariadas.
- O modo assistido SisRUN limita a entrega a um PDF aprovado e à janela temporária. A primeira semana pode ser conferida no ATHLOS antes da ativação de automações e da distribuição ao Hypertro.
- A cópia integral segue em paralelo. A janela aditiva foi autorizada e concluída. Preview controlado, recibo HTTPS sintético e primeira semana assistida são os próximos marcos. [Caminho crítico](docs/JANELA_ATHLOS_1_0.md).

### Preview da candidata

- Preview protegido `dpl_MW4fWLWvKddbcFZcZ1Sj1jCmRRSJ` em `cdd3dd5`, com build aprovado, login e manifesto disponíveis e redirecionamento da área privada conferido. Acesso anônimo foi direcionado à autenticação Vercel.
- Os parâmetros públicos da fixture e o UID exclusivo da conta sintética estão configurados na branch de Preview. O ensaio manual preserva a fixture e confere replay antes de arquivar. A chave de servidor e o token exclusivo estão pendentes para a prova remota. [Operação do Preview](docs/JANELA_ATHLOS_1_0.md#preview-protegido-em-14122026).

- Janela sintética com Preview `dpl_DsMYgCQpjt4iyjJsrhVggUsBwC3j` pronto, proteção verificada e expiração em `2026-12-14T03:27:48Z`. As credenciais foram conferidas por escopo, sem acesso aos valores. O disparo manual no Apps Script está pendente. [Janela publicada](docs/JANELA_ATHLOS_1_0.md#janela-sintética-sisrun-publicada-em-14122026).
