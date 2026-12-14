import {requireAthlete} from '../../../src/auth/server';
import {historyStart,resolvePeriod} from '../../../src/domain/presentation-period.mjs';
import {shiftedDay,type SportsRow} from '../../../src/domain/sports-summary.mjs';
import type {HistoryData} from '../history-period';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const pageSize=150;
const columns='source,kind,external_id,local_date,timezone,started_at,ended_at,observed_at,revision,data';
const detail={
  performance:['type','name','durationSec','distanceKm','averageHeartRateBpm','averagePaceSecPerKm','averageSpeedKmh','elevationAscendedM','volumeKg','exercises'],
  recovery:['type','asleepSec','value','durationSec','distanceKm','steps','stages'],
  evolution:['type','distanceKm','volumeKg','asleepSec','value'],
};

export async function GET(request:Request) {
  const {client,user}=await requireAthlete();
  const params=new URL(request.url).searchParams;
  const scope=params.get('scope');
  const start=params.get('start')??'',end=params.get('end')??'';
  const page=Number(params.get('page')??'0');
  const iso=/^\d{4}-\d{2}-\d{2}$/;
  if((scope!=='performance'&&scope!=='recovery'&&scope!=='evolution')||
    !iso.test(start)||!iso.test(end)||new Date(start).toJSON()?.slice(0,10)!==start||new Date(end).toJSON()?.slice(0,10)!==end||
    start<historyStart||start>end||end>shiftedDay(new Date().toISOString().slice(0,10),1)||
    !Number.isSafeInteger(page)||page<0||page>1000) {
    return Response.json({error:'invalid_history_query'},{status:422,headers});
  }
  const offset=page*pageSize;
  const selectedKinds=scope==='performance'?['workout']:scope==='recovery'
    ?['workout','sleep','hrv','resting_hr','movement']:['workout','sleep','hrv','resting_hr'];
  const withSamples=scope==='recovery'&&params.get('samples')==='1'&&resolvePeriod(end,'custom',start,end).days<=56;
  const observations=(kinds:string[])=>client.from('sports_observations').select(columns).eq('user_id',user.id)
    .in('kind',kinds).gte('local_date',start).lte('local_date',end)
    .order('local_date',{ascending:false}).order('source').order('kind').order('external_id')
    .range(offset,offset+pageSize);
  const [rows,samples,entries,weights,energy,evaluations]=await Promise.all([
    observations(selectedKinds).returns<SportsRow[]>(),
    withSamples?observations(['hrv_sample']).returns<SportsRow[]>():null,
    scope==='recovery'?client.from('recovery_entries').select('local_date,fatigue,exertion,discomfort')
      .eq('user_id',user.id).gte('local_date',start).lte('local_date',end)
      .order('local_date',{ascending:false}).range(offset,offset+pageSize).returns<HistoryData['entries']>():null,
    scope==='evolution'?client.from('weight_readings').select('id,measured_at,weight_kg')
      .eq('user_id',user.id).eq('source','health_export_kit').gte('measured_at',shiftedDay(start,-1)+'T00:00:00Z')
      .lt('measured_at',shiftedDay(end,2)+'T00:00:00Z').order('measured_at',{ascending:false}).order('id')
      .range(offset,offset+pageSize).returns<HistoryData['weights']>():null,
    scope==='evolution'?client.from('daily_energy').select('local_date,timezone,active_kcal,resting_kcal,coverage,exported_at')
      .eq('user_id',user.id).gte('local_date',start).lte('local_date',end)
      .order('local_date',{ascending:false}).order('timezone').range(offset,offset+pageSize).returns<HistoryData['energy']>():null,
    scope==='evolution'?client.from('anthropometry').select('id,measured_at,other_measurements')
      .eq('user_id',user.id).gte('measured_at',shiftedDay(start,-1)+'T00:00:00Z')
      .lt('measured_at',shiftedDay(end,2)+'T00:00:00Z').order('measured_at',{ascending:false}).order('id')
      .range(offset,offset+pageSize).returns<HistoryData['evaluations']>():null,
  ]);
  const queries=[rows,samples,entries,weights,energy,evaluations];
  if(queries.some(result=>result?.error)) return Response.json({error:'history_unavailable'},{status:503,headers});
  const response:HistoryData={
    rows:(rows.data??[]).slice(0,pageSize).map(row=>({...row,data:Object.fromEntries(
      detail[scope].filter(field=>row.data[field]!==undefined).map(field=>[field,row.data[field]]))})),
    samples:(samples?.data??[]).slice(0,pageSize),
    entries:(entries?.data??[]).slice(0,pageSize),
    weights:(weights?.data??[]).slice(0,pageSize),
    energy:(energy?.data??[]).slice(0,pageSize),
    evaluations:(evaluations?.data??[]).slice(0,pageSize),
  };
  return Response.json({data:response,more:queries.some(result=>(result?.data?.length??0)>pageSize)},{headers});
}
