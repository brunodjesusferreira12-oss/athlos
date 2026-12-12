# Ensaio de interoperabilidade Drive

## Resultado e hipótese

O segundo teste no Apps Script retornou `{"accessible":false,"approvedFixture":false}` para o JSON escrito pelo ChatGPT dentro de uma pasta criada pelo Apps Script. O local do arquivo não concedeu visibilidade ao leitor com `drive.file`.

Em um controle sintético criado pelo conector, duas substituições de conteúdo via `update_file` preservaram o mesmo ID, pasta e acesso privado. O Drive retornou o SHA-256 esperado e três revisões binárias. O conector oferece substituição por bytes, mas a chamada disponível não aceita precondição de versão. O ensaio de controle comprova a capacidade de escrever mantendo o ID. A leitura de um arquivo que o Apps Script criou e o ChatGPT atualizou ainda precisa ser verificada no Google.

## Funções completas e primeiros passos

1. No projeto independente Apps Script, adicione [interop-probe.gs](../integrations/sisrun/interop-probe.gs) como novo arquivo. Mantenha o `capture.gs` já instalado. Use a pasta que o próprio Apps Script criou no ensaio de conservação. As três flags ficam desligadas. O manifesto e suas permissões são os mesmos.
2. Execute `configureAthlosInteropProbe` uma vez. O resultado esperado é `status: accepted`, `revision: 1`, com `id`, `sha256` e `snapshotId`. Compartilhe no chat o ID e o SHA-256 exibidos. O arquivo é sintético e a configuração é idempotente.
3. Numa rodada seguinte, o conector substitui os bytes no **mesmo ID**. Quando a revisão 2 for confirmada pelo conector, execute `probeAthlosInteropRevision` duas vezes. O primeiro resultado esperado é `accepted` com `revision: 2`; o segundo é `replayed`. Então repita para a revisão 3. Entregue ao conector uma revisão por vez e aguarde o resultado para avançar.
4. Use somente o arquivo criado pelo teste para cenários conflitantes. O leitor rejeita revisão ignorada, mesma revisão com SHA diferente, encadeamento incorreto, SHA divergente e mudança concorrente detectável entre inspeção e leitura. O ensaio automatizado simula a mudança durante a leitura. A corrida entre dois escritores no Drive ainda não está homologada.

