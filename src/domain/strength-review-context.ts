import {distinctWorkouts,inPeriod,measurement,sport,workoutSummary,type SportsRow} from './sports-summary.mjs';

type DiaryDay={local_date:string;fatigue:number|null;exertion:number|null;discomfort:string|null};

export function strengthReviewContext(today:string, observations:SportsRow[], diary:DiaryDay[]) {
  const recovery=inPeriod(observations,today,7);
  const measuredDay=(kind:SportsRow['kind'],field:string)=>recovery
    .filter(row=>row.kind===kind&&measurement(row.data[field])!==null)
    .reduce<string|null>((latest,row)=>!latest||row.local_date>latest?row.local_date:latest,null);
  const recentTraining=distinctWorkouts(inPeriod(observations,today,28));
  const load=(days:number)=>{
    const rows=inPeriod(recentTraining,today,days);
    const duration=workoutSummary(rows).duration;
    const running=workoutSummary(rows.filter(row=>sport(row)==='running'));
    const strength=workoutSummary(rows.filter(row=>sport(row)==='strength'));
    return {
      days,observed_sessions:rows.length,
      duration_minutes:duration===null?null:duration/60,
      duration_samples:rows.filter(row=>measurement(row.data.durationSec)!==null).length,
      run_distance_km:running.distance,run_distance_samples:running.distanceCount,
      strength_volume_kg:strength.volume,
      strength_volume_samples:rows.filter(row=>sport(row)==='strength'&&measurement(row.data.volumeKg)!==null).length,
    };
  };
  const diaryDay=inPeriod(diary,today,7).filter(row=>[row.fatigue,row.exertion,row.discomfort].some(value=>value!=null))
    .sort((left,right)=>right.local_date.localeCompare(left.local_date))[0]?.local_date??null;
  return {
    as_of:today,
    recovery_last_observed_day:{
      sleep:measuredDay('sleep','asleepSec'),hrv:measuredDay('hrv','value'),resting_hr:measuredDay('resting_hr','value'),
      diary:diaryDay,
    },
    training_load:[load(7),load(28)],
  };
}
