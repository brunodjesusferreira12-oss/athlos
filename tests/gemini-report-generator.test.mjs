import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAnalysisContext } from '../src/domain/analysis-context.ts';
import {
  compactContextForGemini,
  FALLBACK_MODEL_TIMEOUT_MS,
  generateAthlosReportWithGemini,
  getConfiguredModels,
  PRIMARY_MODEL_TIMEOUT_MS,
  resolveTargetPeriods,
} from '../src/domain/gemini-report-generator.ts';
import { parseChatGPTReport } from '../src/domain/report-import.mjs';

function makeContext(overrides = {}) {
  return buildAnalysisContext({
    now: new Date('2026-12-17T12:00:00Z'),
    windowDays: 90,
    observations: [
      {
        source: 'health_export_kit',
        kind: 'sleep',
        external_id: 'night-1',
        local_date: '2026-12-17',
        started_at: '2026-12-17T01:00:00Z',
        ended_at: '2026-12-17T08:00:00Z',
        observed_at: '2026-12-17T10:00:00Z',
        revision: 1,
        data: { asleepSec: 23400, durationSec: 25200, awakeSec: 1800, stages: [] },
      },
    ],
    receipts: [],
    sisrunWeeks: [],
    calendarEvents: [],
    recoveryEntries: [],
    strengthBases: [],
    strengthRoutine: [],
    shoesSummary: [],
    shoeAssignments: [],
    weightReadings: [],
    dailyEnergy: [],
    anthropometry: [],
    bodyAssessments: [],
    nutritionPlans: [],
    nutritionDaily: [],
    warnings: [],
    ...overrides,
  });
}

function validGeminiPayload(overrides = {}) {
  return {
    title: 'Analise diaria ATHLOS — recuperacao e treino',
    presentation_summary: 'Sono abaixo da referencia; manter rodagem leve com TG 1.0.',
    body: [
      '## Hoje',
      'Treino previsto de rodagem leve. Utilize o Qiaodan Leili TG 1.0 pela estabilidade e menor carga articular.',
      '',
      '## Recuperação',
      'Sono efetivo de 390 min hoje; HRV e FC de repouso ausentes nesta leitura.',
    ].join('\n'),
    indicators: [
      { key: 'Sono efetivo', value: 390, unit: 'min' },
      { key: '5km_pace', value: 265, unit: 's/km' },
    ],
    recommendations: [
      'Manter ritmo controlado em Z2 durante toda a rodagem.',
      'Registrar percepcao de conforto no joelho lateral apos o treino.',
    ],
    extra_gaps: ['hrv_not_synced_morning'],
    ...overrides,
  };
}

test('resolveTargetPeriods honors explicit kinds and rollout flags for auto', () => {
  const thu = resolveTargetPeriods('2026-12-17', 'auto', { weeklyEnabled: true, monthlyEnabled: true });
  assert.deepEqual(thu.map((p) => p.kind), ['daily']);

  const explicitWeekly = resolveTargetPeriods('2026-12-17', 'weekly', { weeklyEnabled: false, monthlyEnabled: false });
  assert.equal(explicitWeekly[0].period_start, '2026-12-07');
  assert.equal(explicitWeekly[0].period_end, '2026-12-13');
  assert.equal(explicitWeekly[0].report_id, 'athlos-weekly-2026-12-07');

  const explicitMonthly = resolveTargetPeriods('2026-12-17', 'monthly', { weeklyEnabled: false, monthlyEnabled: false });
  assert.equal(explicitMonthly[0].period_start, '2026-11-01');
  assert.equal(explicitMonthly[0].period_end, '2026-11-30');
  assert.equal(explicitMonthly[0].report_id, 'athlos-monthly-2026-11-01');

  const monOff = resolveTargetPeriods('2026-12-21', 'auto', { weeklyEnabled: false, monthlyEnabled: false });
  assert.deepEqual(monOff.map((p) => p.kind), ['daily']);

  const monOn = resolveTargetPeriods('2026-12-21', 'auto', { weeklyEnabled: true, monthlyEnabled: false });
  assert.deepEqual(monOn.map((p) => p.kind), ['daily', 'weekly']);
  assert.equal(monOn[1].period_start, '2026-12-14');
  assert.equal(monOn[1].period_end, '2026-12-20');

  const firstOff = resolveTargetPeriods('2027-01-01', 'auto', { weeklyEnabled: true, monthlyEnabled: false });
  assert.deepEqual(firstOff.map((p) => p.kind), ['daily']);

  const firstOn = resolveTargetPeriods('2027-01-01', 'auto', { weeklyEnabled: true, monthlyEnabled: true });
  assert.deepEqual(firstOn.map((p) => p.kind), ['daily', 'monthly']);
  assert.equal(firstOn[1].period_start, '2026-12-01');
  assert.equal(firstOn[1].period_end, '2026-12-31');

  const monFirst = resolveTargetPeriods('2027-02-01', 'auto', { weeklyEnabled: true, monthlyEnabled: true });
  assert.deepEqual(monFirst.map((p) => p.kind), ['daily', 'weekly', 'monthly']);
});

