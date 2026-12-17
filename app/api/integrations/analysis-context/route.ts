import { NextRequest, NextResponse } from 'next/server';
import { hash, hasToken, integrationDatabase, reply } from '../../../../src/integrations/server';
import {
  addDaysISO,
  buildAnalysisContext,
  toLocalDateISO,
  type AnyRecord,
  type SportsObservationRow,
} from '../../../../src/domain/analysis-context';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function safeQuery<T = AnyRecord>(
  label: string,
  warnings: string[],
  runner: () => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  try {
    const { data, error } = await runner();
    if (error) {
      warnings.push(`query_skipped:${label}:${error.message.slice(0, 80)}`);
      return [];
    }
    return data ?? [];
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown_error';
    warnings.push(`query_failed:${label}:${msg.slice(0, 80)}`);
    return [];
  }
}

async function fetchObservationsPaginated(
  supabase: ReturnType<typeof integrationDatabase>,
  ownerId: string,
  startDate: string,
  reportDay: string,
  warnings: string[]
): Promise<SportsObservationRow[]> {
  const pageSize = 1000;
  const maxPages = 10;
  const out: SportsObservationRow[] = [];

  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    try {
      const { data, error } = await supabase
        .from('sports_observations')
        .select('source, kind, external_id, local_date, started_at, ended_at, observed_at, revision, data')
        .eq('user_id', ownerId)
        .in('kind', ['workout', 'sleep', 'hrv', 'resting_hr', 'movement'])
        .gte('local_date', startDate)
        .lte('local_date', reportDay)
        .order('local_date', { ascending: false })
        .order('observed_at', { ascending: false })
        .order('external_id', { ascending: true })
        .range(from, to);

      if (error) {
        warnings.push(`query_skipped:sports_observations:${error.message.slice(0, 80)}`);
        break;
      }
      const rows = (data ?? []) as SportsObservationRow[];
      out.push(...rows);
      if (rows.length < pageSize) break;
      if (page === maxPages - 1) {
        warnings.push('observations_truncated_at_10000');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'unknown_error';
      warnings.push(`query_failed:sports_observations:${msg.slice(0, 80)}`);
      break;
    }
  }

  return out;
}

