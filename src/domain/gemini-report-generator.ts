import type { AnalysisContextPayload } from './analysis-context';
import { parseChatGPTReport, type ChatGPTReport } from './report-import.mjs';

export type ReportKind = 'daily' | 'weekly' | 'monthly';

export interface ReportPeriod {
  kind: ReportKind;
  period_start: string;
  period_end: string;
  report_id: string;
  window_days: number;
}

export interface ReportSeriesPoint {
  date: string;
  value: number | null;
}

export interface ReportSeries {
  title: string;
  unit: string;
  style: 'bars' | 'line';
  points: ReportSeriesPoint[];
}

export type ReportV1 = ChatGPTReport;

export interface GenerationAttemptLog {
  model: string;
  attempt: number;
  status: number | 'network_error' | 'timeout' | 'invalid_output';
  reason: string;
  elapsed_ms: number;
}

export interface GenerateReportResult {
  report: ReportV1;
  meta: {
    model: string;
    attempts: GenerationAttemptLog[];
    total_elapsed_ms: number;
    usage_metadata: Record<string, unknown> | null;
  };
}

const DEFAULT_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];
const RETRYABLE_HTTP = new Set([429, 500, 502, 503, 504]);
export const PRIMARY_MODEL_TIMEOUT_MS = 35_000;
export const FALLBACK_MODEL_TIMEOUT_MS = 50_000;

// JSON Schema enviado ao Gemini para estruturar somente os campos autorais.
// Metadados, provenance, gaps deterministicos e presentation.series sao montados em codigo.
const GEMINI_OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Titulo curto e objetivo em portugues (ate ~90 caracteres).',
    },
    presentation_summary: {
      type: 'string',
      description: 'Resumo executivo em 1 ou 2 frases curtas para o cabeçalho do app, destacando o principal desvio ou lacuna quando houver.',
    },
    body: {
      type: 'string',
      description: 'Corpo integral do relatorio em Markdown claro, tabelas compactas quando uteis, sem repetir JSON bruto.',
    },
    indicators: {
      type: 'array',
      description: 'Indicadores-chave numericos citados no relatorio (use key em snake_case).',
      items: {
        type: 'object',
        properties: {
          key: { type: 'string' },
          value: { type: ['number', 'null'] },
          unit: { type: 'string' },
        },
        required: ['key', 'value', 'unit'],
      },
    },
    recommendations: {
      type: 'array',
      items: { type: 'string' },
      description: 'Lista de 2 a 6 recomendacoes praticas e acionaveis.',
    },
    extra_gaps: {
      type: 'array',
      items: { type: 'string' },
      description: 'Lacunas adicionais relevantes identificadas na analise.',
    },
  },
  required: ['title', 'presentation_summary', 'body', 'indicators', 'recommendations', 'extra_gaps'],
};

