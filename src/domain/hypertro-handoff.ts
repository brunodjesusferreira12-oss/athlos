import {createHash} from 'node:crypto';

type Session = {
  id:string;date:string;objective:string;estimated_duration_minutes?:number;
  exercises:{name:string;sets:number;repetitions:string;rest_seconds:number;rir:number;load_guidance:string;notes:string}[];
};

function stableId(scope:string) {
  const bytes=createHash('sha256').update(scope).digest().subarray(0,16);
  bytes[6]=(bytes[6]&15)|128;
  bytes[8]=(bytes[8]&63)|128;
  const hex=bytes.toString('hex');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

export function hypertroHandoff(session:Session,week:string,planId:string,revision:number) {
  const name='ATHLOS · '+session.date+' · '+session.id;
  const notes='Data prevista '+session.date+'. RIR e orientação de carga estão nas notas de cada exercício.';
  const time=session.estimated_duration_minutes;
  if(!time||time<10||time>300) return {issue:'duration_required'} as const;
  if(session.objective.trim().length>250||session.exercises.reduce((sum,item)=>sum+item.sets,0)>120||name.length>120) {
    return {issue:'workout_outside_contract'} as const;
  }
  const exercises=[];
  for(const item of session.exercises) {
    const repetitions=item.repetitions.trim().match(/^(\d{1,3})(?:\s*(?:a|[-–])\s*(\d{1,3}))?$/i);
    const min=Number(repetitions?.[1]),max=Number(repetitions?.[2]??repetitions?.[1]);
    const instruction='RIR '+item.rir+'. Carga: '+item.load_guidance+'\n'+item.notes;
    if(!repetitions||min<1||max<min||max>100||item.name.trim().length<2||
      item.sets>12||item.rest_seconds<10||item.rest_seconds>600||instruction.length>1000||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(instruction+item.name+session.objective)) {
      return {issue:'exercise_outside_contract'} as const;
    }
    exercises.push({exercise_id:null,exercise_name:item.name,sets:item.sets,reps_min:min,reps_max:max,
      weight_kg:null,rest_seconds:item.rest_seconds,notes:instruction});
  }
  return {document:{schema_version:'1.0',source:'chatgpt_prescription',prescription_id:stableId(JSON.stringify([week,planId,session.id])),
    revision,title:name,notes,workouts:[{name,objective:session.objective,days_of_week:[new Date(session.date+'T12:00:00Z').getUTCDay()],
      estimated_duration_minutes:time,notes,exercises}]}} as const;
}
