import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAnalysisContext, toLocalDateISO } from '../src/domain/analysis-context.ts';

function baseInput(overrides = {}) {
  return {
    now: new Date('2026-12-17T12:00:00Z'), // 09:00 America/Fortaleza
    windowDays: 365,
    observations: [],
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
  };
}

test('hypertro parsing maps external_id, exercises.id, sets.type, warmup exclusion, and 70% overlap HR merge', () => {
  const ctx = buildAnalysisContext(
    baseInput({
      observations: [
        {
          source: 'hypertro',
          kind: 'workout',
          external_id: 'hyp-session-1',
          local_date: '2026-12-16',
          started_at: '2026-12-16T10:00:00Z',
          ended_at: '2026-12-16T11:00:00Z',
          observed_at: '2026-12-16T11:05:00Z',
          revision: 1,
          data: {
            type: 'Strength Training',
            name: 'Treino A - Inferiores',
            durationSec: 3600,
            exercises: [
              {
                id: 'ex-agachamento',
                name: 'Agachamento Livre',
                sets: [
                  { id: 's0', type: 'warmup', weight_kg: 40, reps: 10 },
                  { id: 's1', type: 'work', weight_kg: 100, reps: 5, rpe: 8 },
                  { id: 's2', type: 'work', weight_kg: null, reps: 8, rir: 2 },
                ],
              },
            ],
          },
        },
        {
          source: 'health_export_kit',
          kind: 'workout',
          external_id: '2026-12-16T10:02:00Z/Strength Training',
          local_date: '2026-12-16',
          started_at: '2026-12-16T10:02:00Z',
          ended_at: '2026-12-16T10:58:00Z',
          observed_at: '2026-12-16T11:10:00Z',
          revision: 1,
          data: {
            type: 'Strength Training',
            durationSec: 3360,
            averageHeartRateBpm: 132,
            minHeartRateBpm: 95,
            maxHeartRateBpm: 161,
            activeEnergyKcal: 420,
          },
        },
        {
          source: 'health_export_kit',
          kind: 'workout',
          external_id: '2026-12-16T15:00:00Z/Strength Training',
          local_date: '2026-12-16',
          started_at: '2026-12-16T15:00:00Z',
          ended_at: '2026-12-16T15:30:00Z',
          observed_at: '2026-12-16T16:00:00Z',
          revision: 1,
          data: { type: 'Strength Training', durationSec: 1800, averageHeartRateBpm: 118 },
        },
      ],
    })
  );

  assert.equal(ctx.deduplication.health_strength_merged_into_hypertro, 1);
  assert.equal(ctx.deduplication.strength_sessions_in_window, 1);
  assert.equal(ctx.strength.sessions_last_28d.length, 1);
  const s = ctx.strength.sessions_last_28d[0];
  assert.equal(s.session_id, 'hyp-session-1');
  assert.equal(s.duration_sec, 3600);
  assert.equal(s.has_lower_body, true);
  assert.equal(s.total_work_sets, 2);
  assert.equal(s.known_volume_sets, 1);
  assert.equal(s.known_volume_kg, 500);
  assert.equal(s.volume_coverage_pct, 50);
  assert.equal(s.rpe_logged_sets, 1);
  assert.equal(s.rir_logged_sets, 1);
  assert.equal(s.exercises[0].exercise_id, 'ex-agachamento');
  assert.deepEqual(s.hr_complement, {
    source: 'health_export_kit',
    duration_sec: 3360,
    avg_hr_bpm: 132,
    min_hr_bpm: 95,
    max_hr_bpm: 161,
    active_energy_kcal: 420,
  });
  assert.equal(ctx.strength.recent_lower_body_48h.length, 1);
});

