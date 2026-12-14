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

O domínio público estava em `9119f0e`, deployment de reversão `dpl_9TkGVTkXqkRJnfUQmxbUtXhjzL8W`. O piloto real é uma janela separada para um único PDF autorizado.

## Publicação definitiva em 14/12/2026

Com autorização do proprietário, `main` avançou por fast-forward para o commit homologado `093e363`. A publicação manual com ambiente Production e Node.js 22 ficou `READY` no deployment `dpl_A6Hsq3UHS2kbcXcXp4heAM2i4Cos`. O alias definitivo aponta para esse deployment. O anterior, `dpl_9TkGVTkXqkRJnfUQmxbUtXhjzL8W`, ficou preservado para reversão pela Vercel. A reversão do aplicativo pode ser feita sem desfazer as migrations aditivas. [Domínio definitivo](https://athlos-lake.vercel.app)

- O formulário de login e o manifesto retornaram HTTP 200. O manifesto declarou instalação em modo standalone e três ícones. A área privada sem sessão emitiu redirecionamento para o login e não renderizou a navegação privada. As rotas de exportação de contexto e ficha responderam HTTP 307 para o login. A área e as respostas dos receptores têm cache privado e `no-store`.
- SisRUN, planejamento complementar, Apple Saúde, Hypertro, relatórios e nutrição retornaram HTTP 503 com `integration_disabled` em produção. A ingestão real continua desativada. As automações e os dados existentes foram preservados.
- A conta já usada pelo proprietário está apta para autenticar e ainda não tem um registro de perfil preenchido. A consulta confirmou zero documentos sintéticos SisRUN nessa conta. A homologação anterior usou essa mesma conta para quatro recibos sintéticos que ainda podem aparecer nas telas de integração. Os registros vinculados identificados são um relatório, uma proposta nutricional, três observações e uma medição diária de energia. A remoção seletiva exige autorização própria e cópia de recuperação dessas fixtures. O login com a conta real, a recarga da sessão e a navegação autenticada no domínio definitivo dependem da confirmação do proprietário.

### Primeira semana assistida de 14 a 20/12/2026

1. O proprietário usa sua conta no domínio definitivo e completa o perfil em **Mais → Configurações → Perfil do atleta**, usando somente informações verificadas. Para conferir a sessão, recarrega a página e abre **Minha Semana**, **Relatórios** e **Mais → Sincronização**. O login e qualquer credencial permanecem no aplicativo ou no painel seguro.
2. **Captura confirmada.** O proprietário executou `captureSisrun` em 14/12/2026 às 10h23 de Brasília. O PDF permaneceu privado em Originais, com o item também privado em Pendentes. O checksum do arquivo baixado coincidiu com o autorizado. O parser aceitou a semana de 14 a 20/12 sem ressalvas, com três corridas prescritas, três marcações de musculação e um descanso.
3. A configuração em Production vincula o atleta e restringe o modo `pilot` ao SHA-256 autorizado. O token real exclusivo deve ser salvo como Sensitive em `ATHLOS_SISRUN_TOKEN` na Vercel e como `SISRUN_TOKEN` nas propriedades do Apps Script. Após verificar sua presença, configure `ATHLOS_PLANNING_PILOT_UNTIL` em UTC com segundos inteiros, com prazo de até duas horas, habilite `ATHLOS_SISRUN_ENABLED` e publique a janela. Preserve `ATHLOS_REAL_IMPORTS_ENABLED=false`, o planejamento complementar fechado e as configurações do piloto paralelo de Saúde e Hypertro. No Apps Script, use `SISRUN_RECEIVER=https://athlos-lake.vercel.app/api/integrations/sisrun` e `SISRUN_PILOT_SHA256` com o hash aprovado. Após a abertura, mantenha a captura desligada, habilite `SISRUN_DELIVERY_ENABLED` só para executar `deliverSisrun` manualmente e volte a flag a `false`.
4. Confira o recibo persistido, o UID de destino, a revisão e o hash. No app, **Minha Semana** deve exibir a prescrição SisRUN com as origens separadas. **Mais → Sincronização** deve mostrar a data da entrega e a revisão. Confirme o item em Processados. Se houver `review`, inspecione o motivo antes de reenviar. Encerre a entrega no Apps Script e retire a configuração temporária; o prazo também fecha o receptor.

Em 14/12, o deployment `dpl_HwaLjzAYNw3Ze4Xr5R3DSrRLVayM` abriu a janela no domínio definitivo até `17:01:59 UTC`, com o mesmo código de produção e apenas o SHA-256 real aprovado no receptor SisRUN. A sondagem sem bearer voltou HTTP 401 nesse receptor, e o planejamento complementar permaneceu fechado. A configuração da Vercel para futuros deployments já voltou a manter `ATHLOS_SISRUN_ENABLED=false`. Os pilotos de Apple Saúde e Hypertro mantiveram o estado anterior.

### Ativação por fonte após o SisRUN

- **Apple Saúde e Health Export Kit.** Escolha um único JSON real da pasta existente, em cópia privada para conferência. Use `npm run import:simulate -- <pasta privada>` para obter cobertura e rejeições sem persistir. Para a primeira entrega, use uma pasta de envio privada com apenas o arquivo aprovado, vinculando `ATHLOS_HEALTH_OWNER_ID` e um token exclusivo no receptor. Compare recibo, peso, energia e cobertura no ATHLOS antes de ampliar o período.
- **Hypertro.** Use uma cópia de um único JSON de treino executado e a função `syncAthlosHypertro` do ATHLOS, com vínculo e token próprios. Valide revisão e associação com a atividade observada antes de habilitar sincronização regular. A distribuição de fichas segue o canal já existente do Hypertro e exige recibo externo para reconciliação. O piloto SisRUN pode operar enquanto essa homologação continua.
- **ChatGPT e Apps Script.** Preserve as três rotinas atuais. Depois da primeira semana aceita, revise `/area/weekly-context` na conta do atleta. Publique um contexto minimizado no canal permanente `CONTEXT` somente após revisão. Valide leitura e confirmação antes de usar os canais `PLAN`, `EXCEPTION` e `DISTRIBUTION`. Para as rotinas diária, semanal e mensal, faça um ciclo manual de escrita na fila privada, recebimento e replay com o contrato atual, antes de atualizar horários ou ativar gatilhos. [Contrato e reconciliação](INTELIGENCIA_ESPORTIVA.md)

### Instalação do ATHLOS no iPhone

O proprietário confirmou a instalação em 14/12/2026. Quando um ícone abre o domínio definitivo com a barra de endereço e os controles do navegador, abra o menu **Compartilhar** nessa janela, escolha **Adicionar à Tela de Início** e abra o novo ícone. O aceite físico é a abertura sem as barras superior e inferior do navegador. A barra de status do iPhone e a navegação própria do ATHLOS continuam visíveis. A seção **Mais → Sincronização → Modo de abertura** complementa a conferência visual.

### Piloto com arquivos reais de Apple Saúde e Hypertro

Em 14/12/2026 foi selecionado um arquivo de cada exportador. A simulação local aceitou 73 registros sem conflitos internos, com seis registros parciais e cobertura observada de 2 a 11/12. As cópias ficam em pastas privadas separadas no Drive, com SHA-256 igual ao original. Preserve as pastas de exportação e mantenha os gatilhos desligados durante o primeiro envio. A conta de destino já foi identificada. O aceite depende de um recibo persistido por arquivo e da conferência da área do atleta.

O receptor de cada fonte deve apontar para o domínio definitivo, na rota `/api/integrations/health` ou `/api/integrations/hypertro`. Use a pasta privada correspondente do piloto em `ATHLOS_HEALTH_FOLDER` ou `ATHLOS_HYPERTRO_FOLDER` e o token de produção correspondente nas propriedades protegidas do Apps Script. Execute `syncAthlosHealth` e `syncAthlosHypertro` uma vez, separadamente. A admissão do piloto se limita aos SHA-256 dos arquivos conferidos, com a ingestão geral desligada. Após os recibos, confira a cobertura e só então avance para novos lotes e agendamento.

O deployment `dpl_EsZ9ScAoBjjnDsvtoGbVvWGJcrAr` manteve o código `5c4a931`, vinculou os dois receptores à conta do atleta e aplicou a lista com exatamente os dois hashes do piloto. `ATHLOS_REAL_IMPORTS_ENABLED` continua em `false`. A verificação HTTP confirmou login em 200, Apple Saúde e Hypertro em 401 sem token e os outros quatro receptores fechados. Os backups e a primeira entrega SisRUN continuam independentes deste piloto.

| Propriedade do Apps Script | Valor do piloto |
| --- | --- |
| `ATHLOS_HEALTH_FOLDER` | `1D3s4g6flQoNQdawSLg6OVNJKY01O8zja` |
| `ATHLOS_HEALTH_RECEIVER` | `https://athlos-lake.vercel.app/api/integrations/health` |
| `ATHLOS_HYPERTRO_FOLDER` | `1JidkNZ_k6YOJRQH0Rl3b-c1YBq2RpsEy` |
| `ATHLOS_HYPERTRO_RECEIVER` | `https://athlos-lake.vercel.app/api/integrations/hypertro` |

As quatro amostras privadas do SisRUN cobrem semanas de 16/11 a 13/12. O proprietário confirmou que a planilha de 14 a 20/12 chegou no Gmail. A captura manual deve usar `SISRUN_START_AT` imediatamente anterior ao recebimento da mensagem oficial, habilitar `SISRUN_CAPTURE_ENABLED` só para executar `captureSisrun` e manter `SISRUN_DELIVERY_ENABLED=false`. O PDF no Drive será conferido e terá seu hash aprovado antes de abrir a janela de entrega SisRUN.

As três automações esportivas do ChatGPT permanecem ativas no fluxo anterior. Elas passam ao fluxo novo por modalidade de relatório depois do primeiro recibo real e da validação da fila. Fichas complementares aguardam a semana SisRUN recebida e o contexto revisado. O dump integral está pendente do vínculo de `ATHLOS_SOURCE_DATABASE_URL` no cofre deste executor. [Roteiro do backup](BACKUP_OPERACIONAL_ATHLOS.md)

#### Diagnóstico do primeiro envio de Apple Saúde e Hypertro

As duas execuções de 14/12/2026 às 10h17 de Brasília terminaram com um item pendente. Os números de linha correspondem à versão anterior do script, que registrava HTTP e arquivamento apenas quando existia a pasta de falhas de Relatórios ou Nutrição. Ambos os arquivos do piloto continuam privados, cada um em sua pasta e com o SHA-256 aprovado. Os proprietários de produção e os dois hashes foram reconferidos. Os tokens sensíveis de produção continuam cadastrados, e os logs disponíveis da Vercel no intervalo não contêm registros que identifiquem a rejeição. A presença do token na Vercel não verifica o valor que o Apps Script utilizou.

1. No projeto **Apps Script do ATHLOS** que contém `syncAthlosHealth` e `syncAthlosHypertro`, substitua o conteúdo de `Código.gs` pelo [script versionado](../integrations/drive-sync.gs). A versão aparece no registro como `2026-12-14.2`. O projeto SisRUN é separado.
2. Execute `configureAthlosRealPilot` uma vez. A função aplica somente as pastas e URLs verificadas de Saúde e Hypertro. As propriedades sensíveis e os gatilhos permanecem com os valores existentes.
3. Execute `syncAthlosRealPilot` uma vez. Primeiro ele lê ambos os arquivos no Drive, confere os hashes e testa cada bearer com um corpo vazio e um checksum propositalmente inválido. Só envia os bytes reais da fonte que retornar o diagnóstico esperado. O reenvio explícito supera a espera anterior apenas para os dois arquivos aprovados e usa o mesmo identificador de exportação. Para diagnosticar sem enviar, use `checkAthlosRealPilot`.
4. Consulte **Registro de execução**. Cada linha contém versão, fonte, etapa, código e status HTTP. Os arquivos de Saúde e Hypertro ficam em suas pastas. O script só salva o recibo local depois de conferir o UUID e o hash retornados.

| Resultado | Leitura |
| --- | --- |
| `authentication / authenticated / 422` | O checksum incorreto da sondagem foi rejeitado após o bearer ser aceito. A sondagem não persistiu dados. |
| `authentication / unauthorized / 401` | O bearer do Apps Script divergiu do valor ativo no receptor. Confira somente a propriedade da fonte e o token Production no canal seguro. |
| `drive_read / file_unreadable` | O projeto Apps Script não conseguiu ler o arquivo. Confira a conta que executa o script e seu acesso à pasta privada. |
| `checksum / pilot_hash_mismatch` | O arquivo lido divergiu da cópia aprovada. Preserve o arquivo original e confira a pasta do piloto antes de repetir. |
| `transport / transport_error` | A solicitação não produziu resposta HTTP interpretável. Confira a autorização de solicitações externas do projeto Apps Script e a URL. |
| `receiver / preview_fixture_required / 403` | O receptor recusou o hash enviado na lista restrita do piloto. |
| `receiver / persistence_unavailable / 503` | O receptor chegou à camada de persistência e não obteve um recibo. |

#### Restabelecer a autenticação de Apple Saúde e Hypertro

O proprietário executou a versão `2026-12-14.2`. O Apps Script verificou as pastas, as URLs e os hashes nas duas fontes. A sondagem em Production devolveu `unauthorized` com HTTP 401 para ambas. Os tokens `ATHLOS_HEALTH_TOKEN` e `ATHLOS_HYPERTRO_TOKEN` em Production são sensíveis e foram cadastrados antes do deployment do piloto. As entradas de Preview são restritas à branch `feature/private-area`. Essa conferência usa metadados dos ambientes e a resposta do receptor. O valor guardado no Apps Script não está disponível para comparação direta.

### Republicação após a atualização dos tokens

O proprietário cadastrou tokens exclusivos para Saúde e Hypertro na Vercel Production e no Apps Script. A Vercel confirmou as duas atualizações como Sensitive. O único novo deployment, `dpl_GBWqArqSn8tJueHJfUA7JuBeUWTn`, foi criado após as alterações e promoveu o mesmo commit `5c4a931` ao domínio definitivo. As configurações de proprietário e dos hashes do piloto foram preservadas. A verificação no domínio confirmou login em HTTP 200, Saúde e Hypertro em HTTP 401 sem bearer e SisRUN, planejamento semanal, relatórios e nutrição em HTTP 503 com `integration_disabled`. A entrega autenticada e a persistência dependem da execução de `syncAthlosRealPilot` pelo proprietário.

## Aceite da primeira importação real SisRUN

Em 14/12/2026, às 12h25min57s de Brasília, o Supabase persistiu o recibo `2706afed-ab09-44a7-921c-2f4872fd51cb` com status `imported`. Semana de 14 a 20/12/2026, revisão 1, sete atividades, nenhuma ressalva e SHA-256 correspondente ao PDF autorizado. A conferência no Google Drive encontrou a entrada em Processados, com acesso privado. O PDF original foi preservado.

O domínio definitivo voltou ao deployment estável `dpl_EsZ9ScAoBjjnDsvtoGbVvWGJcrAr` para fechar a janela `dpl_HwaLjzAYNw3Ze4Xr5R3DSrRLVayM`. A publicação seguinte, destinada aos tokens de Saúde e Hypertro, manteve SisRUN fechado. O proprietário confirmou `SISRUN_DELIVERY_ENABLED=false` no Apps Script. A semana já persistida permanece acessível em Minha Semana.

Há uma fixture sintética antiga em Pendentes. O arquivo em Falhas tem o identificador da entrada sintética no nome e foi criado antes do recibo real. Ambos foram preservados. A rotina recorrente preparada exige origem Gmail validada e ignora entradas antigas sem comprovação de origem e fixtures de diagnóstico.

## Aceite dos pilotos reais de Apple Saúde e Hypertro

Em 14/12/2026, o Supabase confirmou o recibo Apple Saúde `186d48ca-4697-4115-af0c-78c8b2107bf4` às 12h44min48s de Brasília e o recibo Hypertro `fb41d0be-c803-4c27-91ad-75f20df149cb` às 12h44min51s. São 61 observações do Apple Saúde e um treino Hypertro. O vínculo dos dois recibos coincide com o proprietário do primeiro documento real SisRUN. As observações Apple Saúde abrangem 02 a 09/12 e incluem sono, movimento, HRV, amostras de HRV, frequência de repouso e treinos. Isso descreve as amostras encontradas. Cada painel continua informando as lacunas do período.

O inventário inicial do Drive encontrou 27 exportações Apple Saúde e 40 exportações Hypertro. A primeira simulação identificou 24 exportações antigas Hypertro que preenchiam referências de exercício ou ficha com `null`. O parser passou a preservar esses campos ausentes e a exigir os identificadores da sessão, do exercício e da série. A nova simulação aceitou os 67 arquivos, com 196 registros distintos, 205 repetições identificadas e zero conflitos na amostra. A cobertura observada abrange 51 dias entre 26/05 e 14/12/2026. Uma simulação não cria recibos.

Cada execução do histórico tenta até cinco arquivos de cada fonte. A contagem de recibos confirmados pode diferir do inventário por sobreposição ou revisões. Conflitos são registrados para análise. Preserve os originais e as pastas atuais do piloto. Na conta autenticada, a consulta que alimenta os painéis já retorna três pesagens, oito dias de energia, as 62 observações esportivas do piloto e a semana SisRUN.

### Instalação das duas rotinas na conta Google

1. No projeto que já executa `syncAthlosRealPilot`, substitua `Código.gs` por [integrations/drive-sync.gs](../integrations/drive-sync.gs). Preserve as propriedades atuais. Após a publicação das flags de histórico em Production, execute `startAthlosSportsHistory` uma vez. A função verifica pastas e receptores, habilita a rotina e envia o primeiro lote com os tokens atuais.
2. No projeto **ATHLOS — SisRUN e Planejamento Semanal**, substitua `capture.gs` por [integrations/sisrun/capture.gs](../integrations/sisrun/capture.gs). Preserve o manifesto e o cursor Gmail. Após confirmar o receptor recorrente, execute `startSisrunRecurring`. A função troca a seleção por hash pela seleção de novas entradas marcadas como provenientes de Gmail e faz uma execução.
3. Em **Gatilhos → Adicionar gatilho**, escolha `syncAthlosSportsHistory` no primeiro projeto e `syncSisrunRecurring` no segundo. Em ambos selecione **Baseado no tempo → Temporizador de hora → A cada hora**. Crie um gatilho por projeto. O painel de gatilhos evita adicionar escopos OAuth aos scripts.
4. Em **Execuções**, confira o resumo por fonte. No aplicativo, compare **Sincronização**, **Desempenho**, **Recuperação** e **Minha Semana** após a confirmação de novos recibos. Para pausar o histórico, defina `ATHLOS_SPORTS_HISTORY_ENABLED=false`. Para pausar SisRUN, desligue as flags de captura e entrega.

O rollback do deployment preserva os recibos já confirmados. A configuração anterior mantém a ingestão geral desligada.

### Primeira entrega de relatório real

Um relatório diário real, baseado na prescrição SisRUN e na cobertura confirmada dos pilotos, foi preparado em Pendentes na fila privada. No projeto `Código.gs`, execute `configureAthlosReportsProduction` para vincular a fila ao domínio definitivo. Mantenha o token se ele já corresponde a `ATHLOS_REPORTS_TOKEN` de Production. Execute `syncAthlosReports` uma vez e confira o recibo e a movimentação para Recebidos. A migração das tarefas existentes do ChatGPT começa depois desse recibo. A primeira entrega mensal e semanal deve usar os períodos e os IDs do contrato descrito em [Inteligência esportiva](INTELIGENCIA_ESPORTIVA.md#primeira-semana-real-e-transição-das-rotinas-do-chatgpt).

### Acompanhamento dos acionadores

O proprietário confirmou em 14/12/2026 os acionadores horários `syncAthlosSportsHistory` e `syncSisrunRecurring`. A primeira conferência seguinte encontrou somente os recibos dos pilotos de Saúde e Hypertro. As saídas `history_summary` das execuções do Apps Script distinguem arquivos elegíveis, tentativas, recebimentos, adiamentos e falhas por fonte. Os registros de aplicação da Vercel mostram mensagens emitidas pelo runtime e oferecem cobertura parcial das requisições.

O token de relatórios foi corrigido às 13h11min37s de Brasília, depois da criação do deployment que estava ativo às 13h03min04s. O domínio definitivo passou a servir `dpl_4iVgKX97MabuDXCQnomhf8tojEVX`, com o mesmo código e a configuração de produção atualizada. A entrega autenticada segue pendente. Uma rejeição registrada pelo Apps Script define retentativa de uma hora por arquivo. Republicar o receptor não apaga esse intervalo.

O `Código.gs` versão `2026-12-14.4` permite que o acionador já instalado também processe a fila de relatórios quando `ATHLOS_REPORTS_RECEIVER` aponta para o domínio definitivo. O acionador SisRUN também processa os canais permanentes semanais quando `ATHLOS_PERMANENT_ENABLED` e `WEEKLY_DELIVERY_ENABLED` estiverem ativos. Preserve os acionadores existentes e o estado de revisão dos planos.

1. No projeto Apps Script de Saúde e Hypertro, abra **Configurações do projeto → Propriedades do script**. Atualize somente `ATHLOS_HEALTH_TOKEN` e `ATHLOS_HYPERTRO_TOKEN`, cada um com o respectivo segredo de Production guardado no cofre. Preserve as pastas, os hashes, os destinatários e as demais propriedades.
2. Execute `syncAthlosRealPilot` uma vez. Em cada fonte, `authentication: authenticated` com HTTP 422 é o resultado esperado da sondagem de checksum. A função então envia o arquivo validado e só grava o recibo local após a confirmação remota. Verifique os recibos no Supabase.
3. Se o cofre não tiver um dos segredos de Production, rotacione somente a credencial indisponível. Grave o novo valor como Sensitive em Production e copie-o para a propriedade de mesmo nome no Apps Script. Publique um único deployment para carregar os valores atualizados. Se houver uma janela SisRUN ativa, conclua a entrega antes desse deployment para preservar a janela. Os tokens de Preview, SisRUN e das demais integrações permanecem nos seus próprios escopos.

A planilha real do SisRUN já está privada em Originais, com o item correspondente em Pendentes. A entrega usa a janela SisRUN dedicada. A fila de relatórios estava sem pendências na conferência. As automações atuais e os gatilhos novos conservam a configuração anterior enquanto os primeiros recibos reais são verificados.
