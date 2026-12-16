# Inteligência esportiva

## Contexto e recebimento

`GET /area/weekly-context` exporta contexto v1 após autenticação do atleta. A semana vigente é o padrão. O atalho da adaptação pode selecionar outra revisão SisRUN pelo parâmetro de semana, sob as permissões do proprietário autenticado. O contexto traz a prescrição, registros observados com campos selecionados, exercícios e cargas disponíveis, diário, metas e competições. Disponibilidade e plano de médio prazo são lacunas explícitas. O arquivo é de revisão privada e deve seguir para o ChatGPT somente com os campos necessários. Não use o identificador da conta, dados do Gmail nem segredos em mensagens do ChatGPT.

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

O contrato de prescrições foi conferido em leitura no Hypertro, branch `feature/chatgpt-prescriptions`, commit `23aa1d0`. Minha Semana oferece o download privado `prescription-<uuid>-r<revisão>.json` para sessões aprovadas com `estimated_duration_minutes` informada. O UUID permanece estável para o atleta, semana, plano e sessão. A revisão do plano é preservada. Séries, repetições e intervalos incompatíveis com o contrato retornam pendência. RIR e orientação de carga são preservados nas notas. A carga numérica permanece ausente como `null` quando o plano não traz valor verificável, e o catálogo é resolvido pela revisão do Hypertro.

O arquivo passou pelo parser original do Hypertro em ensaio local. A publicação na fila privada e a leitura do recibo real ainda aguardam confirmação do ambiente de prescrições e do Apps Script existente. Um recibo da fila Hypertro significa ficha recebida para revisão, conforme o contrato desse sistema.

## Primeira semana real e transição das rotinas do ChatGPT

A semana SisRUN de 14 a 20/12/2026 está disponível em Minha Semana. As três propostas complementares anteriores foram suspensas. Use o canal permanente CONTEXT para um contexto revisado pelo atleta e o canal PLAN apenas para uma adaptação solicitada. Avance uma revisão de cada vez, com SHA-256 e confirmação no arquivo de recibo.

1. Registre a proposta revisada no ATHLOS e verifique o recibo para a mesma semana e revisão. Mantenha o receptor complementar fechado até configurar o token e o proprietário dedicados e preparar a liberação restrita.
2. Para cada sessão futura confirmada, derive o JSON Hypertro a partir da revisão persistida. Envie pela fila privada de prescrições já usada pelo Hypertro, uma ficha por identificador estável de sessão. Registre o recibo externo no canal DISTRIBUTION e compare com o recibo ATHLOS. Se falhar, reenvie apenas a ficha pendente com a mesma identidade e revisão. Preserve fichas já executadas.
3. Use o canal EXCEPTION para recomendações justificadas. A recomendação preserva o plano confirmado até a revisão pelo atleta.

As três rotinas existentes mantêm o horário e a finalidade. Na transição, cada uma produzirá um JSON conforme o [contrato de relatórios](../integrations/schemas/report-v1.schema.json), sem publicar prescrições na fila de relatórios.

| Rotina | JSON | Insumos para a execução |
| --- | --- | --- |
| Análise diária, 9h | `daily` | Contexto semanal revisado, sessão prevista, sessões associadas à execução, recuperação observada e lacunas. |
| Corrida, segunda às 9h | `weekly` | Semana encerrada, revisão do treinador, execução registrada e próximos treinos quando disponíveis. |
| Evolução, primeiro dia do mês às 9h | `monthly` | Mês encerrado, objetivos, progressão observada, antropometria registrada e nutrição aprovada. |

Use `athlos-report-<tipo>-<início-do-período>-r<revisão>.json`, com `report_id` estável por tipo e período. Preencha proveniência e lacunas com os dados de fato disponíveis. Confirme primeiro a publicação privada de contexto e a ingestão autorizada de um relatório com recibo. Se a rotina não puder escrever um arquivo legível pelo Apps Script com o escopo atual, use o mesmo desenho de arquivo permanente por finalidade e confirme o SHA do payload. Troque a saída das rotinas uma por vez, começando pela diária, e confirme recibo e revisão antes de passar à semanal e à mensal.

Na migração de cada tarefa, preserve seu prompt de análise, seu horário em `America/Fortaleza` e sua saída no ChatGPT. Acrescente a saída JSON para a fila privada Pendentes. Use `athlos-<tipo>-<início-do-período>` como `report_id`. A rotina deve consultar Pendentes e Recebidos pela mesma identidade e revisão e preservar os bytes existentes em caso de reexecução. O Apps Script é responsável por arquivar após confirmação. Se a fila estiver indisponível, conserve a saída normal da tarefa e registre a limitação.

