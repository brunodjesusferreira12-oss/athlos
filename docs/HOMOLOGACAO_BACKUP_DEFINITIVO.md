# ATHLOS — Compatibilidade e acesso para o backup definitivo

Auditoria em 12/12/2026 na branch `feature/planejamento-semanal`. O acesso à origem foi exclusivamente de leitura. A restauração usou apenas fixtures. O roteiro anterior continua válido para os critérios de recuperação e para a autorização separada das três migrations. [Roteiro operacional](BACKUP_OPERACIONAL_ATHLOS.md) · [Implantação progressiva](IMPLANTACAO_PROGRESSIVA.md)

## A. Credencial temporária

**Preferência — Database Token Access com `supabase_read_only_user`.** O papel existe no ATHLOS, tem `LOGIN`, `BYPASSRLS` e associações herdadas a `pg_read_all_data` e `pg_monitor`. A conferência de ACL retornou leitura de 61 de 61 objetos nos schemas examinados, incluindo 28 em Auth, 14 em `public`, dez em Storage, quatro em Realtime, duas em Vault, duas em `extensions` e um em `supabase_migrations`. A contagem inclui sequências. Os dez schemas da auditoria concedem `USAGE`, sem grant efetivo de `CREATE`. A consulta encontrou zero grants de escrita examinados nessas relações e zero funções `SECURITY DEFINER` executáveis pelo papel nesses schemas. Esse alcance permite a prova de `pg_dump` e evita precisar do papel `postgres` para exportar. Confirme o alcance efetivo da conexão e o catálogo do dump na janela.

