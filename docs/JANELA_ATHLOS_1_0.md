# ATHLOS 1.0 — Janela de implantação e primeira semana

## Candidata e dependências

A branch `feature/planejamento-semanal` reúne o aceite visual, o importador SisRUN e Minha Semana. O Preview protegido da candidata em `cdd3dd5` está pronto no deployment `dpl_MW4fWLWvKddbcFZcZ1Sj1jCmRRSJ`. [Abrir o Preview](https://athlos-8vhntbv1z-brunodjesusferreira12-oss-projects.vercel.app/login). O deployment de produção atual para reversão é `dpl_9TkGVTkXqkRJnfUQmxbUtXhjzL8W`, commit `9119f0e`. Confirme o alias ativo, a franquia disponível e a configuração de ambiente antes de criar a candidata.

Em 13/12/2026, o catálogo gerenciado registrava nove migrations. As cinco tabelas candidatas e a RPC `public.apply_sisrun_document` ainda estavam ausentes. Foram verificadas a chave de Auth, a coluna de fuso de `public.profiles` e a chave composta de `public.sports_observations`. O inventário agregado retornou uma conta Auth, zero perfis, três observações esportivas e zero objetos de Storage. As flags existentes de SisRUN, planejamento e Push só apareciam no escopo Preview da branch na leitura de metadados Vercel. Produção tinha as referências de URL, chave pública e chave de servidor. No Preview da branch havia as referências públicas. A prova sintética por receptor exige disponibilizar a chave de servidor naquele escopo por mecanismo protegido. A inspeção se limitou aos nomes e destinos.

| Ordem | Versão revisada | Versão registrada no Supabase | Efeito |
| --- | --- | --- | --- |
| 1 | `20261211220000` | `20261214001847_sisrun_weekly_planning.sql` | Cria `sisrun_weeks`, `sisrun_documents`, índice, RLS e RPC de importação. |
| 2 | `20261211220100` | `20261214001919_weekly_training_tracking.sql` | Cria `weekly_session_updates`, `weekly_planning_messages`, índices, RLS e grants. |
| 3 | `20261211220200` | `20261214001945_weekly_planning_push.sql` | Cria `weekly_push_events` e limita o acesso a operações do servidor. |

Os arquivos contêm DDL para objetos novos. A RPC escreve somente nas tabelas SisRUN quando chamada posteriormente. Os vínculos a Auth e observações esportivas instalam dependências referenciais sobre tabelas existentes. As migrations podem aguardar locks nessas tabelas, e um registro de acompanhamento associado pode impedir a futura exclusão da observação referenciada. A exclusão de conta Auth tem efeitos de cascata nos registros novos. Nenhuma exclusão faz parte da janela.

## Proteção antes da aplicação

A cópia integral e a restauração dos dados definitivos seguem em paralelo. O CA e o ambiente isolado já foram validados. A recusa TCP do executor é compatível com a limitação descrita no relato público e sua causa específica continua sem confirmação. Mantenha o procedimento original disponível quando houver rota PostgreSQL autorizada. [Limitação de rede relatada](https://github.com/openai/codex/issues/23197) · [Backup integral](BACKUP_OPERACIONAL_ATHLOS.md)

Se o proprietário autorizar esta janela antes da recuperação integral comprovada, use a proteção seguinte.

1. Registre em leitura o manifesto pré-implantação com horário, migrations, nomes e definições de constraints, grants, RLS e contagens das tabelas operacionais. Confirme ausência de objetos candidatos e registre o deployment de reversão e o estado das flags. Mantenha esse manifesto e os PDFs no destino privado aprovado.
2. A cópia parcial opcional usa exportação privada das tabelas de aplicação via HTTPS, com o menor escopo autorizado e saída cifrada. Para reduzir a intervenção, pode ser produzida pela conexão administrativa em leitura, cifrando cada conjunto de linhas com uma chave pública OpenPGP dentro do banco antes de devolver os bytes, com a mesma técnica já validada em fixture e uma conferência de tamanho antes de tratar dados reais. Preserve o SHA-256, o manifesto e o material de recuperação em cofre separado. Para este projeto, aguardar aprovação específica para exportar dados reais e confirmar espaço e permissões do Drive.
3. A cópia parcial preserva o conteúdo exportado. Recuperar Auth, dados omitidos, papéis, configuração gerenciada e backups consistentes entre serviços continua dependendo do backup integral. Sem a cópia parcial, manifesto e reversão operacional mitigam erros de implantação e deixam o risco de perda de dados sem recuperação comprovada. O proprietário precisa aprovar expressamente essa condição antes da DDL.
4. Durante a janela, mantenha os receptores novos, Push e gatilhos SisRUN fechados. Aplique cada arquivo numa transação, com limite de espera por lock de 3 segundos e limite da operação de 60 segundos. Relacione cada arquivo, seu checksum e a versão retornada pelo histórico Supabase. Se a API atribuir uma versão nova, reconcilie o nome do arquivo local com a versão registrada antes de qualquer novo push de migrations. Em erro ou divergência de checksum, pare e confira o histórico e quais etapas foram confirmadas. Após cada migration, confira seus objetos e dependências. Antes de publicar, confronte o manifesto com as tabelas existentes e valide RLS e grants dos objetos novos.

## Reversão específica

1. Se o aplicativo ou o recebimento regredir, feche as flags novas e encerre a etapa Apps Script. A expiração do modo assistido encerra a aceitação do PDF sem depender de redeploy. Para regressão de aplicação, volte ao deployment confirmado antes da janela.
2. Preserve as tabelas e o histórico. Isso permite recuperar o piloto e retomar com os recibos existentes. Se uma migration falhar no seu próprio commit, verifique o rollback da transação e registre quais versões anteriores terminaram antes de tentar novamente.
3. A desmontagem física é excepcional. Exige autorização própria, origem e versão conferidas, escrita parada no módulo e verificação de que os cinco objetos são os introduzidos pela janela. [SQL de reversão para schema vazio](../supabase/rollback/weekly_planning_empty.sql) bloqueia as tabelas, aborta ao encontrar registros e usa `RESTRICT`. Remove apenas a RPC e as cinco tabelas novas na ordem inversa das dependências. O histórico de migrations não é apagado. Caso a desmontagem seja usada, prepare uma migration corretiva antes de reimplantar.

## Caminho crítico

1. **DDL concluída em 14/12/2026.** O proprietário autorizou a janela aditiva antes da recuperação integral. Foi usado o manifesto prévio e as três migrations da tabela foram aplicadas.
2. **Prova HTTPS sintética concluída em 14/12/2026.** O Apps Script obteve recibo persistido, confirmou o replay e arquivou o item. O Supabase e a pasta privada do Drive foram conferidos em leitura. A candidata de implantação deve ser publicada a partir da branch validada com os receptores fechados e autorização explícita para alterar o domínio público. Preserve os testes de iPhone já aprovados e o deployment anterior para reversão.
3. **Operar a primeira semana assistida.** Conferir o atleta, o período e os bytes de um PDF SisRUN legítimo. Capturar manualmente para a fila privada e selecionar o SHA-256 do mesmo PDF preservado. Na produção, configurar `ATHLOS_PLANNING_INGEST_MODE=pilot`, `ATHLOS_SISRUN_ENABLED=true`, `ATHLOS_SISRUN_PILOT_SHA256` e `ATHLOS_PLANNING_PILOT_UNTIL` com timestamp UTC dentro de duas horas. Usar a chave de servidor já aprovada para a aplicação, o UID permanente, a identificação do atleta e um token exclusivo do SisRUN. Manter os valores operacionais das integrações legadas fora desta mudança.
4. **Entregar e conferir.** No Apps Script dedicado, usar `SISRUN_PILOT_SHA256` igual ao SHA aprovado e executar `deliverSisrun` manualmente com o receptor e token da janela. O Apps Script busca somente a entrada correspondente. A Vercel recusa outros conteúdos, o receptor de planejamento complementar fica fechado nesse modo e a importação assistida não aciona Push. Confirmar recibo, semana e revisão em Minha Semana e na Central de Sincronização. Verificar que a entrada foi arquivada apenas após confirmação do ATHLOS. Ao concluir, fechar a entrega manual no script e remover a configuração temporária do piloto. O atleta já pode consultar a prescrição e registrar o andamento da sessão.
5. **Complementar após o primeiro aceite.** A exportação de contexto permanece disponível para revisão do atleta. A entrada de fichas complementares, as automações e a distribuição Hypertro conservam suas próprias liberações. Elas ficam fora do caminho crítico inicial.

Consulte [Minha Semana](PLANEJAMENTO_SEMANAL.md) para a jornada do atleta e [homologação do planejamento](HOMOLOGACAO_PLANEJAMENTO.md) para a evidência já aceita.

## Verificação da candidata

Com Node.js 22, passaram a instalação pelo lockfile, os 72 testes, audit com zero vulnerabilidades, build e TypeScript. No HTTP local, o login retornou 200 e a área anônima redirecionou para o login com cache privado. A rota SisRUN retornou 401 sem bearer, 422 com checksum incorreto, 403 com outro PDF e 200 para o PDF aprovado, com uma chamada ao adaptador RPC simulado. A rota complementar ficou fechada em 503. A prova de reversão local confirmou preservação das tabelas de origem, recusa com dados novos ou dependências externas e remoção dos objetos candidatos vazios. A proteção parcial foi ensaiada em PostgreSQL descartável, em transação somente leitura com `pgcrypto`. A fixture foi cifrada com chave pública OpenPGP, teve SHA-256 calculado e foi recuperada com GnuPG. O recibo remoto e o arquivamento da janela ainda são critérios de aceite.

## Execução no ATHLOS em 14/12/2026

As três operações foram confirmadas no histórico Supabase. A API atribuiu as versões da tabela e os arquivos locais foram renomeados para coincidir com elas. O SHA-256 dos três arquivos e seus conteúdos de DDL foram preservados. Cada operação incluiu os limites de lock de 3 segundos e de execução de 60 segundos.

O manifesto antes e depois confirmou as contagens, colunas, constraints, grants e políticas das 17 relações anteriores inventariadas. As cinco tabelas novas estavam vazias, com RLS ativo e sem privilégios anônimos. A RPC valida o contexto pelo código e tem execução limitada ao papel de serviço entre os papéis verificados. A tabela de eventos Push também ficou restrita ao papel de serviço. Os manifestos detalhados permaneceram no workspace privado desta janela.

O Supabase respondeu `ACTIVE_HEALTHY`. O domínio público respondeu HTTP 200 e ambos os caminhos de ingestão de planejamento responderam HTTP 404 no deployment em produção. O próximo aceite é a prova HTTPS sintética autorizada no Preview protegido. O backup integral segue em paralelo.

## Preview protegido em 14/12/2026

A publicação manual pela integração da Vercel criou um Preview do commit `cdd3dd5`, com Node.js 22 solicitado para a compilação. O deployment concluiu o build em 55 segundos e ficou `READY`. A organização usa Hobby. O projeto continua com proteção SSO para Preview. A requisição anônima recebeu HTTP 302 para a autenticação da Vercel. A checagem com acesso autorizado encontrou login HTTP 200 com formulário, manifesto HTTP 200 e redirecionamento ao login na área privada sem conteúdo do atleta, com cache privado. Os receptores responderam HTTP 405 a GET. O POST com recibo depende da janela sintética.

No escopo Preview da branch `feature/planejamento-semanal`, já foram configurados `ATHLOS_PLANNING_INGEST_MODE=synthetic`, `ATHLOS_SISRUN_SYNTHETIC_SHA256` e `ATHLOS_SISRUN_SYNTHETIC_ATHLETE_NAME` com a fixture versionada. As quatro flags `ATHLOS_SISRUN_ENABLED`, `ATHLOS_WEEKLY_PLAN_ENABLED`, `ATHLOS_WEEKLY_PUSH_ENABLED` e `ATHLOS_REAL_IMPORTS_ENABLED` foram registradas como `false` nesse mesmo escopo. Essas configurações entram num novo deployment.

O proprietário autorizou a preparação da prova sintética no ATHLOS. Foi criado um registro Auth dedicado, com endereço reservado em `example.invalid`, sem senha, confirmação de e-mail ou identidade de login. A existência e a ausência inicial de documentos foram verificadas em leitura. O UID está configurado como `ATHLOS_SISRUN_SYNTHETIC_OWNER_ID` somente no Preview de `feature/planejamento-semanal`. A aprovação da conta se limita à prova de recibos.

As chaves de servidor existentes na Vercel são do tipo Secret. A documentação de variáveis compartilhadas informa que elas não aceitam escopo por branch. Para esta janela, configure `ATHLOS_SUPABASE_SERVER_KEY` com uma chave de servidor do ATHLOS obtida no cofre ou uma chave dedicada nas configurações de API do Supabase. Configure `ATHLOS_SISRUN_SYNTHETIC_TOKEN` com um token aleatório próprio de pelo menos 32 caracteres. Ambos entram como Secret em Preview da branch `feature/planejamento-semanal`. O executor atual não tem credencial de CLI ou vínculo de cofre para inserir esses dois valores diretamente. [Variáveis compartilhadas Vercel](https://vercel.com/docs/environment-variables/shared-environment-variables).

Depois do vínculo, publique um novo Preview com o modo sintético e habilite somente o receptor SisRUN nessa janela. No projeto Apps Script dedicado, sincronize [diagnostics.gs](../integrations/sisrun/diagnostics.gs) e preencha em Propriedades do script `SISRUN_SYNTHETIC_RECEIVER` com o endpoint `/api/integrations/sisrun` do novo Preview, `SISRUN_SYNTHETIC_TOKEN` com o mesmo token configurado na Vercel e `SISRUN_SYNTHETIC_VERCEL_BYPASS` com a autorização de automação desse Preview, quando exigida. Execute `proveSisrunSyntheticPreview` manualmente, com as flags do Apps Script desligadas. A função preserva o PDF versionado no Drive, lê os bytes do original, envia e reenvia o arquivo e só arquiva a entrada com SHA, recibo e idempotência confirmados. A rotina usa propriedades próprias de homologação e registra apenas o resultado sintético.

Passaram 13 testes Node.js 22 focados no SisRUN e nos modos de ingestão. O ensaio de Apps Script usa transporte e Drive simulados e cobre recusa HTTP, divergência no replay, recuperação e arquivamento único. A prova remota ainda depende dos dois secrets e da execução no Apps Script.

## Janela sintética SisRUN publicada em 14/12/2026

A Vercel confirmou a chave de servidor, o token e o UID sintético vinculados ao Preview da branch `feature/planejamento-semanal`. Também há duas entradas gerais de Preview, `ATHLOS_SUPABASE_SERVER_KEY` e `ATHLOS_SISRUN_SYNTHETIC_TOKEN`. O diagnóstico se limitou ao escopo e ao tipo das entradas. As variáveis de produção não foram editadas.

O [Preview sintético protegido](https://athlos-e8nh7jv69-brunodjesusferreira12-oss-projects.vercel.app/login) foi publicado no commit `b3cbec8` e ficou `READY`, com build de 52 segundos. O login respondeu HTTP 200 após autenticação da Vercel. O POST anônimo foi redirecionado para a autenticação da plataforma. A URL de produção continuou em `9119f0e`.

A URL exclusiva da janela aceita somente o modo sintético, com o hash da fixture e o UID autorizado. A expiração configurada é `2026-12-14T03:27:48Z`. O teste de regressão confirmou que a expiração é aplicada pelo mesmo deployment. Após o build, `ATHLOS_SISRUN_ENABLED` voltou a `false` para deployments posteriores da branch. A URL já publicada conserva a janela temporária do seu build.

A execução de `proveSisrunSyntheticPreview` precisa ocorrer no projeto Apps Script do proprietário. O ambiente desta sessão não oferece o conector de execução e o navegador compartilhado não iniciou. O aceite remoto exige o retorno com o SHA conhecido, recibo persistido no UID sintético, reenvio idempotente e confirmação de arquivamento. A publicação definitiva e a primeira semana usam as etapas já descritas no caminho crítico após esse aceite.

### Correção do pacote PDF no Preview

O POST chegou ao receptor e retornou HTTP 200. O Supabase confirmou o recibo sintético `1542f9cf-b653-4b3b-9a26-bea9f1c909e0` em revisão por `pdf_unreadable`, sem semana vinculada e sem sessões. O Apps Script rejeitou o arquivamento. A reprodução isolada com os arquivos rastreados pelo build confirmou a ausência do worker carregado dinamicamente pelo PDF.js. A inclusão de `pdf.worker.mjs` no pacote do receptor restaurou a extração em Node.js 22.

A nova execução usa o PDF sintético `semana-sintetica-v2.pdf`, SHA-256 `9ad027f445dd488b6637284d48e85a7dfbccb1a8f3f95a284a3e5558e7214f08`. O PDF preserva o conteúdo da amostra e tem um novo hash porque o receptor mantém o resultado da primeira importação para cada arquivo. O recibo anterior permanece registrado. Sincronize o `diagnostics.gs` atualizado, aponte `SISRUN_SYNTHETIC_RECEIVER` para a nova janela protegida e execute `proveSisrunSyntheticPreview` com as quatro flags desligadas. Um recibo em revisão agora produz `SISRUN_SYNTHETIC_REVIEW_REQUIRED` e mantém o item pendente.

O [Preview protegido do commit `7235fba`](https://athlos-hbd6xnw0o-brunodjesusferreira12-oss-projects.vercel.app) ficou `READY`. Um POST anônimo recebeu HTTP 302 da proteção Vercel. O build local em Node.js 22 incluiu o worker no rastreamento da rota, extraiu o mesmo texto nas duas fixtures e interpretou quatro sessões da nova amostra, sem motivos de revisão. Passaram 74 testes e a verificação TypeScript. A janela do deployment expira em `2026-12-14T04:01:50Z`. A configuração de Preview da branch já voltou a `ATHLOS_SISRUN_ENABLED=false` para futuros deployments, e a ingestão real continua desativada. A confirmação de recebimento, replay e arquivamento da nova fixture depende da execução no Apps Script.

### Expiração da janela e HTTP 503

A execução das 23h38 de Brasília retornou HTTP 503. A configuração lida da Vercel continha `2026-12-14T04:01:50.391Z` na variável `ATHLOS_PLANNING_SYNTHETIC_UNTIL`. O receptor recusou esse valor no teste de reprodução porque a política exige UTC no formato `YYYY-MM-DDTHH:mm:ssZ`. O Supabase ainda registrava somente o recibo anterior em revisão. Para abrir uma janela, configure a expiração sem milissegundos, confira a leitura do valor no escopo da branch e espere o deploy manual ficar `READY` antes de voltar a flag a `false` para builds posteriores. Um teste dirigido confirmou aceitação do formato corrigido, restrição ao SHA-256 aprovado e encerramento no horário configurado.

O [Preview corrigido do commit `9c8dcb2`](https://athlos-oc4bpiqtw-brunodjesusferreira12-oss-projects.vercel.app) ficou `READY` com expiração em `2026-12-14T04:10:02Z` e confirmou a proteção com HTTP 302 em POST anônimo. A configuração da branch voltou a desabilitar o receptor para futuros builds. A nova execução reutiliza o mesmo `diagnostics.gs`, o PDF sintético v2 e as credenciais já cadastradas. No Apps Script, atualize somente `SISRUN_SYNTHETIC_RECEIVER` para a rota `/api/integrations/sisrun` desse Preview.

## Aceite da prova HTTPS sintética SisRUN

Em 14/12/2026, às 07h39 de Brasília, o proprietário executou `proveSisrunSyntheticPreview` no [Preview protegido do commit `9540840`](https://athlos-qpvfnlp45-brunodjesusferreira12-oss-projects.vercel.app). O Apps Script confirmou o recibo `3b7787e3-8891-4dc4-b059-9446e33b4fda` para o SHA-256 da fixture v2, com `idempotent: true` e `archived: true`.

- O Supabase confirmou `imported` sem ressalvas, um único recibo no UID sintético autorizado e uma única revisão da semana de 14 a 20/12/2026, com quatro sessões. O registro persistiu às 10h39min03s UTC.
- O conector Drive confirmou que o PDF correspondente permanece privado em Originais com o SHA-256 esperado. Encontrou um único item do ensaio em Processados, confirmou a pasta pai por ID e não encontrou o item correspondente em Pendentes.
- A janela do deployment sintético expira em `2026-12-14T11:58:06Z`. A Vercel confirmou `ATHLOS_SISRUN_ENABLED=false`, `ATHLOS_WEEKLY_PLAN_ENABLED=false`, `ATHLOS_WEEKLY_PUSH_ENABLED=false` e `ATHLOS_REAL_IMPORTS_ENABLED=false` para novos deployments no Preview da branch. Os registros da prova foram preservados.

O domínio público estava em `9119f0e`, deployment de reversão `dpl_9TkGVTkXqkRJnfUQmxbUtXhjzL8W`. A primeira publicação deve manter os receptores novos fechados. O piloto real é uma janela separada para um único PDF autorizado e continua pendente.
