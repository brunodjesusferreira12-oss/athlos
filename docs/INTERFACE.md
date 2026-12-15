# Interface

A página inicial encaminha para a área privada. O login usa uma conta previamente provisionada no Supabase. A área do atleta inclui gestão de sessão, perfil e avaliações com pesagem sincronizada, métodos independentes e comparação temporal. O histórico de evolução exibe peso e energia quando disponíveis.

Relatórios podem ser filtrados, consultados por revisão e assinalados como lidos. Nutrição registra o planejamento mensal com revisões e aprovação explícita. O calendário acompanha atividades, competições, avaliações, metas e revisões nutricionais, incluindo objetivos e resultados.

O manifesto, ícones e service worker formam a base da instalação no iPhone. O service worker não intercepta solicitações ou armazena dados. Notificações recebidas pelo service worker usam texto genérico. Inscrição e envio de Web Push e instalação em dispositivo físico seguem pendentes.

## Planejamento e experiência diária

- Início mostra o treino do dia, recuperação, última análise e atividades registradas. Os atalhos preservam a data ou a sessão escolhida.
- Minha Semana abre o planejamento antes do gerenciamento. Os sete dias indicam as modalidades da semana selecionada. A sessão concentra os blocos, a ficha habitual ou proposta solicitada, a prescrição original e o acompanhamento da execução. A Central reúne fichas, importação, edição, histórico e rotina em tela própria.
- Agenda reúne treino SisRUN, ficha habitual, adaptação aprovada, execução Apple Saúde ou Hypertro e compromissos manuais. A leitura mensal usa a sessão autenticada, as políticas RLS e respostas sem cache. Agenda e Minha Semana usam a mesma projeção. Uma associação gravada vincula a execução à sessão. A coincidência de modalidade e data indica apenas associação pendente.
- A recuperação mostra a última medição, sua data e a média quando há pelo menos três observações anteriores na seleção. O diário registra os campos existentes e anota percepções voluntárias em um bloco textual identificado. A sinalização de dor usa o campo de desconforto, separado das notas de sono ou disposição. A Evolução indica a cobertura dos períodos e omite a média de referência quando a cobertura é insuficiente ou muito desigual.
- Os filtros de análise lembram o período predefinido por módulo. A Agenda lembra a visualização na sessão do navegador. Essas preferências contêm apenas a escolha da interface. Relatórios separam período, emissão e recebimento quando o recibo está disponível. A Central de Sincronização separa a última observação do último recebimento.
