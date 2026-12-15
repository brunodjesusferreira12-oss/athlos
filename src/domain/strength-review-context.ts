import {distinctWorkouts,inPeriod,measurement,sport,workoutSummary,type SportsRow} from './sports-summary.mjs';
import {painFromDiary} from './recovery-note.mjs';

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
  const diaryEntry=inPeriod(diary,today,7).filter(row=>[row.fatigue,row.exertion,row.discomfort].some(value=>value!=null))
    .sort((left,right)=>right.local_date.localeCompare(left.local_date))[0];
  const sleep=measuredDay('sleep','asleepSec'),hrv=measuredDay('hrv','value'),restingHr=measuredDay('resting_hr','value');
  const recommendations=[];
  if(diaryEntry&&painFromDiary(diaryEntry.discomfort)){
    recommendations.push({evidence:'Desconforto registrado no diário em '+diaryEntry.local_date+'.',
      suggestion:'Revise os exercícios e a amplitude que provocam desconforto antes de confirmar uma adaptação.'});
  }
  if(!sleep&&!hrv&&!restingHr){
    recommendations.push({evidence:'Sem observações de sono, HRV ou frequência de repouso nos últimos 7 dias.',
      suggestion:'Use o diário e a percepção de esforço na revisão. Aguarde medições recentes para avaliar mudanças por recuperação.'});
  }
  return {
    as_of:today,
    recovery_last_observed_day:{sleep,hrv,resting_hr:restingHr,diary:diaryEntry?.local_date??null},
    training_load:[load(7),load(28)],
    recommendations,
  };
}
