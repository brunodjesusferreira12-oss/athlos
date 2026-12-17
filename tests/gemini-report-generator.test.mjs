import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAnalysisContext } from '../src/domain/analysis-context.ts';
import {
  generateAthlosReportWithGemini,
  getConfiguredModels,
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
      '## Hoje (resumo de acao)',
      'Treino previsto de rodagem leve. Utilize o Qiaodan Leili TG 1.0 pela estabilidade e menor carga articular.',
      '',
      '## Recuperacao',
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
