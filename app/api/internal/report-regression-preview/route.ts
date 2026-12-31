import { createHash } from 'node:crypto';
import fixture from '../../../../integrations/fixtures/daily-report-regression-synthetic.json';
import { buildAnalysisContext } from '../../../../src/domain/analysis-context';
import { generateAthlosReportWithGemini, resolveTargetPeriods } from '../../../../src/domain/gemini-report-generator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BRANCH = 'fix/daily-report-date-quartiles';
const APPROVED_FIXTURE_SHA256 = 'fb9d9f1af1aa3949c7578d56ce0c8353460658381b3c782e11d9a8f8fc0b6ee0';

function reply(status: number, data: unknown) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

// Temporary Preview-only verification, not a receiver. No request body, DB, real AI,
// keys, owner, report publication, push, real imports, or changes to source data.
export async function GET() {
  if (process.env.VERCEL_ENV !== 'preview' || process.env.VERCEL_GIT_COMMIT_REF !== BRANCH) {
    return reply(404, { error: 'not_found' });
  }
  if (process.env.ATHLOS_GENERATE_REPORT_ENABLED === 'true' ||
      process.env.ATHLOS_ANALYSIS_CONTEXT_ENABLED === 'true' ||
      process.env.ATHLOS_REAL_IMPORTS_ENABLED === 'true' ||
      process.env.ATHLOS_REPORT_PUSH_ENABLED === 'true') {
    return reply(409, { error: 'unsafe_preview_configuration' });
  }
  const digest = createHash('sha256').update(JSON.stringify(fixture)).digest('hex');
  if (digest !== APPROVED_FIXTURE_SHA256) return reply(409, { error: 'unapproved_fixture' });
  const now = new Date(fixture.now);
  const ctx = buildAnalysisContext({
    now, windowDays: 90, observations: fixture.observations, sisrunWeeks: fixture.sisrunWeeks,
    receipts: [], calendarEvents: [], recoveryEntries: [], strengthBases: [], strengthRoutine: [],
    shoesSummary: [], shoeAssignments: [], weightReadings: [], dailyEnergy: [], anthropometry: [],
    bodyAssessments: [], nutritionPlans: [], nutritionDaily: [],
  });
  const [period] = resolveTargetPeriods(fixture.report_day, 'daily', { weeklyEnabled: false, monthlyEnabled: false });
  const { report } = await generateAthlosReportWithGemini({
    apiKey: 'fixture-only-not-a-real-key', models: ['synthetic-fallback'], period,
    revision: 1, context: ctx, deadlineMs: Date.now() + 90_000, now,
    fetchImpl: async () => Response.json({ candidates: [{ finishReason: 'STOP',
      content: { parts: [{ text: JSON.stringify(fixture.wrong_response) }] } }] }),
    sleepImpl: async () => {},
  });
  const checks = {
    pending: ctx.daily_facts.run_status === 'pending',
    today_metrics_null: ['todays_run_distance', 'todays_run_duration', 'todays_run_avg_pace', 'todays_run_avg_hr']
      .every((key) => report.indicators[key]?.value === null),
    hrv_in_iqr: ctx.daily_facts.recovery.hrv.position === 'within_iqr',
    resting_hr_in_iqr: ctx.daily_facts.recovery.resting_hr.position === 'within_iqr',
    correct_prescription: report.body.includes('5 km Z3, 4:50 a 5:10 min/km'),
    historical_session_preserved: report.body.includes('Em 16/06 houve rodagem sintética Z2.'),
    pre_workout: report.body.includes('foco pré-treino'),
    no_stale_claim: !/Corrida concluída hoje|VFC abaixo de Q1|repouso acima de Q3|28 min 20 s/.test(JSON.stringify(report)),
    recovery_values_consistent:
      report.indicators.hrv_7d_mean.value === ctx.daily_facts.recovery.hrv.value &&
      report.indicators.resting_hr_7d_mean.value === ctx.daily_facts.recovery.resting_hr.value,
  };
  const passed = Object.values(checks).every(Boolean);
  return reply(passed ? 200 : 500, { synthetic: true, sha256: digest, passed, checks, report });
}