O envelope sintético contém somente `schema_version:1`, `kind:"athlos_interop_probe"`, `revision`, `previous_sha256` e `synthetic:true`. O SHA anterior encadeia os bytes exatos, incluindo quebra de linha. A função salva um snapshot de cada revisão aceita e só então avança o estado. A repetição retorna o mesmo estado sem outro snapshot. O histórico nativo do Drive tem limites de retenção e não substitui os snapshots. [Revisões da API Drive](https://developers.google.com/workspace/drive/api/guides/manage-revisions).

## Uso eventual e permissões

Para uso eventual, ensaiar arquivos separados, um por direção e com um único escritor de conteúdo por arquivo. Contexto semanal revisado pode ser publicado pelo Apps Script para leitura pelo ChatGPT. Prescrições e exceções podem ter arquivos distintos escritos pelo ChatGPT e aceitos pelo Apps Script. Recibos devem sair no sentido inverso e manter as chaves atuais de idempotência. Se o conteúdo acumular itens, use limite, confirmação e cursor explícitos. Sem escrita condicional no conector, a trava Apps Script protege apenas seus próprios leitores. Uma atualização ainda não reconhecida pode ser sobrescrita externamente. O ensaio recomenda um único escritor e uma revisão em trânsito até prova de um mecanismo confiável de escrita condicional. As filas atuais continuam em uso.

Google Picker é opção para seleção explícita pelo proprietário com o mesmo projeto Google Cloud associado ao cliente OAuth que usa `drive.file`. Um arquivo permanente pode exigir essa seleção uma vez. Com arquivos novos para cada mensagem, a necessidade de seleção de cada artefato é incompatível com a automação integral. `drive.readonly` combinado com `drive.file` daria leitura muito mais ampla e manteria a escrita limitada. É último recurso e só pode ser considerado após aprovação de escopo. [Escopos do Drive e Google Picker](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).

## Preflight no notebook Windows

A opção é viável se o notebook tiver Docker em WSL 2, Node 22 e um serviço HTTPS gratuito disponível para o uso pretendido. O proprietário pode verificar sem instalar ou expor nada:

```powershell
wsl --status
docker version
docker compose version
node --version
Get-Command tailscale,cloudflared -ErrorAction SilentlyContinue
```

Para uma janela de ensaio, considere Cloudflare Tunnel com domínio já disponível ou Tailscale Funnel se o plano e o equipamento permitirem. Funnel publica HTTPS acessível pela internet e requer administrador no Windows. A autenticação do Apps Script precisa ser aplicada pelo gateway/receptor. Antes de iniciar qualquer túnel, confirme quota gratuita, conectividade e desligamento previsto. [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) · [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/).

Use contêineres descartáveis e banco sem publicação de portas. Restrinja o gateway aos dois caminhos POST de prova, com bearer exclusivo por rota, limite de payload, allowlist de SHA e origem local. Teste HTTP 401 sem token, 422 no diagnóstico autenticado e recibos apenas com fixtures. O diagnóstico semanal atual aceita domínio Vercel. Um ensaio fora da Vercel precisará de um diagnóstico dedicado ao host exato, com as flags de entrega ainda desligadas. Revogue credenciais de ensaio e remova o túnel ao final. Nenhum listener foi habilitado no notebook nesta rodada.

## Revisão 2 no arquivo do Apps Script

Em 12/12/2026, o proprietário confirmou a aceitação e o snapshot da revisão 1. O conector substituiu os bytes pela revisão 2 no mesmo ID. A leitura posterior dos metadados confirmou o ID, a pasta, as permissões e o SHA-256 `f0a36c1e1f7e8167d15ec593397787816f066762832d2a3c8a3961b7fce4998b`. A próxima atualização aguarda `accepted` e `replayed` no Apps Script. [Preparação do notebook Windows](HOMOLOGACAO_LOCAL_WINDOWS.md).

## Aceite definitivo e transporte permanente do planejamento

A revisão 3 retornou `accepted` e `replayed` no Apps Script. O snapshot privado `1RXvuIExL5hT-w_fTjOG2jnFkmtPNHlEc` e o arquivo permanente conservam o SHA-256 `73f69cdbe46369864ee2ac562655bc393f99478ddd01f0df09b28fedeec283f5`. O aceite cobre preservação do ID e das permissões, leitura cruzada, SHA-256, revisões encadeadas, snapshots e replay sob `drive.file`, com um escritor por arquivo e uma revisão por vez.

[weekly-permanent.gs](../integrations/sisrun/weekly-permanent.gs) implementa o transporte na branch de desenvolvimento. No Apps Script autorizado, com as três flags antigas e `ATHLOS_PERMANENT_ENABLED` desligadas, adicionar o arquivo e executar `configureAthlosWeeklyPermanent` para criar os arquivos privados sob a credencial do script. A função informa IDs fixos. A criação é idempotente e não toca as filas anteriores.

| Canal | Finalidade | Escritor da mensagem | Escritor da confirmação |
| --- | --- | --- | --- |
| `CONTEXT` | Contexto semanal revisado | Apps Script | ChatGPT |
| `PLAN` | Plano semanal | ChatGPT | Apps Script |
| `EXCEPTION` | Exceção de planejamento | ChatGPT | Apps Script |
| `DISTRIBUTION` | Recibo de distribuição | ChatGPT | Apps Script |

O envelope de mensagem inclui `schema_version=1`, `lane`, `writer`, `revision`, `previous_sha256` e `payload`. O limite do payload é 256 KiB e ele representa o texto JSON original. A revisão 1 usa `previous_sha256:null`. As seguintes usam o SHA-256 do envelope aceito anterior. O arquivo de ACK começa na revisão zero. Para enviar uma nova revisão, leia a mensagem e ACK prévios, confirme revisão e digest iguais, escreva somente no ID de mensagem obtido na configuração e aguarde a confirmação antes da próxima escrita. A regra de escritor único é operacional, pois o conector de escrita binária não oferece precondição de versão. A leitura verifica metadados em duas consultas ao Drive e SHA dos bytes.

O ACK do canal `CONTEXT` requer `schema_version`, `lane`, `revision` e `message_sha256`, escrito pelo ChatGPT após validar e ler os bytes. A publicação confirma o arquivo revisado `athlos-contexto-semanal.json` na pasta `WEEKLY_CONTEXT` pelo ID `ATHLOS_PERMANENT_REVIEWED_CONTEXT_ID` e SHA `ATHLOS_PERMANENT_REVIEWED_CONTEXT_SHA256`. Sem aprovação do hash não há publicação. O arquivo revisado precisa estar autorizado à credencial Apps Script. A cada ensaio, a passagem para uma nova revisão requer ACK da anterior e arquiva o histórico.

Nos canais de entrada, `deliverAthlosPermanentWeekly` usa os endpoints e tokens de planejamento existentes, conserva os bytes do payload e arquiva o envelope e o ACK. O ACK só sai após HTTP 200 com ID de recibo e hash do payload correspondentes. Falhas de transporte e de validação deixam a revisão sem confirmação para inspeção ou reenvio idêntico. O receptor ATHLOS conserva a deduplicação de negócio. O módulo exige flags explícitas e não instala gatilhos. Primeiro execute manualmente no ambiente sintético já autorizado. Use as filas anteriores como alternativa durante a transição.

### Configuração real dos quatro canais

Em 12/12/2026, o proprietário executou `configureAthlosWeeklyPermanent` com sucesso no Apps Script autorizado. A conferência independente pelo conector verificou **oito arquivos**, com IDs e nomes correspondentes ao resultado do script, na mesma pasta. Em CONTEXT, PLAN, EXCEPTION e DISTRIBUTION, cada mensagem e ACK estava privado, com permissão apenas de proprietário, 34 bytes e SHA-256 `fec01e8e042820f00aefe5f663ddef2130acb8e23034217d9c89ef4a6d29b4b4`, correspondente ao conteúdo inicial de revisão zero. [Pasta privada dos canais](https://drive.google.com/drive/folders/1lDufOOevP7pNB3HCMNTjS6oLBH5Hs7lm).

Configuração concluída. A prova HTTPS dos canais permanece separada e depende da janela sintética autorizada. As três flags anteriores e `ATHLOS_PERMANENT_ENABLED` seguem desligadas. Os sincronizadores existentes permanecem em operação conforme a configuração original.
