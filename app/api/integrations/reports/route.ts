import {after} from 'next/server';
import {boundedBody, hash, hasToken, sourceAllows, reply} from '../../../../src/integrations/server';
import {publishReport} from '../../../../src/integrations/reports';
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

  const result = await publishReport({owner, url, key, digest, report, schedulePush: after});
  if (!result.ok) return reply(result.status, {error: result.error});
  return reply(200, {receipt_id: result.receipt_id, sha256: result.sha256});
}