## Diagnóstico da primeira entrega diária agendada

Em 15/12/2026 a tarefa diária de 9h iniciou às 9h04min57s e foi concluída às 9h05min17s, em America/Fortaleza. O resultado da própria execução informa que a leitura dos arquivos e a consulta às filas ficaram sem conclusão. O JSON ficou sem geração e sem enfileiramento. O último recibo ChatGPT permaneceu em 14/12 às 14h36. A janela de logs após 9h registrou cinco chamadas Apple Saúde bem-sucedidas às 9h36 e nenhuma chamada à RPC de publicação de relatório. A evidência localiza a interrupção antes do envio e não distingue uma falha do conector de uma leitura omitida pela execução.

A consulta somente de leitura ao Supabase verificou que Saúde já tinha um recibo às 8h36 e Hypertro às 1h36, antes do início da tarefa. A janela diária encontrou a semana SisRUN vigente e um treino registrado em 14/12. A medição mais recente de HRV e frequência de repouso era de 13/12. O sono mais recente era de 12/12 e não havia sessão com despertar em 15/12. A data do recibo informa quando o ATHLOS recebeu o arquivo. A cobertura por indicador informa quando houve uma observação aproveitável.

### Fonte consolidada proposta

1. Na execução diária, faça primeiro uma consulta curta e somente de leitura ao Supabase ATHLOS, usando o conector autorizado da própria execução e restringindo-a ao atleta. Consulte o dia anterior, o sono pelo despertar local e até sete dias de referência, além da revisão vigente do SisRUN. Retorne medidas necessárias, contagens de cobertura e últimas datas de observação e recebimento por fonte. Mantenha campos ausentes como lacunas.
2. Use os registros consolidados de Apple Saúde e Hypertro. Para os totais de treino, reaplique a regra do ATHLOS para uma sessão de força observada pelas duas fontes e preserve correspondências incertas. Planejamento SisRUN e execução observada seguem separados. Para os relatórios semanal e mensal, use o período civil encerrado e as referências de quatro semanas e de até doze semanas, respectivamente, conforme a cobertura real.
3. Preserve a saída normal da tarefa e o contrato de relatório v1. Com uma leitura verificável e parcial, publique a análise com proveniência e lacunas pontuais. Sem leitura verificável, informe a etapa bloqueada na saída habitual. Consulte Pendentes e Recebidos pela mesma identidade e revisão antes de gravar um arquivo permitido. Registre enfileiramento e recebimento como estados distintos. O Apps Script arquiva após validar o recibo existente.
4. A conferência agendada de recibos já testa acesso ao Supabase e ao Drive em segundo plano. Registre separadamente consulta ao ATHLOS, consulta das filas, escrita privada e confirmação no Supabase. Confirme a disponibilidade dessas ferramentas também na execução diária antes de migrar a fonte das três tarefas. O conector que funcionou numa sessão interativa ainda precisa de prova na tarefa agendada.
5. Se o ambiente agendado ficar sem acesso direto dentro das permissões atuais, use o contexto autenticado disponível no ATHLOS e o canal privado CONTEXT com revisão do atleta como alternativa assistida. A autenticação do aplicativo, os segredos dos receptores e os horários operacionais permanecem sob seus mecanismos atuais.

### Ativação da consulta diária e recuperação de 15/12

A tarefa diária usa a [consulta de contexto](../integrations/queries/daily-report-context.sql) no Supabase ATHLOS em transação somente leitura. O recibo de SisRUN que delimita o proprietário fica na configuração privada da tarefa. A consulta limita os dados ao dia anterior, à recuperação pelo despertar local, às observações recentes, ao diário e à prescrição vigente. O contexto informa horário de consulta, cobertura por tipo, data da observação e último recibo por fonte. A regra de sobreposição sinaliza observações de força já representadas pelo Hypertro apenas quando a associação compatível é única.

O relatório parcial de 15/12 foi reconstituído com o treino executado de 14/12, o progressivo planejado para 15/12 e as lacunas da recuperação. A revisão 1 entrou em Pendentes após conferência de identidade e validação pelo parser de relatórios. O acionador regular cuida do recebimento e do arquivamento. O arquivo preserva a data local do relatório e informa o período dos registros analisados.