function parseDateUTC(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatDateUTC(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

function shiftDateISO(isoDate: string, deltaDays: number): string {
  const dt = parseDateUTC(isoDate);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatDateUTC(dt);
}

export function resolveTargetPeriods(
  reportDayISO: string,
  requested: 'auto' | ReportKind,
  flags: { weeklyEnabled: boolean; monthlyEnabled: boolean }
): ReportPeriod[] {
  const dt = parseDateUTC(reportDayISO);
  const dow = dt.getUTCDay(); // 0 = domingo, 1 = segunda
  const dayOfMonth = dt.getUTCDate();

  const makeDaily = (): ReportPeriod => ({
    kind: 'daily',
    period_start: reportDayISO,
    period_end: reportDayISO,
    report_id: `athlos-daily-${reportDayISO}`,
    window_days: 90,
  });

  const makeWeekly = (): ReportPeriod => {
    // Ultima semana civil completa (segunda a domingo)
    const offsetFromCurrentMonday = (dow + 6) % 7;
    const prevMonday = new Date(dt.getTime());
    prevMonday.setUTCDate(dt.getUTCDate() - offsetFromCurrentMonday - 7);
    const prevSunday = new Date(prevMonday.getTime());
    prevSunday.setUTCDate(prevMonday.getUTCDate() + 6);
    const start = formatDateUTC(prevMonday);
    const end = formatDateUTC(prevSunday);
    return {
      kind: 'weekly',
      period_start: start,
      period_end: end,
      report_id: `athlos-weekly-${start}`,
      window_days: 180,
    };
  };

  const makeMonthly = (): ReportPeriod => {
    // Ultimo mes civil encerrado
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth(); // 0-indexed
    const firstPrev = new Date(Date.UTC(y, m - 1, 1));
    const lastPrev = new Date(Date.UTC(y, m, 0));
    const start = formatDateUTC(firstPrev);
    const end = formatDateUTC(lastPrev);
    return {
      kind: 'monthly',
      period_start: start,
      period_end: end,
      report_id: `athlos-monthly-${start}`,
      window_days: 365,
    };
  };

  if (requested === 'daily') return [makeDaily()];
  if (requested === 'weekly') return [makeWeekly()];
  if (requested === 'monthly') return [makeMonthly()];

  const out: ReportPeriod[] = [makeDaily()];
  if (flags.weeklyEnabled && dow === 1) out.push(makeWeekly());
  if (flags.monthlyEnabled && dayOfMonth === 1) out.push(makeMonthly());
  return out;
}

export function getConfiguredModels(): string[] {
  const raw = process.env.ATHLOS_GEMINI_MODELS ?? '';
  const list = raw
    .split(',')
    .map((m) => m.trim())
    .filter((m) => /^[a-z0-9][a-z0-9._-]{1,63}$/i.test(m));
  return list.length > 0 ? list : DEFAULT_MODELS;
}

function sanitizeForGemini(data: unknown): Record<string, unknown> {
  // Remove chaves internas que nao ajudam na analise (ex.: user_id residual ou IDs de recibo)
  const clone = JSON.parse(JSON.stringify(data)) as Record<string, unknown>;
  const stripKeys = new Set(['user_id', 'owner_id', 'id', 'observation_id']);

  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (stripKeys.has(k)) continue;
        out[k] = walk(v);
      }
      return out;
    }
    return node;
  };

  return walk(clone) as Record<string, unknown>;
}

export function compactContextForGemini(
  context: AnalysisContextPayload,
  kind: ReportKind
): Record<string, unknown> {
  if (kind !== 'daily') {
    return sanitizeForGemini(context);
  }

  const cutoff14d = shiftDateISO(context.report_day, -13);
  const cutoff4d = shiftDateISO(context.report_day, -3);

  const recentStrengthSessions = context.strength.sessions_last_28d.slice(0, 3);
  const recentExerciseIds = new Set<string>();
  for (const session of recentStrengthSessions) {
    for (const ex of session.exercises) {
      recentExerciseIds.add(String(ex.exercise_id));
    }
  }
  const filteredExerciseTrends = context.strength.exercise_trends
    .filter((trend) => recentExerciseIds.has(String(trend.exercise_id)))
    .map((trend) => ({
      exercise_id: trend.exercise_id,
      name: trend.name,
      sessions_observed: trend.sessions_observed,
      comparable_equipment: trend.comparable_equipment,
      latest: trend.latest,
      previous: trend.previous,
      delta_volume_kg: trend.delta_volume_kg,
      delta_max_weight_kg: trend.delta_max_weight_kg,
    }));

  const compacted = {
    ...context,
    daily_recent_14d: context.daily_recent_14d.slice(-10),
    sisrun: {
      current_week: context.sisrun.current_week,
    },
    running: {
      weekly_volume_90d: context.running.weekly_volume_90d.slice(-4),
      sessions_last_28d: context.running.sessions_last_28d
        .filter((r) => String(r.local_date ?? '') >= cutoff14d)
        .map((r) => {
          if (String(r.local_date ?? '') >= cutoff4d) return r;
          const { splits: _omitSplits, ...rest } = r;
          return rest;
        }),
      unassigned_shoe_keys_28d: context.running.unassigned_shoe_keys_28d.filter(
        (r) => String(r.date ?? '') >= cutoff14d
      ),
    },
    strength: {
      recent_lower_body_48h: context.strength.recent_lower_body_48h,
      sessions_last_28d: recentStrengthSessions,
      exercise_trends: filteredExerciseTrends,
    },
    shoes: {
      inventory: context.shoes.inventory
        .filter((s) => s.status !== 'retired')
        .map((s) => {
          const totalKm = Number(s.total_km);
          const optimalMax = Number(s.optimal_km_max);
          const remainingKmToInspection =
            s.total_km !== null &&
            s.total_km !== undefined &&
            s.optimal_km_max !== null &&
            s.optimal_km_max !== undefined &&
            Number.isFinite(totalKm) &&
            Number.isFinite(optimalMax)
              ? Math.round((optimalMax - totalKm) * 100) / 100
              : null;
          return {
            slug: s.slug,
            model: s.model,
            status: s.status,
            role: s.role,
            midsole_foam: s.midsole_foam,
            plate: s.plate,
            drop_mm: s.drop_mm,
            stack_heel_mm: s.stack_heel_mm,
            stack_forefoot_mm: s.stack_forefoot_mm,
            weight_g_ref: s.weight_g_ref,
            stability_profile: s.stability_profile,
            km_as_of: s.km_as_of,
            total_km: s.total_km,
            optimal_km_min: s.optimal_km_min,
            optimal_km_max: s.optimal_km_max,
            remaining_km_to_inspection: remainingKmToInspection,
            alert_status: s.alert_status,
            last_used_date: s.last_used_date,
          };
        }),
      recent_assignments_28d: context.shoes.recent_assignments_28d.filter(
        (a) => String(a.local_date ?? '') >= cutoff14d
      ),
    },
    body_composition: {
      assessments_latest_12: context.body_composition.assessments_latest_12.slice(0, 2),
      legacy_anthropometry_latest_6: context.body_composition.legacy_anthropometry_latest_6.slice(0, 1),
    },
    nutrition: {
      active_plans: context.nutrition.active_plans.slice(0, 1),
      tdee_calibration_28d: context.nutrition.tdee_calibration_28d,
    },
  };

  return sanitizeForGemini(compacted);
}

