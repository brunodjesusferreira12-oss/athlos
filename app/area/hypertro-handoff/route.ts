import {requireAthlete} from '../../../src/auth/server';
import {hypertroHandoff} from '../../../src/domain/hypertro-handoff';
import {parseWeeklyMessage} from '../../../src/domain/weekly-planning';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export async function GET(request:Request) {
  const {client,user}=await requireAthlete();
  const params=new URL(request.url).searchParams;
  const plan=params.get('plan')??'',session=params.get('session')??'';
  if(!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(plan)||!/^[\w-]{1,80}$/.test(session)) return Response.json({error:'invalid_request'},{status:422,headers});
  const {data,error}=await client.from('weekly_planning_messages').select('document')
    .eq('user_id',user.id).eq('id',plan).eq('kind','weekly_plan').maybeSingle();
  if(error) return Response.json({error:'export_unavailable'},{status:503,headers});
  if(!data) return Response.json({error:'missing_plan'},{status:404,headers});
  let message:ReturnType<typeof parseWeeklyMessage>;
  try {message=parseWeeklyMessage(data.document);}
  catch {return Response.json({error:'invalid_plan'},{status:422,headers});}
  if(message.kind!=='weekly_plan') return Response.json({error:'invalid_plan'},{status:422,headers});
  const selected=message.sessions.find(item=>item.id===session);
  if(!selected) return Response.json({error:'missing_session'},{status:404,headers});
  const week=await client.from('sisrun_weeks').select('starts_on').eq('user_id',user.id).eq('id',message.week_id).maybeSingle();
  if(week.error||!week.data) return Response.json({error:'export_unavailable'},{status:503,headers});
  const result=hypertroHandoff(selected,JSON.stringify([user.id,week.data.starts_on]),message.id,message.revision);
  if(!result.document) return Response.json({error:result.issue},{status:422,headers});
  const approval=await client.rpc('weekly_strength_session_is_approved',{p_plan_id:plan,p_session_id:session});
  if(approval.error) return Response.json({error:'approval_unavailable'},{status:503,headers});
  if(approval.data!==true) return Response.json({error:'session_approval_required'},{status:409,headers});
  const filename='prescription-'+result.document.prescription_id+'-r'+result.document.revision+'.json';
  return Response.json(result.document,{headers:{...headers,'Content-Disposition':'attachment; filename="'+filename+'"'}});
}