test('hypertro_rpe_rir_missing_recent inspects the 3 newest sessions regardless of input order', () => {
  const makeSession = (day, withRpe) => ({
    source: 'hypertro',
    kind: 'workout',
    external_id: `hyp-${day}`,
    local_date: day,
    started_at: `${day}T10:00:00Z`,
    ended_at: `${day}T11:00:00Z`,
    observed_at: `${day}T11:00:00Z`,
    revision: 1,
    data: {
      type: 'Strength Training',
      exercises: [
        {
          id: 'ex-1',
          name: 'Supino',
          sets: [{ id: 's1', type: 'work', weight_kg: 60, reps: 8, rpe: withRpe ? 8 : null }],
        },
      ],
    },
  });

  // Unsorted input: newer sessions have RPE, older ones do not
  const okCtx = buildAnalysisContext(
    baseInput({
      observations: [
        makeSession('2026-12-16', true),
        makeSession('2026-12-01', false),
        makeSession('2026-12-14', true),
        makeSession('2026-12-03', false),
        makeSession('2026-12-12', true),
      ],
    })
  );
  assert.equal(okCtx.gaps.includes('hypertro_rpe_rir_missing_recent'), false);

  // If one of the 3 most recent lacks RPE/RIR, flag it
  const missingCtx = buildAnalysisContext(
    baseInput({
      observations: [
        makeSession('2026-12-16', false),
        makeSession('2026-12-14', true),
        makeSession('2026-12-12', true),
        makeSession('2026-12-01', true),
      ],
    })
  );
  assert.equal(missingCtx.gaps.includes('hypertro_rpe_rir_missing_recent'), true);
});

test('sleep selects main session over nap and aggregates stage durations into minutes (or null when absent)', () => {
  const ctx = buildAnalysisContext(
    baseInput({
      observations: [
        {
          source: 'health_export_kit',
          kind: 'sleep',
          external_id: 'nap-1',
          local_date: '2026-12-17',
          started_at: '2026-12-17T16:00:00Z',
          ended_at: '2026-12-17T16:30:00Z',
          observed_at: '2026-12-17T17:00:00Z',
          revision: 1,
          data: { asleepSec: 1500, durationSec: 1800, awakeSec: 300, stages: [] },
        },
        {
          source: 'health_export_kit',
          kind: 'sleep',
          external_id: 'night-1',
          local_date: '2026-12-17',
          started_at: '2026-12-17T01:00:00Z',
          ended_at: '2026-12-17T08:30:00Z',
          observed_at: '2026-12-17T11:00:00Z',
          revision: 1,
          data: {
            asleepSec: 25200,
            durationSec: 27000,
            awakeSec: 1800,
            stages: [
              { stage: 'asleepDeep', durationSec: 5400 },
              { stage: 'asleepREM', durationSec: 6000 },
              { stage: 'asleepCore', durationSec: 13800 },
            ],
          },
        },
        {
          source: 'health_export_kit',
          kind: 'sleep',
          external_id: 'night-no-stages',
          local_date: '2026-12-16',
          started_at: '2026-12-16T01:00:00Z',
          ended_at: '2026-12-16T08:00:00Z',
          observed_at: '2026-12-16T11:00:00Z',
          revision: 1,
          data: { asleepSec: 21600, durationSec: 25200, awakeSec: 3600, stages: [] },
        },
      ],
    })
  );

  const day17 = ctx.daily_recent_14d.find((d) => d.date === '2026-12-17');
  assert.deepEqual(day17?.sleep, {
    local_date: '2026-12-17',
    asleep_min: 420,
    duration_min: 450,
    in_bed_min: null,
    in_bed_partial: false,
    deep_min: 90,
    rem_min: 100,
    light_min: 230,
    awake_min: 30,
    nap_count: 1,
  });

  const day16 = ctx.daily_recent_14d.find((d) => d.date === '2026-12-16');
  assert.equal(day16?.sleep?.deep_min, null);
  assert.equal(day16?.sleep?.rem_min, null);
  assert.equal(day16?.sleep?.light_min, null);
  assert.equal(day16?.sleep?.awake_min, 60);
});

test('weight readings convert measured_at to Fortaleza date, ignore manual source, and keep latest per day', () => {
  assert.equal(toLocalDateISO(new Date('2026-12-17T02:00:00Z')), '2026-12-16');

  const ctx = buildAnalysisContext(
    baseInput({
      // Ordered descending as returned by the DB query
      weightReadings: [
        { measured_at: '2026-12-17T11:00:00Z', weight_kg: 72.1, source: 'manual' },
        { measured_at: '2026-12-17T10:30:00Z', weight_kg: 72.8, source: 'health_export_kit' },
        { measured_at: '2026-12-17T09:00:00Z', weight_kg: 73.2, source: 'health_export_kit' },
        { measured_at: '2026-12-17T02:00:00Z', weight_kg: 73.0, source: 'health_export_kit' },
      ],
    })
  );

  const d17 = ctx.daily_recent_14d.find((d) => d.date === '2026-12-17');
  const d16 = ctx.daily_recent_14d.find((d) => d.date === '2026-12-16');
  assert.equal(d17?.weight_kg, 72.8);
  assert.equal(d16?.weight_kg, 73.0);
  assert.equal(ctx.baselines.weight_kg.d7.count, 2);
});

