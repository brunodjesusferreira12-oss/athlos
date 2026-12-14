import type {SisrunSession} from './sisrun.mjs';

export type BaseExercise={name:string;exercise_id:string|null;sets:number;reps_min:number|null;reps_max:number|null;
  weight_kg:number|null;rest_seconds:number;notes:string|null};
export type StrengthBase={name:string;objective:string|null;notes:string|null;duration_minutes:number|null;exercises:BaseExercise[];source_weekdays?:number[]};
export type BaseVersion={id:string;base_id:string;revision:number;source:'manual'|'hypertro';document:StrengthBase;effective_on:string};
export type RoutineRevision={weekday:number;base_id:string|null;effective_on:string};
export const uuidPattern=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

function invalid():never {throw Error('invalid_strength_base');}
function object(value:unknown){
  if(!value||typeof value!=='object'||Array.isArray(value)) return invalid();
  return value as Record<string,unknown>;
}
function label(value:unknown,max:number){
  if(value==null||value==='') return null;
  if(typeof value!=='string'||value.length>max||!value.trim()) return invalid();
  return value.trim();
}
function quantity(value:unknown,min:number,max:number,integer=true){
  if(value==null||value==='') return null;
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max||(integer&&!Number.isInteger(value))) return invalid();
  return value;
}
function weekdays(value:unknown){
  if(!Array.isArray(value)||value.length>7||value.some(day=>typeof day!=='number'||!Number.isInteger(day)||day<0||day>6)) return invalid();
  return [...new Set<number>(value)];
}

export function parseStrengthBase(value:unknown):StrengthBase {
  const doc=object(value);
  const name=label(doc.name,120);
  if(!name||name.length<2||!Array.isArray(doc.exercises)||doc.exercises.length<1||doc.exercises.length>40||
    'source' in doc||'session_id' in doc||'status' in doc) return invalid();
  const exercises=doc.exercises.map(value=>{
    const row=object(value);
    const name=label(row.name,180),exercise_id=label(row.exercise_id,36),sets=quantity(row.sets,1,20);
    const reps_min=quantity(row.reps_min,1,1000),reps_max=quantity(row.reps_max,1,1000),rest_seconds=quantity(row.rest_seconds,0,1800);
    if(!name||sets===null||rest_seconds===null||(exercise_id!==null&&!uuidPattern.test(exercise_id))||
      (reps_min!==null&&reps_max!==null&&reps_min>reps_max)) return invalid();
    return {name,exercise_id,sets,reps_min,reps_max,weight_kg:quantity(row.weight_kg,0,99999.99,false),
      rest_seconds,notes:label(row.notes,2000)};
  });
  return {name,objective:label(doc.objective,1000),notes:label(doc.notes,2000),
    duration_minutes:quantity(doc.duration_minutes,1,600),exercises,
    ...(doc.source_weekdays===undefined?{}:{source_weekdays:weekdays(doc.source_weekdays)})};
}

export function parseHypertroBases(value:unknown){
  const doc=object(value);
  if(doc.schema_version!==1||doc.source!=='hypertro_workouts'||!Array.isArray(doc.workouts)||
    doc.workouts.length<1||doc.workouts.length>40) return invalid();
  const rows=doc.workouts.map(value=>{
    const item=object(value);
    if(typeof item.id!=='string'||!uuidPattern.test(item.id)) return invalid();
    return {id:item.id,prescription:{...parseStrengthBase(item.prescription),source_weekdays:weekdays(item.weekdays)}};
  });
  if(new Set(rows.map(row=>row.id)).size!==rows.length) return invalid();
  return rows;
}

export function routineForWeek(sessions:SisrunSession[],routine:RoutineRevision[],versions:BaseVersion[],today:string){
  return sessions.flatMap((item,index)=>{
    if(item.kind!=='strength_placeholder'||!item.date) return [];
    const date=item.date,weekday=new Date(date+'T12:00:00Z').getUTCDay();
    const asOf=date<today?date:today;
    const slot=routine.find(row=>row.weekday===weekday&&row.effective_on<=asOf);
    const base=slot?.base_id?versions.find(row=>row.base_id===slot.base_id&&row.effective_on<=asOf):undefined;
    return [{index,date,base}];
  });
}
