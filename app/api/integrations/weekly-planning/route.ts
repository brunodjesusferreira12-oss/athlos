import {scheduleWeeklyPush} from '../../../../src/integrations/weekly-push';
import {boundedBody,hash,hasToken,integrationDatabase,previewAllows,reply} from '../../../../src/integrations/server';
import {parseWeeklyMessage} from '../../../../src/domain/weekly-planning';

export const runtime='nodejs';

export async function POST(request:Request) {
  const {ATHLOS_WEEKLY_PLAN_ENABLED:enabled,ATHLOS_WEEKLY_PLAN_TOKEN:token,ATHLOS_WEEKLY_PLAN_OWNER_ID:owner,
    ATHLOS_SUPABASE_SERVER_KEY:key,NEXT_PUBLIC_SUPABASE_URL:url}=process.env;
  if(enabled!=='true'||!token||token.length<32||!owner||!key||!url) return reply(503,{error:'integration_disabled'});
  if(!hasToken(request,token)) return reply(401,{error:'unauthorized'});
  if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json') return reply(415,{error:'invalid_content_type'});
  let bytes:Buffer|null;
  try {bytes=await boundedBody(request);} catch {return reply(400,{error:'invalid_body'});}
  if(!bytes||bytes.length>256*1024) return reply(413,{error:'payload_too_large'});
  const digest=hash(bytes).toString('hex');
  if(request.headers.get('x-athlos-sha256')!==digest) return reply(422,{error:'checksum_mismatch'});
  if(!previewAllows(digest)) return reply(403,{error:'fixture_required'});
  let message:ReturnType<typeof parseWeeklyMessage>;
  try {message=parseWeeklyMessage(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));}
  catch {return reply(422,{error:'invalid_weekly_message'});}
  const database=integrationDatabase(url,key);
  const week=await database.from('sisrun_weeks').select('starts_on,ends_on').eq('id',message.week_id).eq('user_id',owner).maybeSingle();
  if(week.error) return reply(503,{error:'persistence_unavailable'});
  if(!week.data) return reply(422,{error:'unknown_week'});
  if(message.kind==='weekly_plan'&&message.sessions.some(item=>item.date<week.data!.starts_on||item.date>week.data!.ends_on)){
    return reply(422,{error:'session_outside_week'});
  }
  if(message.kind==='distribution_receipt') {
    if(!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(message.athlos_receipt)) {
      return reply(422,{error:'invalid_athlos_receipt'});
    }
    const confirmed=await database.from('weekly_planning_messages').select('document')
      .eq('id',message.athlos_receipt).eq('user_id',owner).eq('week_id',message.week_id)
      .eq('kind','weekly_plan').maybeSingle();
    if(confirmed.error) return reply(503,{error:'persistence_unavailable'});
    const sessions=confirmed.data?.document?.sessions;
    const sessionId=message.session_id;
    if(!Array.isArray(sessions)||!sessions.some(item=>item?.id===sessionId)) {
      return reply(422,{error:'unconfirmed_athlos_session'});
    }
  }
  const {error,data}=await database.from('weekly_planning_messages').insert({
    user_id:owner,week_id:message.week_id,kind:message.kind,external_id:message.id,revision:message.revision,sha256:digest,document:message,
  }).select('id').single();
  if(!error) {
    scheduleWeeklyPush(database,owner,data.id,'weekly_planning');
    return reply(200,{receipt_id:data.id,sha256:digest,idempotent:false});
  }
  if(error.code!=='23505') return reply(503,{error:'persistence_unavailable'});
  const prior=await database.from('weekly_planning_messages').select('id,sha256').eq('user_id',owner)
    .eq('kind',message.kind).eq('external_id',message.id).eq('revision',message.revision).single();
  if(prior.error) return reply(503,{error:'persistence_unavailable'});
  if(prior.data.sha256!==digest) return reply(409,{error:'revision_conflict'});
  return reply(200,{receipt_id:prior.data.id,sha256:digest,idempotent:true});
}
