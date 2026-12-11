# Preparação final para produção

## Evidência do proprietário

O proprietário confirmou projeto Apps Script criado, configurado e autorizado. O diagnóstico `checkAthlosReportReceiver` retornou HTTP 401 com JSON `unauthorized`. `syncAthlosReports` entregou o relatório à conta de homologação, onde o proprietário o consultou. `replayAthlosDailyFixture` retornou HTTP 200, `idempotent: true` e o recibo `f8912697-8d3a-4283-be32-ed5f5c07427c`. A conferência dos conectores encontrou Pendentes e Falhas vazias, a fixture com o SHA-256 esperado em Recebidos e o recibo no banco remoto.

O proprietário instalou o ATHLOS pela Tela de Início do iPhone, entrou na conta e recebeu Web Push com o aplicativo fechado e a tela bloqueada. A mensagem era genérica. O ícone exibido parecia uma letra A padrão. O código passou a declarar favicon, ícone Apple Touch com caminho novo, ícone de manifesto com margem para recorte e o ícone da notificação. O iOS pode continuar usando o ícone da instalação anterior ou escolher a identidade da Tela de Início.

## Segurança, conta definitiva e acesso recuperável

A consulta pública confirmou `disable_signup: true`, `external.anonymous_users: false` e e-mail habilitado. O Advisor sinalizou proteção nativa contra senhas vazadas desativada (disponível no plano Pro) e RLS sem políticas na tabela interna de despacho, restrita a `service_role`. O proprietário deve confirmar os valores efetivos de senha e rate limits no painel e decidir se a conta individual já autorizada será a definitiva. Registre o UID no ambiente protegido antes de vincular os quatro receptores. Se houver conta distinta, crie-a por convite autorizado no painel Supabase, deixe a conta de homologação independente e confirme e-mail, login e isolamento.

A recuperação por e-mail permanece desativada até o template `{{ .Token }}` e o remetente permitido serem testados. Como alternativa sem contratação, use o administrador autenticado do Supabase. Verifique a identidade fora do app e confirme o UID da conta. Se necessário, redefina a senha com `auth.admin.updateUserById` em máquina segura, lendo a chave de servidor de um cofre e a nova senha de um gerenciador. Entregue a senha temporária por canal privado e teste login e troca de senha com o atleta. Em suspeita de comprometimento, revogue as sessões da conta pelo procedimento oficial disponível e considere os tokens de acesso ainda válidos até expirar. Não compartilhe credenciais, códigos ou links de recuperação no chat.

## Backup gerenciado e recuperação

O ensaio local anterior restaurou um relatório, um recibo e RLS. Antes de publicar, exporte do projeto gerenciado a partir de máquina controlada, com conexão SSL, credenciais do painel e armazenamento criptografado. Use um serviço libpq local protegido, com senha em `.pgpass` com permissão 0600 ou recuperada do cofre. Não use a chave da API como senha de banco. Exemplo para operador com `PGSERVICE=athlos_origem` já configurado:

```sh
umask 077
pg_dump --format=custom --schema=public --schema=auth --schema=supabase_migrations \
  --file="$ATHLOS_BACKUP_DIR/athlos-$(date -u +%Y%m%dT%H%M%SZ).dump"
```

Mantenha o backup fora do Git e do Drive de integração. Registre data, checksum SHA-256, versões das migrations e responsável pela custódia. O dump é lógico. Configurações de Auth, SMTP, segredos e políticas operacionais da Vercel devem ter um inventário separado, sem valores. Preserve também a fila no Drive, que fica fora do banco. Para ensaiar a restauração, use um ambiente Supabase/Postgres isolado e compatível, com funções e roles do Auth e extensões já preparadas. Inspecione `pg_restore --list` e o relatório de erros, preserve a estrutura gerenciada da instância e valide relatórios, recibos, ownership, RLS e login controlado antes de autorizar qualquer recuperação sobre produção. Não use `--clean` no banco ativo. O dump real e sua recuperação gerenciada exigem conexão autorizada e custódia do proprietário.

A lista dos dados sintéticos está em [limpeza-homologacao.sql](../scripts/limpeza-homologacao.sql). O script trava e confere a seleção e termina com `ROLLBACK`. Ele delimita quatro recibos, um relatório e sua leitura vinculada, uma proposta, três observações e uma linha de energia. A conta e a inscrição de Push ficam fora da seleção. Para limpar efetivamente, pause os emissores, retire os hashes de teste da allowlist de Preview, confira o backup e obtenha autorização para a seleção antes de trocar o rollback por commit. Preserve a fixture arquivada como evidência.

## Configuração preparada na Vercel

