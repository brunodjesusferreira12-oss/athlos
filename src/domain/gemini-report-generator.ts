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
      description: 'Resumo executivo em 1 ou 2 frases curtas para o cabecalho do app.',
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

function sanitizeForGemini(context: AnalysisContextPayload): Record<string, unknown> {
  // Remove chaves internas que nao ajudam na analise (ex.: user_id residual ou IDs de recibo)
  const clone = JSON.parse(JSON.stringify(context)) as Record<string, unknown>;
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

function buildSystemInstruction(period: ReportPeriod): string {
  const common = [
    'Voce e o analista pessoal de desempenho esportivo do sistema ATHLOS (fuso America/Fortaleza).',
    'Responda em portugues do Brasil, com tom direto, objetivo e acionavel — evite tom defensivo de auditoria e nao repita ressalvas em todo paragrafo.',
    'Use exclusivamente os numeros presentes no JSON fornecido. Nunca invente sono, VFC, FC, RPE, RIR, peso, ingestao nutricional ou tenis usado.',
    'Valores null significam ausencia de dado, nunca zero. Nao altere automaticamente prescricoes do treinador (SisRUN) nem fichas do Hypertro.',
    'Metas de referencia (horizonte agosto/2027): 5 km sub-21 (4:12/km), 10 km sub-45 (4:30/km) e meia maratona sub-1h40 (~4:44/km).',
    'Historico fisico: dor lateral no joelho / banda iliotibial (ITB). Considere equipamento, drop e fadiga muscular ao comentar conforto, sem fazer diagnostico medico.',
    'Rodizio ativo de tenis: Qiaodan Leili GT 2.0 (PEBA sem placa, drop 8 mm — progressivo, tempo/Z3, longao moderado), Qiaodan Leili TG 1.0 (drop 7 mm — rodagem leve/Z2, volume), Anta C202 7 (placa carbono, drop 6 mm — fartlek, tiros, limiar, calor/chuva) e Adidas Adizero Adios Pro 4 (apenas provas-alvo; preservar pico elastico). Adidas Rapidmove ADV 2 exclusivo musculacao. Evo SL e Superblast 2 aposentados.',
    'Considere que um treino concluido hoje nao e recomendacao pendente.',
    'Sempre que citar mudanca relevante, compare com a referencia individual (mediana/IQR 7, 28 ou 90 dias) e informe o tamanho da amostra quando disponivel.',
    'Retorne apenas JSON valido seguindo o schema solicitado.',
  ];

  if (period.kind === 'daily') {
    return [
      ...common,
      'CADENCIA: DIARIA (leitura rapida no celular, menos de 1 minuto).',
      'Estruture o campo body em Markdown conciso com estas secoes:',
      '## Hoje (resumo de acao) — treino previsto/feito, tenis sugerido e motivo em 1 frase.',
      '## Recuperacao — sono efetivo, VFC e FC de repouso vs. mediana de 28 dias (foque no que saiu do padrao ou faltou).',
      '## Sessao anterior — apenas desvios relevantes frente ao SisRUN ou ultima sessao comparavel do Hypertro (mencione cobertura de carga).',
      '## Foco nutricional — carboidrato/proteina/hidratacao ajustados ao estimulo de hoje (ou nota se houver tendencia de peso/TDEE).',
      '## Check-in rapido — ate 3 perguntas curtas para o atleta registrar no app (ex.: pernas/joelho lateral, tenis usado, RPE/RIR).',
    ].join('\n');
  }

  if (period.kind === 'weekly') {
    return [
      ...common,
      `CADENCIA: SEMANAL (semana civil completa ${period.period_start} a ${period.period_end}).`,
      'Estruture o campo body em Markdown aprofundado e escaneavel com tabelas compactas:',
      '## Principais achados (3 a 5)',
      '## Corrida e eficiencia aerobica (aderencia SisRUN, volume, longao, ritmo/FC comparaveis e metas agosto/2027)',
      '## Musculacao e concorrencia (progressao/estagnacao por exercicio comparavel, cobertura, inferiores vs. corrida)',
      '## Composicao corporal e nutricao (media movel 7d, ultima faixa % gordura/metodo, aderencia e hidratacao)',
      '## Rodizio da semana vigente (tabela com corridas previstas, 1a escolha, alternativa, justificativa tecnica e km estimados por par)',
      '## Prioridades da proxima semana (pontos praticos e alinhamento com o treinador)',
    ].join('\n');
  }

  return [
    ...common,
    `CADENCIA: MENSAL (mes civil encerrado ${period.period_start} a ${period.period_end}).`,
    'Estruture o campo body em Markdown estrategico com tabelas compactas:',
    '## Termometro agosto/2027 (eficiencia, volume e consistencia sem cravar previsao de tempo)',
    '## Forca e treinamento concorrente (tendencias, platos e justificativa para manter ou discutir revisao da ficha)',
    '## Recuperacao longitudinal (sono, VFC, FC repouso, carga e relatos de joelho lateral/ITB)',
    '## Composicao corporal e TDEE (evolucao de peso/% gordura por metodo e calibracao calorica se houver amostra)',
    '## Auditoria do rodizio de tenis (distribuicao de km, proximidade de limite de vida util — atencao ao Adios Pro 4 e Anta C202 7)',
    '## Plano do proximo mes (3 a 5 prioridades mensuraveis e criterios de reavaliacao)',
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
  const sanitizedContext = sanitizeForGemini(params.context);
  const systemInstruction = buildSystemInstruction(params.period);

  const userText = [
    `Gere o relatorio ${params.period.kind} referente ao periodo ${params.period.period_start} ate ${params.period.period_end} (data local de execucao: ${params.context.report_day}).`,
    'Dados consolidados do ATHLOS (JSON):',
    JSON.stringify(sanitizedContext),
  ].join('\n\n');

  const maxAttemptsPerModel = 2;

  for (const model of params.models) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    for (let attempt = 1; attempt <= maxAttemptsPerModel; attempt++) {
      const remainingMs = params.deadlineMs - Date.now();
      if (remainingMs < 15_000) {
        throw new Error(`deadline_exhausted_before_${model}_attempt_${attempt}`);
      }

      const timeoutMs = Math.min(70_000, Math.max(15_000, remainingMs - 5_000));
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