A conferência agendada existente registra o resultado de cada conector, o recibo e o arquivamento. Um backfill enfileirado por sessão interativa e uma consulta em outro verificador são etapas diferentes da homologação da automação diária. Nos marcos existentes, a atualização das outras duas tarefas fica condicionada à confirmação, para o mesmo período e revisão, de leitura pelo Supabase na execução regular diária, gravação no Drive, recibo e arquivamento. Os prompts de análise originais, o receptor e o contrato JSON v1 são preservados.

### Atualidade do relatório das 9h

A consulta usa o dia anterior e todas as sessões do dia da análise que tenham terminado até o horário de corte em America/Fortaleza. Um treino termina pelo registro de início e fim. Os agregados de energia, movimento e VFC diária carregam o intervalo da exportação e podem ter cobertura parcial. Se o banco estiver defasado, consulte as exportações privadas recentes, pelo horário da geração e pelo fim do recorte. Cruze modalidade, início e término para evitar duplicidade. Compare a execução com os blocos do treinador e conserve explícita a diferença entre compatibilidade e associação formal.

O diagnóstico da tarefa identifica separadamente a primeira chamada Supabase, resultado ou erro, leitura alternativa do Drive, presença do relatório, recibo e arquivamento. O histórico de 16/12 registra que a tarefa identificou a operação SQL e ficou sem consulta executada. A conferência assistida no Codex e os relatórios recuperados comprovam os dados e o transporte de cada revisão. A próxima execução regular deve comprovar o fluxo do início ao fim. Se o problema persistir, verifique a disponibilidade efetiva do Supabase e do Drive na tarefa agendada e avalie o executor Codex que já consultou as duas fontes no verificador existente.

No Apps Script de Saúde e Hypertro, substitua integralmente `Código.gs` pelo arquivo versionado abaixo e salve. As propriedades e o acionador horário existentes servem à versão `2026-12-16.1`. A execução registra `history_summary` com candidatos, enviados, aguardando retentativa, restantes e rejeitados. A origem mantém os arquivos privados. [Código consolidado](../integrations/drive-sync.gs).

## Publicação integral e critérios de qualidade

A recuperação de 15/12 revisão 1 foi produzida como análise parcial de 1.975 bytes. O arquivo e o recibo confirmam o transporte. A simplificação surgiu na elaboração da recuperação, na consulta reduzida e na leitura dentro do aplicativo.

| Etapa | Evidência e tratamento |
| --- | --- |
| Apple Saúde na origem | A exportação de 15/12 trouxe estágio, despertares, eficiência declarada e sinais da sessão. O tempo total na cama ficou ausente nesse arquivo. Parcial, FC e séries por minuto apoiam a interpretação quando registrados. |
| Importador Apple Saúde | O ATHLOS preserva início, fim, tempo dormindo, tempo acordado e estágios. Para o relatório de 15/12, o Drive complementou despertares e eficiência informada. |
| Hypertro | As observações preservam exercício, séries, cargas, repetições e total conhecido. Comparabilidade de aparelhos, RPE, RIR e descanso efetivo seguem condicionados à presença desses campos. |
| Consulta diária anterior | Entregava sete dias de referência, excluía estágios e omitira comparações por exercício, ficha e próximos treinos. |
| Consulta nova | Abre 28 dias para tendências, traz sinais com data efetiva, estágios das noites recentes, parciais e FC dos treinos do dia anterior, ficha e histórico por exercício, programação seguinte, diário e objetivos. Quando a comparação exigir outra janela, use uma consulta adicional com o mesmo escopo. |
| Elaboração | Uma análise Markdown canônica é usada integralmente na conversa e no campo `body`. A comparação por exercício é condicionada à mesma identidade e convenção de equipamento. |
| Transporte e banco | O contrato v1 preserva o corpo em UTF-8. O suplemento opcional `presentation.version=1` guarda resumo e séries com unidade, valores nulos e datas. O recibo mantém a deduplicação por identidade, revisão e SHA-256. |
| Interface | O leitor mostra o corpo completo com sumário, tabelas responsivas, títulos, listas e destaques. Suplementos oferecem gráficos nativos. A árvore renderizada usa componentes React e trata HTML como texto. |

A referência de conteúdo acessível pelo histórico foi o relatório semanal original de 14/12. Ele contém resumo, evolução de corrida, metas, recuperação fisiológica e subjetiva, força e mobilidade, planejamento e prioridades, com tabelas. Os registros de execução de 05, 10 e 11/12 foram localizados. A ferramenta disponível retorna o conteúdo somente do último resultado de cada tarefa. A comparação textual exata com aquelas três saídas depende de acesso aos originais.

