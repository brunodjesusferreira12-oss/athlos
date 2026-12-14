# Integração SisRUN

## Captura e filas

O projeto independente usa Gmail avançado em modo somente leitura, Drive avançado com `drive.file` e requisições HTTP. A versão está em [integrations/sisrun](../integrations/sisrun). A função `configureSisrunFolders` cria a raiz e as cinco pastas privadas sob a conta configurada. Mantenha a raiz privada e revise a visibilidade antes de compartilhá-la com qualquer conector.

A busca inicial é `from:naoresponda@sisrun.com.br subject:"Planilha de Treinos" has:attachment filename:pdf`. A captura confere remetente exato, assunto, resultado DMARC alinhado do Google, nome, MIME, assinatura e limite de 2 MiB. O ponto inicial explícito `SISRUN_START_AT` impede coleta retroativa indiscriminada. O cursor percorre páginas em janela delimitada. O hash identifica o PDF e a entrada da fila, enquanto os metadados guardam mensagem, anexo, recebimento e arquivo original. O processamento move a entrada de controle após validar o recibo e o SHA-256. O PDF original permanece em Originais. Falhas de HTTP são registradas e a entrada continua pendente.

Os limites gratuitos dependem do tipo de conta e do uso conjunto dos scripts. A cadência de 15 minutos corresponderia a até 96 execuções por rotina por dia. Antes dos gatilhos, meça duração, mensagens lidas e requisições por execução na conta real e confira a documentação atual. [Limites do Apps Script](https://developers.google.com/apps-script/guides/services/quotas).

## Receptor

`POST /api/integrations/sisrun` recebe bytes `application/pdf`, bearer, `X-Athlos-Sha256`, `X-Athlos-Drive-File`, `X-Athlos-Gmail-Message` e `X-Athlos-Received-At`. A chave de servidor fica no Vercel. O proprietário e o nome autorizado são fixados no ambiente. Preview exige hash de fixture autorizado. A saída contém `receipt_id`, `sha256`, `status` e `idempotent`. Estados possíveis são `imported`, `duplicate_prescription` e `review`. Recebimentos de revisão também ficam persistidos e rastreáveis.

O extrator PDF.js opera no servidor, sem OCR e sem API de IA. O parser inicial espera linhas de origem, identidade, período e data, reconhece repetições, blocos, zona, duração explicitamente informada e distância decimal. Os dados são interpretados conservadoramente. Formatos desconhecidos, identidade divergente ou períodos inválidos vão para revisão. A fixture versionada é sintética. Os PDFs privados precisam ser inspecionados antes de confirmar que a estrutura das semanas reais é compatível.

## Configuração assistida

1. Em um projeto independente na conta Google correta, adicione o manifesto e `capture.gs`. Ative os serviços avançados Gmail e Drive. Autorize e execute `configureSisrunFolders`.
2. Em homologação isolada, defina `SISRUN_START_AT` para o ensaio e confira as propriedades das cinco pastas. Deposite uma fixture sintética em fila controlada se o remetente original não puder ser reproduzido. Configure `SISRUN_RECEIVER`, `SISRUN_TOKEN` e, quando exigido, `SISRUN_VERCEL_BYPASS` em Propriedades do script.
3. Aplique as migrations no banco de homologação e configure `ATHLOS_SISRUN_OWNER_ID`, `ATHLOS_SISRUN_ATHLETE_NAME`, `ATHLOS_SISRUN_TOKEN` e a allowlist de hash da fixture no ambiente protegido. Valide a entrega com `SISRUN_DELIVERY_ENABLED=true` somente no ensaio isolado.
4. Confira DMARC e leia várias semanas reais localmente, conforme autorização do proprietário. Valide os recibos, a pasta de revisão e o replay. Só então configure os gatilhos de `captureSisrun` e `deliverSisrun` no painel do Apps Script. Empregue a cadência de 15 minutos apenas após a conferência de quotas e mantenha as flags desativadas até a liberação.

## Formato real validado

O parser aceita a tabela de seis colunas após o cabeçalho do atleta e da semana, com dia da semana antes ou depois da modalidade, datas abreviadas, repetição de cabeçalho entre páginas e legenda final. Zonas e faixas são tratadas por bloco, com repetições numeradas, passos internos, observações e limites de tempo. Nos itens sem unidade explícita, o valor permanece como informado com unidade desconhecida. As linhas identificadas como inseridas automaticamente ficam em `synced`. O formato anterior de fixture continua suportado.

Para validar o transporte, confirme o marcador DMARC nos cabeçalhos da mensagem original no Apps Script. O PDF de impressão do Gmail confirmou os três elementos do filtro, mas não contém prova dos resultados de autenticação do transporte.

Após autorizar Gmail no projeto independente, execute manualmente `probeSisrunGmailEnvelope`. A função usa `SISRUN_START_AT`, examina no máximo cinco mensagens e reporta somente contagens de remetente, assunto, DMARC e metadados de anexo elegível. Não busca os bytes do anexo, não avança o cursor e não escreve nas filas. A conferência pode ser feita com as flags de captura e entrega desligadas.

As evidências do proprietário confirmaram que o Gmail entrega também `application/octet-stream`. Esse MIME só é elegível com o nome `documento.pdf` e um identificador de anexo. Antes de arquivar, a captura confere tamanho e os bytes iniciais `%PDF-`. A configuração de pastas usa apenas metadados, em conformidade com a assinatura do serviço avançado Drive. [Evidência operacional e configuração pendente](HOMOLOGACAO_PLANEJAMENTO.md#homologação-real-do-apps-script-em-12122026).

## Entrega recorrente

O modo recorrente tem inicialização assistida no projeto Google. A primeira importação já foi aprovada e serve de referência para conferir a próxima semana. [Aceite da primeira importação real](JANELA_ATHLOS_1_0.md#aceite-da-primeira-importação-real-sisrun).

1. Atualize `capture.gs` no projeto independente. Preserve as pastas, credenciais e o cursor `SISRUN_SCAN`. Mantenha a captura e a entrega desligadas até confirmar a configuração. Use o corte já definido para impedir importação histórica.
2. Na publicação autorizada do modo recorrente, use `ATHLOS_PLANNING_INGEST_MODE=sisrun_recurring` e `ATHLOS_SISRUN_ENABLED=true` em Production. O modo habilita exclusivamente o receptor SisRUN e usa a conta, o nome do atleta e o token próprio do SisRUN. A ingestão geral e o planejamento complementar podem continuar desligados.
3. No Apps Script, configure `SISRUN_DELIVERY_MODE=recurring` e `SISRUN_RECEIVER=https://athlos-lake.vercel.app/api/integrations/sisrun`. Remova `SISRUN_PILOT_SHA256` após registrar o aceite do piloto. A captura indica origem Gmail após validar remetente, assunto, DMARC e formato do anexo. A entrega exige essa origem na entrada do Drive e informa ao receptor `X-Athlos-Sisrun-Source: gmail`. Entradas sem procedência confirmada ficam fora da rotina. Use o modo assistido por SHA-256 para uma entrada legada real que exija recuperação.
4. Execute `startSisrunRecurring` para ativar as flags e rodar o fluxo. Agende somente `syncSisrunRecurring` uma vez por hora. O próprio fluxo roda a captura antes da entrega. Com a próxima mensagem oficial, confirme semana, revisão e recibo.
5. Para interromper, desative `SISRUN_CAPTURE_ENABLED` e `SISRUN_DELIVERY_ENABLED`. Para fechar também a entrada pública, publique com `ATHLOS_SISRUN_ENABLED=false` ou retorne ao deployment estável que já tem a rota fechada. Preserve o cursor, os PDFs e os recibos.

### Histórico oficial anterior ao corte

No projeto Apps Script independente já operacional, substitua somente `capture.gs` pela versão que contém `sisrunCaptureHistory`. Em **Configurações do projeto → Propriedades do script**, adicione `SISRUN_HISTORY_START_AT` com o primeiro instante de recebimento autorizado em ISO 8601, por exemplo `2026-11-14T00:00:00-03:00` para incluir os e-mails da semana iniciada em 16/11. Mantenha `SISRUN_START_AT`, `SISRUN_SCAN`, as flags e o acionador horário atuais. Aguarde o próximo `syncSisrunRecurring`.

O cursor histórico cobre o intervalo entre os dois cortes e lê uma página de até 15 mensagens por ciclo, após a busca de mensagens recentes. Os filtros de remetente, DMARC, anexo, SHA-256 e recibo são os mesmos do recorrente. Confira `history_capture` nos registros até `complete: true` e acompanhe os recibos em Minha Semana. Remover `SISRUN_HISTORY_START_AT` desativa apenas a busca histórica. Os PDFs que estiverem somente no Drive ficam como referências até haver uma origem Gmail elegível ou recuperação assistida.
