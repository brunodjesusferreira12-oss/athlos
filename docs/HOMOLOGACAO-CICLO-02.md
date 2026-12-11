# Homologação do ATHLOS — Ciclo 02

## Segurança

Em 11/12/2026, o endpoint público de configurações do Supabase retornou `disable_signup: false`. No painel do projeto ATHLOS, desligue **Allow new users to sign up**, mantenha o provedor de e-mail para contas existentes e confirme `disable_signup: true`. Crie contas somente por convite ou na administração do Supabase. O Advisor exibiu alerta de senhas vazadas durante o ciclo, mas retornou lista vazia na última consulta. O controle nativo de senhas vazadas é [Pro ou superior](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). No plano gratuito, use senha aleatória exclusiva, gerenciador de senhas com verificação de vazamentos, convites administrados e MFA TOTP quando configurado e homologado.

A conta sintética `1483e48e-80e6-4421-871c-a654fde988b0` foi removida no Supabase com autorização. A seleção confirmou zero usuários, sessões, perfis, pesos, avaliações, relatórios, leituras, recibos, planos, aprovações e eventos associados.

## Preview e credenciais

No projeto Vercel ATHLOS, configure as variáveis da seção de integração de `.env.example` somente para Preview de `feature/private-area`. Use uma conta sintética dedicada e copie seu UUID para os campos de proprietário. Use tokens de alta entropia separados para cada receptor. Grave a chave de servidor somente no ambiente de execução da Vercel. Reimplante o Preview e mantenha Deployment Protection ligado. Se disponível no plano e aprovado na Vercel, configure um segredo de bypass de automação para o Preview e coloque-o também nas propriedades do Apps Script. O script transmite o bypass por cabeçalho em HTTPS e bloqueia redirecionamentos. Se o recurso implicar cobrança, mantenha o Preview protegido e interrompa o teste externo até existir uma alternativa autorizada.

## Drive e Apps Script

A [fila privada do ATHLOS](https://drive.google.com/drive/folders/1ZO7Wtv_0-1vos-r_9Pcwwc1BPBS-QmrS) tem os diretórios Pendentes, Recebidos e Falhas. O JSON sintético diário está em Pendentes. Configure `ATHLOS_REPORTS_ROOT`, `ATHLOS_REPORTS_FOLDER`, `ATHLOS_REPORTS_RECEIVED` e `ATHLOS_REPORTS_FAILURES` com os IDs dessas pastas. Para uma fila nova, `setupAthlosReportQueue` cria a estrutura e grava os IDs. Ao usar a fila existente, preencha as propriedades diretamente para evitar uma segunda pasta.

Em um projeto Apps Script exclusivo do ATHLOS, instale `integrations/drive-sync.gs` e grave `ATHLOS_REPORTS_RECEIVER` e `ATHLOS_REPORTS_TOKEN` nas propriedades. Autorize Drive e solicitações HTTPS. Com a conta sintética configurada, rode `syncAthlosReports` manualmente primeiro com persistência indisponível e depois após corrigir a falha e liberar o retry. Confira que o JSON permaneceu em Pendentes na falha e foi movido para Recebidos somente após o recibo. Compare o identificador e SHA-256 com o Supabase e abra o relatório no ATHLOS. Uma falha de transporte ou recibo gera só metadados na pasta Falhas. Falhas podem ser reenviadas após uma hora. Se o recibo já estiver salvo, retentar o arquivamento não reenvia o arquivo.

As funções de saúde e Hypertro leem arquivos e guardam recibos em propriedades. Elas não movem nem editam os arquivos de origem. Não instale gatilhos antes de concluir a homologação.

## Dados esportivos

O parser Health Export Kit v2 interpreta timestamps compactos pelo intervalo e fuso declarados no arquivo. Datas ambíguas são recusadas. Observações têm fonte, fuso, data local, cronologia do arquivo e recibo. A cobertura de energia continua desconhecida. Passos, sono, HRV diária, repouso, sessões, FC por minuto e splits são armazenados quando disponíveis. As amostras contínuas compactadas de HRV ainda não são importadas ponto a ponto. Os períodos dos painéis são janelas consecutivas de 7 ou 30 dias. O pace agregado usa a duração total dividida pela distância total das sessões com ambos os valores positivos. O painel usa a sobreposição temporal para preferir uma sessão Hypertro quando existe uma única correspondência forte de musculação. As duas fontes originais permanecem registradas.

O Hypertro 1.0 é recebido em `POST /api/integrations/hypertro` por um token próprio e admite sessões concluídas. IDs e revisões da sessão, ocorrências e séries são mantidos. Volume é o fornecido pela exportação. Nenhuma carga ausente vira zero. A fila do ATHLOS não precisa enviar nada ao Hypertro.

## iPhone

Abra o Preview no Safari, entre com a conta de homologação, adicione à Tela de Início e abra pelo ícone. Em Configurações, ative as notificações e autorize a permissão do sistema. Envie um teste, bloqueie a tela e verifique o recebimento com o texto genérico do ATHLOS. Toque na notificação e confirme que a área privada exige sessão. Cancele a inscrição e confira que o botão volta a oferecer ativação. Navegue com a sessão encerrada e valide que dados da área privada não aparecem offline. Esse teste exige um iPhone físico. O envio autenticado disponível neste ciclo é acionado pelo próprio atleta para seu dispositivo.
