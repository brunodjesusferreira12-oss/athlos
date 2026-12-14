type Exercise={name:string;sets:number;repetitions:string;rest_seconds:number;rir:number;load_guidance:string;notes:string};
type StrengthSession={id:string;date:string;objective:string;muscle_groups:string[];adaptation_request_id?:string;estimated_duration_minutes?:number;exercises:Exercise[]};
type Envelope={schema_version:1;week_id:string;id:string;revision:number};
export type WeeklyMessage=Envelope&(
  {kind:'weekly_plan';sessions:StrengthSession[];notes:string}|
  {kind:'exception';session_id:string;reason:string;evidence:string;proposal:string;impact:string}|
  {kind:'distribution_receipt';session_id:string;athlos_receipt:string;hypertro_receipt:string|null}
);

function invalid():never {throw new Error('invalid_weekly_message');}
function object(value:unknown):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value)) return invalid();
  return value as Record<string,unknown>;
}
function text(value:unknown,max:number){
  if(typeof value!=='string'||!value.trim()||value.length>max) return invalid();
  return value;
}
function key(value:unknown){
  const id=text(value,80);
  if(!/^[\w-]+$/.test(id)) return invalid();
  return id;
}
function integer(value:unknown,min:number,max:number){
  if(typeof value!=='number'||!Number.isInteger(value)||value<min||value>max) return invalid();
  return value;
}
function list<T>(value:unknown,max:number,convert:(item:unknown)=>T){
  if(!Array.isArray(value)||value.length<1||value.length>max) return invalid();
  return value.map(convert);
}
function date(value:unknown){
  const day=text(value,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||new Date(day).toJSON()?.slice(0,10)!==day) return invalid();
  return day;
}
export function parseWeeklyMessage(input:unknown):WeeklyMessage {
  const value=object(input);
  const week_id=text(value.week_id,36);
  if(value.schema_version!==1||!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(week_id)) return invalid();
  const envelope={schema_version:1 as const,week_id,id:key(value.id),revision:integer(value.revision,1,10000)};
  if(value.kind==='exception') return {...envelope,kind:value.kind,session_id:key(value.session_id),reason:text(value.reason,4000),
    evidence:text(value.evidence,4000),proposal:text(value.proposal,4000),impact:text(value.impact,4000)};
  if(value.kind==='distribution_receipt') return {...envelope,kind:value.kind,session_id:key(value.session_id),
    athlos_receipt:key(value.athlos_receipt),hypertro_receipt:value.hypertro_receipt===null?null:key(value.hypertro_receipt)};
  if(value.kind!=='weekly_plan') return invalid();
  const sessions=list(value.sessions,14,item=>{
    const session=object(item);
    const request=session.adaptation_request_id;
    if(request!==undefined&&(typeof request!=='string'||!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(request))) return invalid();
    return {id:key(session.id),date:date(session.date),objective:text(session.objective,1000),
      ...(typeof request==='string'?{adaptation_request_id:request}:{}),
      ...(session.estimated_duration_minutes===undefined?{}:{estimated_duration_minutes:integer(session.estimated_duration_minutes,10,300)}),
      muscle_groups:list(session.muscle_groups,15,group=>text(group,80)),exercises:list(session.exercises,24,item=>{
        const exercise=object(item);
        return {name:text(exercise.name,160),sets:integer(exercise.sets,1,30),repetitions:text(exercise.repetitions,80),
          rest_seconds:integer(exercise.rest_seconds,0,1800),rir:integer(exercise.rir,0,15),
          load_guidance:text(exercise.load_guidance,1000),notes:text(exercise.notes,1000)};
      })};
  });
  if(new Set(sessions.map(item=>item.id)).size!==sessions.length) return invalid();
  return {...envelope,kind:value.kind,sessions,notes:text(value.notes,4000)};
}
