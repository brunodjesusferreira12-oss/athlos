import type {SisrunSession} from './sisrun.mjs';

type Update = {session_index:number;state:string;workout_source:string|null;workout_id:string|null};
type Document = {status:string;reasons:string[]};
type Observation = {kind:string;local_date:string};

export function weeklyMonitoring(
  asOf:string, sessions:SisrunSession[], updates:Update[], documents:Document[], observations:Observation[],
) {
  const latest=new Map<number,Update>();
  for(const update of updates) if(!latest.has(update.session_index)) latest.set(update.session_index,update);
  const planned=sessions.flatMap((session,index)=>{
    if(!session.date||session.kind==='synced'||session.kind==='unknown') return [];
    const update=latest.get(index);
    return [{index,date:session.date,kind:session.kind,title:session.title,state:update?.state??'unconfirmed',
      has_explicit_association:Boolean(update?.workout_source&&update.workout_id)}];
  });
  const pending=documents.filter(doc=>doc.status==='review');
  const reviewReasons=[...new Set(pending.flatMap(doc=>doc.reasons))].sort();
  const kinds=['workout','sleep','hrv','resting_hr'];
  const coverage=Object.fromEntries(kinds.map(kind=>{
    const dates=[...new Set(observations.filter(row=>row.kind===kind&&row.local_date<=asOf).map(row=>row.local_date))].sort();
    return [kind,{observed_days:dates.length,latest_observed_on:dates.at(-1)??null}];
  }));
  return {
    today:planned.filter(item=>item.date===asOf),
    upcoming:planned.filter(item=>item.date>asOf),
    previous:planned.filter(item=>item.date<asOf),
    exception_signals:{
      import_review_required:pending.length>0,
      import_reasons:reviewReasons,
      sessions_marked_for_review:planned.filter(item=>item.state==='review').map(item=>item.index),
    },
    observed_coverage:coverage,
  };
}
