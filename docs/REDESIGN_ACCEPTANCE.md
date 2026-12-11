# Aceite visual do redesign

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
