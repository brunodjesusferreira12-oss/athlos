import {requireAthlete} from '../../../src/auth/server';
import {shiftedDay,type SportsRow} from '../../../src/domain/sports-summary.mjs';
import type {ScheduleInput,Week,Update,PlanningRow,StrengthReview,AdaptationRequest} from '../../../src/domain/schedule';
import type {BaseVersion,RoutineRevision} from '../../../src/domain/strength-base';
import type {CalendarEvent} from '../planning';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const size=250;

async function collect<T>(query:(from:number,to:number)=>PromiseLike<{data:T[]|null;error:unknown}>) {
  const rows:T[]=[];
  for(let from=0;;from+=size) {
    const result=await query(from,from+size-1);
    if(result.error) throw new Error('agenda_query_failed');
    const data=result.data??[];
    rows.push(...data);
    if(data.length<size) return rows;
  }
}

export type AgendaBundle={schedule:ScheduleInput;events:CalendarEvent[]};
const visibleWorkoutFields=['name','type','distanceKm','durationSec','averagePaceSecPerKm','averageHeartRateBpm','volumeKg'];

export async function GET(request:Request) {
  const {client,user}=await requireAthlete();
  const month=new URL(request.url).searchParams.get('month')??'';
  if(!/^(19\d{2}|20\d{2}|21\d{2})-(0[1-9]|1[0-2])$/.test(month)) return Response.json({error:'invalid_month'},{status:422,headers});
  const start=month+'-01';
  const next=new Date(start+'T12:00:00Z');
  next.setUTCMonth(next.getUTCMonth()+1);
  const end=shiftedDay(next.toISOString().slice(0,10),-1);
  const from=shiftedDay(start,-6),until=shiftedDay(end,6);

  try {
    const [weeks,events,workouts]=await Promise.all([
      collect<Week>((a,b)=>client.from('sisrun_weeks').select('id,starts_on,ends_on,revision,sessions')
        .eq('user_id',user.id).lte('starts_on',end).gte('ends_on',start).order('starts_on').order('revision',{ascending:false}).order('id')
        .range(a,b).returns<Week[]>()),
      collect<CalendarEvent>((a,b)=>client.from('calendar_events').select('id,event_date,title,objective,completed,result,kind')
        .eq('user_id',user.id).gte('event_date',from).lte('event_date',until).order('event_date').order('id').range(a,b).returns<CalendarEvent[]>()),
      collect<SportsRow>((a,b)=>client.from('sports_observations').select('source,kind,external_id,local_date,timezone,started_at,ended_at,revision,observed_at,data')
        .eq('user_id',user.id).eq('kind','workout').gte('local_date',from).lte('local_date',until)
        .order('local_date').order('source').order('external_id').range(a,b).returns<SportsRow[]>()),
    ]);
    const weekIds=weeks.map(week=>week.id);
    const visibleWorkouts=workouts.map(row=>({...row,data:Object.fromEntries(visibleWorkoutFields.flatMap(key=>
      row.data[key]!==undefined?[[key,row.data[key]]]:[]))}));
    const schedule:ScheduleInput={weeks,updates:[],messages:[],workouts:visibleWorkouts,reviews:[],baseVersions:[],routine:[],adaptationRequests:[]};
    if(weeks.length) {
      const [updates,messages,baseVersions,routine,adaptationRequests]=await Promise.all([
        collect<Update>((a,b)=>client.from('weekly_session_updates').select('id,week_id,session_index,state,workout_id,workout_source')
          .eq('user_id',user.id).in('week_id',weekIds).order('id',{ascending:false}).range(a,b).returns<Update[]>()),
        collect<PlanningRow>((a,b)=>client.from('weekly_planning_messages').select('id,week_id,document')
          .eq('user_id',user.id).in('week_id',weekIds).order('id').range(a,b).returns<PlanningRow[]>()),
        collect<BaseVersion>((a,b)=>client.from('strength_base_versions').select('id,base_id,revision,source,document,effective_on')
          .eq('user_id',user.id).lte('effective_on',until).order('revision',{ascending:false}).order('id').range(a,b).returns<BaseVersion[]>()),
        collect<RoutineRevision>((a,b)=>client.from('strength_routine_revisions').select('weekday,base_id,effective_on')
          .eq('user_id',user.id).lte('effective_on',until).order('effective_on',{ascending:false}).order('id',{ascending:false}).range(a,b).returns<RoutineRevision[]>()),
        collect<AdaptationRequest>((a,b)=>client.from('strength_adaptation_requests').select('id,week_id,session_index,session_date,base_version_id,reason')
          .eq('user_id',user.id).in('week_id',weekIds).order('request_number',{ascending:false}).order('id').range(a,b).returns<AdaptationRequest[]>()),
      ]);
      const plans=messages.filter(row=>row.document.kind==='weekly_plan').map(row=>row.id);
      const reviews=plans.length?await collect<StrengthReview>((a,b)=>client.from('weekly_strength_reviews').select('plan_id,session_id,decision')
        .eq('user_id',user.id).in('plan_id',plans).order('id',{ascending:false}).range(a,b).returns<StrengthReview[]>()):[];
      Object.assign(schedule,{updates,messages,baseVersions,routine,adaptationRequests,reviews});
    }
    return Response.json({schedule,events} satisfies AgendaBundle,{headers});
  } catch {
    return Response.json({error:'agenda_unavailable'},{status:503,headers});
  }
}
