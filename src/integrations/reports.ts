import type { ChatGPTReport } from '../domain/report-import.mjs';
import { deliverPushDetailed } from './push';
import { integrationDatabase } from './server';

export interface ReportPushSummary {
  enabled: boolean;
  devices: number;
  claimed: boolean;
  sent: number;
  expired: number;
  unavailable: number;
  failures: Array<{ host: string | null; status_code: number | null; reason: string | null }>;
}

export type PublishReportResult =
  | {
      ok: true;
      status: 200;
      receipt_id: string;
      sha256: string;
      push_summary?: ReportPushSummary;
    }
  | { ok: false; status: 409; error: 'source_conflict' }
  | { ok: false; status: 503; error: 'persistence_unavailable' };

export async function publishReport(params: {
  owner: string;
  url: string;
  key: string;
  digest: string;
  report: ChatGPTReport;
  schedulePush?: (task: () => Promise<void>) => void;
  awaitPush?: boolean;
}): Promise<PublishReportResult> {
  const { owner, url, key, digest, report, schedulePush, awaitPush } = params;
  const database = integrationDatabase(url, key);
  const { data, error } = await database.rpc('apply_chatgpt_report', {
    athlete: owner,
    digest,
    document: report,
  });

  if (error?.code === '23505') {
    return { ok: false, status: 409, error: 'source_conflict' };
  }
  if (error || typeof data !== 'string') {
    return { ok: false, status: 503, error: 'persistence_unavailable' };
  }

  const receipt = data;
  const enabled = process.env.ATHLOS_REPORT_PUSH_ENABLED === 'true';

  const runPush = async (): Promise<ReportPushSummary> => {
    const summary: ReportPushSummary = {
      enabled,
      devices: 0,
      claimed: false,
      sent: 0,
      expired: 0,
      unavailable: 0,
      failures: [],
    };
    try {
      const devices = await database
        .from('push_subscriptions')
        .select('endpoint,p256dh,auth')
        .eq('user_id', owner)
        .limit(20);
      if (devices.error) {
        summary.failures.push({ host: null, status_code: null, reason: 'subscriptions_query_error' });
        console.error(JSON.stringify({ stage: 'report_push', receipt_id: receipt, ...summary }));
        return summary;
      }
      summary.devices = devices.data.length;
      if (!devices.data.length) {
        console.log(JSON.stringify({ stage: 'report_push', receipt_id: receipt, ...summary }));
        return summary;
      }
      const claim = await database.rpc('claim_report_push', { athlete: owner, receipt });
      if (claim.error) {
        summary.failures.push({ host: null, status_code: null, reason: 'claim_rpc_error' });
        console.error(JSON.stringify({ stage: 'report_push', receipt_id: receipt, ...summary }));
        return summary;
      }
      summary.claimed = Boolean(claim.data);
      if (!summary.claimed) {
        console.log(JSON.stringify({ stage: 'report_push', receipt_id: receipt, ...summary }));
        return summary;
      }
      await Promise.allSettled(
        devices.data.map(async (device) => {
          const outcome = await deliverPushDetailed(device);
          if (outcome.status === 'sent') {
            summary.sent += 1;
            return;
          }
          if (outcome.status === 'expired') {
            summary.expired += 1;
            summary.failures.push({
              host: outcome.host,
              status_code: outcome.statusCode,
              reason: outcome.reason,
            });
            await database
              .from('push_subscriptions')
              .delete()
              .eq('user_id', owner)
              .eq('endpoint', device.endpoint)
              .eq('p256dh', device.p256dh)
              .eq('auth', device.auth);
            return;
          }
          summary.unavailable += 1;
          summary.failures.push({
            host: outcome.host,
            status_code: outcome.statusCode,
            reason: outcome.reason,
          });
        })
      );
      const logLine = JSON.stringify({ stage: 'report_push', receipt_id: receipt, ...summary });
      if (summary.claimed && summary.sent === 0) {
        console.error(logLine);
      } else {
        console.log(logLine);
      }
      return summary;
    } catch {
      summary.failures.push({ host: null, status_code: null, reason: 'push_runtime_exception' });
      console.error(JSON.stringify({ stage: 'report_push', receipt_id: receipt, ...summary }));
      return summary;
    }
  };

  if (enabled) {
    if (awaitPush) {
      const pushSummary = await runPush();
      return {
        ok: true,
        status: 200,
        receipt_id: receipt,
        sha256: digest,
        push_summary: pushSummary,
      };
    }
    if (schedulePush) {
      schedulePush(async () => {
        await runPush();
      });
    }
  }

  return { ok: true, status: 200, receipt_id: receipt, sha256: digest };
}
