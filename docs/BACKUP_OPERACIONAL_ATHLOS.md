# Backup integral do ATHLOS definitivo

O objetivo desta janela é obter e restaurar um backup privado do Supabase ATHLOS `agcahphqqadewgmzcnrh`. A janela é de leitura na origem. A prova de recuperação sintética anterior permanece válida para o método de criptografia. O próximo teste usa o backup definitivo e cobre integridade de dados, Auth, funções, grants e RLS.

## Disponibilizar a conexão no Codex

1. No dashboard Supabase, abra **ATHLOS → Connect**. Selecione a conexão Postgres direta, ou o **Session pooler** se a conectividade do executor exigir. Use a credencial existente aprovada para exportação integral. A chave de API não substitui a senha Postgres. Preserve a credencial operacional durante a janela.
2. No Codex, use **Edit Environment → Secrets**, quando disponível, para criar ou selecionar um segredo do cofre. Insira a URI Postgres completa somente no campo de valor protegido. Inclua a senha corretamente codificada, o banco e os parâmetros TLS. Para `sslmode=verify-full`, use a CA confiável adequada ao endpoint. Nunca cole a URI em chat, terminal, arquivo do projeto, GitHub Actions ou variável de Vercel.
3. Vincule a referência do cofre de forma temporária à variável direta `ATHLOS_SOURCE_DATABASE_URL` e selecione **Apply to this chat** no ambiente em execução. Se o editor aceitar apenas referências existentes, crie primeiro a entrada no cofre e vincule-a. Caso o proprietário prefira que o executor proponha o vínculo, informe apenas o **ID opaco da referência do cofre**, e aprove a alteração pelo Codex. Esse ID não é a senha ou a URI. Não publique nem promova a configuração para futuros ambientes.
4. Informe no chat apenas que o vínculo está pronto. O executor verifica estado e presença sem listar valores. A seguir, confirma o alvo e o modo somente leitura por conexão TLS. A URI não será passada na linha de comando. O cliente receberá a configuração pelo ambiente ou por arquivo de autenticação temporário privado, sem saída de debug. Após o backup e a validação, remova o vínculo da sessão. A troca de senha operacional fica fora do ensaio.

A capacidade de vincular uma referência de cofre existe no conector do Codex. Na conferência desta rodada, o executor estava ativo e sem secrets associados. [Configuração do ambiente Codex](https://developers.openai.com/codex/cloud/environments) · [Conexões Postgres Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres)

## Destino descartável garantido pelo executor existente

O destino proposto é um contêiner PostgreSQL 17 novo neste workspace privado em nuvem, com `--network none`, nenhuma porta publicada e dados descartáveis. GnuPG e a imagem `postgres:17-alpine` estão disponíveis. O preflight confirmou PostgreSQL 17.12 pronto, rede `none` e mapa de portas vazio. A instância de preflight vazia foi encerrada. Nenhum Supabase novo, notebook, job GitHub ou deploy é necessário. Antes da restauração, compare a versão e extensões da origem com as disponíveis e confira o espaço livre. No preflight havia cerca de 883 MiB livres no workspace.

O dump da origem será transmitido em fluxo para GnuPG. A chave fica separada no cofre, e o arquivo criptografado fica em área privada aprovada, fora do checkout. A restauração será feita por fluxo diretamente para `pg_restore` dentro do contêiner. Preserve os grants no dump e recrie no destino os papéis necessários vindos do inventário. Reponha dependências do Supabase compatíveis. Verifique contagens do inventário, objetos Auth, funções, grants, RLS e leitura por proprietário. A configuração gerenciada que não fizer parte do dump precisa de inventário privado próprio. O relatório da prova contém somente resultados agregados. Após a conferência, descarte a instância e preserve apenas a cópia criptografada conforme a retenção aprovada.

Um contêiner PostgreSQL testa a restauração lógica. A recuperação dos serviços gerenciados Supabase exige ainda conferir configurações, papéis e serviços que não residem no dump. Se faltarem privilégios para exportar algum componente ou extensões para restaurá-lo, pare antes da migration e registre a lacuna.

## Alternativa quando não houver cofre utilizável

Se o dashboard do projeto já oferecer exportação integral autorizada no plano atual, use essa exportação e confirme que ela cobre banco e Auth. Se não oferecer, use `pg_dump` em um executor privado já autorizado que consiga acessar o Postgres sem expor a credencial. Em ambos os caminhos, cifre o dump imediatamente com a chave pública de recuperação GnuPG, preferencialmente por fluxo. Use o formato custom para restauração verificável e preserve funções, grants e RLS. Entregue apenas o ciphertext e seu SHA-256 por canal privado restrito. Disponibilize a chave de recuperação separadamente pelo mecanismo autorizado. Não use anexos de chat, repositório ou CI como canal de entrega. [Backups Supabase](https://supabase.com/docs/guides/platform/backups)

Se a conta Free não oferecer exportação integral e nenhum executor existente tiver credencial segura, a cópia definitiva fica bloqueada. Inventário e exportações parciais por API não substituem o backup para liberar migrations.

## Relação entre a recuperação e a janela de migrations

Em 14/12/2026 o proprietário autorizou a janela aditiva com o manifesto prévio, enquanto a recuperação definitiva seguia em preparação. O Supabase registrou as três migrations e a verificação posterior confirmou as relações anteriores. Registre o inventário, SHA do ciphertext e resultado da restauração quando a cópia definitiva estiver disponível. A publicação com receptores fechados, a prova HTTPS sintética e a primeira semana assistida seguem o [roteiro de implantação](JANELA_ATHLOS_1_0.md).

## Conferência após a configuração dos canais

A verificação atual do Codex encontrou o executor em execução, sem secrets ou variáveis de runtime vinculados. O único passo de credencial que precisa do proprietário agora é disponibilizar a referência do cofre para a sessão, ou disponibilizar o ciphertext de um dump integral já obtido por meio autorizado. A prova sintética aprovada não foi repetida.

Para a janela de migrations, deixar pré-selecionados os três arquivos versionados, a conferência de inventário e versões em leitura, os receptores inicialmente desligados e a revisão dos resultados após cada aplicação. A autorização de DDL segue separada e pode ser solicitada pela rota de proteção alternativa definida em 13/12/2026. [Janela aditiva](JANELA_ATHLOS_1_0.md#proteção-antes-da-aplicação). [Configuração dos canais já conferida](INTEROPERABILIDADE_DRIVE.md#configuração-real-dos-quatro-canais).

O preflight TCP somente leitura não alcançou o host direto na porta 5432 a partir do executor. Para o primeiro vínculo, selecione **Session pooler** em **Connect** no Supabase. A conectividade do pooler ainda precisa ser verificada com o endpoint exato fornecido pelo painel. Não foi tentado login no host direto.

## Evidência complementar do executor e da credencial

A imagem Supabase 17.12 com Vault 0.3.2 foi validada com um backup custom sintético, criptografia assimétrica e restauração isolada. O papel gerenciado `supabase_read_only_user` apresentou cobertura de leitura nos schemas auditados do ATHLOS. Verifique o estado de Database Token Access antes de decidir a credencial da janela. A auditoria também registra a contingência de rotação e a proposta de guarda persistente. [Homologação do backup definitivo](HOMOLOGACAO_BACKUP_DEFINITIVO.md)
