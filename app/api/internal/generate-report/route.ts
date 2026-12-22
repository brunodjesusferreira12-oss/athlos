import { NextRequest } from 'next/server';
import { toLocalDateISO } from '../../../../src/domain/analysis-context';
import {
  generateAthlosReportWithGemini,
  getConfiguredModels,
  resolveTargetPeriods,
  type ReportKind,
  type ReportPeriod,
} from '../../../../src/domain/gemini-report-generator';
import { publishReport } from '../../../../src/integrations/reports';
import { hash, hasToken, integrationDatabase, reply } from '../../../../src/integrations/server';
import { loadAnalysisContext } from '../../../../src/server/load-analysis-context';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

function hasValidSecret(req: NextRequest, secret: string | undefined): boolean {
  if (!secret || secret.length < 32 || secret !== secret.trim()) return false;
  return hasToken(req, secret);
}

function isAuthorized(req: NextRequest): boolean {
  return (
    hasValidSecret(req, process.env.CRON_SECRET) ||
    hasValidSecret(req, process.env.ATHLOS_GENERATE_REPORT_TOKEN)
  );
}

function parseKind(raw: string | null): 'auto' | ReportKind | null {
  if (!raw || raw === 'auto') return 'auto';
  if (raw === 'daily' || raw === 'weekly' || raw === 'monthly') return raw;
  return null;
}

async function getLatestRevision(
  supabase: ReturnType<typeof integrationDatabase>,
  ownerId: string,
  period: ReportPeriod
): Promise<number> {
  const [byExternal, byPeriod] = await Promise.all([
    supabase
      .from('reports')
      .select('revision')
      .eq('user_id', ownerId)
      .eq('external_id', period.report_id)
      .order('revision', { ascending: false })
      .limit(1),
    supabase
      .from('reports')
      .select('revision')
      .eq('user_id', ownerId)
      .eq('kind', period.kind)
      .eq('period_start', period.period_start)
      .eq('period_end', period.period_end)
      .order('revision', { ascending: false })
      .limit(1),
  ]);

  if (byExternal.error) {
    throw new Error(`reports_lookup_failed:external_id:${byExternal.error.message.slice(0, 80)}`);
  }
  if (byPeriod.error) {
    throw new Error(`reports_lookup_failed:period:${byPeriod.error.message.slice(0, 80)}`);
  }

  const revByExternal = Number((byExternal.data?.[0] as { revision?: unknown } | undefined)?.revision ?? 0);
  const revByPeriod = Number((byPeriod.data?.[0] as { revision?: unknown } | undefined)?.revision ?? 0);
  const maxRev = Math.max(
    Number.isFinite(revByExternal) ? revByExternal : 0,
    Number.isFinite(revByPeriod) ? revByPeriod : 0
  );
  return maxRev;
}

