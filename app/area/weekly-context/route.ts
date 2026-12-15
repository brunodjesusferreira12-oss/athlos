import {weeklyMonitoring} from '../../../src/domain/weekly-monitoring';
import type {SisrunSession} from '../../../src/domain/sisrun.mjs';
import {requireAthlete} from '../../../src/auth/server';
import {strengthReviewContext} from '../../../src/domain/strength-review-context';
import type {SportsRow} from '../../../src/domain/sports-summary.mjs';
import {routineForWeek,type BaseVersion,type RoutineRevision} from '../../../src/domain/strength-base';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};

export async function GET(request:Request){
  const {client,user}=await requireAthlete();
  const profile=await client.from('profiles').select('timezone').eq('user_id',user.id).maybeSingle();
  const timezone=profile.data?.timezone??'America/Fortaleza';
  let today:string;
  try {today=new Intl.DateTimeFormat('sv-SE',{timeZone:timezone}).format(new Date());}
  catch {return Response.json({error:'timezone_unavailable'},{status:503,headers});}
  const selected=new URL(request.url).searchParams.get('week');
  if(selected&&!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(selected))
    return Response.json({error:'invalid_week'},{status:422,headers});
  const ownedWeeks=client.from('sisrun_weeks').select('id,starts_on,ends_on,revision,sessions').eq('user_id',user.id);
  const [week,history,recovery,goals]=await Promise.all([
    (selected?ownedWeeks.eq('id',selected):ownedWeeks.lte('starts_on',today).gte('ends_on',today))
      .order('revision',{ascending:false}).limit(1).maybeSingle(),
    client.from('sports_observations').select('source,kind,external_id,local_date,timezone,started_at,ended_at,observed_at,revision,data')
      .eq('user_id',user.id).lte('local_date',today).in('kind',['workout','sleep','hrv','resting_hr'])
      .order('local_date',{ascending:false}).order('observed_at',{ascending:false}).limit(100).returns<SportsRow[]>(),
    client.from('recovery_entries').select('local_date,fatigue,exertion,discomfort').eq('user_id',user.id)
      .order('local_date',{ascending:false}).limit(14),
    client.from('calendar_events').select('event_date,kind,title,objective').eq('user_id',user.id)
      .eq('completed',false).gte('event_date',today).in('kind',['goal','competition']).order('event_date').limit(20),
  ]);
  if(profile.error||week.error||history.error||recovery.error||goals.error) return Response.json({error:'export_unavailable'},{status:503,headers});
  if(!week.data) return Response.json({error:'no_current_week'},{status:404,headers});
  const {id,starts_on,ends_on,revision,sessions}=week.data;
  const [tracking,imports,bases,routine,requests,proposals]=await Promise.all([
    client.from('weekly_session_updates').select('session_index,state,workout_source,workout_id')
      .eq('user_id',user.id).eq('week_id',id).order('id',{ascending:false}).limit(250),
    client.from('sisrun_documents').select('status,reasons')
      .eq('user_id',user.id).gte('received_at',starts_on+'T00:00:00Z').order('received_at',{ascending:false}).limit(20),
    client.from('strength_base_versions').select('id,base_id,revision,source,document,effective_on')
      .eq('user_id',user.id).order('revision',{ascending:false}).limit(500).returns<BaseVersion[]>(),
    client.from('strength_routine_revisions').select('weekday,base_id,effective_on')
      .eq('user_id',user.id).order('effective_on',{ascending:false}).order('id',{ascending:false}).limit(250).returns<RoutineRevision[]>(),
    client.from('strength_adaptation_requests').select('id,session_index,session_date,base_version_id,reason')
      .eq('user_id',user.id).eq('week_id',id).gte('session_date',today).order('request_number',{ascending:false}).limit(60),
    client.from('weekly_planning_messages').select('external_id').eq('user_id',user.id).eq('week_id',id)
      .eq('kind','weekly_plan').order('received_at',{ascending:false}).limit(60),
  ]);
  if(tracking.error||imports.error) return Response.json({error:'export_unavailable'},{status:503,headers});
  const records=history.data.map(({source,kind,local_date,data})=>{
    const allowed=kind==='workout'
      ? ['name','type','durationSec','distanceKm','averageHeartRateBpm','averagePaceSecPerKm','volumeKg']
      : ['value','asleepSec'];
    const values=Object.fromEntries(allowed.filter(key=>data[key]!=null).map(key=>[key,data[key]]));
    const exercises=kind==='workout'&&source==='hypertro'&&Array.isArray(data.exercises)
      ? data.exercises.slice(0,50).map(({name,sets}:{name?:string;sets?:unknown[]})=>({name,sets:Array.isArray(sets)?sets.slice(0,50).map(item=>{const set=item as {weight_kg?:number;reps?:number};return {weight_kg:set?.weight_kg,reps:set?.reps};}):[]})):undefined;
    return {source,kind,local_date,...values,...(exercises?{exercises}:{})};
  });
  return Response.json({schema_version:1,kind:'weekly_context',as_of:today,
    week:{week_id:id,starts_on,ends_on,revision,sessions},training_and_recovery:records,
    daily_monitoring:weeklyMonitoring(today,sessions as SisrunSession[],tracking.data,imports.data,history.data),
    strength_review:strengthReviewContext(today,history.data,recovery.data),
    habitual_strength:routineForWeek(sessions as SisrunSession[],routine.data??[],bases.data??[],today),
    adaptation_requests:(proposals.error?[]:requests.data??[]).filter((request,index,rows)=>
      rows.findIndex(row=>row.session_index===request.session_index)===index&&
      !proposals.data?.some(row=>row.external_id===request.id)).map(request=>({...request,
      base:bases.data?.find(base=>base.id===request.base_version_id)??null})),
    habitual_strength_available:!bases.error&&!routine.error&&!requests.error&&!proposals.error,
    recovery_diary:recovery.data,goals_and_competitions:goals.data,
    missing_context:['availability','medium_term_plan'],coverage:{observation_limit:100,observation_count:records.length,
      observations_at_limit:records.length===100},
  },{headers:{...headers,'Content-Disposition':'attachment; filename="athlos-contexto-semanal.json"'}});
}