export async function GET(req: NextRequest) {
  if (process.env.ATHLOS_ANALYSIS_CONTEXT_ENABLED !== 'true') {
    return reply(503, { error: 'analysis_context_disabled' });
  }

  const expectedToken = process.env.ATHLOS_ANALYSIS_CONTEXT_TOKEN ?? '';
  const ownerId = process.env.ATHLOS_ANALYSIS_CONTEXT_OWNER_ID ?? '';
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const serverKey = process.env.ATHLOS_SUPABASE_SERVER_KEY ?? '';

  if (
    expectedToken.length < 32 ||
    expectedToken !== expectedToken.trim() ||
    !ownerId ||
    !supabaseUrl ||
    !serverKey
  ) {
    return reply(500, { error: 'server_misconfigured' });
  }

  if (!hasToken(req, expectedToken)) {
    return reply(401, { error: 'unauthorized' });
  }

  const rawDays = Number(req.nextUrl.searchParams.get('days') ?? '365');
  const windowDays = Number.isFinite(rawDays) ? Math.min(730, Math.max(7, Math.trunc(rawDays))) : 365;

  const now = new Date();
  const reportDay = toLocalDateISO(now);
  const startDate = addDaysISO(reportDay, -(windowDays - 1));
  const warnings: string[] = [];

  const supabase = integrationDatabase(supabaseUrl, serverKey);

  const [
    observations,
    receipts,
    sisrunDocs,
    sisrunWeeks,
    calendarEvents,
    recoveryEntries,
    strengthBases,
    strengthRoutine,
    shoesSummary,
    shoeAssignments,
    weightReadings,
    dailyEnergy,
    anthropometry,
    bodyAssessments,
    nutritionPlans,
    nutritionDaily,
  ] = await Promise.all([
    fetchObservationsPaginated(supabase, ownerId, startDate, reportDay, warnings),
    safeQuery('import_receipts', warnings, () =>
      supabase
        .from('import_receipts')
        .select('source, received_at')
        .eq('user_id', ownerId)
        .in('source', ['health_export_kit', 'hypertro'])
        .order('received_at', { ascending: false })
        .limit(50)
    ),
    safeQuery('sisrun_documents', warnings, () =>
      supabase
        .from('sisrun_documents')
        .select('received_at')
        .eq('user_id', ownerId)
        .eq('status', 'imported')
        .order('received_at', { ascending: false })
        .limit(20)
    ),
    safeQuery('sisrun_weeks', warnings, () =>
      supabase
        .from('sisrun_weeks')
        .select('starts_on, ends_on, revision, sessions')
        .eq('user_id', ownerId)
        .gte('ends_on', addDaysISO(reportDay, -28))
        .order('starts_on', { ascending: false })
        .order('revision', { ascending: false })
        .limit(12)
    ),
    safeQuery('calendar_events', warnings, () =>
      supabase
        .from('calendar_events')
        .select('event_date, kind, title, objective')
        .eq('user_id', ownerId)
        .in('kind', ['goal', 'competition'])
        .order('event_date', { ascending: true })
        .limit(50)
    ),
    safeQuery('recovery_entries', warnings, () =>
      supabase
        .from('recovery_entries')
        .select('local_date, fatigue, exertion, discomfort')
        .eq('user_id', ownerId)
        .gte('local_date', addDaysISO(reportDay, -29))
        .order('local_date', { ascending: false })
    ),
    safeQuery('strength_base_versions', warnings, () =>
      supabase
        .from('strength_base_versions')
        .select('base_id, revision, effective_on, document')
        .eq('user_id', ownerId)
        .lte('effective_on', reportDay)
        .order('effective_on', { ascending: false })
        .order('revision', { ascending: false })
        .limit(20)
    ),
    safeQuery('strength_routine_revisions', warnings, () =>
      supabase
        .from('strength_routine_revisions')
        .select('weekday, base_id, effective_on')
        .eq('user_id', ownerId)
        .lte('effective_on', reportDay)
        .order('effective_on', { ascending: false })
        .limit(30)
    ),
    safeQuery('v_shoes_mileage_summary', warnings, () =>
      supabase
        .from('v_shoes_mileage_summary')
        .select('*')
        .eq('user_id', ownerId)
        .order('status', { ascending: true })
        .order('total_km', { ascending: false })
    ),
    safeQuery('shoe_assignments', warnings, () =>
      supabase
        .from('shoe_assignments')
        .select(
          'shoe_id, observation_id, external_workout_key, local_date, workout_kind, session_category, distance_km, counted_in_baseline, surface, comfort_score, lateral_knee_pain, feel_notes'
        )
        .eq('user_id', ownerId)
        .gte('local_date', addDaysISO(reportDay, -89))
        .order('local_date', { ascending: false })
        .limit(200)
    ),
    safeQuery('weight_readings', warnings, () =>
      supabase
        .from('weight_readings')
        .select('measured_at, weight_kg, source')
        .eq('user_id', ownerId)
        .order('measured_at', { ascending: false })
        .limit(180)
    ),
    safeQuery('daily_energy', warnings, () =>
      supabase
        .from('daily_energy')
        .select('local_date, timezone, active_kcal, resting_kcal, coverage, exported_at')
        .eq('user_id', ownerId)
        .order('local_date', { ascending: false })
        .limit(90)
    ),
    safeQuery('anthropometry', warnings, () =>
      supabase
        .from('anthropometry')
        .select(
          'measured_at, weight_kg, height_cm, age_years, equation_sex, neck_cm, waist_natural_cm, abdomen_navel_cm, waist_iliac_cm, hip_cm, other_measurements, protocol_version'
        )
        .eq('user_id', ownerId)
        .order('measured_at', { ascending: false })
        .limit(12)
    ),
    safeQuery('body_composition_assessments', warnings, () =>
      supabase
        .from('body_composition_assessments')
        .select(
          'local_date, method, weight_kg, height_cm, neck_cm, waist_cm, hip_cm, bf_pct_estimate, bf_range_low, bf_range_high, lean_mass_estimate_kg, waist_to_height_ratio, confidence, standardization_ok, source_label, notes'
        )
        .eq('user_id', ownerId)
        .order('local_date', { ascending: false })
        .limit(24)
    ),
    safeQuery('nutrition_plans', warnings, () =>
      supabase
        .from('nutrition_plans')
        .select('month_start, revision, content, created_at')
        .eq('user_id', ownerId)
        .order('month_start', { ascending: false })
        .order('revision', { ascending: false })
        .limit(5)
    ),
    safeQuery('nutrition_daily', warnings, () =>
      supabase
        .from('nutrition_daily')
        .select(
          'local_date, log_level, is_estimated, confidence, calories_kcal, protein_g, carbs_g, fat_g, fiber_g, water_ml, sodium_mg, check_protein_ok, check_pre_post_carb_ok, check_hydration_ok, intra_workout_carbs_g, sweat_loss_l, source_app, notes'
        )
        .eq('user_id', ownerId)
        .gte('local_date', addDaysISO(reportDay, -89))
        .order('local_date', { ascending: false })
    ),
  ]);

  const stripUserId = (rows: AnyRecord[]) =>
    rows.map((row) => {
      const { user_id: _omit, ...rest } = row;
      return rest;
    });

  const receiptsSummary = [
    ...['health_export_kit', 'hypertro'].map((src) => {
      const matched = receipts.filter((r) => r.source === src);
      return {
        source: src,
        recent_sample_count: matched.length,
        last_received_at: matched[0]?.received_at ?? null,
      };
    }),
    {
      source: 'sisrun',
      recent_sample_count: sisrunDocs.length,
      last_received_at: sisrunDocs[0]?.received_at ?? null,
    },
  ];

  const payload = buildAnalysisContext({
    now,
    windowDays,
    observations,
    receipts: receiptsSummary,
    sisrunWeeks,
    calendarEvents,
    recoveryEntries,
    strengthBases,
    strengthRoutine,
    shoesSummary: stripUserId(shoesSummary),
    shoeAssignments,
    weightReadings,
    dailyEnergy,
    anthropometry,
    bodyAssessments,
    nutritionPlans,
    nutritionDaily,
    warnings,
  });

  const body = JSON.stringify(payload, null, 2);
  const sha256 = hash(body).toString('hex');

  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Athlos-Sha256': sha256,
      'X-Athlos-Schema': payload.schema_version,
    },
  });
}
