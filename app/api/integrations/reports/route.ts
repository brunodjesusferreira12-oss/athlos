import {after} from 'next/server';
import {deliverPush} from '../../../../src/integrations/push';
import {boundedBody, hash, hasToken, integrationDatabase, sourceAllows, reply} from '../../../../src/integrations/server';
import {parseChatGPTReport} from '../../../../src/domain/report-import.mjs';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const {ATHLOS_REPORTS_TOKEN:token, ATHLOS_REPORTS_OWNER_ID:owner,
    ATHLOS_SUPABASE_SERVER_KEY:key, NEXT_PUBLIC_SUPABASE_URL:url} = process.env;
  if (!url || !token || token.length < 32 || !owner || !key) return reply(503,{error:'integration_disabled'});
  if (!hasToken(request,token)) return reply(401,{error:'unauthorized'});
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return reply(415,{error:'invalid_content_type'});
  }
  let bytes: Buffer | null;
  try { bytes = await boundedBody(request); } catch { return reply(400,{error:'invalid_body'}); }
  if (!bytes) return reply(413,{error:'payload_too_large'});

  const digest = hash(bytes).toString('hex');
  if (request.headers.get('x-athlos-sha256') !== digest) return reply(422,{error:'checksum_mismatch'});
  if (!sourceAllows(digest,'REPORTS')) return reply(403,{error:"preview_fixture_required"});
  let report: ReturnType<typeof parseChatGPTReport>;
  try { report = parseChatGPTReport(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))); }
  catch { return reply(422,{error:'invalid_report'}); }

  const database = integrationDatabase(url,key);
  const {data,error} = await database.rpc('apply_chatgpt_report',{athlete:owner,digest,document:report});
  if (error?.code === '23505') return reply(409,{error:'source_conflict'});
  if (error || typeof data !== 'string') return reply(503,{error:'persistence_unavailable'});
  const receipt = data;
  if (process.env.ATHLOS_REPORT_PUSH_ENABLED==='true') after(async()=>{
    try {
      const devices = await database.from('push_subscriptions').select('endpoint,p256dh,auth').eq('user_id',owner).limit(20);
      if (devices.error || !devices.data.length) return;
      const claim = await database.rpc('claim_report_push',{athlete:owner,receipt});
      if (claim.error || !claim.data) return;
      await Promise.allSettled(devices.data.map(async device=>{
        if (await deliverPush(device)==='expired') {
          await database.from('push_subscriptions').delete().eq('user_id',owner).eq('endpoint',device.endpoint)
            .eq('p256dh',device.p256dh).eq('auth',device.auth);
        }
      }));
    } catch {
      // Push failure does not invalidate a report already persisted.
    }
  });
  return reply(200,{receipt_id:receipt,sha256:digest});
}