test('daily energy uses resting_kcal, prefers Fortaleza timezone, and merges movement steps', () => {
  const ctx = buildAnalysisContext(
    baseInput({
      dailyEnergy: [
        {
          local_date: '2026-12-16',
          timezone: 'UTC',
          active_kcal: 300,
          resting_kcal: 1500,
          coverage: 'unknown',
          exported_at: '2026-12-17T00:00:00Z',
        },
        {
          local_date: '2026-12-16',
          timezone: 'America/Fortaleza',
          active_kcal: 550,
          resting_kcal: 1720,
          coverage: 'reported_full_day',
          exported_at: '2026-12-16T23:55:00Z',
        },
      ],
      observations: [
        {
          source: 'health_export_kit',
          kind: 'movement',
          external_id: 'America/Fortaleza/2026-12-16',
          local_date: '2026-12-16',
          started_at: null,
          ended_at: null,
          observed_at: '2026-12-16T23:55:00Z',
          revision: 1,
          data: { steps: 9840, distanceKm: 7.4 },
        },
        {
          source: 'health_export_kit',
          kind: 'movement',
          external_id: 'America/Fortaleza/2026-12-17',
          local_date: '2026-12-17',
          started_at: null,
          ended_at: null,
          observed_at: '2026-12-17T11:00:00Z',
          revision: 1,
          data: { steps: 3200, distanceKm: 2.1 },
        },
      ],
    })
  );

  const d16 = ctx.daily_recent_14d.find((d) => d.date === '2026-12-16');
  const d17 = ctx.daily_recent_14d.find((d) => d.date === '2026-12-17');
  assert.deepEqual(d16?.energy, {
    basal: 1720,
    active: 550,
    steps: 9840,
    coverage: 'reported_full_day',
  });
  assert.deepEqual(d17?.energy, {
    basal: null,
    active: null,
    steps: 3200,
    coverage: null,
  });
});

test('tdee calibration requires >=14 non-checklist nutrition days and >=6 weights spanning >=10 days', () => {
  const insufficient = buildAnalysisContext(baseInput());
  assert.equal(insufficient.nutrition.tdee_calibration_28d.status, 'insufficient_data');

  const nutritionDaily = Array.from({ length: 16 }, (_, idx) => ({
    local_date: `2026-12-${String(idx + 2).padStart(2, '0')}`,
    log_level: 'estimated_text_photo',
    calories_kcal: 2500,
  }));
  const weightReadings = [
    { measured_at: '2026-11-22T10:00:00Z', weight_kg: 74.0, source: 'health_export_kit' },
    { measured_at: '2026-11-24T10:00:00Z', weight_kg: 74.0, source: 'health_export_kit' },
    { measured_at: '2026-11-26T10:00:00Z', weight_kg: 74.0, source: 'health_export_kit' },
    { measured_at: '2026-12-13T10:00:00Z', weight_kg: 73.0, source: 'health_export_kit' },
    { measured_at: '2026-12-15T10:00:00Z', weight_kg: 73.0, source: 'health_export_kit' },
    { measured_at: '2026-12-17T10:00:00Z', weight_kg: 73.0, source: 'health_export_kit' },
  ];
  const estimated = buildAnalysisContext(baseInput({ nutritionDaily, weightReadings }));
  assert.equal(estimated.nutrition.tdee_calibration_28d.status, 'estimated');
  assert.equal(estimated.nutrition.tdee_calibration_28d.delta_weight_kg, -1);
  assert.equal(estimated.nutrition.tdee_calibration_28d.span_days, 21);
  // 2500 - (-1 * 7700 / 21) = 2866.67 -> 2867
  assert.equal(estimated.nutrition.tdee_calibration_28d.estimated_tdee_kcal, 2867);
});

