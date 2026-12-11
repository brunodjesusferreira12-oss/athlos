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