Considere duas validações distintas. Transporte exige corpo idêntico ao Markdown canônico, recibo e arquivo privado arquivado. A qualidade exige que o proprietário compare profundidade, fidelidade e utilidade da diária com a análise habitual. Esse aceite precede a mudança nas tarefas semanal e mensal.

## Fichas base e adaptações temporárias

Em **Minha Semana → Gerenciar fichas base**, cadastre uma ficha ou importe as prescrições originais do Hypertro. Cada edição acrescenta uma versão. Associe a ficha habitual por dia da semana. O ATHLOS só mostra essa ficha nas datas que o SisRUN classifica como musculação prevista. As sessões habituais dispensam aprovação e permanecem disponíveis no cadastro do Hypertro.

### Recuperar as fichas originais

O Hypertro lista as fichas em **Treinos** a partir de `workouts`, com os itens e posições de `workout_exercises` e os nomes de `exercises`. Os arquivos `hypertro-*.json` provenientes de `workout_sessions` e `workout_sets` são histórico executado. Use a leitura autenticada do cadastro para preservar séries, faixas de repetições, cargas prescritas, intervalos, ordem e observações.

O utilitário [export-hypertro-bases.mjs](../scripts/export-hypertro-bases.mjs) consulta somente o cadastro do atleta no projeto Hypertro. Disponibilize `HYPERTRO_PUBLISHABLE_KEY` com a chave pública do projeto e `HYPERTRO_ATHLETE_ACCESS_TOKEN` com uma sessão autorizada do proprietário por meio seguro. Execute `node scripts/export-hypertro-bases.mjs /caminho/privado/fichas-hypertro.json` e importe o JSON na Central. O arquivo sai com acesso restrito. O importador rejeita JSON de sessão executada. Uma nova importação com o mesmo identificador e conteúdo já registrado mantém a versão. Divergências pedem revisão na Central.

### Solicitação, aprovação e entrega

O atleta usa **Solicitar adaptação** ou aceita uma sugestão vinculada à sessão SisRUN. O pedido identifica a revisão da ficha base usada como referência. O contexto privado da semana entrega ao produtor a prescrição vigente, o histórico, a carga observada em 7 e 28 dias, a cobertura de sono, HRV e frequência de repouso, o diário de recuperação e os objetivos esportivos em aberto. Use essa evidência para recomendar uma alteração ou manter a rotina. Os gráficos de cargas usam treinos executados.

Em produção o canal PLAN recebe uma adaptação por mensagem. Use o UUID de `adaptation_requests[].id` como `weekly_plan.id`, `sessions[0].id` e `sessions[0].adaptation_request_id`, com a data do pedido e uma revisão crescente. O receptor exige uma solicitação elegível. Aprovar libera apenas a adaptação. Uma nova revisão da adaptação requer outra aprovação e preserva as versões anteriores e a ficha base.

O `Código.gs` versão `2026-12-14.5` usa o acionador horário existente para buscar adaptações aprovadas. A ativação usa `ATHLOS_HYPERTRO_ADAPTATIONS_ENABLED=true` e `ATHLOS_WEEKLY_TOKEN` no cofre de propriedades, com o receptor semanal em Production provisionado. O Apps Script grava o formato `prescription-<uuid>-r<revisão>.json` na fila privada do Hypertro e identifica reenvios pelo nome e conteúdo. O sincronizador do Hypertro faz a ingestão existente. Após encontrar o arquivo em Recebidas, o ATHLOS registra a referência de arquivamento. Esse recibo confirma a entrega à caixa de prescrições. A efetivação do treino segue a revisão própria do Hypertro.


### Circuito assistido de adaptação

A solicitação nasce na sessão SisRUN e registra motivo e vínculo com a ficha base. O atalho do ATHLOS exporta o contexto da semana escolhida, incluindo solicitações pendentes e a referência de versão. O proprietário pode revisar o arquivo e encaminhá-lo ao ChatGPT. O retorno estruturado usa o canal permanente PLAN, com o identificador da solicitação e a revisão da semana. A tela compara a ficha habitual com a proposta e usa o fluxo de aprovação e transporte já existente.

O Apps Script transporta contexto e propostas. A elaboração imediata depende de um produtor capaz de processar a solicitação. As rotinas ChatGPT são agendadas e preservam suas funções de análise e relatório. A leitura automática contínua de solicitações e geração de adaptações por essas rotinas ainda não está homologada. O recibo do Hypertro confirma a entrada da adaptação na fila para revisão.