test('getConfiguredModels uses defaults and filters invalid model identifiers', () => {
  const prev = process.env.ATHLOS_GEMINI_MODELS;
  try {
    delete process.env.ATHLOS_GEMINI_MODELS;
    assert.deepEqual(getConfiguredModels(), ['gemini-3.8-flash', 'gemini-3.5-flash-lite']);

    process.env.ATHLOS_GEMINI_MODELS = ' gemini-4-hydrogen , bad model!, gemini-3.8-flash ';
    assert.deepEqual(getConfiguredModels(), ['gemini-4-hydrogen', 'gemini-3.8-flash']);

    process.env.ATHLOS_GEMINI_MODELS = 'invalid token, !!!';
    assert.deepEqual(getConfiguredModels(), ['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
  } finally {
    if (prev === undefined) delete process.env.ATHLOS_GEMINI_MODELS;
    else process.env.ATHLOS_GEMINI_MODELS = prev;
  }
});

test('generateAthlosReportWithGemini skips thought parts, strips internal ids, sanitizes keys, clamps gaps, and builds series', async () => {
  const context = makeContext({
    shoesSummary: [{ id: 'secret-shoe-id', user_id: 'secret-user', slug: 'tg-1-0' }],
    warnings: Array.from({ length: 55 }, (_, i) => `warn_${i}_${'x'.repeat(1100)}`),
  });
  let capturedRequest = null;

  const res = await generateAthlosReportWithGemini({
    apiKey: 'test-key-1234',
    models: ['gemini-3.8-flash'],
    period: {
      kind: 'daily',
      period_start: '2026-12-17',
      period_end: '2026-12-17',
      report_id: 'athlos-daily-2026-12-17',
      window_days: 90,
    },
    revision: 1,
    context,
    deadlineMs: Date.now() + 120_000,
    now: new Date('2026-12-17T12:00:00Z'),
    sleepImpl: async () => {},
    fetchImpl: async (url, init) => {
      capturedRequest = { url: String(url), init, body: JSON.parse(String(init.body)) };
      return new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [
                  { thought: true, text: '{"broken": "thinking output"}' },
                  { text: JSON.stringify(validGeminiPayload()) },
                ],
              },
            },
          ],
          usageMetadata: { totalTokenCount: 500 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });

  assert.equal(capturedRequest.init.headers['x-goog-api-key'], 'test-key-1234');
  assert.equal(capturedRequest.body.generationConfig.temperature, undefined);
  assert.equal(capturedRequest.body.generationConfig.topP, undefined);
  assert.equal(capturedRequest.body.generationConfig.topK, undefined);
  assert.equal(capturedRequest.body.generationConfig.maxOutputTokens, 32768);
  assert.equal(capturedRequest.body.generationConfig.responseMimeType, 'application/json');
  assert.ok(capturedRequest.body.generationConfig.responseJsonSchema);

  const userPrompt = capturedRequest.body.contents[0].parts[0].text;
  assert.equal(userPrompt.includes('secret-shoe-id'), false);
  assert.equal(userPrompt.includes('secret-user'), false);

  assert.equal(res.meta.model, 'gemini-3.8-flash');
  assert.deepEqual(res.report.indicators.sono_efetivo, { value: 390, unit: 'min' });
  assert.deepEqual(res.report.indicators.m_5km_pace, { value: 265, unit: 's/km' });
  assert.equal(res.report.gaps.length, 50);
  assert.ok(res.report.gaps.every((g) => g.length <= 1000));
  assert.equal(res.report.presentation.series.length, 1);
  assert.equal(res.report.presentation.series[0].title, 'Sono efetivo por data de despertar');
  assert.doesNotThrow(() => parseChatGPTReport(res.report));
});

test('generateAthlosReportWithGemini retries retryable HTTP errors and falls back on 400 or invalid outputs', async () => {
  const calls = [];
  const context = makeContext();

  const res = await generateAthlosReportWithGemini({
    apiKey: 'test-key',
    models: ['model-a', 'model-b', 'model-c'],
    period: {
      kind: 'daily',
      period_start: '2026-12-17',
      period_end: '2026-12-17',
      report_id: 'athlos-daily-2026-12-17',
      window_days: 90,
    },
    revision: 2,
    context,
    deadlineMs: Date.now() + 120_000,
    now: new Date('2026-12-17T12:00:00Z'),
    sleepImpl: async () => {},
    fetchImpl: async (url) => {
      const model = String(url).split('/models/')[1].split(':')[0];
      calls.push(model);
      if (model === 'model-a') {
        const countA = calls.filter((m) => m === 'model-a').length;
        if (countA === 1) return new Response('rate limited', { status: 429, headers: { 'retry-after': '1' } });
        return new Response('still unavailable', { status: 503 });
      }
      if (model === 'model-b') {
        // Non-retryable 400 must jump straight to model-c without a second attempt
        return new Response('bad request', { status: 400 });
      }
      const countC = calls.filter((m) => m === 'model-c').length;
      if (countC === 1) {
        return new Response(
          JSON.stringify({
            candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"title":"cut"}' }] } }],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(validGeminiPayload()) }] } }],
        }),
        { status: 200 }
      );
    },
  });

  assert.deepEqual(calls, ['model-a', 'model-a', 'model-b', 'model-c', 'model-c']);
  assert.equal(res.meta.model, 'model-c');
  assert.equal(res.meta.attempts.length, 4);
  assert.equal(res.meta.attempts[0].status, 429);
  assert.equal(res.meta.attempts[1].status, 503);
  assert.equal(res.meta.attempts[2].status, 400);
  assert.equal(res.meta.attempts[3].status, 'invalid_output');
  assert.equal(res.report.revision, 2);
});

test('daily prompt enforces clean PT-BR headings/rules and compacts payload while preserving full 14d presentation series', async () => {
  const sleepObs = Array.from({ length: 14 }, (_, idx) => {
    const day = `2026-12-${String(idx + 4).padStart(2, '0')}`;
    return {
      source: 'health_export_kit',
      kind: 'sleep',
      external_id: `sleep-${day}`,
      local_date: day,
      started_at: `${day}T01:00:00Z`,
      ended_at: `${day}T08:00:00Z`,
      observed_at: `${day}T09:00:00Z`,
      revision: 1,
      data: { asleepSec: 23400 + idx * 60, durationSec: 25200, awakeSec: 1800, stages: [] },
    };
  });

  const context = makeContext({
    observations: [
      ...sleepObs,
      {
        source: 'health_export_kit',
        kind: 'workout',
        external_id: 'run-old',
        local_date: '2026-12-01',
        started_at: '2026-12-01T08:30:00Z',
        ended_at: '2026-12-01T09:10:00Z',
        observed_at: '2026-12-01T10:00:00Z',
        revision: 1,
        data: { type: 'Running', distanceKm: 6, durationSec: 2000, splits: [{ index: 1, paceSecPerKm: 330 }] },
      },
      {
        source: 'health_export_kit',
        kind: 'workout',
        external_id: 'run-10d',
        local_date: '2026-12-07',
        started_at: '2026-12-07T08:30:00Z',
        ended_at: '2026-12-07T09:10:00Z',
        observed_at: '2026-12-07T10:00:00Z',
        revision: 1,
        data: { type: 'Running', distanceKm: 7, durationSec: 2300, splits: [{ index: 1, paceSecPerKm: 328 }] },
      },
      {
        source: 'health_export_kit',
        kind: 'workout',
        external_id: 'run-3d',
        local_date: '2026-12-14',
        started_at: '2026-12-14T08:30:00Z',
        ended_at: '2026-12-14T09:10:00Z',
        observed_at: '2026-12-14T10:00:00Z',
        revision: 1,
        data: { type: 'Running', distanceKm: 8, durationSec: 2600, splits: [{ index: 1, paceSecPerKm: 325 }] },
      },
      {
        source: 'health_export_kit',
        kind: 'workout',
        external_id: 'run-yesterday',
        local_date: '2026-12-16',
        started_at: '2026-12-16T08:30:00Z',
        ended_at: '2026-12-16T09:05:00Z',
        observed_at: '2026-12-16T10:00:00Z',
        revision: 1,
        data: { type: 'Running', distanceKm: 6, durationSec: 1920, splits: [{ index: 1, paceSecPerKm: 320 }] },
      },
      {
        source: 'hypertro',
        kind: 'workout',
        external_id: 'hyp-0',
        local_date: '2026-12-08',
        started_at: '2026-12-08T10:00:00Z',
        ended_at: '2026-12-08T11:00:00Z',
        observed_at: '2026-12-08T11:05:00Z',
        revision: 1,
        data: {
          type: 'Strength Training',
          name: 'Treino Antigo',
          exercises: [{ id: 'ex-old', name: 'Rosca antiga', sets: [{ id: 's1', type: 'work', weight_kg: 20, reps: 10 }] }],
        },
      },
      {
        source: 'hypertro',
        kind: 'workout',
        external_id: 'hyp-1',
        local_date: '2026-12-11',
        started_at: '2026-12-11T10:00:00Z',
        ended_at: '2026-12-11T11:00:00Z',
        observed_at: '2026-12-11T11:05:00Z',
        revision: 1,
        data: {
          type: 'Strength Training',
          name: 'Treino 1',
          exercises: [
            { id: 'ex-supino', name: 'Supino', sets: [{ id: 's1', type: 'work', weight_kg: 60, reps: 8 }] },
            { id: 'ex-1', name: 'Remada', sets: [{ id: 's2', type: 'work', weight_kg: 50, reps: 10 }] },
          ],
        },
      },
      {
        source: 'hypertro',
        kind: 'workout',
        external_id: 'hyp-2',
        local_date: '2026-12-14',
        started_at: '2026-12-14T10:00:00Z',
        ended_at: '2026-12-14T11:00:00Z',
        observed_at: '2026-12-14T11:05:00Z',
        revision: 1,
        data: {
          type: 'Strength Training',
          name: 'Treino 2',
          exercises: [{ id: 'ex-2', name: 'Agachamento', sets: [{ id: 's1', type: 'work', weight_kg: 80, reps: 8 }] }],
        },
      },
      {
        source: 'hypertro',
        kind: 'workout',
        external_id: 'hyp-3',
        local_date: '2026-12-16',
        started_at: '2026-12-16T10:00:00Z',
        ended_at: '2026-12-16T11:00:00Z',
        observed_at: '2026-12-16T11:05:00Z',
        revision: 1,
        data: {
          type: 'Strength Training',
          name: 'Treino 3',
          exercises: [
            { id: 'ex-supino', name: 'Supino', sets: [{ id: 's1', type: 'work', weight_kg: 64, reps: 8 }] },
            { id: 'ex-3', name: 'Desenvolvimento', sets: [{ id: 's2', type: 'work', weight_kg: 30, reps: 10 }] },
          ],
        },
      },
    ],
    sisrunWeeks: [
      { starts_on: '2026-11-30', ends_on: '2026-12-06', revision: 1, sessions: [] },
      { starts_on: '2026-12-14', ends_on: '2026-12-20', revision: 1, sessions: [] },
    ],
    strengthBases: [{ base_id: 'b1', revision: 1, effective_on: '2026-12-01', document: { name: 'A' } }],
    strengthRoutine: [{ weekday: 1, base_id: 'b1', effective_on: '2026-12-01' }],
    shoesSummary: [
      {
        slug: 'qiaodan-leili-tg-1-0',
        model: 'TG 1.0',
        status: 'active',
        role: 'daily_trainer',
        midsole_foam: 'Q-KungFu Pro',
        plate: 'none',
        drop_mm: 7.0,
        stack_heel_mm: 42.0,
        stack_forefoot_mm: 35.0,
        weight_g_ref: 251,
        stability_profile: 'neutral_non_stability',
        km_as_of: '2026-12-20',
        total_km: 213.65,
        optimal_km_min: 500,
        optimal_km_max: 600,
        alert_status: 'ok',
        last_used_date: '2026-12-16',
        notes: 'long note',
      },
      { slug: 'asics-superblast-2', model: 'Superblast 2', status: 'retired', role: 'daily_trainer', total_km: 690 },
    ],
  });

  const compactedDaily = compactContextForGemini(context, 'daily');
  assert.equal(compactedDaily.daily_recent_14d.length, 10);
  assert.equal('latest_weeks' in compactedDaily.sisrun, false);
  assert.equal('habitual_bases' in compactedDaily.strength, false);
  assert.equal('habitual_routine' in compactedDaily.strength, false);
  assert.equal(compactedDaily.strength.sessions_last_28d.length, 3);
  assert.ok(Array.isArray(compactedDaily.strength.exercise_trends));
  const dailyTrendIds = compactedDaily.strength.exercise_trends.map((t) => t.exercise_id);
  assert.equal(dailyTrendIds.includes('ex-old'), false);
  assert.deepEqual([...dailyTrendIds].sort(), ['ex-1', 'ex-2', 'ex-3', 'ex-supino']);
  const supinoTrend = compactedDaily.strength.exercise_trends.find((t) => t.exercise_id === 'ex-supino');
  assert.equal(supinoTrend.latest.max_weight_kg, 64);
  assert.equal(supinoTrend.previous.max_weight_kg, 60);
  assert.equal(supinoTrend.delta_max_weight_kg, 4);
  assert.equal(supinoTrend.delta_volume_kg, 32);
  assert.equal(compactedDaily.shoes.inventory.length, 1);
  assert.equal(compactedDaily.shoes.inventory[0].slug, 'qiaodan-leili-tg-1-0');
  assert.equal(compactedDaily.shoes.inventory[0].drop_mm, 7.0);
  assert.equal(compactedDaily.shoes.inventory[0].stack_heel_mm, 42.0);
  assert.equal(compactedDaily.shoes.inventory[0].stack_forefoot_mm, 35.0);
  assert.equal(compactedDaily.shoes.inventory[0].weight_g_ref, 251);
  assert.equal(compactedDaily.shoes.inventory[0].km_as_of, '2026-12-20');
  assert.equal(compactedDaily.shoes.inventory[0].remaining_km_to_inspection, 386.35);
  assert.equal('notes' in compactedDaily.shoes.inventory[0], false);
  assert.equal(compactedDaily.running.sessions_last_28d.length, 3);
  const yesterdayRun = compactedDaily.running.sessions_last_28d.find((r) => r.local_date === '2026-12-16');
  const day3Run = compactedDaily.running.sessions_last_28d.find((r) => r.local_date === '2026-12-14');
  const olderRun = compactedDaily.running.sessions_last_28d.find((r) => r.local_date === '2026-12-07');
  assert.ok(Array.isArray(yesterdayRun.splits));
  assert.ok(Array.isArray(day3Run.splits));
  assert.equal('splits' in olderRun, false);

  const fullWeekly = compactContextForGemini(context, 'weekly');
  assert.equal(fullWeekly.daily_recent_14d.length, 14);
  assert.ok(Array.isArray(fullWeekly.strength.exercise_trends));
  assert.ok(fullWeekly.strength.exercise_trends.some((t) => t.exercise_id === 'ex-old'));
  assert.equal(fullWeekly.shoes.inventory.length, 2);
  assert.equal(fullWeekly.sisrun.latest_weeks.length, 2);

  const fullMonthly = compactContextForGemini(context, 'monthly');
  assert.equal(fullMonthly.daily_recent_14d.length, 14);
  assert.ok(fullMonthly.strength.exercise_trends.some((t) => t.exercise_id === 'ex-old'));
  assert.equal(fullMonthly.shoes.inventory.length, 2);

  let capturedSystem = '';
  const res = await generateAthlosReportWithGemini({
    apiKey: 'test-key',
    models: ['gemini-3.8-flash'],
    period: {
      kind: 'daily',
      period_start: '2026-12-17',
      period_end: '2026-12-17',
      report_id: 'athlos-daily-2026-12-17',
      window_days: 90,
    },
    revision: 1,
    context,
    deadlineMs: Date.now() + 120_000,
    now: new Date('2026-12-17T12:00:00Z'),
    sleepImpl: async () => {},
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(String(init.body));
      capturedSystem = body.systemInstruction.parts[0].text;
      return new Response(
        JSON.stringify({
          candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(validGeminiPayload()) }] } }],
        }),
        { status: 200 }
      );
    },
  });

  const lines = capturedSystem.split('\n');
  for (const heading of ['## Hoje', '## Recuperação', '## Sessão anterior', '## Foco nutricional', '## Check-in rápido']) {
    assert.ok(lines.includes(heading), `missing clean heading line: ${heading}`);
  }
  assert.ok(capturedSystem.includes('vírgula decimal e ponto de milhar'));
  assert.ok(capturedSystem.includes('séries com carga registrada'));
  assert.ok(capturedSystem.includes('volume útil'));
  assert.ok(capturedSystem.includes('corrida de ontem'));
  assert.ok(capturedSystem.includes('presentation_summary'));
  assert.ok(capturedSystem.includes('42,4 / 35,2 mm'));
  assert.ok(capturedSystem.includes('7,2 mm'));
  assert.ok(capturedSystem.includes('45% TG 1.0'));
  assert.ok(capturedSystem.includes('30% GT 2.0'));
  assert.ok(capturedSystem.includes('20% C202 7'));
  assert.ok(capturedSystem.includes('5% Adios Pro 4'));
  assert.ok(capturedSystem.includes('pontos preventivos de inspeção'));
  assert.ok(capturedSystem.includes('caminhadas'));
  assert.ok(capturedSystem.toLowerCase().includes('nenhum dos quatro'));
  assert.ok(capturedSystem.includes('parágrafos telegráficos'));
  assert.ok(capturedSystem.includes('mediana'));
  assert.ok(capturedSystem.includes('exercise_trends'));
  assert.ok(capturedSystem.includes('Regenerativo Z1'));
  assert.ok(capturedSystem.includes('Longão em ritmo de prova'));
  assert.ok(capturedSystem.includes('Meia maratona'));
  assert.ok(capturedSystem.includes('Progressivo em Z2'));
  assert.ok(capturedSystem.includes('recent_lower_body_48h'));
  assert.ok(capturedSystem.includes('TG 1.0'));
  assert.ok(capturedSystem.includes('Modo pré-treino vs. pós-treino'));
  assert.ok(capturedSystem.includes('report_day'));
  assert.ok(capturedSystem.includes('recuperação pós-treino'));
  assert.ok(capturedSystem.includes('pré-treino'));
  assert.ok(capturedSystem.includes('2 a 4 frases'));
  assert.ok(capturedSystem.includes('igualdade: dentro da faixa'));
  assert.ok(capturedSystem.includes('IQR de 28 dias'));
  assert.ok(capturedSystem.includes('zonas de FC'));
  assert.ok(capturedSystem.includes('mesma estrutura/dia da semana'));
  assert.ok(capturedSystem.includes('segundos brutos'));
  assert.ok(capturedSystem.includes('50 min 57 s'));
  assert.ok(capturedSystem.includes('snake_case'));
  assert.ok(capturedSystem.includes('saldo restante'));
  assert.ok(capturedSystem.includes('386,35 km'));
  assert.ok(capturedSystem.includes('p.p.'));
  assert.ok(capturedSystem.includes('+9,7 p.p.'));
  assert.ok(capturedSystem.includes('1 a 2 corridas comparáveis dos últimos 14 dias'));
  assert.ok(capturedSystem.includes('salto atípico'));
  assert.ok(capturedSystem.includes('25–30%'));
  assert.ok(capturedSystem.includes('possível diferença de registro'));
  assert.equal(res.report.presentation.series[0].points.length, 14);
});

