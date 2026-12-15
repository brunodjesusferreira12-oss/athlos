import type {SisrunSession} from './sisrun.mjs';
import {distinctWorkouts,shiftedDay,sport,type SportsRow} from './sports-summary.mjs';
import {routineForWeek} from './strength-routine.mjs';
import type {BaseVersion,RoutineRevision} from './strength-base';
import type {WeeklyMessage} from './weekly-planning';

export const sessionStates={planned:'Previsto',done:'Realizado',partial:'Parcialmente realizado',postponed:'Adiado',
  cancelled:'Cancelado',missed:'Não realizado',awaiting_link:'Aguardando associação',review:'Revisão necessária'};
export type Week={id:string;starts_on:string;ends_on:string;revision:number;sessions:SisrunSession[]};
export type Update={id:number;week_id:string;session_index:number;state:keyof typeof sessionStates;workout_id:string|null;workout_source:string|null};
export type PlanningRow={id:string;week_id:string;document:WeeklyMessage};
export type StrengthReview={plan_id:string;session_id:string;decision:'approved'|'in_review'};
export type AdaptationRequest={id:string;week_id:string;session_index:number;session_date:string;base_version_id:string;reason:string};
export type ScheduleInput={weeks:Week[];updates:Update[];messages:PlanningRow[];workouts:SportsRow[];
  reviews:StrengthReview[];baseVersions:BaseVersion[];routine:RoutineRevision[];adaptationRequests:AdaptationRequest[]};

export function newestWeeks(weeks:Week[]) {
  const versions=new Map<string,Week>();
  for(const week of weeks) {
    if((versions.get(week.starts_on)?.revision??0)<week.revision) versions.set(week.starts_on,week);
  }
  return [...versions.values()].sort((a,b)=>a.starts_on.localeCompare(b.starts_on));
}

export function monday(day:string) {
  return shiftedDay(day,-((new Date(day+'T12:00:00Z').getUTCDay()+6)%7));
}

export function weekDays(start:string) {
  return Array.from({length:7},(_,i)=>shiftedDay(start,i));
}

const supersedingStates=new Set<Update['state']>(['done','partial','missed','cancelled','postponed']);
export const countsAsPlanned=(item:SisrunSession)=>item.kind==='coach'||item.kind==='strength_placeholder';
export const workoutKey=(row:SportsRow)=>row.source+':'+row.external_id;
export const sportName={running:'Corrida',strength:'Musculação',football:'Futebol',calisthenics:'Calistenia',other:'Outra atividade'};

export function scheduleWeek(week:Week,data:ScheduleInput,today:string) {
  const updates=new Map<number,Update>();
  for(const row of data.updates) {
    if(row.week_id===week.id&&(updates.get(row.session_index)?.id??-1)<row.id) updates.set(row.session_index,row);
  }
  const messages=data.messages.filter(row=>row.week_id===week.id);
  const baseByIndex=new Map(routineForWeek(week.sessions,data.routine,data.baseVersions,today).map(row=>[row.index,row.base]));
  const workouts=distinctWorkouts(data.workouts);
  const superseded=data.weeks.some(item=>item.starts_on===week.starts_on&&item.revision>week.revision);
  return week.sessions.map((item,index)=>{
    const update=updates.get(index);
    const base=baseByIndex.get(index)??null;
    const request=data.adaptationRequests.find(row=>row.week_id===week.id&&row.session_index===index&&row.base_version_id===base?.id);
    const suggestion=messages.find(row=>row.document.kind==='exception'&&row.document.session_id==='sisrun-'+index);
    const proposals=request?messages.flatMap(row=>row.document.kind==='weekly_plan'?
      row.document.sessions.filter(session=>session.adaptation_request_id===request.id).map(session=>({row,session})):[]):[];
    const latest=proposals.sort((a,b)=>b.row.document.revision-a.row.document.revision)[0];
    const review=latest?data.reviews.find(row=>row.plan_id===latest.row.id&&row.session_id===latest.session.id):null;
    const approved=review?.decision==='approved';
    const receipt=latest&&messages.find(row=>row.document.kind==='distribution_receipt'&&
      row.document.athlos_receipt===latest.row.id&&row.document.session_id===latest.session.id&&row.document.hypertro_receipt);
    const adaptation=request?{request,proposal:latest,approved,received:Boolean(receipt)}:null;
    const actual=update?.workout_id?data.workouts.find(row=>row.kind==='workout'&&row.source===update.workout_source&&row.external_id===update.workout_id):undefined;
    const candidates=countsAsPlanned(item)?workouts.filter(row=>sport(row)===(item.kind==='coach'?'running':'strength')&&row.local_date>=week.starts_on&&row.local_date<=week.ends_on):[];
    const waiting=countsAsPlanned(item)&&!update&&candidates.some(row=>row.local_date===item.date);
    const state=update?.state??(waiting?'awaiting_link':'planned');
    const active=countsAsPlanned(item)&&!supersedingStates.has(state);
    return {week,item,index,update,base,suggestion,adaptation,actual,candidates,state,active,superseded};
  });
}

export type ScheduledSession=ReturnType<typeof scheduleWeek>[number];

export function adaptationStatus(adaptation:ScheduledSession['adaptation']) {
  if(!adaptation) return null;
  return adaptation.received?'Recebida na fila do Hypertro':
    adaptation.approved?'Aprovada · aguardando confirmação de envio':
    adaptation.proposal?'Proposta disponível · aguardando aprovação':'Solicitação registrada · aguardando elaboração';
}

export function sessionTitle(session:ScheduledSession) {
  if(session.adaptation?.approved&&session.adaptation.proposal) return session.adaptation.proposal.session.objective;
  return session.base?.document.name??session.item.title;
}