test('unassigned running workouts and gaps are detected accurately', () => {
  const ctx = buildAnalysisContext(
    baseInput({
      warnings: ['query_skipped:custom:demo'],
      shoesSummary: [{ slug: 'adidas-adizero-adios-pro-4', alert_status: 'preserve_near_peak_limit' }],
      shoeAssignments: [
        {
          local_date: '2026-12-15',
          external_workout_key: 'health_export_kit:2026-12-15:2026-12-15T08:43:00Z',
        },
      ],
      observations: [
        {
          source: 'health_export_kit',
          kind: 'workout',
          external_id: '2026-12-15T08:43:00Z/Running',
          local_date: '2026-12-15',
          started_at: '2026-12-15T08:43:00Z',
          ended_at: '2026-12-15T09:15:00Z',
          observed_at: '2026-12-15T11:00:00Z',
          revision: 1,
          data: { type: 'Running', distanceKm: 6.16, durationSec: 1920, averageHeartRateBpm: 155 },
        },
        {
          source: 'health_export_kit',
          kind: 'workout',
          external_id: '2026-12-16T08:40:00Z/Running',
          local_date: '2026-12-16',
          started_at: '2026-12-16T08:40:00Z',
          ended_at: '2026-12-16T09:20:00Z',
          observed_at: '2026-12-16T11:00:00Z',
          revision: 1,
          data: { type: 'Running', distanceKm: 8.0, durationSec: 2400, averageHeartRateBpm: 158 },
        },
      ],
    })
  );

  assert.equal(ctx.running.unassigned_shoe_keys_28d.length, 1);
  assert.equal(
    ctx.running.unassigned_shoe_keys_28d[0].external_workout_key,
    'health_export_kit:2026-12-16:2026-12-16T08:40:00Z'
  );
  for (const expectedGap of [
    'query_skipped:custom:demo',
    'sleep_missing_for_2026-12-17',
    'hrv_missing_for_2026-12-17',
    'resting_hr_missing_for_2026-12-17',
    'sisrun_current_week_missing',
    'recovery_diary_empty_7d',
    'runs_without_shoe_assignment_28d:1',
    'nutrition_daily_empty_7d',
    'race_shoe_near_peak_limit',
  ]) {
    assert.ok(ctx.gaps.includes(expectedGap), `missing gap: ${expectedGap}`);
  }
});

test('mobility sessions with zero loaded sets do not trigger recent_lower_body_48h while loaded mixed sessions do', () => {
  const ctx = buildAnalysisContext(
    baseInput({
      observations: [
        {
          source: 'hypertro',
          kind: 'workout',
          external_id: 'hyp-mob-1',
          local_date: '2026-12-16',
          started_at: '2026-12-16T09:00:00Z',
          ended_at: '2026-12-16T09:15:00Z',
          observed_at: '2026-12-16T09:20:00Z',
          revision: 1,
          data: {
            type: 'Strength Training',
            name: 'Mobilidade global — 15 min',
            durationSec: 900,
            exercises: [
              {
                id: 'ex-mob-quad',
                name: 'Alongamento quadríceps e posterior',
                sets: [{ id: 's1', type: 'work', weight_kg: null, reps: 10 }],
              },
            ],
          },
        },
        {
          source: 'hypertro',
          kind: 'workout',
          external_id: 'hyp-c-mob',
          local_date: '2026-12-17',
          started_at: '2026-12-17T08:00:00Z',
          ended_at: '2026-12-17T09:00:00Z',
          observed_at: '2026-12-17T09:05:00Z',
          revision: 1,
          data: {
            type: 'Strength Training',
            name: 'Treino C + Mobilidade',
            durationSec: 3600,
            exercises: [
              {
                id: 'ex-leg-press',
                name: 'Leg Press 45',
                sets: [{ id: 's1', type: 'work', weight_kg: 140, reps: 10 }],
              },
            ],
          },
        },
      ],
    })
  );

  const mobSession = ctx.strength.sessions_last_28d.find((s) => s.session_id === 'hyp-mob-1');
  const mixedSession = ctx.strength.sessions_last_28d.find((s) => s.session_id === 'hyp-c-mob');
  assert.equal(mobSession?.is_mobility, true);
  assert.equal(mobSession?.has_lower_body, false);
  assert.equal(mixedSession?.is_mobility, false);
  assert.equal(mixedSession?.has_lower_body, true);

  assert.equal(ctx.strength.recent_lower_body_48h.length, 1);
  assert.equal(ctx.strength.recent_lower_body_48h[0].workout_name, 'Treino C + Mobilidade');
});

