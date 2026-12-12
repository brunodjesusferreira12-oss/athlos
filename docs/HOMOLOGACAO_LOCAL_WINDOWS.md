# Preparação do notebook Windows para homologação

Estado informado em 12/12/2026. WSL, Docker e Compose estão ausentes, Node Windows é 24.14.1 e nenhum cliente de túnel foi encontrado no PATH. O roteiro instala a infraestrutura em WSL 2 e mantém o Node Windows existente. O notebook deve usar somente cópias de código e dados sintéticos. A preparação abaixo termina com um teste local, antes de expor qualquer serviço.

## 1. Instalar o WSL 2

Em um PowerShell aberto como administrador, execute:

```powershell
wsl --install -d Ubuntu-24.04
```

Reinicie se o Windows solicitar. Abra **Ubuntu 24.04 LTS**, crie o usuário Linux e confirme no PowerShell:

```powershell
wsl --update
wsl --list --verbose
```

A distribuição deve aparecer com `VERSION 2`. Se o Windows informar que a virtualização está indisponível, confira a virtualização de hardware e as orientações da Microsoft antes de prosseguir. [Instalar WSL](https://learn.microsoft.com/windows/wsl/install)

## 2. Instalar Docker Engine, Compose e Node no Ubuntu

Use o Docker Engine dentro do Ubuntu WSL para o ensaio. Em Ubuntu, confira `ps -p 1 -o comm=` e siga a [configuração do systemd no WSL](https://learn.microsoft.com/windows/wsl/systemd) se ele estiver desativado. Instale o Docker Engine e o plugin Compose pelo repositório oficial para Ubuntu. [Instalação oficial do Docker Engine](https://docs.docker.com/engine/install/ubuntu/#install-using-the-apt-repository)

Quando o repositório estiver configurado, as verificações são:

```bash
sudo apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker version
sudo docker compose version
sudo docker run --rm hello-world
```

Use `sudo docker` nos testes iniciais. A CLI do Supabase precisará de acesso ao daemon sob a conta de execução. Se for usar o grupo `docker`, considere que ele concede privilégios equivalentes a root. Prefira uma conta de homologação ou avalie o daemon rootless antes de conceder acesso adicional. [Acesso ao daemon](https://docs.docker.com/engine/install/linux-postinstall/)

No Ubuntu, instale **Node.js 22** em paralelo com o Node Windows, pelo gerenciador de versões escolhido na documentação oficial. Execute `node -v` e `npm -v` dentro do Ubuntu. O ATHLOS declara Node 22 no repositório. [Download e métodos de instalação do Node.js](https://nodejs.org/en/download)

## 3. Preparar apenas a cópia isolada

1. Faça checkout de `feature/planejamento-semanal` em uma pasta própria no Ubuntu. Use o acesso Git já autorizado e rode `npm ci`.
2. Use a [CLI local do Supabase](https://supabase.com/docs/guides/local-development/cli/getting-started) com Docker. Se faltar `supabase/config.toml` na cópia, execute `npx supabase init` nessa cópia. Use `npx supabase start` e `npx supabase status` para obter os endpoints e chaves **locais**. A CLI pode baixar imagens gratuitas. Durante essa etapa, permaneça na rede privada, sem túnel e sem encaminhamento no roteador. Use `docker ps` e `ss -ltn` para conferir os bindings. Antes de disponibilizar o ensaio por HTTPS, a porta SQL deve estar acessível somente no loopback ou na rede interna dos contêineres. Se a configuração local publicar SQL em todas as interfaces, corrija os bindings ou bloqueie essa entrada antes de prosseguir.
3. Verifique se as migrations da cópia foram aplicadas ao banco local e se os testes usam explicitamente a conexão local. O projeto Supabase gerenciado não é necessário. Não execute `supabase link` nem `supabase db push`. Crie apenas contas sintéticas e use as chaves do Supabase local em `.env.local`, que fica fora do Git.
4. Deixe `ATHLOS_REAL_IMPORTS_ENABLED=false`, `ATHLOS_WEEKLY_PUSH_ENABLED=false` e os dois receptores desligados nesta fase. No Ubuntu, rode `npm run dev -- --hostname 127.0.0.1` e confirme que o login local responde. Não copie credenciais do ATHLOS ou do Hypertro remoto.
5. Para interromper a cópia, pare o Next.js e execute `npx supabase stop` nela. Não adicione `--no-backup` se ainda precisar dos registros sintéticos locais.

## 4. Túnel em rodada separada

Depois da prova local, avalie **Tailscale Funnel**, condicionado à elegibilidade gratuita da conta, ou **Cloudflare Tunnel** se já houver domínio compatível disponível sem custo adicional. O túnel termina em um gateway local que permite apenas os dois POSTs de ensaio com bytes sintéticos, limite de payload e bearer separado por rota. A autenticação do gateway é obrigatória mesmo quando o hostname tem TLS. Mantenha o banco, a API administrativa e as demais rotas fora do túnel.

Na janela autorizada, valide HTTP 401 sem bearer, HTTP 422 no diagnóstico autenticado e recibo para a fixture allowlisted. Como o probe Apps Script atual aceita o hostname Vercel, será preciso preparar o probe manual para o hostname exato do túnel antes desse teste. Ao terminar, desligue o túnel e revogue os tokens de ensaio. [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) · [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/)

## Situação

Em 12/12/2026, o proprietário suspendeu a preparação do notebook após erro HTTP 403 na instalação do WSL. O plano atualizado reutiliza as provas locais anteriores e prioriza os projetos existentes. [Implantação progressiva](IMPLANTACAO_PROGRESSIVA.md).
