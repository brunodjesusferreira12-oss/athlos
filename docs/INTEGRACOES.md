# Integrações privadas

## Health Export Kit

O JSON real já existente no Drive confirmou as seções de atividade, corpo, coração e sono. O parser atual foi exercitado sem persistir a exportação. O primeiro receptor aceita peso em kg (sem gordura, massa magra ou IMC da balança) e energia diária ativa e de repouso. O total depende dos dois componentes. Calorias dos treinos não entram nesse total. A cobertura inicial fica desconhecida.

O receptor `POST /api/integrations/health` requer `Authorization: Bearer …`, `Content-Type: application/json`, `X-Athlos-Export-Id` estável por versão e `X-Athlos-Sha256` calculado sobre os bytes. Aceita até 2 MiB. O HTTP 200 retorna `receipt_id` e `sha256` após commit do banco. Um reenvio idêntico retorna o mesmo recibo. Uma divergência de peso no mesmo instante ou de valores de energia na mesma data de exportação cancela toda a transação. Exportações mais antigas não sobrescrevem energia mais recente. O dia segue desconhecido quanto à cobertura, inclusive após aceitar uma nova exportação.

Para uma homologação com fixtures, configure as variáveis de servidor descritas em `.env.example` em ambiente protegido. O ID do atleta vem da configuração do servidor. A chave de servidor do Supabase não vai no Apps Script ou no navegador. O destino do payload deve ser HTTPS. O script `integrations/drive-sync.gs` precisa das propriedades `ATHLOS_HEALTH_FOLDER`, `ATHLOS_HEALTH_RECEIVER` e `ATHLOS_HEALTH_TOKEN`. Ele registra recibos em propriedades do Apps Script, sem mover ou editar arquivos. Falhas podem ser revistas nas execuções do Apps Script. Erros ficam pendentes e são novamente elegíveis após uma hora. Estratégia de paginação e armazenamento de recibos para volumes acima das cotas das propriedades ainda deve ser homologada.

Antes de habilitar dados pessoais, execute homologação do fluxo Apps Script → receptor com conta e arquivos sintéticos, revise quotas e verifique os recibos no banco. A ingestão de treinos, sono, frequência cardíaca, HRV, passos e distâncias ainda depende de contratos e testes por métrica.

## Relatórios ChatGPT

Coloque arquivos `athlos-report-*.json` em uma pasta privada de integração, com `schema_version: 1`, `report_id` estável entre revisões, `revision` inteira positiva, `kind` (`daily`, `weekly`, `monthly`), `period_start` e `period_end` (YYYY-MM-DD), `generated_at` UTC, `title`, `body` em texto, `indicators` (chaves de métrica com `value` numérico ou nulo e `unit`), `recommendations` e `gaps` como listas de texto e `provenance` como lista de objetos com `source` e `scope`. Há um exemplo sintético em `tests/report-import.test.mjs`.

O receptor `POST /api/integrations/reports` usa o token exclusivo dos relatórios e o cabeçalho `X-Athlos-Sha256`. Ele vincula a conta no servidor e só confirma após a transação. Reenviar os mesmos bytes do mesmo relatório e revisão retorna o mesmo recibo. Para corrigir conteúdo, publique uma revisão nova mantendo o período e o tipo. O Apps Script usa o mesmo mecanismo de recibo em `syncAthlosReports` com as propriedades `ATHLOS_REPORTS_FOLDER`, `ATHLOS_REPORTS_RECEIVER` e `ATHLOS_REPORTS_TOKEN`.

As três automações existentes apontam para fontes no Drive. O histórico disponível não comprovou escrita no diretório de integração. O teste de entrega deve usar um relatório sintético e conferir duas vezes o ID do recibo, antes de conectar as automações existentes.

Os [procedimentos do Ciclo 02](HOMOLOGACAO-CICLO-02.md) documentam a configuração da fila e do Preview. Os exemplos sintéticos diário, semanal e mensal estão em `integrations/fixtures/` e são validados automaticamente pelo parser. O campo `body` contém a análise em texto. As três automações existentes continuam com o contrato e o fluxo atuais.