test('daily fact matching is by local date, not by equal distance or latest workout', () => {
  const run = (day, started, id) => ({
    source: 'health_export_kit', kind: 'workout', external_id: id,
    local_date: day, started_at: started, ended_at: null, observed_at: null,
    revision: 1, data: { type: 'Running', distanceKm: 5, durationSec: 1657,
      averagePaceSecPerKm: 331, averageHeartRateBpm: 158 },
  });
  const plan = (date, zone) => ({ date, kind: 'coach', metrics: { modality: 'corrida' },
    blocks: [{ kind: 'corrida', zone }] });
  const input = baseInput({
    now: new Date('2026-12-31T12:00:00Z'),
    observations: [run('2026-12-29', '2026-12-29T09:08:00Z', 'synthetic-run-29')],
    sisrunWeeks: [{ starts_on: '2026-12-28', ends_on: '2027-01-03', revision: 1,
      sessions: [plan('2026-12-29', 'Z2'), plan('2026-12-31', 'Z3')] }],
  });
  const ctx = buildAnalysisContext(input);
  assert.equal(ctx.daily_facts.date, '2026-12-31');
  assert.equal(ctx.daily_facts.run_status, 'pending');
  assert.equal(ctx.daily_facts.planned_runs.length, 1);
  assert.equal(ctx.daily_facts.planned_runs[0].blocks[0].zone, 'Z3');
  assert.deepEqual(ctx.daily_facts.observed_runs, []);
  assert.deepEqual(ctx.daily_facts.run_metrics, {
    distance_km: null, duration_sec: null, avg_pace_sec_per_km: null, avg_hr_bpm: null,
  });
  assert.equal(ctx.running.sessions_last_28d[0].local_date, '2026-12-29');

  // Musculação realizada no mesmo dia não transforma corrida pendente em concluída.
  const strength = { source: 'hypertro', kind: 'workout', external_id: 'synthetic-strength',
    local_date: '2026-12-31', started_at: '2026-12-31T09:00:00Z',
    ended_at: '2026-12-31T09:30:00Z', observed_at: null, revision: 1,
    data: { type: 'Strength Training', name: 'Synthetic strength', exercises: [] } };
  const mixed = buildAnalysisContext({ ...input, observations: [...input.observations, strength] });
  assert.equal(mixed.daily_facts.strength_today.length, 1);
  assert.equal(mixed.daily_facts.run_status, 'pending');
  assert.equal(mixed.daily_facts.run_metrics.avg_hr_bpm, null);


  // 02:59 UTC is still 30/12 in Fortaleza, including a bad local_date.
  const badDate = run('2026-12-31', '2026-12-31T02:59:00Z', 'synthetic-mismatch');
  assert.equal(buildAnalysisContext({ ...input, observations: [badDate] }).daily_facts.run_status, 'pending');
  const sameDay = run('2026-12-31', '2026-12-31T03:00:00Z', 'synthetic-today');
  const observed = buildAnalysisContext({ ...input, observations: [...input.observations, sameDay] });
  assert.equal(observed.daily_facts.run_status, 'same_day_candidate');
  assert.deepEqual(observed.daily_facts.run_metrics, {
    distance_km: 5, duration_sec: 1657, avg_pace_sec_per_km: 331, avg_hr_bpm: 158,
  });
  const ambiguous = buildAnalysisContext({ ...input, observations: [sameDay,
    run('2026-12-31', '2026-12-31T10:00:00Z', 'synthetic-today-2')] });
  assert.equal(ambiguous.daily_facts.run_status, 'needs_review');
  assert.equal(ambiguous.daily_facts.run_metrics.distance_km, null);
});

test('quartile classification follows displayed precision, including equality for both metrics', async () => {
  const { compareDisplayedMean } = await import('../src/domain/analysis-context.ts');
  const stat = (count, mean, median, q1, q3) => ({ count, mean, median, q1, q3, iqr: null, min: null, max: null });
  for (const [baseline, cases] of [
    [stat(28, 30, 30.25, 26.58, 34.55), [
      [26.57, 'below_q1'], [26.58, 'within_iqr'], [26.579, 'within_iqr'],
      [26.59, 'within_iqr'], [26.84, 'within_iqr'], [34.54, 'within_iqr'],
      [34.55, 'within_iqr'], [34.551, 'within_iqr'], [34.56, 'above_q3'],
    ]],
    [stat(25, 60, 60, 58, 62), [
      [57.99, 'below_q1'], [58, 'within_iqr'], [58.01, 'within_iqr'],
      [61, 'within_iqr'], [61.99, 'within_iqr'], [62, 'within_iqr'],
      [62.004, 'within_iqr'], [62.01, 'above_q3'],
    ]],
  ]) {
    for (const [value, expected] of cases) {
      const c = compareDisplayedMean(stat(7, value, value, null, null), baseline);
      assert.equal(c.position, expected, `value=${value}, Q1=${baseline.q1}, Q3=${baseline.q3}`);
    }
    assert.equal(compareDisplayedMean(stat(0, null, null, null, null), baseline).position, 'unavailable');
  }
});