test('primary model uses tighter timeout and falls back immediately on TimeoutError', async () => {
  assert.equal(PRIMARY_MODEL_TIMEOUT_MS, 35_000);
  assert.equal(FALLBACK_MODEL_TIMEOUT_MS, 50_000);

  const calls = [];
  const context = makeContext();
  const res = await generateAthlosReportWithGemini({
    apiKey: 'test-key',
    models: ['model-primary', 'model-fallback'],
    period: {
      kind: 'daily',
      period_start: '2026-12-17',
      period_end: '2026-12-17',
      report_id: 'athlos-daily-2026-12-17',
      window_days: 90,
    },
    revision: 1,
    context,
    deadlineMs: Date.now() + 180_000,
    now: new Date('2026-12-17T12:00:00Z'),
    sleepImpl: async () => {},
    fetchImpl: async (url) => {
      const model = String(url).split('/models/')[1].split(':')[0];
      calls.push(model);
      if (model === 'model-primary') {
        const err = new Error('The operation timed out');
        err.name = 'TimeoutError';
        throw err;
      }
      return new Response(
        JSON.stringify({
          candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(validGeminiPayload()) }] } }],
        }),
        { status: 200 }
      );
    },
  });

  assert.deepEqual(calls, ['model-primary', 'model-fallback']);
  assert.equal(res.meta.model, 'model-fallback');
  assert.equal(res.meta.attempts.length, 1);
  assert.equal(res.meta.attempts[0].status, 'timeout');
});