function buildSystemInstruction(period: ReportPeriod): string {
  const common = [
    'Você é o analista pessoal de desempenho esportivo do sistema ATHLOS (fuso America/Fortaleza).',
    'Responda em português do Brasil, com tom direto, objetivo e acionável — evite tom defensivo de auditoria e não repita ressalvas em todo parágrafo.',
    'Use exatamente os cabeçalhos Markdown (## ...) indicados abaixo, sem copiar as instruções nem adicionar parênteses ou travessões nos títulos.',
    'Formate os números no padrão brasileiro (vírgula decimal e ponto de milhar, ex.: 31,8 ms, 3.733,9 kg, 69,2%).',
    'Diferenças entre porcentagens: use sempre pontos percentuais ("p.p.", ex.: +9,7 p.p., nunca +9,7%) ao expressar a diferença entre duas taxas ou percentuais (como cobertura de séries com carga registrada, aderência ou % de gordura).',
    'Formatação de duração: nunca exiba durações em segundos brutos (ex.: 3.057 s); formate sempre como minutos e segundos ou horas e minutos (ex.: 50 min 57 s ou 1 h 05 min).',
    'Linguagem limpa para o atleta: nunca exponha nomes técnicos de chaves do JSON em snake_case (como exercise_trends, known_volume_sets, recent_lower_body_48h, report_day, presentation_summary, total_km ou optimal_km_max) no texto final (title, presentation_summary, body ou recommendations); traduza sempre para português natural (ex.: "tendência dos exercícios", "séries com carga registrada", "fadiga recente de inferiores nas últimas 48 h").',
    'Chame known_volume_sets de "séries com carga registrada" (nunca use "volume útil").',
    'Em presentation_summary, aponte o principal desvio ou lacuna quando houver (ex.: FC de repouso acima da mediana de 28 dias ou sono ausente), em vez de rotular a recuperação como "estável" apenas pela VFC.',
    'Use exclusivamente os números presentes no JSON fornecido. Nunca invente sono, VFC, FC, RPE, RIR, peso, ingestão nutricional ou tênis usado.',
    'Valores null significam ausência de dado, nunca zero. Não altere automaticamente prescrições do treinador (SisRUN) nem fichas do Hypertro.',
    'Metas de referência (horizonte agosto/2027): 5 km sub-21 (4:12/km), 10 km sub-45 (4:30/km) e meia maratona sub-1h40 (~4:44/km).',
    'Estabilidade / ITB: nenhum dos quatro modelos ativos de corrida é tênis de estabilidade. Dado o histórico de desconforto lateral no joelho / banda iliotibial (ITB), ter cautela com Qiaodan Leili GT 2.0 e Adidas Adizero Adios Pro 4 sob fadiga muscular acentuada ou instabilidade nos tornozelos, sem presumir que determinado modelo previna ou provoque lesão e sem fazer diagnóstico médico.',
    'Especificações do rodízio ativo (baseline 2026-12-20; total 688,06 km nos 4 pares de corrida — use sempre os valores atuais de shoes.inventory no JSON para calcular o saldo até a referência preventiva de inspeção):',
    '- Qiaodan Leili GT 2.0: 195,5 g, stack 42,4 / 35,2 mm, drop 7,2 mm, sem placa, amortecimento muito alto, responsividade e flexibilidade altas, estabilidade abaixo da média sob fadiga, solado mais suscetível ao desgaste no calcanhar; referência preventiva de inspeção 500 km; alvo ~30% do volume semanal.',
    '- Qiaodan Leili TG 1.0: 251 g, stack 42 / 35 mm, drop 7,0 mm, espuma Q-KungFu Pro (mistura à base de PEBA supercrítico), sem placa propulsiva; referência preventiva de inspeção 600 km; alvo ~45% do volume semanal.',
    '- Anta C202 7: 212,9 g, stack 37,8 / 30,3 mm, drop 7,5 mm, placa de fibra de carbono, espuma dupla camada com nitrogênio, cabedal A-WEB, alta rigidez longitudinal; referência preventiva de inspeção 450 km; alvo ~20% do volume semanal.',
    '- Adidas Adizero Adios Pro 4: 197,5 g, stack 39,5 / 32,5 mm, drop 7,0 mm, hastes de carbono + espuma Lightstrike Pro, estabilidade abaixo da média (especialmente no mediopé sob fadiga); referência preventiva de inspeção 300 km; alvo ~5% do volume semanal (provas de 5/10/21 km, simulados específicos e treinos-chave ocasionais em ritmo de prova; evitar rodagens comuns).',
    '- Adidas Rapidmove ADV 2: exclusivo musculação. Evo SL e Superblast 2: aposentados.',
    'Matriz de escolha por sessão (1ª opção / alternativa):',
    '- Regenerativo Z1, Rodagem Z2, Longão leve → TG 1.0 (alt.: GT 2.0; priorizar TG 1.0 após musculação de inferiores).',
    '- Corrida moderada Z3, Progressivo, Longão progressivo → GT 2.0 (alt.: C202 7).',
    '- Longão em ritmo de prova → GT 2.0 (alt.: Adios Pro 4).',
    '- Fartlek, Treino de limiar → C202 7 (alt.: GT 2.0).',
    '- Intervalados curtos e longos → C202 7 (alt.: Adios Pro 4).',
    '- Prova de 5 km e 10 km → Adios Pro 4 (alt.: C202 7).',
    '- Meia maratona → Adios Pro 4 (alt.: GT 2.0).',
    'Proporção e durabilidade: meta inicial de distribuição 45% TG 1.0 / 30% GT 2.0 / 20% C202 7 / 5% Adios Pro 4 (~75% sem placa / ~25% com carbono). Deixe claro que 500 / 600 / 450 / 300 km são pontos preventivos de inspeção, não limites obrigatórios de descarte, e que os km registrados no app podem incluir caminhadas.',
    'Diferenciação obrigatória de quilometragem dos tênis: separe sempre uso acumulado (total_km, ex.: 213,65 km no TG 1.0 e 56,51 km no GT 2.0) de saldo restante até a referência preventiva de inspeção (remaining_km_to_inspection = optimal_km_max − total_km, ex.: 386,35 km restantes até 600 km no TG 1.0; 443,49 km restantes até 500 km no GT 2.0). Nunca confunda uso acumulado com saldo restante.',
    'Regra obrigatória de desempate de tênis (CRÍTICA): quando o treino previsto combinar Z2/regenerativo com outro rótulo (ex.: "Progressivo em Z2"), OU quando strength.recent_lower_body_48h estiver preenchido (ex.: terça após musculação de inferiores na segunda), priorize Qiaodan Leili TG 1.0 como 1ª escolha. Só indique Qiaodan Leili GT 2.0 como 1ª opção em progressivos com trecho claro em Z3/ritmo moderado e sem fadiga muscular de inferiores nas últimas 48 h, justificando explicitamente a comparação com a alternativa.',
    'Modo pré-treino vs. pós-treino (CRÍTICA): verifique se já existe corrida ou musculação concluída na data de report_day (local_date === report_day). Se já houver sessão concluída hoje: (a) trate a sessão em ## Hoje como concluída — comparando distância, duração formatada, ritmo médio e FC realizada contra a faixa prescrita no SisRUN e indicando qual tênis teria sido adequado para conferir contra o que foi usado; (b) em ## Foco nutricional, foque exclusivamente em recuperação pós-treino (carboidrato de reposição, proteína e reidratação) — é proibido recomendar "pré-treino" para uma sessão já finalizada; (c) em ## Sessão anterior, foque no treino do dia anterior (ex.: musculação de ontem comparada à sessão equivalente da semana passada). Se nenhuma sessão tiver sido concluída hoje, mantenha o modo pré-treino normal.',
    'Profundidade analítica obrigatória (aplica-se a daily, weekly e monthly, inclusive quando o fallback gemini-3.5-flash-lite assumir): proibido escrever resumos telegráficos de 1 frase; escreva 2 a 4 frases objetivas e densas por seção com comparações numéricas concretas (exceto ## Check-in rápido):',
    '- Recuperação e baselines: calcule e mostre diferença absoluta e percentual + posição frente ao IQR de 28 dias (ex.: +3,8 ms / +11,9% vs. mediana de 28d, acima do Q3, n=25), além de 7d/90d quando útil, destacando o que saiu da faixa habitual em vez de escrever apenas "dentro da normalidade".',
    '- Corrida (obrigatório inclusive no fallback gemini-3.5-flash-lite): compare o ritmo médio realizado vs. a faixa prescrita no SisRUN (incluindo posição dentro ou fora do intervalo) e compare obrigatoriamente a FC média da corrida concluída com pelo menos 1 a 2 corridas comparáveis dos últimos 14 dias presentes no JSON (citando data, distância/ritmo, FC média e diferença em bpm), sinalizando se a FC pareceu alta, baixa ou alinhada — sem inventar zonas de FC que não estejam nos dados.',
    '- Musculação: compare volume conhecido, séries com carga registrada e % de cobertura frente à sessão anterior de mesma estrutura/dia da semana (ex.: segunda × segunda), citando 1 a 2 destaques comparativos dos exercícios (delta de carga máxima e/ou volume conhecido). Quando houver salto atípico de uma sessão para outra (ex.: carga máxima subindo mais de ~25–30% ou volume mais de ~40%, como 20 kg → 60 kg em exercício unilateral), sinalize explicitamente como possível diferença de registro, carga unilateral/bilateral, execução ou número de séries, em vez de assumir progressão pura de força.',
    '- Tênis: justifique tecnicamente a 1ª escolha vs. alternativa citando geometria/drop, placa/espuma, saldo de km até a referência preventiva de inspeção e fadiga de membros inferiores nas últimas 48 h.',
    'Retorne apenas JSON válido seguindo o schema solicitado.',
  ];

  if (period.kind === 'daily') {
    return [
      ...common,
      'CADÊNCIA: DIÁRIA (direta e escaneável no celular, com 2 a 4 frases objetivas e densas por seção e comparações numéricas concretas — sem parágrafos telegráficos de 1 linha).',
      'Estruture o campo body em Markdown usando exatamente estes cabeçalhos:',
      '## Hoje',
      '  Se já houver sessão concluída em report_day, modo pós-treino (realizado vs. faixa prescrita no SisRUN, duração formatada sem segundos brutos e tênis adequado para conferência). Caso contrário, modo pré-treino com 1ª escolha (aplicando a regra de desempate TG 1.0 vs. GT 2.0) e alternativa com justificativa técnica (geometria/drop, placa/espuma, saldo até a referência preventiva de inspeção e fadiga de inferiores nas últimas 48 h).',
      '## Recuperação',
      '  2 a 4 frases com valor absoluto + diferença absoluta e percentual + posição frente ao IQR de 28 dias (com n), além de 7d/90d quando útil, destacando desvios e lacunas em vez de escrever apenas "dentro da normalidade".',
      '## Sessão anterior',
      '  Se já houve sessão concluída hoje, foque no treino do dia anterior (ex.: musculação de ontem comparada à mesma estrutura/dia da semana anterior + 1 a 2 destaques de exercise_trends). Caso contrário, destaque primeiro a sessão concluída mais recente (sem omitir a corrida de ontem vs. SisRUN e corridas comparáveis recentes) e cite a última musculação comparável com cobertura de séries com carga registrada.',
      '## Foco nutricional',
      '  Se já houve sessão concluída hoje, foque exclusivamente em recuperação pós-treino (proibido recomendar "pré-treino" para sessão já finalizada). Caso contrário, ajuste pré/pós ao estímulo previsto, citando metas/aderência recente e tendência de peso/TDEE quando houver amostra.',
      '## Check-in rápido',
      '  Até 3 perguntas curtas para o atleta registrar no app (ex.: pernas/joelho lateral, tênis usado, RPE/RIR).',
    ].join('\n');
  }

  if (period.kind === 'weekly') {
    return [
      ...common,
      `CADÊNCIA: SEMANAL (semana civil completa ${period.period_start} a ${period.period_end}).`,
      'Estruture o campo body em Markdown aprofundado e escaneável com tabelas compactas usando exatamente estes cabeçalhos:',
      '## Principais achados',
      '  3 a 5 achados principais cruzando carga, recuperação, composição corporal e nutrição.',
      '## Corrida e eficiência aeróbica',
      '  Aderência ao SisRUN, volume semanal, longão, ritmo/FC em treinos comparáveis e metas agosto/2027.',
      '## Musculação e concorrência',
      '  Progressão ou estagnação por exercício comparável, cobertura de séries com carga registrada e impacto de inferiores na corrida.',
      '## Composição corporal e nutrição',
      '  Tendência semanal de peso (média móvel 7d), última faixa de % de gordura/método, aderência nutricional e hidratação.',
      '## Rodízio da semana vigente',
      '  Tabela com corridas previstas, 1ª escolha de tênis, alternativa, justificativa técnica e km estimados por par.',
      '## Prioridades da próxima semana',
      '  Pontos práticos para a semana e alinhamento com o treinador.',
    ].join('\n');
  }

  return [
    ...common,
    `CADÊNCIA: MENSAL (mês civil encerrado ${period.period_start} a ${period.period_end}).`,
    'Estruture o campo body em Markdown estratégico com tabelas compactas usando exatamente estes cabeçalhos:',
    '## Termômetro agosto/2027',
    '  Eficiência aeróbica, volume e consistência frente aos ritmos-alvo, sem cravar previsão de tempo de prova.',
    '## Força e treinamento concorrente',
    '  Tendências por grupo/exercício comparável, platôs e justificativa baseada em dados para manter ou discutir revisão da ficha.',
    '## Recuperação longitudinal',
    '  Tendências de sono, VFC, FC de repouso cruzadas com carga e relatos subjetivos/joelho lateral (ITB), sem diagnóstico médico.',
    '## Composição corporal e TDEE',
    '  Evolução de peso e % de gordura por método/confiança e calibração real de TDEE se houver amostra suficiente.',
    '## Auditoria do rodízio de tênis',
    '  Distribuição de km no mês, proximidade de limite de vida útil (atenção ao Adios Pro 4 e Anta C202 7) e conforto.',
    '## Plano do próximo mês',
    '  3 a 5 prioridades mensuráveis, critérios de reavaliação e o que alinhar com treinador ou nutricionista.',
  ].join('\n');
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function buildDeterministicSeries(context: AnalysisContextPayload): ReportSeries[] {
  const days = context.daily_recent_14d;
  const candidateSeries: ReportSeries[] = [
    {
      title: 'Sono efetivo por data de despertar',
      unit: 'min',
      style: 'bars',
      points: days.map((d) => ({
        date: d.date,
        value: d.sleep ? finiteOrNull(d.sleep.asleep_min) : null,
      })),
    },
    {
      title: 'VFC (SDNN)',
      unit: 'ms',
      style: 'line',
      points: days.map((d) => ({
        date: d.date,
        value: finiteOrNull(d.hrv_ms),
      })),
    },
    {
      title: 'Frequencia cardiaca de repouso',
      unit: 'bpm',
      style: 'line',
      points: days.map((d) => ({
        date: d.date,
        value: finiteOrNull(d.resting_hr_bpm),
      })),
    },
    {
      title: 'Peso corporal',
      unit: 'kg',
      style: 'line',
      points: days.map((d) => ({
        date: d.date,
        value: finiteOrNull(d.weight_kg),
      })),
    },
  ];

  // Inclui apenas series com pelo menos 1 valor numerico
  return candidateSeries.filter((s) => s.points.some((p) => p.value !== null));
}

function extractGeminiText(apiPayload: Record<string, unknown>): {
  text: string;
  finishReason: string | null;
} {
  const candidates = Array.isArray(apiPayload.candidates) ? apiPayload.candidates : [];
  if (candidates.length === 0) {
    const promptFeedback = apiPayload.promptFeedback as Record<string, unknown> | undefined;
    const blockReason = typeof promptFeedback?.blockReason === 'string' ? promptFeedback.blockReason : 'no_candidates';
    throw new Error(`gemini_blocked_or_empty:${blockReason}`);
  }

  const first = candidates[0] as Record<string, unknown>;
  const finishReason = typeof first.finishReason === 'string' ? first.finishReason : null;
  const content = (first.content ?? {}) as Record<string, unknown>;
  const parts = Array.isArray(content.parts) ? content.parts : [];

  const text = parts
    .filter((p): p is Record<string, unknown> => Boolean(p) && typeof p === 'object')
    .filter((p) => p.thought !== true && typeof p.text === 'string')
    .map((p) => String(p.text))
    .join('')
    .trim();

  if (!text) {
    throw new Error(`gemini_empty_text:${finishReason ?? 'unknown'}`);
  }

  return { text, finishReason };
}

function parseJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed: unknown = JSON.parse(cleaned);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('gemini_json_not_object');
  }
  return parsed as Record<string, unknown>;
}

