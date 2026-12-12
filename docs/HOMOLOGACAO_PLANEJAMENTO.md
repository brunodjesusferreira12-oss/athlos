# Homologação do planejamento semanal

## Ambientes

A branch `feature/planejamento-semanal` parte do redesign com os refinamentos de Relatórios e Nutrição. As três migrations SisRUN e planejamento devem ser testadas em banco isolado antes de aplicação remota. O Preview de interface conserva as flags de ingestão real, receptores e Push semanal em `false`. O banco remoto precisa da migração homologada para disponibilizar Minha Semana com persistência.

## Critérios para liberar

- Conferir os dois anexos privados como amostras de formato, validar outras semanas e produzir fixtures sem dados do atleta.
- Homologar a execução no Apps Script com autenticação, limites, original conservado, recibo, replay e exceção. Revisar as permissões e o acesso do conector.
- Homologar conta, RLS, migrations, backup e rollback em ambiente isolado. Ativar primeiro por fixture autorizada e verificar a persistência e a exibição.
- Confirmar a escrita do ChatGPT na fila, completude das fichas, recibos dos dois destinos, replay parcial e proteção de treino executado. Testar indisponibilidade e ausência de contexto.
- Verificar entrega Web Push com mensagem genérica em iPhone e deduplicação por recibo confirmado. O envio está desativado por padrão.
- Aprovar explicitamente a ativação dos gatilhos e a primeira importação real após os passos acima.

Para interromper o processamento, desative as duas flags do Apps Script e as flags de ingestão específicas no Vercel. Preserve originais, recibos e revisões para análise e retomada.

## Evidências desta rodada

