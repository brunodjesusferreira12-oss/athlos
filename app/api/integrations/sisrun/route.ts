import {scheduleWeeklyPush} from '../../../../src/integrations/weekly-push';
import {boundedBody,hash,hasToken,integrationDatabase,previewAllows,reply} from '../../../../src/integrations/server';
import {extractSisrunText} from '../../../../src/integrations/sisrun-pdf';
import {parseSisrun,semanticSisrun,type SisrunWeek} from '../../../../src/domain/sisrun.mjs';

export const runtime='nodejs';

export async function POST(request:Request) {
  const {ATHLOS_SISRUN_ENABLED:enabled,ATHLOS_SISRUN_TOKEN:token,ATHLOS_SISRUN_OWNER_ID:owner,
    ATHLOS_SISRUN_ATHLETE_NAME:athlete,ATHLOS_SUPABASE_SERVER_KEY:key,NEXT_PUBLIC_SUPABASE_URL:url}=process.env;
  if(enabled!=='true'||!token||token.length<32||!owner||!athlete||!key||!url) return reply(503,{error:'integration_disabled'});
  if(!hasToken(request,token)) return reply(401,{error:'unauthorized'});
  if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/pdf') return reply(415,{error:'invalid_content_type'});
  const drive=request.headers.get('x-athlos-drive-file')??'';
  const message=request.headers.get('x-athlos-gmail-message')??'';
  const received=request.headers.get('x-athlos-received-at')??'';
  if(!/^[\w-]{10,120}$/.test(drive)||!/^[\w-]{5,120}$/.test(message)||!/^\d{4}-\d{2}-\d{2}T/.test(received)||!Number.isFinite(Date.parse(received))) {
    return reply(422,{error:'invalid_metadata'});
  }
  let bytes:Buffer|null;
  try { bytes=await boundedBody(request); } catch { return reply(400,{error:'invalid_body'}); }
  if(!bytes) return reply(413,{error:'payload_too_large'});
  const digest=hash(bytes).toString('hex');
  if(request.headers.get('x-athlos-sha256')!==digest) return reply(422,{error:'checksum_mismatch'});
  if(!previewAllows(digest)) return reply(403,{error:'fixture_required'});
  let parsed:SisrunWeek;
  try {
    parsed=parseSisrun(await extractSisrunText(bytes),athlete);
  } catch {
    parsed={starts_on:null,ends_on:null,sessions:[],reasons:['pdf_unreadable']};
  }
  // A mismatched or unidentified athlete must not expose document data through the athlete UI.
  if(parsed.reasons.includes('athlete_mismatch')) parsed={...parsed,starts_on:null,ends_on:null,sessions:[]};
  const data=integrationDatabase(url,key);
  const result=await data.rpc('apply_sisrun_document',{
    athlete:owner,digest,drive_file:drive,gmail_message:message,email_received:new Date(received).toISOString(),
    parsed,semantic_digest:hash(JSON.stringify(semanticSisrun(parsed))).toString('hex'),exceptions:parsed.reasons,
  });
  if(result.error||!result.data?.receipt_id) return reply(503,{error:'persistence_unavailable'});
  if(result.data.status!=='duplicate_prescription') scheduleWeeklyPush(data,owner,result.data.receipt_id,'sisrun');
  return reply(200,result.data);
}
