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
