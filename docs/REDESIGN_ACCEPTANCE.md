# Aceite visual do redesign

## Aceite visual definitivo — ATHLOS 1.0

Em 11/12/2026, o proprietário aprovou os 12 critérios do redesign. O refinamento de Relatórios e Nutrição foi aprovado integralmente, sem observações adicionais. O aceite referencia o código de aplicação `2e11bf0` e as evidências e capturas de `5e08433`.

A identidade Premium Esportivo fica consolidada como referência para o planejamento semanal. A publicação segue condicionada à homologação operacional definitiva.

## Base e proteção

- Base operacional `f6ec2c0`; branch de avaliação `feature/premium-redesign`.
- O conteúdo das capturas vem de uma conta sintética em Supabase local. As operações remotas de saúde e a branch operacional ficam fora do ensaio visual.
- Compare Início, Login, Relatórios, Medidas e Configurações com a base. Use a galeria para abrir as demais telas em iPhone e desktop.
- Confira a navegação inferior, as safe areas, os estados vazios, a leitura das unidades e os detalhes de sessão. Em um iPhone físico, valide a Tela de Início, teclado e Web Push; a emulação Chromium avalia dimensões e fluxo web.

## Critérios

| Área | Evidência |
| --- | --- |
| Visual | [Galeria e comparação](redesign/GALERIA.md) |
| Funcional | Testes de apresentação e fluxos de navegador com conta sintética. |
| Segurança | Verificação de isolamento da branch e ausência de alterações em migrations, integrações, ações de autenticação e service worker. |
| Release | Preview protegido nesta branch e ingestão real desativada. |

## Resultado

- 34 capturas em 393 px e 1440 px. A comparação cobre cinco telas, e a galeria inclui todos os doze destinos do redesign, incluindo Login e Mais.
- Chromium verificou 11 destinos internos em oito larguras. Em uma conta sintética do Supabase local, foram exercitados login, leitura de relatório, salvamento de avaliação em cinco etapas, diário de recuperação, seleção de período, consulta de pontos do gráfico e logout.
- Os 42 testes Node, as sete suítes SQL, o build e o TypeScript passaram. A auditoria npm reportou zero vulnerabilidades.
- O Preview de avaliação usa as variáveis públicas de autenticação do ATHLOS e flags de branch para manter ingestão real, envio automático de Push e recuperação por e-mail desativados. O código e a configuração operacional desses fluxos foram preservados. [Preview protegido](https://athlos-git-feature-pr-264570-brunodjesusferreira12-oss-projects.vercel.app/login).
- O aceite físico no iPhone ainda precisa cobrir Safari instalado, teclado, VoiceOver e nova conferência de ícone e Push em ambiente com VAPID.

## Refinamento para a candidata ATHLOS 1.0

O proprietário aprovou dez critérios e pediu ajustes somente em Relatórios e Nutrição. A candidata visual está no commit `2e11bf0` de `feature/premium-redesign`. A [comparação com 14 capturas](redesign/refinamento/README.md) cobre ambos os módulos a 393 px e 1440 px.

- Relatórios destaca a análise recente por filtro, apresenta unidades no contexto do período e mantém o texto integral em uma tela de leitura. Versões são associadas pelo identificador oficial do relatório. A confirmação continua vinculada à revisão lida.
- Nutrição separa plano vigente, propostas e histórico mensal. A comparação apresenta os campos recebidos que mudaram. A aprovação exige confirmação explícita. O histórico apresenta datas de aprovação e revisões.
- O contrato v1 continua como recebido. Relatórios de texto livre mostram o original e seus dados estruturados existentes. A apresentação aceita seções opcionais quando já armazenadas. Uma futura ampliação da ingestão de seções precisa ser versionada e homologada separadamente.
- A candidata aguarda as verificações operacionais finais da conta definitiva, recuperação de acesso, backup gerenciado, Push e ícone no iPhone. A liberação e a ativação gradual seguem o [roteiro operacional](PREPARACAO-PRODUCAO.md). O Preview visual roda com ingestão real e gatilhos desligados.

O build do Preview `dpl_25EVBJpjjwdHeSq6UxwBPWJbCWRK` ficou READY. A navegação anônima retornou HTTP 302 para a autenticação Vercel e a verificação autorizada do login retornou HTTP 200. O escopo de variáveis continua separado por branch. [Abrir Preview](https://athlos-e3d2d1q59-brunodjesusferreira12-oss-projects.vercel.app/login).

Em Node 22 passaram 42 testes, sete suítes SQL, TypeScript e build. A auditoria npm reportou zero vulnerabilidades.

No Chromium, o ensaio sintético confirmou recepção HTTP e persistência dos dois contratos, reenvio idempotente de relatório, filtros, leitura integral, acesso à revisão anterior e confirmação de leitura após nova navegação. A proposta foi exibida antes da aprovação. A confirmação explícita gravou a aprovação no Supabase local, tornou a revisão elegível para a aba vigente e manteve as revisões anteriores no histórico. O ensaio verificou ausência de rolagem horizontal involuntária em 11 destinos por oito larguras de 320 a 1440 px.
