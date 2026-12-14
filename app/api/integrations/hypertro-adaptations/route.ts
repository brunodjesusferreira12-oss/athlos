import {planningIntake} from '../../../../src/integrations/planning-mode';
import {hasToken,integrationDatabase,reply} from '../../../../src/integrations/server';
import {hypertroHandoff} from '../../../../src/domain/hypertro-handoff';
import {parseWeeklyMessage} from '../../../../src/domain/weekly-planning';

export const runtime='nodejs';

export async function GET(request:Request) {
  const intake=planningIntake('WEEKLY_PLAN');
  if(!intake||intake.mode!=='weekly_production') return reply(503,{error:'integration_disabled'});
  if(!hasToken(request,intake.token)) return reply(401,{error:'unauthorized'});
  const {owner,key,url}=intake;
  const db=integrationDatabase(url,key);
  const profile=await db.from('profiles').select('timezone').eq('user_id',owner).maybeSingle();
  if(profile.error) return reply(503,{error:'persistence_unavailable'});
  let today:string;
  try { today=new Intl.DateTimeFormat('sv-SE',{timeZone:profile.data?.timezone??'America/Fortaleza'}).format(new Date()); }
  catch { return reply(503,{error:'timezone_unavailable'}); }
  const weeks=await db.from('sisrun_weeks').select('id,starts_on').eq('user_id',owner)
    .lte('starts_on',today).gte('ends_on',today);
  if(weeks.error) return reply(503,{error:'persistence_unavailable'});
  if(!weeks.data.length) return reply(200,{items:[]});
  const plans=await db.from('weekly_planning_messages').select('id,week_id,document').eq('user_id',owner)
    .eq('kind','weekly_plan').in('week_id',weeks.data.map(week=>week.id)).order('received_at',{ascending:false}).limit(60);
  if(plans.error) return reply(503,{error:'persistence_unavailable'});
  const items=[];
  for(const row of plans.data){
    let plan;
    try {plan=parseWeeklyMessage(row.document);}
    catch {continue;}
    if(plan.kind!=='weekly_plan') continue;
    const session=plan.sessions[0];
    if(!session?.adaptation_request_id||session.date<today) continue;
    const approval=await db.rpc('weekly_strength_session_is_approved',{p_plan_id:row.id,p_session_id:session.id});
    if(approval.error) return reply(503,{error:'approval_unavailable'});
    if(approval.data!==true) continue;
    const week=weeks.data.find(item=>item.id===row.week_id);
    if(!week) continue;
    const result=hypertroHandoff(session,JSON.stringify([owner,week.starts_on]),plan.id,plan.revision);
    if(result.document) items.push({athlos_receipt:row.id,week_id:row.week_id,session_id:session.id,prescription:result.document});
  }
  return reply(200,{items});
}