- [Preview protegido](https://athlos-ojlrtmoce-brunodjesusferreira12-oss-projects.vercel.app/login) em READY no deploy `dpl_B2aQkMrvodMJXKWerDMG8pGbFMng`. O acesso anônimo redirecionou para autenticação. O acesso autorizado confirmou o login HTTP 200. O deploy usa o commit de aplicação `e284984`.
- Node.js 22 com 48 testes automatizados, oito suítes SQL, TypeScript e build. A auditoria npm reportou zero vulnerabilidades.
- O ensaio com Next.js, GoTrue, PostgREST e Postgres locais confirmou PDF válido, autorização inválida, checksum incorreto, reenvio com o mesmo recibo, PDF ilegível em revisão, recebimento complementar e conflito de revisão. A captura Apps Script também foi exercitada com serviços simulados, incluindo replay, falha HTTP e arquivamento condicionado ao checksum.
- Chromium verificou a navegação até Minha Semana, a estrutura com repetições, a ficha complementar, a persistência da situação e a exportação autenticada. A tela foi verificada de 320 px a desktop. [iPhone emulado](planejamento/minha-semana-iphone.jpg) e [desktop](planejamento/minha-semana-desktop.jpg).
- Os dois PDFs privados mencionados pelo proprietário não estavam acessíveis no workspace desta rodada. A avaliação do formato usa exclusivamente a fixture sintética. O caminho Gmail e Drive aguarda homologação com os anexos autorizados e o Apps Script real.

O aceite visual definitivo dos 12 critérios foi registrado em [REDESIGN_ACCEPTANCE.md](REDESIGN_ACCEPTANCE.md). O transporte complementar e o contexto de monitoramento foram preparados para a sequência PL-04 e PL-05. A validação de leitura e escrita com o ChatGPT, a conferência dos PDFs privados e o comprovante operacional do Hypertro seguem como critérios da PL-06.

## Validação adicional após o aceite visual

- O [Preview protegido atualizado](https://athlos-2elaip26e-brunodjesusferreira12-oss-projects.vercel.app/login) executa `5c7ea37`. A Vercel registrou READY, redirecionamento HTTP 302 para o acesso anônimo e HTTP 200 para o login via acesso autorizado.
- Passaram 52 testes Node, oito suítes SQL, build e TypeScript em Node.js 22. A auditoria npm reportou zero vulnerabilidades.
- Chromium e Supabase local confirmaram a associação de distribuição parcial a uma sessão persistida, replay com o mesmo recibo, recusa de sessão desconhecida e exportação de situação no recorte diário. O download autenticado da ficha sintética foi validado pelo parser original do Hypertro, commit `23aa1d0`.
- A fila complementar passou por ensaio simulado de recibo incompatível, pausa de reenvio, revisão conflitante e arquivamento após recibo confirmado. A configuração externa permanece pendente.

## Roteiro operacional isolado

### Amostras e auditoria

A pasta privada **ATHLOS — Amostras privadas SisRUN (homologação)** foi criada no Meu Drive. A conferência de permissões indicou somente o proprietário. Ela é uma área de entrega das amostras autorizadas. Preserve-a fora das pastas que alimentam filas operacionais. Os anexos da conversa não estavam materializados no workspace. Se os PDFs enviados forem impressões do Gmail, inclua também os anexos originais `documento.pdf` de semanas distintas.

A auditoria offline usa o mesmo extrator e parser do receptor. Em uma máquina autorizada, use Node 22, insira o nome esperado no ambiente sem gravá-lo no histórico e rode o comando abaixo com os caminhos locais dos PDFs. O relatório tem apenas contagens e motivos. Ele não imprime datas concretas, nomes, textos ou caminhos, nem conecta ao Supabase. Para conferir valores exatos, compare localmente o texto extraído com a página original e registre no checklist somente cobertura e discrepâncias anonimizadas.

```bash
read -rs ATHLOS_SISRUN_ATHLETE_NAME
export ATHLOS_SISRUN_ATHLETE_NAME
node scripts/audit-sisrun-pdf.mts /caminho/privado/semana-a.pdf /caminho/privado/semana-b.pdf
unset ATHLOS_SISRUN_ATHLETE_NAME
```

Conferir por atividade as datas, modalidades, zona, pace, velocidade, unidades, distância planejada e executada, duração, repetições, recuperação e observações. Registros com o marcador de sincronização devem ser `synced` e não entrar no cálculo de revisão da prescrição. Um resultado `review` exige classificar o motivo antes de liberar o formato.

### Banco e reversão

Use um projeto ATHLOS isolado de homologação com capacidade já incluída no plano. O inventário do conector nesta rodada mostrou ATHLOS operacional e HYPERTRO-STAGING inativo. Aplique as alterações apenas em um destino ATHLOS de homologação explicitamente identificado. Use valores de conexão e credenciais nos mecanismos seguros do ambiente.

1. Confirme o identificador do projeto e a versão das migrations anteriores. Guarde um backup pré-migration em armazenamento privado e faça uma restauração de prova em banco separado. Para dumps gerenciados, utilize os comandos suportados pelo Supabase para o projeto, separados por esquema e conteúdo conforme necessário.
2. Aplique em sequência `20261211220000_sisrun_weekly_planning.sql`, `20261211220100_weekly_training_tracking.sql` e `20261211220200_weekly_planning_push.sql`. Verifique RLS, grants, função de recepção e chaves compostas.
3. Use dois atletas sintéticos. Autorize apenas o SHA-256 das fixtures de teste em `ATHLOS_PREVIEW_APPROVED_SHA256`. Configure no Preview os pares específicos `ATHLOS_SISRUN_OWNER_ID`, `ATHLOS_SISRUN_TOKEN`, `ATHLOS_WEEKLY_PLAN_OWNER_ID` e `ATHLOS_WEEKLY_PLAN_TOKEN`, mais `ATHLOS_SISRUN_ATHLETE_NAME` com o valor sintético e a chave de servidor do projeto de homologação. As flags de receptor podem ser habilitadas só no ensaio isolado. Ingestão real, gatilhos e Push ficam desligados.
4. Valide reenvio idempotente, semântica duplicada, revisão conflitante, isolamento e visibilidade na interface. Em falha, desligue os receptores, preserve o estado para análise e restaure a cópia anterior em destino separado antes de qualquer troca do ambiente.

O ensaio local em PostgreSQL 17 criou um backup antes das três migrations, restaurou essa versão sem as tabelas novas, aplicou as migrations e restaurou um segundo backup com o recibo sintético. Oito suítes SQL passaram no banco restaurado.

### Apps Script independente

No editor do Apps Script, crie um projeto novo. Em **Configurações do projeto**, marque a exibição de `appsscript.json` e copie o manifesto versionado. Adicione `capture.gs`, `weekly-queue.gs` e `diagnostics.gs`. Em **Serviços**, confirme Gmail API v1 e Drive API v3. Se usar projeto Google Cloud próprio, habilite as duas APIs nele. Revise as permissões `gmail.readonly`, `drive.file` e requisições externas. Mantenha a lista de gatilhos vazia.

1. Execute `configureSisrunFolders` e `configureAthlosWeeklyQueue`. Os IDs das pastas são preenchidos nas propriedades. Execute `checkSisrunConfiguration` e confira o acesso às pastas e o estado desligado.
2. Nas Propriedades do script, defina `SISRUN_START_AT` com a data ISO de corte e configure `SISRUN_RECEIVER`, `SISRUN_TOKEN`, `WEEKLY_RECEIVER` e `WEEKLY_TOKEN` para o Preview sintético. Quando a proteção exigir, defina os bypasses correspondentes em `SISRUN_VERCEL_BYPASS` e `WEEKLY_VERCEL_BYPASS`. Os caminhos são `/api/integrations/sisrun` e `/api/integrations/weekly-planning`.
3. Execute `probeSisrunReceivers`. Com os receptores de homologação prontos, ambos devem retornar HTTP 422 e `checksumProtected: true`. O probe envia checksum propositalmente inválido e não grava recibos. HTTP 503 indica receptor desativado ou incompleto. HTTP 401 ou redirecionamento exige conferir token ou proteção.
4. Para preparar o ensaio de PDF, disponibilize a fixture sintética do repositório num arquivo que o projeto consiga ler e preencha `SISRUN_SYNTHETIC_FILE_ID`. Execute `stageSisrunSyntheticFixture`. A função confere o SHA-256 versionado antes de montar a entrada. Ela não consulta Gmail nem envia ao receptor.
5. Execute `deliverSisrun` e `deliverAthlosWeeklyQueue` manualmente apenas na configuração sintética, com suas flags de entrega temporariamente habilitadas. Confira o mesmo recibo no replay, o original intacto, as entradas em Recebidos ou Processados e estados de Falhas e Revisão. Termine com `SISRUN_CAPTURE_ENABLED=false`, `SISRUN_DELIVERY_ENABLED=false` e `WEEKLY_DELIVERY_ENABLED=false`.

### ChatGPT e Hypertro

A primeira rodada deve usar uma cópia sintética da exportação semanal e a fila privada de homologação. Em uma conversa isolada, solicite o JSON `weekly_plan` v1, com o `week_id` da revisão, IDs estáveis de plano e sessão, duração prevista, exercícios completos e justificativa de exceções quando faltarem informações. Confira o JSON e confirme que a conta consegue escrever `athlos-weekly-<id>-r<revisão>.json` em Pendentes com visibilidade para o projeto Apps Script. A existência de uma automação ativa de análise não comprova essa capacidade.

No ATHLOS, confirme a ficha e baixe o arquivo `prescription-<uuid>-r<revisão>.json`. Use exclusivamente a fila **staging** do Hypertro, com piloto sintético e projeto de prescrições habilitado nesse ambiente. Confira o recibo de caixa de entrada sem aprovar o treino nem criar treino executável na conta operacional. Se o ATHLOS confirmar antes do Hypertro, registre `distribution_receipt` com recibo do ATHLOS e `hypertro_receipt:null`, reenvie apenas a ficha do Hypertro com os mesmos bytes e registre nova revisão do comprovante com o recibo real. Preserve a associação à mesma sessão e confira o replay do comprovante.

O ensaio local usou HTTP e persistência real do ATHLOS e um destino Hypertro simulado com o parser original `23aa1d0`. Verificou indisponibilidade HTTP 503, recuperação, mesma identidade de ficha na repetição, uma única entrada no destino simulado e dois comprovantes históricos no ATHLOS. A confirmação remota do Hypertro segue pendente com o staging inativo. As três automações existentes do ChatGPT ficam intactas até o aceite deste ensaio remoto.

O [Preview protegido desta rodada](https://athlos-8av6v5ij8-brunodjesusferreira12-oss-projects.vercel.app/login) está READY em `c74db08`. O acesso sem sessão recebeu HTTP 302 e o login via acesso autorizado recebeu HTTP 200. A consulta somente leitura ao banco remoto ATHLOS confirmou que as três tabelas principais da etapa ainda não existem ali. A prova dos receptores com persistência e RLS foi local. Passaram 55 testes Node, oito suítes SQL, build e TypeScript. A auditoria npm reportou zero vulnerabilidades.

## Conferência privada dos quatro PDFs SisRUN e do comprovante Gmail

As quatro planilhas originais de semanas distintas foram extraídas localmente com PDF.js e reconhecidas após a adaptação do parser ao layout tabular. O ensaio comparou contagens dos rótulos extraídos com os originais. A conferência inclui uma planilha de duas páginas e uma semana que cruza meses. A fixture de regressão versionada é sintética e testa também a virada de ano. Os PDFs, os textos extraídos, os nomes e as datas das amostras não foram versionados nem enviados aos receptores.

| Item verificado | Resultado |
| --- | ---: |
| Semanas distintas | 4 |
| Sessões prescritas de corrida | 12 |
| Marcações de musculação sem ficha | 12 |
| Dias de descanso | 4 |
| Registros adicionados automaticamente | 7 |
| Grupos de repetição | 5 |
| Recuperações identificadas | 5 |
| Faixas de pace, faixas de velocidade e zonas de intensidade | 25 de cada |
| Totais prescritos com unidade ausente no cabeçalho da atividade | 2 |

Foram observados progressivo, intervalado, longo, rodagem leve, fartlek e prova. Os sete registros sincronizados incluem corrida, natação e linhas sem modalidade declarada. Todos ficaram fora da identidade semântica da prescrição. A extração mantém o valor decimal integral e representa a unidade ausente como `null`. Mantém os blocos com zonas, faixas e descrições, além dos limites de duração quando informados. O comprovante Gmail confirma remetente `naoresponda@sisrun.com.br`, assunto `Planilha de Treinos` e anexo `documento.pdf`. DMARC permanece obrigatório no capturador e precisa ser comprovado na mensagem original via Gmail API.

A próxima etapa é o teste manual em ambiente remoto isolado com fixtures autorizadas, conforme o roteiro anterior. O projeto operacional e os gatilhos continuam fora do ensaio.

Após a adaptação, passaram 59 testes Node, oito suítes SQL, build e TypeScript. A auditoria npm apontou zero vulnerabilidades. O [Preview protegido com o parser tabular](https://athlos-7x8ipqk88-brunodjesusferreira12-oss-projects.vercel.app/login), em `e6ead1f), ficou READY. Verificaram-se HTTP 302 para acesso anônimo e HTTP 200 para o login via acesso autorizado. O diagnóstico Gmail independente foi versionado em `904d63f`. Nenhuma migration remota foi aplicada e nenhum dado real foi persistido.

## Homologação real do Apps Script em 12/12/2026

O proprietário criou, configurou e autorizou o projeto independente **ATHLOS — SisRUN e Planejamento Semanal** na conta Google. Confirmou sucesso de `configureSisrunFolders` e `configureAthlosWeeklyQueue`. O diagnóstico indicou 11 de 11 pastas acessíveis, `cutoffConfigured: true`, `captureEnabled: false`, `deliveryEnabled: false` e `weeklyEnabled: false`.

O diagnóstico Gmail retornou `{"checked":2,"senderMatches":2,"subjectMatches":2,"alignedDmarc":2,"eligiblePdfMessages":2}`. Os anexos reais chegaram como `application/octet-stream`. O código versionado aceita esse MIME e `application/pdf` para `documento.pdf` com `attachmentId`. O fluxo de captura continua exigindo tamanho, assinatura binária `%PDF-`, remetente e DMARC. O SHA-256 continua sendo calculado e conferido na entrega e no recibo.

A revisão da API avançada Drive v3 verificou quatro formas de chamada. Pastas usam `Files.create(metadata)`. PDFs e registros JSON usam `Files.create(metadata, blob, options)`. Alterações de metadados e movimentações usam `Files.update(metadata, id, null, options)`. Leituras usam `Files.get(id, options)` e buscas usam `Files.list(options)`. As regressões locais cobrem as 11 criações sem mídia, nova execução sem duplicação, ambos os MIME e rejeição de remetente, DMARC, tamanho ou assinatura incompatíveis.

### Configuração ainda necessária para o ensaio remoto

A consulta ao conector encontrou o ATHLOS operacional e nenhuma branch de banco desse projeto. O Preview da branch `feature/planejamento-semanal` continua protegido, com configuração própria. O destino de dados do ensaio precisa ser um projeto ATHLOS isolado e sem custo adicional. Não use o ATHLOS operacional nem projetos Hypertro como destino.

1. Identifique o projeto de homologação sem custo adicional e o UID do atleta sintético. Se for necessário criar um projeto, indique a organização Supabase para verificar o custo antes do provisionamento.
2. Depois da identificação, o executor pode conferir o backup, aplicar as três migrations já ensaiadas, configurar as flags e apontar exclusivamente o Preview da branch para o projeto isolado. Use a referência do projeto, chave pública, chave de servidor e segredos dedicados aos dois receptores no ambiente protegido. Preserve `ATHLOS_REAL_IMPORTS_ENABLED=false` e `ATHLOS_WEEKLY_PUSH_ENABLED=false`.
3. Sincronize `capture.gs` e `weekly-queue.gs` versionados no projeto autorizado. Preserve as propriedades existentes. Quando o executor informar os endpoints do Preview isolado, configure `SISRUN_RECEIVER`, `WEEKLY_RECEIVER`, os respectivos tokens e, se exigidos pela proteção do Preview, os bypasses. Use o editor de propriedades para os segredos. Execute `probeSisrunReceivers` com as três flags do Apps Script desligadas. Em seguida, siga o roteiro de fixture e confirmação de recibo. A fixture PDF já versionada tem SHA-256 `c9e9efd10238384a62e0e543146c0879b34982d79d7b309b2311e08de02777ea`.

## Viabilidade de staging sem custo em 12/12/2026

O conector Supabase retornou valor-base de **0 por mês** para projeto na organização Free e **0,01344 por hora** para uma branch. A consulta de preço de projeto não informa disponibilidade de vaga. O [plano Free do Supabase](https://supabase.com/docs/guides/platform/billing-on-supabase) prevê dois projetos gratuitos nas organizações em que a conta é proprietária ou administradora. ATHLOS e HYPERTRO já constam ativos na organização. Os dois projetos inativos foram mantidos como estavam. A consulta somente leitura ao ATHLOS confirmou a ausência das três tabelas de planejamento verificadas anteriormente.

A homologação sem mensalidade segue com Next.js, GoTrue, PostgREST e PostgreSQL isolados no workspace, fixtures sintéticas e backup e restauração exercitados localmente. Esse ambiente cobre os receptores, a persistência, RLS, reenvio e cenários de distribuição. Para os ensaios de interface, manter o Preview Vercel protegido existente e a ingestão desligada. Essa combinação deixa pendente o teste real Apps Script para um receptor remoto com persistência isolada.

Se surgir um host já disponível, sem custo marginal, é possível hospedar a mesma pilha isolada e expor apenas o HTTPS do receptor com autenticação, sem acesso aos bancos operacionais. Antes desse ensaio, confirmar o host, a proteção, os limites e o destino Supabase do Preview. Uma organização Free adicional na mesma conta não amplia a franquia documentada.

Na revalidação da alternativa local passaram 61 testes Node, oito suítes SQL e o ensaio Chromium dos dois receptores com fixtures sintéticas. O Preview protegido redirecionou o acesso anônimo para autenticação. Nenhum projeto existente foi alterado e nenhuma migration remota foi aplicada.

## Encerramento sem custo — plano de ensaio

### HTTPS para a pilha isolada

Ensaio em 12/12/2026 no portal HTTPS do workspace. O serviço temporário respondeu HTTP 204 localmente com cabeçalho de prova. Pelo portal, um cliente sem sessão da plataforma recebeu HTTP 401 antes de chegar à aplicação. O portal é pessoal e não forneceu autenticação compatível com o Apps Script. Os serviços do banco de teste continuam em loopback. Nenhuma porta do PostgreSQL foi publicada.

A primeira opção permanece viável se houver host já disponível, sem custo adicional, com HTTPS de confiança pública e acesso a partir do Apps Script. Nessa máquina, use banco e Auth descartáveis, usuários sintéticos e bind local para PostgreSQL, GoTrue e PostgREST. Publique somente os dois POSTs de homologação por proxy reverso, mantenha bearer dedicado por rota, limite de corpo, allowlist de SHA-256 e nenhuma credencial operacional. Critérios de aceite são HTTP 401 sem token, HTTP 422 no diagnóstico autenticado, recibo persistido com fixture e igualdade no replay. Encerre o listener e revogue os tokens após a janela. O host e a exposição HTTPS desse ensaio ainda precisam ser confirmados.

### Fallback no ATHLOS definitivo

O inventário somente leitura encontrou **uma conta**, cinco recibos, um relatório e sua leitura, um plano nutricional, três observações esportivas, um registro de energia diária e uma inscrição Push. Esses totais não atribuem origem nem descartabilidade aos registros. Aplique os seguintes controles antes de qualquer alteração remota.

1. **Inventário e autorização.** Capture contagens exatas das tabelas públicas e Auth, inventário de Storage, versões de migrations, políticas, grants e flags. Registre a janela e obtenha aprovação específica para migrations, criação das contas sintéticas, janela de testes e rotina de limpeza. A autorização de um item não concede permissão para os demais.
2. **Backup e restauração.** Faça backup integral com os meios suportados no plano e guarde-o criptografado em ambiente autorizado. Inclua esquema e dados, Auth, objetos Storage existentes e inventário seguro de configuração e segredos necessários para restauração. Faça restauração em instância separada com controle de acesso e verifique contagens, políticas e leitura de registros por proprietário. O ensaio anterior restaurou somente backups sintéticos locais. Se o backup integral gerenciado e sua restauração não puderem ser comprovados sem custo, suspenda o fallback.
3. **Migrations e isolamento.** Revise `20261211220000`, `20261211220100` e `20261211220200` contra o esquema de destino. Delimite duas contas sintéticas permanentes exclusivas para o ensaio e seus UIDs. Vincule os receptores apenas à conta sintética principal. Valide acesso do proprietário, isolamento cruzado, bloqueio anônimo e ausência de grants públicos para RPC e escrita. Preserve as configurações da conta existente.
4. **Janela de teste.** Use Preview protegido, conta sintética, tokens exclusivos dos dois receptores e hashes aprovados das fixtures. Habilite os receptores de teste somente na janela autorizada. Preserve `ATHLOS_REAL_IMPORTS_ENABLED=false`, Push semanal desligado, cadastro público desligado e todos os gatilhos parados. Execute manualmente os probes e as duas entregas sintéticas. Registre UIDs sintéticos, IDs de recibos, hashes, horários e replay sem gravar segredos.
5. **Reversão e limpeza.** Primeiro desligue os receptores de ensaio, revogue seus tokens e retire as configurações de Preview. Confira e exporte, em modo somente leitura, os IDs e as contagens abrangidas pelo manifesto sintético. Exclua apenas os IDs comprovados e vinculados aos UIDs autorizados, em transação e na ordem das dependências. Valide contagens e políticas pós-ensaio. Se houver divergência, aborte a limpeza. Exclusão de contas sintéticas é uma ação separada e exige aprovação após checar efeitos em cascata. Se a reversão exigir restauração, restaure em destino separado e aprove a reconexão somente após comparar com o inventário pré-ensaio. Preserve os registros operacionais e a trilha do ensaio.

### Drive sem entrega

- O conector ChatGPT criou a [pasta privada de ensaio](https://drive.google.com/drive/folders/1M0sjwUDasbTDVV1XasINhYkiywTP_a4f) e gravou `athlos-drive-visibility-probe.json`. A inspeção confirmou compartilhamento restrito ao proprietário, pasta pai, MIME application/json e SHA-256 `ab3a729b16ffe69c1c1ca9bda30ac21290f58b861b88a35be4346f5b2b4f5794`. O teste comprova escrita do conector naquela pasta. Escrita programada e leitura pelo projeto Apps Script são testes distintos.
- No projeto Apps Script autorizado, sincronize `capture.gs` e `diagnostics.gs` e preserve as três flags desligadas. Configure `WEEKLY_VISIBILITY_PROBE_FILE_ID=1UlRxRHS1b6QqRp2JTbFWsAaRra1F7xG3` e execute `probeAthlosDriveFileVisibility`. O resultado esperado é `{"accessible":true,"approvedFixture":true}`. Se houver recusa, verifique a concessão específica ao projeto com o escopo `drive.file` antes de considerar qualquer ajuste de permissões.
- Para a prova de preservação, aponte `SISRUN_DRIVE_ONLY_PROBE_FOLDER_ID` para a pasta de ensaio privada. Se o projeto não puder acessá-la, omita a propriedade e execute `configureSisrunDriveOnlyProbeFolder` para criar a pasta de ensaio sob as credenciais do script. Execute `probeSisrunPreservePdf` duas vezes. O primeiro ensaio espera `preserved:true` e `deliveryAttempted:false`. A repetição espera também `reused:true`. A rotina valida remetente, DMARC, nome, tamanho e assinatura, grava no máximo um PDF na pasta dedicada e compara o SHA publicado pelo Drive. Ela não cria item em Pendentes nem escreve no ATHLOS.

### Contexto semanal e recibo Hypertro

Para preparar a disponibilização automática do contexto, conserve a exportação autenticada do atleta e a pasta `WEEKLY_CONTEXT` de revisão. Primeiro, publique um contexto sintético v1 e confirme que o ChatGPT consegue ler exatamente a revisão disponibilizada e escrever a resposta na pasta de ensaio. Na etapa operacional, um publicador dedicado deverá depositar somente contextos já aprovados, com identidade estável por semana e revisão e hash do conteúdo, usando acesso mínimo ao Drive. O consumidor consulta essa fila privada, processa idempotentemente e deixa a automação atual intacta até o aceite. A publicação automática e o consumo programado ainda não estão habilitados.

O receptor Hypertro foi ensaiado localmente com o parser original e um destino simulado, incluindo falha parcial e replay. Para obter recibo real fora da operação, use uma instância descartável com o receptor e a fila de prescrições Hypertro apontados para um banco sintético separado, ou staging já disponível com autorização específica. O staging conhecido consta inativo. Valide recepção e igualdade do recibo no replay, deixando a ficha sintética sem aprovação. A aplicação Hypertro operacional e o sincronizador existente ficam fora do ensaio.

## Preservação real e visibilidade por aplicativo

O proprietário confirmou que o Apps Script não conseguiu acessar o JSON e a pasta criados pelo conector ChatGPT no primeiro ensaio. Após criar uma pasta privada sob as credenciais do próprio Apps Script, a captura preservou o PDF original, conferiu o SHA-256 e reutilizou o arquivo no replay. Os resultados informados foram `{"preserved":true,"reused":false,"deliveryAttempted":false}` e, na repetição, `{"preserved":true,"reused":true,"deliveryAttempted":false}`.

O serviço avançado do Gmail retornou arrays de bytes com tamanho exato em dois anexos, de 10.771 e 10.068 bytes. O tratamento versionado aceita arrays assinados e não assinados e Base64URL, incluindo normalização e padding. Rejeita elementos inválidos, tamanho divergente, assinatura inválida e arquivos acima de 2 MiB. Passaram 63 testes Node com regressões para os dois formatos. Os diagnósticos permanecem manuais e as três flags desligadas.

O conector gravou um novo [JSON de visibilidade](https://drive.google.com/file/d/1vcx58ujwMdKNdRa02xWlCk291PwUYHBF/view) na [pasta privada criada pelo Apps Script](https://drive.google.com/drive/folders/1mnM5oqGWpOp2xwgKTCiJP7v46z5FgY2G). O Drive confirmou pasta pai, MIME e o mesmo SHA-256 do probe anterior. Configure `WEEKLY_VISIBILITY_PROBE_FILE_ID=1vcx58ujwMdKNdRa02xWlCk291PwUYHBF` e execute `probeAthlosDriveFileVisibility` no projeto autorizado. A escrita do conector está comprovada. A leitura desse novo arquivo pelo Apps Script ainda precisa do resultado do diagnóstico.

Com `drive.file`, o Google Picker pode conceder acesso a arquivos selecionados explicitamente. O ensaio precisa usar o mesmo projeto/aplicativo OAuth que lê a fila. Uma pasta acessível ao aplicativo não comprova, por si só, a autorização para cada arquivo incluído por outro aplicativo. Em caso de recusa, avalie primeiro seleção explícita por arquivo. Como alternativa sem ampliar o escopo, o Apps Script pode receber os bytes por um canal autenticado e criar o próprio arquivo. O Picker e o canal de entrada ainda não estão habilitados. [Escopos da API do Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).

Um [contexto semanal v1 sintético](https://drive.google.com/file/d/1FNjtT9tV9LPlxzAc-8v5ohEqA_Vn_9eP/view) foi colocado na mesma pasta e conferido pelo SHA-256. É uma prova preparatória de publicação de uma revisão. A rotina automática só deve ser testada após comprovar a leitura pelo aplicativo consumidor, mantendo revisão humana e exportação autenticada como requisitos para contexto real.

A função SQL original `receive_chatgpt_prescription_v1` do Hypertro (`23aa1d0`) foi executada em PostgreSQL descartável, sem portas abertas. Para a ficha sintética do ATHLOS, devolveu o mesmo recibo no replay, recusou mudança na mesma revisão, deixou uma única entrada pendente e criou zero treinos. A transação foi revertida. Falta a prova do receptor HTTPS do Hypertro em ambiente isolado, sem contato com a operação.

## Interoperabilidade com arquivo permanente

Após o segundo resultado real de inacessibilidade com `drive.file`, ficou preparado um ensaio manual com arquivo sintético criado no Apps Script, revisão encadeada, verificação de mudança concorrente e snapshots independentes. O controle do conector atualizou os bytes mantendo o ID em duas revisões e o Drive confirmou o SHA-256 final. O [roteiro e as funções](INTEROPERABILIDADE_DRIVE.md) incluem o teste real pendente, limites de concorrência, alternativas de autorização e o preflight para HTTPS no notebook Windows.

## Estratégia atualizada para implantação

A configuração do notebook está suspensa. A [proposta de implantação progressiva](IMPLANTACAO_PROGRESSIVA.md) distingue as pendências do ATHLOS, do transporte Drive e do Hypertro, com janela HTTPS sintética, backup e reversão, sujeita à aprovação do proprietário.