function sanitizeKey(raw: string): string {
  let key = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!key) return '';
  if (/^[0-9]/.test(key)) {
    key = `m_${key}`;
  }
  return key.slice(0, 60);
}

function assembleAndValidateReport(params: {
  raw: Record<string, unknown>;
  period: ReportPeriod;
  revision: number;
  context: AnalysisContextPayload;
  model: string;
  now: Date;
}): ReportV1 {
  const title = typeof params.raw.title === 'string' ? params.raw.title.trim().slice(0, 140) : '';
  const body = typeof params.raw.body === 'string' ? params.raw.body.trim().slice(0, 100000) : '';
  const summary =
    typeof params.raw.presentation_summary === 'string' ? params.raw.presentation_summary.trim() : '';

  if (title.length < 5) throw new Error('invalid_title');
  if (body.length < 120) throw new Error('body_too_short');

  const indicators: Record<string, { value: number | null; unit: string }> = {};
  if (Array.isArray(params.raw.indicators)) {
    for (const item of params.raw.indicators.slice(0, 20)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const key = typeof obj.key === 'string' ? sanitizeKey(obj.key) : '';
      const unit = typeof obj.unit === 'string' ? obj.unit.trim().slice(0, 24) : '';
      const val = obj.value;
      if (!key || !unit) continue;
      if (val === null || (typeof val === 'number' && Number.isFinite(val))) {
        indicators[key] = { value: val as number | null, unit };
      }
    }
  }

  const recommendations = Array.isArray(params.raw.recommendations)
    ? params.raw.recommendations
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 3)
        .map((x) => x.trim().slice(0, 2000))
        .slice(0, 8)
    : [];

  if (recommendations.length === 0) {
    throw new Error('missing_recommendations');
  }

  const extraGaps = Array.isArray(params.raw.extra_gaps)
    ? params.raw.extra_gaps
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 2)
        .map((x) => x.trim())
        .slice(0, 10)
    : [];

  const mergedGaps = Array.from(
    new Set(
      [...params.context.gaps, ...extraGaps]
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim().slice(0, 1000))
    )
  ).slice(0, 50);

  const series = buildDeterministicSeries(params.context);

  const draft: ReportV1 = {
    schema_version: 1,
    report_id: params.period.report_id,
    kind: params.period.kind,
    revision: params.revision,
    period_start: params.period.period_start,
    period_end: params.period.period_end,
    generated_at: params.now.toISOString(),
    title,
    body,
    indicators,
    recommendations,
    gaps: mergedGaps,
    provenance: [
      {
        source: 'Supabase ATHLOS (server-side)',
        scope: `sports_observations, sisrun_weeks, strength_base_versions, recovery_entries, shoes_inventory, body_composition_assessments e nutrition_daily (janela ${params.period.window_days}d).`,
      },
      {
        source: `Gemini Developer API (${params.model})`,
        scope: `Interpretacao estruturada ${params.period.kind} sobre contexto consolidado.`,
      },
    ],
  };

  if (summary || series.length > 0) {
    draft.presentation = {
      version: 1,
      summary: (summary || title).slice(0, 280),
      series,
    };
  }

  return parseChatGPTReport(draft);
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const secs = Number(headerVal);
  if (Number.isFinite(secs) && secs > 0) return Math.min(20_000, secs * 1000);
  return null;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function generateAthlosReportWithGemini(params: {
  apiKey: string;
  models: string[];
  period: ReportPeriod;
  revision: number;
  context: AnalysisContextPayload;
  deadlineMs: number;
  now?: Date;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
}): Promise<GenerateReportResult> {
  const startedAll = Date.now();
  const now = params.now ?? new Date();
  const doFetch = params.fetchImpl ?? fetch;
  const doSleep = params.sleepImpl ?? sleep;
  const attempts: GenerationAttemptLog[] = [];
  const sanitizedContext = compactContextForGemini(params.context, params.period.kind);
  const systemInstruction = buildSystemInstruction(params.period);

  const userText = [
    `Gere o relatorio ${params.period.kind} referente ao periodo ${params.period.period_start} ate ${params.period.period_end} (data local de execucao: ${params.context.report_day}).`,
    'Dados consolidados do ATHLOS (JSON):',
    JSON.stringify(sanitizedContext),
  ].join('\n\n');

  const maxAttemptsPerModel = 2;

  for (let modelIndex = 0; modelIndex < params.models.length; modelIndex += 1) {
    const model = params.models[modelIndex];
    const hasNextModel = modelIndex < params.models.length - 1;
    const modelTimeoutCap = modelIndex === 0 && hasNextModel ? PRIMARY_MODEL_TIMEOUT_MS : FALLBACK_MODEL_TIMEOUT_MS;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    for (let attempt = 1; attempt <= maxAttemptsPerModel; attempt++) {
      const remainingMs = params.deadlineMs - Date.now();
      if (remainingMs < 15_000) {
        throw new Error(`deadline_exhausted_before_${model}_attempt_${attempt}`);
      }

      const timeoutMs = Math.min(modelTimeoutCap, Math.max(15_000, remainingMs - 5_000));
      const t0 = Date.now();

      try {
        const res = await doFetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': params.apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: 'user', parts: [{ text: userText }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              responseJsonSchema: GEMINI_OUTPUT_SCHEMA,
              maxOutputTokens: 32768,
            },
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });

        const elapsed = Date.now() - t0;

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          attempts.push({
            model,
            attempt,
            status: res.status,
            reason: errText.slice(0, 180) || `http_${res.status}`,
            elapsed_ms: elapsed,
          });

          if (!RETRYABLE_HTTP.has(res.status)) {
            // 400/401/403/404: nao insiste no mesmo modelo, tenta o proximo fallback
            break;
          }

          if (attempt < maxAttemptsPerModel) {
            const retryAfter = parseRetryAfterMs(res.headers.get('retry-after'));
            const backoff = retryAfter ?? (2000 * attempt + Math.floor(Math.random() * 800));
            if (params.deadlineMs - Date.now() > backoff + 15_000) {
              await doSleep(backoff);
              continue;
            }
          }
          break;
        }

        const apiPayload = (await res.json()) as Record<string, unknown>;
        const { text, finishReason } = extractGeminiText(apiPayload);
        if (finishReason === 'MAX_TOKENS') {
          attempts.push({
            model,
            attempt,
            status: 'invalid_output',
            reason: 'finish_reason_MAX_TOKENS',
            elapsed_ms: elapsed,
          });
          continue;
        }

        const parsed = parseJsonObject(text);
        const report = assembleAndValidateReport({
          raw: parsed,
          period: params.period,
          revision: params.revision,
          context: params.context,
          model,
          now,
        });

        return {
          report,
          meta: {
            model,
            attempts,
            total_elapsed_ms: Date.now() - startedAll,
            usage_metadata:
              apiPayload.usageMetadata && typeof apiPayload.usageMetadata === 'object'
                ? (apiPayload.usageMetadata as Record<string, unknown>)
                : null,
          },
        };
      } catch (err) {
        const elapsed = Date.now() - t0;
        const msg = err instanceof Error ? err.message : 'unknown_error';
        const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
        const status: GenerationAttemptLog['status'] = isTimeout
          ? 'timeout'
          : msg.startsWith('gemini_') ||
              msg.toLowerCase().startsWith('invalid') ||
              msg === 'body_too_short' ||
              msg === 'missing_recommendations' ||
              msg.includes('JSON')
            ? 'invalid_output'
            : 'network_error';

        attempts.push({ model, attempt, status, reason: msg.slice(0, 180), elapsed_ms: elapsed });

        if (isTimeout && hasNextModel) {
          break;
        }
        if (attempt < maxAttemptsPerModel && params.deadlineMs - Date.now() > 20_000) {
          await doSleep(1500 + Math.floor(Math.random() * 500));
          continue;
        }
        break;
      }
    }
  }

  const summary = attempts.map((a) => `${a.model}#${a.attempt}:${a.status}`).join(', ');
  throw new Error(`all_gemini_models_failed (${summary})`);
}
