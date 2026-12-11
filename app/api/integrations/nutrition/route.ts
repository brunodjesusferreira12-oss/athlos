import {boundedBody, hash, hasToken, integrationDatabase, previewAllows, reply} from '../../../../src/integrations/server';
import {parseNutritionProposal} from '../../../../src/domain/nutrition-import.mjs';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const {ATHLOS_NUTRITION_TOKEN:token, ATHLOS_NUTRITION_OWNER_ID:owner,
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
  if (!previewAllows(digest)) return reply(403,{error:"preview_fixture_required"});
  let report: ReturnType<typeof parseNutritionProposal>;
  try { report = parseNutritionProposal(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))); }
  catch { return reply(422,{error:'invalid_proposal'}); }

  const database = integrationDatabase(url,key);
  const {data,error} = await database.rpc('apply_nutrition_proposal',{athlete:owner,digest,document:report});
  if (error?.code === '23505') return reply(409,{error:'source_conflict'});
  if (error || typeof data !== 'string') return reply(503,{error:'persistence_unavailable'});
  return reply(200,{receipt_id:data,sha256:digest});
}