O Supabase documenta autenticação com PAT escopado, OAuth aprovado ou token Vercel elegível. O PAT do backup precisa de **Database token access → Read only** limitado ao ATHLOS. A inspeção inicial do estado usa um PAT com **Project settings → Read only** em `GET /v1/projects/{ref}/jit-access`. A versão 17.12 atende ao requisito mínimo. A organização está em Free e a documentação pública não exige plano pago para o alpha. Disponibilidade efetiva, SSL enforcement e estado ligado neste projeto ainda precisam de confirmação na interface ou na Management API. O conector atual não oferece essa consulta, o executor estava sem token de Management API e o navegador compartilhado não iniciou. A alternância do recurso encerra conexões abertas no pooler compartilhado. Qualquer alteração exige autorização própria. [Database Token Access](https://supabase.com/docs/guides/platform/database-token-access) · [PAT escopado](https://supabase.com/docs/guides/platform/personal-access-tokens)

Se o recurso e o papel já estiverem habilitados para a identidade autorizada, a rota usa somente um PAT exclusivo de curta validade, vinculado no cofre do Codex. Caso uma regra seja necessária, conferir e preservar mapeamentos existentes antes de aprovar uma regra com esse único papel, expiração curta e restrição de rede quando a origem do executor puder ser fixada. Obter o endpoint oficial em **Connect → Session pooler**. Usar porta 5432, `sslmode=verify-full`, CA apropriada e `jit=true` nas opções da conexão compartilhada. O processo recebe o token em memória e usa `pg_dump --format=custom` sem filtros de schemas. O token e a configuração de autenticação ficam fora dos argumentos, histórico, arquivos, logs e Vercel. A rota direta já falhou por falta de IPv6 no executor anterior.

O PAT pode ser revogado individualmente. A API de regras também identifica o membro por `user_id`. Remover uma regra inteira só é apropriado quando ela foi criada exclusivamente nesta janela. Em regra preexistente, retirar apenas o acesso acrescentado e preservar os demais mapeamentos. Expirar ou revogar token ou regra impede conexões novas. Encerre explicitamente a sessão de exportação e confira a rejeição de uma nova sessão da credencial autorizada. A documentação adverte que mudanças de regras ou expiração podem afetar outros clientes em **transaction mode**. O ensaio usa Session mode. Essa revogação seletiva foi verificada na documentação e no contrato da API. Sua execução no ATHLOS ainda não foi autorizada nem ensaiada. [Regras por membro](https://supabase.com/docs/guides/platform/database-token-access/member-access-rules)

### Evidências do Supabase CLI

A revisão do código oficial em `1bb0585ea786` mostrou os comportamentos abaixo.

- Sem senha explícita, o resolvedor chama `POST /v1/projects/{ref}/cli/login-role` com `read_only: false` e usa o papel e a senha retornados na configuração em memória. O Management API usa Bearer, vindo de `SUPABASE_ACCESS_TOKEN` ou das credenciais do CLI. Para autenticação persistida, o CLI tem keyring e fallback em arquivo. O caminho de conexão tenta direct ou Session pooler e aguarda propagação do login no pooler.
- O servidor devolve `ttl_seconds`. As fixtures oficiais usam 3.600 segundos. O caminho examinado não garante esse prazo para o projeto real nem mostra a definição dos grants do lado do servidor. A opção `read_only: true` consta na API pública e não é usada pelo bootstrap desse CLI. A evidência de cobertura de Auth, sequências e RLS para essa opção segue pendente.
- O dump do CLI executa `pg_dump` com `--role postgres`. O script de schema exclui Auth, Storage, Realtime, Vault e outros schemas gerenciados e remove definições adicionais. O modo de dados tem outro conjunto de exclusões. Para o requisito integral do ATHLOS, usar o cliente nativo com cobertura auditada e inventário de papéis sem passwords.
- Na revisão inspecionada, a trilha normal entrega `PGPASSWORD` pelo ambiente do processo filho. O caminho `db dump --dry-run` resolve a conexão antes de imprimir o script e expande variáveis de ambiente, incluindo `PGPASSWORD`. Não usar esse caminho com credenciais reais. Nenhum dump, dry run ou login CLI remoto foi invocado nesta rodada.
- A API experimental de remoção de logins CLI atua no projeto e não aceita papel-alvo. Não usar como limpeza seletiva. O cliente examinado não oferece evidência de revogação automática por sessão. A geração via HTTPS evita enviar uma senha no SQL do executor, mas o código cliente não comprova o tratamento dos logs internos do provedor no endpoint experimental.

[Código de conexão](https://github.com/supabase/cli/blob/1bb0585ea786a630aeb2aa7cb762b83326c71948/apps/cli/src/command-internal/db-config.layer.ts#L290) · [Expansão do script de dump](https://github.com/supabase/cli/blob/1bb0585ea786a630aeb2aa7cb762b83326c71948/apps/cli/src/command-internal/pg-dump.env.ts#L254) · [Criação de login CLI](https://supabase.com/docs/reference/api/v1-create-login-role) · [Exclusão de logins CLI](https://supabase.com/docs/reference/api/v1-delete-login-roles)

### Papel independente

O guia de 4 de novembro confirma que o mascaramento cobre apenas determinados comandos bem-sucedidos. Erros podem incluir a senha ou o verificador, além de captura por `pg_stat_statements`. O guia recomenda painel ou Management API para a senha do projeto e acesso por token para assumir um papel existente. A auditoria não encontrou rota pública que configure a senha de um papel PostgreSQL arbitrário fora de SQL e garanta revogação seletiva e sigilo. O candidato `athlos_backup_temp` só volta à janela com evidência desse percurso ou como mapeamento de token após aprovação específica da criação de papel. A leitura já confirmada do papel gerenciado elimina a necessidade de criar um papel para esse caminho. [Provisionamento seguro](https://supabase.com/kb/troubleshooting/provisioning-credentials-without-log-exposure)

**Classificação A — APTO COM RESSALVAS como estratégia.** Execução bloqueada até verificar que o recurso já está habilitado, ou aprovar uma rota alternativa. Não foram criados papéis, regras, tokens ou grants.

## B. Executor e prova complementar de restauração

A imagem foi obtida de `docker.io/supabase/postgres:17.12.0.002`, namespace oficial do projeto, e fixada pelo digest de plataforma para a extração. O índice do registro tem digest `sha256:0b64586fb84124b9070525a6528616594a1aa84a75d84cd4c3d43acc8de3ba92`. Nenhuma atestação de assinatura separada foi verificada.

| Arquitetura | Digest do manifesto | Camadas comprimidas |
|---|---|---:|
| linux/amd64 | `sha256:3049c3a081fcc259894ee962edbe2331901fbf7eb0e46c2930c61649a5a7b64a` | 333.755.386 bytes |
| linux/arm64 | `sha256:ae858aa3194a6b45054a165f9946b17642fab90414ec4fbbb246b80183cd7cbe` | 331.670.176 bytes |

O amd64 ocupou 1.199.665.152 bytes em blocos depois da extração, com 1.155.095.968 bytes aparentes. Foram usados os 4,9 GiB de tmpfs em `/dev/shm`, fora do checkout e sem consumir o espaço necessário para um `docker pull` no disco principal. Cada cluster sintético ocupou aproximadamente 40 MiB. Após a extração, restavam 3,8 GiB no tmpfs. Ajustar a reserva do ensaio real usando o inventário da origem, o espaço disponível no início da janela e o crescimento de WAL e índices durante a restauração.

A prova inicializou dois clusters independentes com os binários da imagem oficial, em um contêiner privado com rede `none`, zero portas publicadas e conectividade por socket Unix. Preservou:

- Vault 0.3.2 vazio, `pg_stat_statements` 1.11, `pgcrypto` 1.3, `plpgsql` 1.0 e `uuid-ossp` 1.1.
- Schemas representativos de Auth, Storage e Realtime, mais schema público. A imagem disponibiliza bootstrap dos papéis e schemas gerenciados. Na prova, os papéis necessários foram recriados com credenciais exclusivamente locais e a estrutura era sintética.
- Funções, sequência em Auth e em `public`, trigger, event trigger, publicação, grants, ownership, RLS por dois proprietários, bloqueio no papel anônimo, chaves estrangeiras e constraints.
- `pg_dump` custom como login com `pg_read_all_data` e `BYPASSRLS`, inventário sem passwords via `pg_dumpall --roles-only --no-role-passwords`, criptografia assimétrica GnuPG, SHA-256 e restauração em fluxo com `pg_restore --exit-on-error` 17.12.

Artefato sintético da execução versionada com 3.627 bytes e SHA-256 `a08ac0a06648d9328fdd53de05ba704c351e1a8989bc001ca76e1f58092bc2c9`. Os dois bancos, o ciphertext sintético e a chave de ensaio foram descartados. A imagem pública extraída pode ser mantida no tmpfs durante a sessão para a próxima janela.

O catálogo real confirmou Vault vazio, ausência da extensão `pgsodium`, zero dependências externas da extensão Vault, zero funções não pertencentes a extensões com chamadas de criptografia do padrão auditado e zero servidores estrangeiros. Existem parâmetros de plataforma para key scripts e seis event triggers gerenciados. A auditoria não identificou dados que exigissem a chave raiz para a restauração lógica. Configurações externas e dependências do serviço gerenciado devem entrar no inventário final. Não é necessário recuperar a chave raiz para recriar e verificar o Vault vazio. A extensão permanece no backup.

Para reproduzir a prova, extraia a imagem amd64 pelo digest indicado em pasta exclusiva no tmpfs usando uma ferramenta verificada, como `crane export`. Passe o rootfs descartável ao script abaixo. Ele lê a imagem por montagem privada e inicializa apenas dados sintéticos. O script precisa de Docker, GnuPG e espaço em `/dev/shm`.

```bash
scripts/backup-compat/run-synthetic-restore.sh /dev/shm/<pasta-da-imagem>/rootfs
```

**Classificação B — APTO para receber a prova lógica definitiva.** Revalidar espaço, inventário e objetos gerenciados assim que houver o dump real. A prova cobre recuperação lógica. Reinício dos serviços gerenciados de Auth e Storage, reemissão de chaves e restauração no próprio Supabase ficam fora desse ensaio. [Imagem pública Supabase](https://hub.docker.com/r/supabase/postgres/tags?name=17.12.0.002) · [Prova versionada](../scripts/backup-compat/run-synthetic-restore.sh)

## C. Contingência de rotação da senha principal

O código atual do ATHLOS usa Supabase Auth, SDK por HTTPS, PostgREST e RPC. Os integradores SisRUN e Drive, e o Apps Script versionado, usam Drive/Gmail e HTTP aos receptores Vercel. O checkout Hypertro em `6040faa` usa SDK Supabase por HTTP no projeto próprio. A revisão de `9119f0e`, correspondente à aplicação publicada, encontrou dependências Next.js e React, sem driver ou código de conexão Postgres. As 41 entradas Vercel, examinadas sem descriptografia, usam URL e chaves de API para Supabase e não contêm os nomes de conexão direta pesquisados. O workflow GitHub usa instalação, auditoria, testes e build, sem secret de conexão referenciado. A API GitHub de metadados dos secrets devolveu HTTP 403 para a integração. Nenhuma Edge Function do ATHLOS apareceu no inventário Supabase. Não foi encontrado cron no código versionado ou nos metadados Vercel retornados. A configuração viva de gatilhos do Apps Script, notebooks e outros consumidores externos não foi inspecionada.

Duas amostras agregadas de `pg_stat_activity` encontraram zero conexões cliente PostgreSQL externas e zero outras sessões cliente `postgres`. As conexões observadas são compatíveis com serviços locais, como `authenticator`, `pgbouncer` e `supabase_admin`. Workers e launchers internos foram contabilizados separadamente. Uma aplicação externa ociosa ou agendada fora da amostragem pode depender da senha atual.

O provedor informa que seu fluxo **Database Settings → Reset database password** atualiza os serviços gerenciados automaticamente e não requer indisponibilidade. A rotação alcança a senha do papel `postgres`. As chaves HTTP e o login de usuário final usam mecanismos distintos. Conexões externas que conheçam a senha antiga precisam de atualização, e o comportamento das sessões externas já abertas precisa de verificação na janela.

1. Antes de autorizar, confirmar ausência de dependência externa da senha e registrar baseline de health, autenticação, API e receptores. Obter o Session pooler oficial e aprovação do armazenamento de recuperação. Manter as flags atuais.
2. Mediante autorização específica, fazer uma única rotação pelo painel ou Management API oficial. Gerar o novo segredo diretamente no cofre e vinculá-lo somente ao executor privado. O projeto deve permanecer `ACTIVE_HEALTHY`. Conferir sessão existente, nova autenticação de usuário, leitura privada e disponibilidade dos receptores, sem ingerir dados reais.
3. Se houver regressão, suspender a janela e tratar as dependências identificadas com o provedor. Como a senha anterior é desconhecida, recuperação depende de corrigir configurações ou de nova rotação autorizada, e não de voltar à senha anterior.
4. Após o smoke test, executar o backup em leitura, comprovar restauração e desvincular o segredo do executor. A autorização de rotação não inclui migrations.

**Classificação C — APTO COM RESSALVAS como contingência.** O risco para os fluxos conhecidos é baixo. Consumidores externos não inventariados e a impossibilidade de voltar à senha anterior são os principais riscos residuais. Nenhuma redefinição foi executada. [Política oficial de rotação](https://supabase.com/docs/guides/database/postgres/roles#changing-your-project-password)

## D. Guarda persistente do arquivo

Propor uma pasta dedicada no **Meu Drive** do proprietário, em nível separado das integrações, com acesso somente do proprietário. A conferência de uma pasta existente do ATHLOS demonstrou que o conector consegue ler metadados de uma pasta com `shared=false`, sem drive compartilhado e um único papel de proprietário. Ela não é o destino escolhido. O conector não expôs a cota da conta nesta rodada. Conferir a capacidade no painel de armazenamento, comparando com o tamanho efetivo dos envelopes, antes de aprovar a gravação. Não houve criação de pasta, upload ou ampliação de OAuth.

- Guardar o ciphertext GnuPG e um manifesto privado com SHA-256 do ciphertext, tamanho, data, versão PostgreSQL e digest da imagem. Conferir o hash local antes da transferência, o checksum do Drive quando disponível e o SHA-256 após recuperar os bytes para a próxima sessão privada.
- Manter a chave privada de recuperação em cofre controlado pelo proprietário, independente do Drive e da sessão Codex. Autorizar uso temporário para restaurar, com chave e passphrase fora do manifesto, da pasta e do Git. Guardar também o procedimento e o inventário independente de metadados gerenciados.
- Política proposta para aprovação. Manter as duas cópias validadas mais recentes e preservar a cópia anterior às migrations até o aceite da implantação. O proprietário decide descarte e retenção conforme o espaço e os dados envolvidos.
- Em futura sessão privada, recuperar os bytes criptografados da pasta aprovada com o acesso autorizado do Drive e validar primeiro o hash. Descriptografar em fluxo apenas para o `pg_restore` no contêiner descartável. A recuperação lógica independe de acesso ao projeto Supabase original, desde que a chave, o manifesto e o inventário de dependências estejam disponíveis. Os serviços gerenciados ainda exigem seus próprios parâmetros de reprovisionamento.

**Classificação D — APTO COM RESSALVAS.** Faltam seleção da pasta, conferência de cota e autorização de retenção e transferência. [Cota Google Drive](https://drive.google.com/drive/quota) · [Metadados de integridade](https://developers.google.com/workspace/drive/api/reference/rest/v3/files)

## Decisão da rodada

**Geral — NÃO APTO para o backup definitivo hoje.** O executor é compatível no ensaio complementar e existe um papel no projeto com cobertura de leitura de catálogo demonstrada. A decisão operacional agora depende do estado de Database Token Access. Verificar no painel **ATHLOS → Database Settings → Database access**, ou com PAT de leitura de Project settings entregue pelo cofre, sem alteração de configurações. Se já estiver ativo, a próxima autorização pode se limitar à emissão e ao uso de um token exclusivo e à gravação no destino criptografado aprovado. Se estiver desligado ou indisponível, comparar uma autorização separada para ativação, com impacto no pooler, à contingência da seção C.

Após a prova de restauração definitiva, abrir autorização separada para `20261211220000`, `20261211220100` e `20261211220200`, com receptores inicialmente fechados. A primeira semana assistida do ATHLOS não depende da homologação do Hypertro.