O domínio escolhido é o existente [athlos-lake.vercel.app](https://athlos-lake.vercel.app). A associação já existe no projeto ATHLOS, sem domínio novo ou cobrança. Não foi feita promoção. O projeto ainda anuncia Node.js 26 como padrão. Configure Node.js 22 para a publicação, como nos Previews testados.

Produção tem variáveis públicas do Supabase ATHLOS, chave de servidor sensível já existente, VAPID próprio, tokens sensíveis próprios para os quatro receptores e os três controles explicitamente em `false`: ingestão real, Push automático de relatórios e recuperação por e-mail. Os quatro `ATHLOS_*_OWNER_ID` de produção ficam pendentes até confirmar o UID definitivo. Quando chegar a hora de ativar, provisionar os tokens nas propriedades do Apps Script exige transferência direta no ambiente seguro. Caso o valor sensível não possa ser lido após guardar, gere a substituição em cofre e atualize as duas pontas juntas. Não reutilize a chave VAPID nem os tokens de Preview em produção.

## Homologação das outras fontes no Apps Script

As fixtures foram copiadas para uma [pasta privada separada](https://drive.google.com/drive/folders/1-ukVcHkR8Nord4fy-3L0RLBxWguuX6eS). A configuração de Preview não toca pastas do Hypertro nem do Apple Saúde reais. Atualize o código no projeto Apps Script já autorizado, execute `configureAthlosOtherIntegrationsPreview` e insira nas propriedades os tokens de Preview `ATHLOS_HEALTH_TOKEN`, `ATHLOS_HYPERTRO_TOKEN` e `ATHLOS_NUTRITION_TOKEN`. Preserve o bypass já homologado e execute manualmente uma função por vez:

| Função | Resultado esperado |
| --- | --- |
| `syncAthlosHealth` | Recibo `29c2ab3c-d2e8-4183-9036-800e43efd17b` se usar o ID externo da prova direta; o ID padrão do Apps Script deriva do ID e da data do arquivo Drive, portanto pode criar um recibo novo para a mesma fixture, mantendo as observações deduplicadas. Reenvios do mesmo arquivo preservam o recibo da entrega. O arquivo fica no lugar. |
| `syncAthlosHypertro` | Mesmo recibo `71efe1e0-ee93-4894-bd40-a280eb554b73` e uma única sessão observada pelo par sessão/revisão. O arquivo fica no lugar. |
| `syncAthlosNutrition` | Mesmo recibo `3db5d173-8cc0-469c-a11f-1619e11fdc25` e uma única proposta, aguardando aprovação. O arquivo vai de Pendentes a Recebidos depois do recibo. |

Registre os resultados em Execuções, confira os recibos e não altere bytes nem timestamps das fixtures durante o teste. O código não instala gatilhos. Depois da aprovação de produção, em Apps Script → **Gatilhos**, adicione um gatilho baseado em tempo para `syncAthlosScheduled`, começando com janela diária. Configure `ATHLOS_AUTOMATIC_SYNC_ENABLED=true` e apenas a propriedade `ATHLOS_<FONTE>_AUTO_ENABLED=true` da primeira fonte. As quatro fontes são `REPORTS`, `HEALTH`, `HYPERTRO` e `NUTRITION`. Pare o processamento pondo a opção global em `false`, e remova o gatilho se quiser cessar as execuções. As funções manuais permanecem disponíveis.

## Ordem de entrada

1. No iPhone, cancele a inscrição, reabra Configurações e confirme que o teste não está disponível. Reative, envie outro teste e confira a entrega com a tela bloqueada. Para validar o ícone novo, instale o [Preview visual atualizado](https://athlos-7ztxvfi2q-brunodjesusferreira12-oss-projects.vercel.app/login) pela Tela de Início. O Preview novo tem origem distinta; trate suas permissões e inscrições como independentes.
2. Confirme a conta definitiva, o backup e a execução Apps Script das três fontes restantes. Valide os limites de autenticação e a alternativa administrativa.
3. Somente após aprovação explícita, publique a versão aprovada em Node 22 para o domínio existente, com ingestão desativada. Confira login, logout, RLS, ícones, Push e monitoramento.
4. Crie uma fila de produção separada e configure um receptor por vez. Após validar o vínculo, habilite ingestão real e importe um lote pequeno. Rode a simulação histórica antes de qualquer lote e compare recibos, datas, cobertura e conflitos. O histórico avança por lotes inspecionados; problemas de isolamento, checksums ou duplicatas pausam a etapa.
5. Integre as três automações do ChatGPT uma por vez ao [contrato e à fila de relatórios](ACEITE-OPERACIONAL.md#integração-futura-com-as-automações-do-chatgpt), começando por uma saída sintética. Mantenha todos os gatilhos desligados até comprovar cada emissão. Esta rodada preservou as três automações.
