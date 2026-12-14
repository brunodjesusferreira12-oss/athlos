# Roadmap

## Operação atual

- Acompanhar os ciclos horários até concluir o histórico de Apple Saúde e Hypertro. Conferir cobertura por indicador e retomar semanas oficiais anteriores do SisRUN pelo cursor histórico do acionador já instalado.
- Confirmar o primeiro recibo agendado de cada uma das três automações migradas. As fichas base atendem à rotina habitual. A distribuição de uma adaptação aguarda solicitação e aprovação do atleta.
- Executar o backup integral e a restauração isolada assim que a credencial protegida estiver disponível. [Evidências e pendências](STATUS.md#consolidação-operacional-e-histórico).

## Aceite visual do ATHLOS 1.0

Os 12 critérios foram aprovados pelo proprietário. Preserve a identidade Premium Esportivo de `2e11bf0` e as evidências de `5e08433`. A liberação depende da homologação operacional definitiva. [Registro formal](docs/REDESIGN_ACCEPTANCE.md#aceite-visual-definitivo--athlos-10).

| Etapa | Critério de entrega |
| --- | --- |
| Conta privada | Login, logout, sessão, perfil, isolamento entre contas e ambiente de homologação. |
| Antropometria | Persistência append-only, pesagem rastreável, medidas bilaterais e comparação por equação. YMCA depende de validação científica. |
| Dados esportivos | Auditoria do Health Export Kit, importação histórica, sincronização segura, recibos persistidos, cobertura e conflitos. Painéis por esporte e recuperação. |
| Relatórios ChatGPT | Contrato JSON, receptor autenticado, revisões, leitura e verificação da entrega das três automações no Drive. |
| Nutrição | Plano mensal, revisões, aprovação explícita, estratégias por treino e comparação entre períodos. |
| Calendário e Hypertro | Compromissos, metas e leitura de exportações já disponíveis do Hypertro. |
| PWA | Manifesto, ícones e service worker, preferências de Web Push e teste de instalação, sessão e notificações em iPhone. |

A integração de dados reais depende da homologação de segurança.

## Ciclo 02

- Entregue no código — armazenamento esportivo e Hypertro, painéis de desempenho e recuperação, diário voluntário, fila privada com recibos e Web Push com inscrição e teste autenticado.
- Homologação ainda necessária — fechar o cadastro público, provisionar os segredos de ingestão no Preview, executar o fluxo Apps Script com a fixture e validar a instalação e o recebimento de Push em iPhone físico.
- Ampliação posterior — amostras contínuas compactadas de HRV, histórico paginado de períodos antigos e vínculo explícito para sessões com sobreposição ambígua.

## Ciclo 03

- Preparado no código — contratos ChatGPT, proposta nutricional, exportação privada revisável, simulação em lote, HRV pontual, recebimento de relatório com notificação deduplicada e central de sincronização.
- Liberação condicionada — desativar cadastro público e anonimato, validar recuperação, credenciais segregadas, recibo remoto Apps Script e teste físico no iPhone. Consulte [homologação operacional](docs/HOMOLOGACAO-CICLO-03.md).

## Aceite operacional

- Confirmado: quatro receptores no Preview protegido, persistência sintética remota, replay sem duplicação, RLS por UID e ensaio local de backup e restauração.
- Para liberação: fechar as verificações pendentes de interface, validar PWA e notificações no iPhone, verificar recuperação e política de senha, definir a conta definitiva e confirmar backup gerenciado. Ativar automações e histórico por etapas após o aceite. Consulte [ACEITE-OPERACIONAL.md](docs/ACEITE-OPERACIONAL.md).

## Preparação de produção

- Execução manual das quatro integrações confirmada pelo proprietário. Recibos e arquivamento nutricional conferidos. [Evidências](docs/ACEITE-OPERACIONAL.md#fechamento-manual-das-quatro-integrações).

- Aceitos Apps Script de relatórios, idempotência, interface e entrega física Web Push inicial. Recibos remotos das demais fontes já foram verificados por HTTP direto.
- Fechar cancelamento/reativação e ícone em iPhone, confirmar a conta definitiva, backup gerenciado e política de recuperação. Após liberação explícita: publicar no domínio existente com ingestão desligada e ativar por fonte conforme o [plano de entrada](docs/PREPARACAO-PRODUCAO.md#ordem-de-entrada).

## Redesign premium esportivo

- Fundação visual, login e navegação mobile/desktop no branch separado.
- Início, performance, recuperação, evolução, medidas, relatórios, nutrição, calendário e configurações reorganizados.
- Avaliação visual e validação física em iPhone antes de reunir a branch operacional com o redesign. [Critérios](docs/REDESIGN_ACCEPTANCE.md)
- Evidências entregues na [galeria comparativa](docs/redesign/GALERIA.md). Após aceite visual, repetir o roteiro físico de PWA e Push com a configuração de homologação antes de consolidar as branches.

- Candidata ATHLOS 1.0 preparada em `feature/premium-redesign`. Antes de liberar, concluir as verificações do [roteiro operacional](docs/PREPARACAO-PRODUCAO.md).

## Planejamento semanal integrado

- Captura SisRUN isolada, importação PDF conservadora, revisões, Minha Semana, contexto privado e receptor complementar de planejamento em `feature/planejamento-semanal`.
- Próximos marcos são leitura de amostras reais autorizadas, homologação Google, distribuição e reconciliação com Hypertro e integração das rotinas ChatGPT. [Critérios](docs/HOMOLOGACAO_PLANEJAMENTO.md).

- A prova HTTPS sintética do SisRUN passou, com recibo no Supabase, reenvio idempotente e arquivamento no Drive. O ATHLOS 1.0 foi publicado com a ingestão desativada. Próximos marcos são confirmar a sessão pessoal no domínio definitivo e operar a primeira semana assistida com um único PDF aprovado. Depois, validar Apple Saúde, Hypertro e ChatGPT por fonte antes de liberar gatilhos. [Janela do ATHLOS 1.0](docs/JANELA_ATHLOS_1_0.md#publicação-definitiva-em-14122026).
