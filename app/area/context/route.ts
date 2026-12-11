import {requireAthlete} from '../../../src/auth/server';

export const dynamic = 'force-dynamic';
const headers = {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};

export async function GET() {
  const {client,user} = await requireAthlete();
  const today = new Date().toISOString().slice(0,10);
  const [assessments,events,diary,plans,approvals] = await Promise.all([
    client.from('anthropometry').select('measured_at,height_cm,weight_kg,waist_natural_cm,hip_cm,protocol_version')
      .eq('user_id',user.id).order('measured_at',{ascending:false}).limit(12),
    client.from('calendar_events').select('event_date,kind,title,objective,completed')
      .eq('user_id',user.id).gte('event_date',today).in('kind',['goal','competition']).order('event_date').limit(30),
    client.from('recovery_entries').select('local_date,fatigue,exertion')
      .eq('user_id',user.id).order('local_date',{ascending:false}).limit(30),
    client.from('nutrition_plans').select('id,month_start,revision,content')
      .eq('user_id',user.id).order('month_start',{ascending:false}).order('revision',{ascending:false}).limit(30),
    client.from('nutrition_approvals').select('plan_id,approved_at').eq('user_id',user.id),
  ]);
  if (assessments.error || events.error || diary.error || plans.error || approvals.error) {
    return Response.json({error:'export_unavailable'},{status:503,headers});
  }
  const approved = new Map(approvals.data.map(row=>[row.plan_id,row.approved_at]));
  const selected = new Set<string>();
  const nutrition = plans.data.map(({id,month_start,revision,content})=>{
    const approval = approved.get(id) ?? null;
    const latestApprovedForMonth = Boolean(approval) && !selected.has(month_start);
    if (approval) selected.add(month_start);
    const {guidelines,strategy,hydration,goals,starts_on,ends_on} = content ?? {};
    return {month_start,revision,approved_at:approval,latest_approved_for_month:latestApprovedForMonth,
      ...(approval?{guidelines,strategy,hydration,goals,starts_on,ends_on}:{})};
  });
  return Response.json({schema_version:1,exported_on:today,assessments:assessments.data,goals_and_competitions:events.data,
    recovery_diary:diary.data,nutrition},{headers:{...headers,'Content-Disposition':'attachment; filename="athlos-contexto.json"'}});
}
