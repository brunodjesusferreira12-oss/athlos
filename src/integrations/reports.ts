import type { ChatGPTReport } from '../domain/report-import.mjs';
import { deliverPush } from './push';
import { integrationDatabase } from './server';

export type PublishReportResult =
  | { ok: true; status: 200; receipt_id: string; sha256: string }
  | { ok: false; status: 409; error: 'source_conflict' }
  | { ok: false; status: 503; error: 'persistence_unavailable' };

export async function publishReport(params: {
  owner: string;
  url: string;
  key: string;
  digest: string;
  report: ChatGPTReport;
  schedulePush?: (task: () => Promise<void>) => void;
}): Promise<PublishReportResult> {
  const { owner, url, key, digest, report, schedulePush } = params;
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
  if (process.env.ATHLOS_REPORT_PUSH_ENABLED === 'true' && schedulePush) {
    schedulePush(async () => {
      try {
        const devices = await database
          .from('push_subscriptions')
          .select('endpoint,p256dh,auth')
          .eq('user_id', owner)
          .limit(20);
        if (devices.error || !devices.data.length) return;
        const claim = await database.rpc('claim_report_push', { athlete: owner, receipt });
        if (claim.error || !claim.data) return;
        await Promise.allSettled(
          devices.data.map(async (device) => {
            if ((await deliverPush(device)) === 'expired') {
              await database
                .from('push_subscriptions')
                .delete()
                .eq('user_id', owner)
                .eq('endpoint', device.endpoint)
                .eq('p256dh', device.p256dh)
                .eq('auth', device.auth);
            }
          })
        );
      } catch {
        // Push failure does not invalidate a report already persisted.
      }
    });
  }

  return { ok: true, status: 200, receipt_id: receipt, sha256: digest };
}
