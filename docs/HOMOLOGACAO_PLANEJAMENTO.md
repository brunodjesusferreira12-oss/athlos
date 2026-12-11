# Homologação do planejamento semanal

## Ambientes

A branch `feature/planejamento-semanal` parte do redesign com os refinamentos de Relatórios e Nutrição. As três migrations SisRUN e planejamento devem ser testadas em banco isolado antes de aplicação remota. O Preview de interface conserva as flags de ingestão real, receptores e Push semanal em `false`. O banco remoto precisa da migração homologada para disponibilizar Minha Semana com persistência.

## Critérios para liberar

- Conferir os dois anexos privados como amostras de formato, validar outras semanas e produzir fixtures sem dados do atleta.
- Homologar a execução no Apps Script com autenticação, limites, original conservado, recibo, replay e exceção. Revisar as permissões e o acesso do conector.
- Homologar conta, RLS, migrations, backup e rollback em ambiente isolado. Ativar primeiro por fixture autorizada e verificar a persistência e a exibição.
- Confirmar a escrita do ChatGPT na fila, completude das fichas, recibos dos dois destinos, replay parcial e proteção de treino executado. Testar indisponibilidade e ausência de contexto.
- Verificar entrega Web Push com mensagem genérica em iPhone e deduplicação por recibo confirmado. O envio está desativado por padrão.
- Aprovar explicitamente a ativação dos gatilhos e a primeira importação real após os passos acima.

Para interromper o processamento, desative as duas flags do Apps Script e as flags de ingestão específicas no Vercel. Preserve originais, recibos e revisões para análise e retomada.

## Evidências desta rodada

- [Preview protegido](https://athlos-ojlrtmoce-brunodjesusferreira12-oss-projects.vercel.app/login) em READY no deploy `dpl_B2aQkMrvodMJXKWerDMG8pGbFMng`. O acesso anônimo redirecionou para autenticação. O acesso autorizado confirmou o login HTTP 200. O deploy usa o commit de aplicação `e284984`.
- Node.js 22 com 48 testes automatizados, oito suítes SQL, TypeScript e build. A auditoria npm reportou zero vulnerabilidades.
- O ensaio com Next.js, GoTrue, PostgREST e Postgres locais confirmou PDF válido, autorização inválida, checksum incorreto, reenvio com o mesmo recibo, PDF ilegível em revisão, recebimento complementar e conflito de revisão. A captura Apps Script também foi exercitada com serviços simulados, incluindo replay, falha HTTP e arquivamento condicionado ao checksum.
- Chromium verificou a navegação até Minha Semana, a estrutura com repetições, a ficha complementar, a persistência da situação e a exportação autenticada. A tela foi verificada de 320 px a desktop. [iPhone emulado](planejamento/minha-semana-iphone.jpg) e [desktop](planejamento/minha-semana-desktop.jpg).
- Os dois PDFs privados mencionados pelo proprietário não estavam acessíveis no workspace desta rodada. A avaliação do formato usa exclusivamente a fixture sintética. O caminho Gmail e Drive aguarda homologação com os anexos autorizados e o Apps Script real.

O aceite visual definitivo dos 12 critérios foi registrado em [REDESIGN_ACCEPTANCE.md](REDESIGN_ACCEPTANCE.md). O transporte complementar e o contexto de monitoramento foram preparados para a sequência PL-04 e PL-05. A validação de leitura e escrita com o ChatGPT, a conferência dos PDFs privados e o comprovante operacional do Hypertro seguem como critérios da PL-06.

## Validação adicional após o aceite visual

- O [Preview protegido atualizado](https://athlos-2elaip26e-brunodjesusferreira12-oss-projects.vercel.app/login) executa `5c7ea37`. A Vercel registrou READY, redirecionamento HTTP 302 para o acesso anônimo e HTTP 200 para o login via acesso autorizado.
- Passaram 52 testes Node, oito suítes SQL, build e TypeScript em Node.js 22. A auditoria npm reportou zero vulnerabilidades.
- Chromium e Supabase local confirmaram a associação de distribuição parcial a uma sessão persistida, replay com o mesmo recibo, recusa de sessão desconhecida e exportação de situação no recorte diário. O download autenticado da ficha sintética foi validado pelo parser original do Hypertro, commit `23aa1d0`.
- A fila complementar passou por ensaio simulado de recibo incompatível, pausa de reenvio, revisão conflitante e arquivamento após recibo confirmado. A configuração externa permanece pendente.