async function handle(req: NextRequest) {
  if (process.env.ATHLOS_GENERATE_REPORT_ENABLED !== 'true') {
    return reply(503, { error: 'generate_report_disabled' });
  }

  if (!isAuthorized(req)) {
    return reply(401, { error: 'unauthorized' });
  }

  const apiKey = process.env.GEMINI_API_KEY ?? '';
  const ownerId =
    process.env.ATHLOS_ANALYSIS_CONTEXT_OWNER_ID || process.env.ATHLOS_REPORTS_OWNER_ID || '';
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const serverKey = process.env.ATHLOS_SUPABASE_SERVER_KEY ?? '';
  if (!apiKey || !ownerId || !supabaseUrl || !serverKey) {
    return reply(500, { error: 'server_misconfigured' });
  }

  const sp = req.nextUrl.searchParams;
  const kind = parseKind(sp.get('kind'));
  if (!kind) {
    return reply(400, { error: 'invalid_kind' });
  }

  const dryRun = sp.get('dryRun') === 'true';
  const force = sp.get('force') === 'true';
  const now = new Date();
  const reportDay = toLocalDateISO(now);

  const periods = resolveTargetPeriods(reportDay, kind, {
    weeklyEnabled: process.env.ATHLOS_GEMINI_WEEKLY_ENABLED === 'true',
    monthlyEnabled: process.env.ATHLOS_GEMINI_MONTHLY_ENABLED === 'true',
  });

  const supabase = integrationDatabase(supabaseUrl, serverKey);
  const models = getConfiguredModels();
  const globalDeadlineMs = Date.now() + 260_000;
  const results: Array<Record<string, unknown>> = [];

  for (let i = 0; i < periods.length; i += 1) {
    const period = periods[i];
    const remainingPeriods = periods.length - i;
    const perPeriodBudget = Math.floor((globalDeadlineMs - Date.now()) / remainingPeriods);
    const periodDeadlineMs = Date.now() + Math.max(30_000, perPeriodBudget);

    try {
      const latestRev = await getLatestRevision(supabase, ownerId, period);
      if (!force && !dryRun && latestRev > 0) {
        results.push({
          report_id: period.report_id,
          kind: period.kind,
          status: 'skipped_already_exists',
          existing_revision: latestRev,
        });
        continue;
      }

      const nextRevision = dryRun ? Math.max(1, latestRev + 1) : latestRev + 1;
      const { payload: context, warnings } = await loadAnalysisContext({
        ownerId,
        windowDays: period.window_days,
        now,
      });

      const generated = await generateAthlosReportWithGemini({
        apiKey,
        models,
        period,
        revision: nextRevision,
        context,
        deadlineMs: periodDeadlineMs,
        now,
      });

      if (dryRun) {
        results.push({
          report_id: period.report_id,
          kind: period.kind,
          status: 'dry_run_ok',
          model: generated.meta.model,
          elapsed_ms: generated.meta.total_elapsed_ms,
          usage_metadata: generated.meta.usage_metadata,
          loader_warnings: warnings,
          report_preview: generated.report,
        });
        continue;
      }

      const digest = hash(JSON.stringify(generated.report)).toString('hex');
      const published = await publishReport({
        owner: ownerId,
        url: supabaseUrl,
        key: serverKey,
        digest,
        report: generated.report,
        awaitPush: true,
      });

      results.push({
        report_id: period.report_id,
        kind: period.kind,
        revision: nextRevision,
        status: published.ok ? 'published' : 'publish_failed',
        model: generated.meta.model,
        receiver_http: published.status,
        sha256: digest,
        elapsed_ms: generated.meta.total_elapsed_ms,
        attempts: generated.meta.attempts,
        push_summary: published.ok ? (published.push_summary ?? null) : null,
        receiver_response: published.ok
          ? { receipt_id: published.receipt_id, sha256: published.sha256 }
          : { error: published.error },
      });
    } catch (err) {
      results.push({
        report_id: period.report_id,
        kind: period.kind,
        status: 'failed',
        error: err instanceof Error ? err.message : 'unknown_error',
      });
    }
  }

  const anyFailed = results.some((r) => r.status === 'failed' || r.status === 'publish_failed');
  if (anyFailed) {
    const failures = results
      .filter((r) => r.status === 'failed' || r.status === 'publish_failed')
      .map((r) => {
        const rawAttempts = Array.isArray(r.attempts) ? r.attempts : [];
        const attempts = rawAttempts
          .filter((a): a is Record<string, unknown> => Boolean(a) && typeof a === 'object')
          .map((a) => ({
            model: a.model ?? null,
            attempt: a.attempt ?? null,
            status: a.status ?? null,
            elapsed_ms: a.elapsed_ms ?? null,
          }));
        const receiverError =
          r.receiver_response &&
          typeof r.receiver_response === 'object' &&
          typeof (r.receiver_response as { error?: unknown }).error === 'string'
            ? (r.receiver_response as { error: string }).error
            : null;
        return {
          report_id: r.report_id ?? null,
          kind: r.kind ?? null,
          status: r.status ?? null,
          receiver_http: typeof r.receiver_http === 'number' ? r.receiver_http : null,
          attempts,
          error_summary:
            typeof r.error === 'string' ? r.error.slice(0, 180) : receiverError,
        };
      });
    console.error(
      JSON.stringify({
        stage: 'generate_report',
        report_day: reportDay,
        dry_run: dryRun,
        failures,
      })
    );
  }
  return reply(anyFailed ? 500 : 200, {
    ok: !anyFailed,
    report_day: reportDay,
    dry_run: dryRun,
    models_configured: models,
    results,
  });
}

export async function GET(req: NextRequest) {
  return handle(req);
}

export async function POST(req: NextRequest) {
  return handle(req);
}