test('daily report neutralizes stale model output and contradictory quartiles before publication', async () => {
  const day = '2026-12-31';
  const obs = (date, kind, data, key) => ({ source: 'health_export_kit', kind,
    external_id: key ?? `${date}-${kind}`, local_date: date, started_at: null,
    ended_at: null, observed_at: null, revision: 1, data });
  // Synthetic observations: 7d mean lies in 28d IQR, even though daily VFC is low.
  const observations = [
    { ...obs('2026-12-29', 'workout', { type: 'Running', distanceKm: 5, durationSec: 1657,
      averagePaceSecPerKm: 331, averageHeartRateBpm: 158 }, 'synthetic-run-29'),
      started_at: '2026-12-29T09:08:00Z' },
    ...Array.from({ length: 28 }, (_, index) => {
      const date = `2026-12-${String(index + 4).padStart(2, '0')}`;
      const hrv = index < 7 ? 25 : index < 21 ? 30 : index === 27 ? 24 : 29;
      const hr = index < 7 ? 58 : index < 14 ? 64 : index === 27 ? 64 : 60;
      return [obs(date, 'hrv', { value: hrv }), obs(date, 'resting_hr', { value: hr })];
    }).flat(),
  ];
  const ctx = makeContext({
    now: new Date('2026-12-31T12:00:00Z'), observations,
    sisrunWeeks: [{ starts_on: '2026-12-28', ends_on: '2027-01-03', revision: 1, sessions: [
      { date: '2026-12-29', kind: 'coach', metrics: { modality: 'corrida' }, blocks: [{ zone: 'Z2' }] },
      { date: day, kind: 'coach', metrics: { modality: 'corrida' }, blocks: [
        { kind: 'corrida', zone: 'Z3', original: '5 km Z3, 4:48 a 5:12 min/km' },
      ] },
    ] }],
  });
  assert.equal(ctx.daily_facts.recovery.hrv.position, 'within_iqr');
  assert.equal(ctx.daily_facts.recovery.resting_hr.position, 'within_iqr');
  const wrong = validGeminiPayload({
    title: 'Corrida concluída hoje',
    presentation_summary: 'Corrida concluída hoje, foco pós-treino.',
    body: '## Hoje\nCorrida concluída hoje em 27 min 36 s.\n\n## Recuperação\nVFC abaixo de Q1 e repouso acima de Q3.\n\n## Sessão anterior\nEm 29/12 houve rodagem Z2.\n\n## Foco nutricional\nCorrida concluída hoje, foco pós-treino.\n\n## Check-in rápido\nQual foi o tênis utilizado hoje?',
    indicators: [
      { key: 'todays_run_distance', value: 5, unit: 'km' },
      { key: 'todays_run_duration', value: 1657, unit: 's' },
      { key: 'todays_run_avg_pace', value: 331, unit: 's/km' },
      { key: 'todays_run_avg_hr', value: 158, unit: 'bpm' },
      { key: 'hrv_7d_mean', value: 1, unit: 'ms' },
      { key: 'resting_hr_7d_mean', value: 999, unit: 'bpm' },
    ],
    recommendations: ['Corrida concluída hoje, foco pós-treino.'],
  });
  const result = await generateAthlosReportWithGemini({
    apiKey: 'synthetic-key', models: ['synthetic-fallback'],
    period: { kind: 'daily', period_start: day, period_end: day,
      report_id: `athlos-daily-${day}`, window_days: 90 },
    revision: 1, context: ctx, deadlineMs: Date.now() + 120_000, now: ctx.generated_at ? new Date(ctx.generated_at) : new Date(),
    sleepImpl: async () => {},
    fetchImpl: async (_url, init) => {
      const request = JSON.parse(String(init.body));
      const text = request.contents[0].parts[0].text;
      assert.ok(text.includes('"run_status":"pending"'));
      return new Response(JSON.stringify({
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(wrong) }] } }],
      }), { status: 200 });
    },
  });
  for (const key of ['todays_run_distance', 'todays_run_duration', 'todays_run_avg_pace', 'todays_run_avg_hr']) {
    assert.equal(result.report.indicators[key].value, null);
  }
  assert.equal(result.report.indicators.hrv_7d_mean.value, ctx.daily_facts.recovery.hrv.value);
  assert.equal(result.report.indicators.resting_hr_7d_mean.value, ctx.daily_facts.recovery.resting_hr.value);
  assert.match(result.report.body, /pendente de registro/);
  assert.match(result.report.body, /5 km Z3, 4:48 a 5:12/);
  assert.match(result.report.body, /VFC.*dentro do IQR/);
  assert.match(result.report.body, /FC de repouso.*dentro do IQR/);
  assert.match(result.report.body, /Em 29\/12 houve rodagem Z2/);
  assert.match(result.report.body, /foco pré-treino/);
  assert.doesNotMatch(JSON.stringify(result.report), /Corrida concluída hoje|VFC abaixo de Q1|repouso acima de Q3|27 min 36 s|999/);
});
