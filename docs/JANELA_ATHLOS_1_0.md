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
2. **Preparar a candidata e checar HTTPS.** Publicar o commit de liberação em Preview protegido, com rotas fechadas por padrão. Conferir login, acesso privado e isolamento. Em janela sintética autorizada, usar os hashes e tokens separados da homologação para comprovar recusa sem autorização, recibo persistido, replay e arquivamento. Preservar as evidências locais e os testes de iPhone já aprovados. Promover o artefato autorizado com os receptores fechados.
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

Para o recibo SisRUN, faltam a chave de servidor autorizada do ATHLOS (`ATHLOS_SUPABASE_SERVER_KEY`), um UID exclusivamente sintético (`ATHLOS_SISRUN_SYNTHETIC_OWNER_ID`) e um token exclusivo (`ATHLOS_SISRUN_SYNTHETIC_TOKEN`). Guarde as credenciais no painel protegido da Vercel, restritas ao Preview da branch. A execução pelo Apps Script também precisa de acesso programático ao Preview protegido, com o token SisRUN em Script Properties e autorização Vercel apropriada. Use o PDF versionado, confirme o recibo antes do arquivamento, reenvie a mesma fixture para conferir idempotência e feche a etapa após a prova. Para solicitar a prova no Supabase definitivo, identifique e autorize a conta sintética da janela.
