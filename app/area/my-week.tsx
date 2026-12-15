'use client';

import {useActionState,useEffect,useState} from 'react';
import {measurement,shiftedDay} from '../../src/domain/sports-summary.mjs';
import type {SisrunSession} from '../../src/domain/sisrun.mjs';
import type {strengthReviewContext} from '../../src/domain/strength-review-context';
import {adaptationStatus,countsAsPlanned,newestWeeks,scheduleWeek,sessionStates,sessionTitle,workoutKey,
  type ScheduleInput,type ScheduledSession,type Week} from '../../src/domain/schedule';
import {EmptyState,Icon,StatusIndicator,fullDate,number} from '../ui/premium';
import {paceLabel,shortDate} from '../ui/format';
import {saveStrengthReview,saveWeeklySession} from './week-actions';
import {BaseDetails} from './strength-base-panel';
import {requestStrengthAdaptation} from './strength-base-actions';
import {areaLink,useAreaLocation} from './location';
import {WeekStrip} from './week-strip';
import {useAgendaMonth} from './agenda-data';

export type {Week,Update,PlanningRow,StrengthReview,AdaptationRequest} from '../../src/domain/schedule';
export type DocumentState = {imported_at:string;status:string;reasons:string[];week_id:string|null};

export const sessionKind={coach:'Corrida',synced:'Registro SisRUN',strength_placeholder:'Musculação',rest:'Descanso',unknown:'Revisão'};
const labels={coach:'Treinador · SisRUN',synced:'Sincronização SisRUN',strength_placeholder:'Rotina de força · SisRUN',
  rest:'Descanso · SisRUN',unknown:'Revisão necessária'};

function BlockList({blocks}:{blocks:SisrunSession['blocks']}) {
  return <ol>{blocks.map((block,index)=><li key={index}>
    {block.original}{block.steps?.length?<BlockList blocks={block.steps}/>:null}
  </li>)}</ol>;
}

function Track({session}:{session:ScheduledSession}) {
  const [message,action,pending]=useActionState(saveWeeklySession,'');
  const {week,index,item,actual,update,candidates}=session;
  const distance=actual?measurement(actual.data.distanceKm):null;
  const duration=actual?measurement(actual.data.durationSec):null;
  const pace=actual?measurement(actual.data.averagePaceSecPerKm):null;
  return <>
    {actual&&<section className="insight-text">
      <h4>Execução associada · {actual.source==='hypertro'?'Hypertro':'Apple Saúde'}</h4>
      <p>{fullDate(actual.local_date)}{distance!==null?' · '+number(distance)+' km':''}
        {duration!==null?' · '+number(duration/60)+' min':''}{pace!==null?' · '+paceLabel(pace):''}</p>
      {distance!==null&&item.metrics.planned_distance&&<p>Distância prevista {item.metrics.planned_distance.original} · Realizada {number(distance)} km</p>}
      {actual.data.averageHeartRateBpm!=null&&<p>FC média {String(actual.data.averageHeartRateBpm)} bpm</p>}
      {actual.source==='hypertro'&&typeof actual.data.volumeKg==='number'&&<p>Volume realizado {number(actual.data.volumeKg)} kg</p>}
      <a href={areaLink('sports',{date:actual.local_date,workout:workoutKey(actual)})}>Ver detalhes da execução</a>
    </section>}
    {update?.workout_id&&!actual&&<p>Atividade vinculada registrada no histórico.</p>}
    {!session.superseded&&<details className="report">
      <summary>Atualizar situação ou associação</summary>
      <form className="insight-approval" action={action} key={update?.id??'new'}>
        <input type="hidden" name="week" value={week.id}/><input type="hidden" name="index" value={index}/>
        <label className="field">Situação<select name="state" defaultValue={session.state}>
          {Object.entries(sessionStates).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="field">Atividade registrada<select name="workout" defaultValue={update?.workout_id?update.workout_source+':'+update.workout_id:''}>
          <option value="">Sem associação</option>
          {update?.workout_id&&!candidates.some(row=>workoutKey(row)===update.workout_source+':'+update.workout_id)&&
            <option value={update.workout_source+':'+update.workout_id}>Manter atividade já vinculada</option>}
          {candidates.map(row=><option key={workoutKey(row)} value={workoutKey(row)}>
            {fullDate(row.local_date)} · {String(row.data.name??row.data.type??'Treino')} · {row.source==='hypertro'?'Hypertro':'Apple Saúde'}
          </option>)}
        </select></label>
        <button className="secondary" disabled={pending}>Registrar situação</button>
      </form>
      {message&&<p role="status">{message}</p>}
    </details>}
  </>;
}

function ReviewStrength({session,available}:{session:ScheduledSession;available:boolean}) {
  const [message,action,pending]=useActionState(saveStrengthReview,'');
  const adaptation=session.adaptation;
  if(!adaptation?.proposal) return null;
  const {row,session:proposal}=adaptation.proposal;
  const canReview=available&&!session.superseded&&Boolean(proposal.estimated_duration_minutes)&&!adaptation.received;
  const habitual=session.base?.document.exercises??[];
  const nameKey=(value:string)=>value.trim().toLocaleLowerCase('pt-BR');
  const originalNames=new Set(habitual.map(exercise=>nameKey(exercise.name)));
  const proposedNames=new Set(proposal.exercises.map(exercise=>nameKey(exercise.name)));
  const replaced=habitual.filter(exercise=>!proposedNames.has(nameKey(exercise.name)));
  const added=proposal.exercises.filter(exercise=>!originalNames.has(nameKey(exercise.name)));
  const preserved=habitual.filter(exercise=>proposedNames.has(nameKey(exercise.name)));
  return <section className="module-stack">
    <h4>Adaptação · Revisão {row.document.revision}</h4>
    <p><strong>{proposal.objective}</strong>{proposal.estimated_duration_minutes?(' · '+proposal.estimated_duration_minutes+' min'):''}</p>
    <p><strong>Motivo da solicitação</strong> · {adaptation.request.reason}</p>
    {row.document.kind==='weekly_plan'&&row.document.notes&&<p className="report-body">{row.document.notes}</p>}
    <details className="report" open={adaptation.approved||undefined}><summary>Comparar com a ficha habitual</summary>
      {preserved.length>0&&<p>Mantidos na sessão · {preserved.map(exercise=>exercise.name).join(', ')}</p>}
      {replaced.length>0&&<p>Fora desta adaptação · {replaced.map(exercise=>exercise.name).join(', ')}</p>}
      {added.length>0&&<p>Incluídos · {added.map(exercise=>exercise.name).join(', ')}</p>}
      {habitual.length>0&&<p>Séries previstas · {habitual.reduce((sum,exercise)=>sum+exercise.sets,0)} na habitual · {proposal.exercises.reduce((sum,exercise)=>sum+exercise.sets,0)} na adaptação</p>}
      <div className="insight-comparison">
        <div><h4>Habitual{session.base?' · '+session.base.document.name+' · v'+session.base.revision:''}</h4>{session.base&&<BaseDetails base={session.base}/>}</div>
        <div><h4>Adaptação</h4><ol>{proposal.exercises.map((exercise,index)=><li key={index}>
          <strong>{exercise.name}</strong> · {exercise.sets} × {exercise.repetitions} · {exercise.rest_seconds} s · RIR {exercise.rir}
          <p className="report-body">{exercise.load_guidance}{'\n'}{exercise.notes}</p>
        </li>)}</ol></div>
      </div>
    </details>
    {canReview&&<form className="insight-approval" action={action}>
      <input type="hidden" name="plan" value={row.id}/><input type="hidden" name="session" value={proposal.id}/>
      <input type="hidden" name="decision" value={adaptation.approved?'in_review':'approved'}/>
      <button className="secondary" disabled={pending}>{adaptation.approved?'Voltar à ficha habitual':'Aprovar esta adaptação'}</button>
      {!adaptation.approved&&<p>A ficha habitual permanece vigente até sua aprovação.</p>}
      {message&&<p role="status">{message}</p>}
    </form>}
    {!proposal.estimated_duration_minutes&&<p>Informe a duração estimada na próxima revisão para preparar a ficha do Hypertro.</p>}
    {!available&&<p>Revisão e envio temporariamente indisponíveis.</p>}
    {adaptation.approved&&!adaptation.received&&!session.superseded&&<details className="report"><summary>Opções de envio</summary>
      <a href={'/area/hypertro-handoff?plan='+encodeURIComponent(row.id)+'&session='+encodeURIComponent(proposal.id)} download>Baixar adaptação aprovada</a>
    </details>}
  </section>;
}

const reasons=['Fadiga muscular','Recuperação insuficiente','Pouco tempo disponível','Dor ou desconforto','Competição próxima','Ajuste relacionado à corrida','Outro motivo'];
const importReasons:Record<string,string>={athlete_mismatch:'Identidade do atleta não validada',pdf_unreadable:'PDF ilegível',invalid_week:'Período não validado',
  conflicting_sessions:'Sessões conflitantes',overlapping_week:'Período sobreposto',revision_touches_started_days:'Revisão afeta dias já iniciados',
  unrecognized_source:'Origem não reconhecida',unknown_session:'Atividade não identificada'};
function AdaptationForm({session,suggestion}:{session:ScheduledSession;suggestion?:{id:string;reason:string}}) {
  const [message,action,pending]=useActionState(requestStrengthAdaptation,'');
  const [reason,setReason]=useState('');
  const [notes,setNotes]=useState('');
  return <form className="insight-approval" action={action}>
    <input type="hidden" name="week" value={session.week.id}/><input type="hidden" name="index" value={session.index}/>
    <input type="hidden" name="reason" value={(suggestion?.reason??[reason,notes.trim()].filter(Boolean).join(' · ')).slice(0,1000)}/>
    {suggestion?<><input type="hidden" name="suggestion" value={suggestion.id}/><p>{suggestion.reason}</p></>:<>
      <label className="field">Motivo<select value={reason} required onChange={event=>setReason(event.target.value)}>
        <option value="">Selecione um motivo</option>{reasons.map(value=><option key={value}>{value}</option>)}
      </select></label>
      <label className="field">{reason==='Outro motivo'?'Descrição do motivo':'Complemento opcional'}<textarea value={notes}
        onChange={event=>setNotes(event.target.value)} required={reason==='Outro motivo'} maxLength={950}/></label>
    </>}
    <button className="secondary" disabled={pending}>{suggestion?'Aceitar e solicitar adaptação':'Registrar solicitação'}</button>
    {message&&<p role="status">{message}</p>}
  </form>;
}

export function essential(session:ScheduledSession) {
  const {item,base,adaptation}=session;
  const duration=adaptation?.approved?adaptation.proposal?.session.estimated_duration_minutes:base?.document.duration_minutes;
  const min=item.metrics.minimum_duration_seconds;
  const max=item.metrics.maximum_duration_seconds;
  const zones=[...new Set(item.blocks.flatMap(block=>[block.zone,...(block.steps??[]).map(step=>step.zone)]).filter(Boolean))];
  return [item.metrics.planned_distance?.original,duration?number(duration)+' min':
    min?number(min/60)+(max&&max!==min?'–'+number(max/60):'')+' min':max?'Até '+number(max/60)+' min':null,
    zones.length?zones.join(' / '):null].filter(Boolean).join(' · ');
}

function SessionDetails({session,focused,today,reviewUnavailable}:{session:ScheduledSession;focused:boolean;today:string;reviewUnavailable:boolean}) {
  const {item,base,suggestion,adaptation}=session;
  const status=adaptationStatus(adaptation);
  const id='session-'+session.week.id+'-'+session.index;
  useEffect(()=>{
    if(focused) requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:'start'}));
  },[focused,id]);
  return <details className="panel report schedule-item" id={id} open={focused||undefined}>
    <summary><span className="report-meta"><strong>{sessionTitle(session)}</strong>
      <small>{item.date&&shortDate(item.date)+' · '}{sessionKind[item.kind]}{essential(session)&&' · '+essential(session)}</small></span>
      {countsAsPlanned(item)&&<StatusIndicator tone={session.state==='done'?'lime':'neutral'}>{sessionStates[session.state]}</StatusIndicator>}
    </summary>
    <p className="quiet">{labels[item.kind]}{item.date&&<> · <a href={areaLink('calendar',{date:item.date})}>Ver esta data na Agenda</a></>}</p>
    {status&&<p><StatusIndicator tone={adaptation?.approved?'lime':'neutral'}>{status}</StatusIndicator></p>}
    {!!item.blocks.length&&<section><h4>Blocos prescritos</h4><BlockList blocks={item.blocks}/></section>}
    {!!item.observations.length&&<ul>{item.observations.map((line,i)=><li key={i}>{line}</li>)}</ul>}
    {base&&<details className="report" open={focused&&!adaptation?.approved||undefined}><summary>Ficha habitual · {base.document.name}</summary>
      <BaseDetails base={base}/>
    </details>}
    {item.kind==='strength_placeholder'&&!base&&<p>Este dia aguarda uma ficha habitual na rotina.</p>}
    {adaptation?.proposal&&<ReviewStrength session={session} available={!reviewUnavailable}/>}
    {adaptation&&!adaptation.proposal&&<p><a href={'/area/weekly-context?week='+encodeURIComponent(session.week.id)} download>
      Baixar contexto para elaborar a adaptação no ChatGPT</a></p>}
    {base&&session.active&&item.date&&item.date>=today&&!session.superseded&&!adaptation&&<details className="report">
      <summary>Solicitar adaptação</summary>
      {suggestion?.document.kind==='exception'&&<AdaptationForm session={session} suggestion={{id:suggestion.id,reason:suggestion.document.reason}}/>}
      <AdaptationForm session={session}/>
    </details>}
    {countsAsPlanned(item)&&<Track session={session}/>}
    <details className="report"><summary>Prescrição original</summary><p className="report-body">{item.original}</p></details>
  </details>;
}

export function DayBrief({sessions,today}:{sessions:ScheduledSession[];today:string}) {
  const todayItems=sessions.filter(row=>row.item.date===today&&(countsAsPlanned(row.item)||row.item.kind==='rest'));
  const next=sessions.filter(row=>row.item.date&&row.item.date>today&&row.active)
    .sort((a,b)=>a.item.date!.localeCompare(b.item.date!))[0];
  const shown=todayItems.length?todayItems:next?[next]:[];
  return <section className="panel day-brief">
    <header><h2>{todayItems.length?'Treino de hoje':next?'Próxima atividade':'Hoje'}</h2>
      <a className="section-link" href={areaLink('calendar',{date:today})}>Agenda <Icon name="chevron" size={14}/></a></header>
    {shown.length?shown.map(row=><a className="day-activity" key={row.index}
      href={areaLink('week',{week:row.week.id,session:row.index})}>
      <span><strong>{sessionTitle(row)}</strong><small>{row.item.date!==today&&row.item.date?shortDate(row.item.date)+' · ':''}
        {sessionKind[row.item.kind]}{essential(row)&&' · '+essential(row)}{countsAsPlanned(row.item)&&' · '+sessionStates[row.state]}</small></span>
      <Icon name="chevron" size={16}/>
    </a>):<p>{sessions.length?'Sem atividade prescrita para hoje.':'Aguardando a planilha desta semana.'}</p>}
    <a href="#week">Ver Minha Semana</a>
  </section>;
}

export function MyWeek({data,today,revision,unavailable,exceptions,competitions,reviewUnavailable,strengthContext,basesUnavailable}:{
  data:ScheduleInput;today:string;revision:string;unavailable:boolean;exceptions:DocumentState[];basesUnavailable:boolean;
  competitions:{id:string;event_date:string;title:string;objective:string|null}[];
  reviewUnavailable:boolean;strengthContext:ReturnType<typeof strengthReviewContext>|null;
}) {
  const location=useAreaLocation();
  const [id,setId]=useState('');
  const [selectedDay,setSelectedDay]=useState('');
  const [priority,setPriority]=useState<number|null>(null);
  const routeId=location.params.get('week');
  const localWeek=data.weeks.find(item=>item.id===(routeId??id));
  const month=(location.params.get('date')??localWeek?.starts_on??'').slice(0,7);
  const needsHistory=(!localWeek&&routeId)||(localWeek&&localWeek.starts_on<shiftedDay(today,-35));
  const history=useAgendaMonth(needsHistory&&/^(19\d{2}|20\d{2}|21\d{2})-(0[1-9]|1[0-2])$/.test(month)?month:null,revision);
  const historicalWeek=history.data?.schedule.weeks.find(item=>item.id===(routeId??id));
  const routeWeek=localWeek??historicalWeek;
  const activeData=historicalWeek&&history.data?history.data.schedule:data;
  const weeks=[...data.weeks,...activeData.weeks.filter(item=>!data.weeks.some(week=>item.id===week.id))];
  const range=newestWeeks(weeks);
  const current=range.find(item=>item.starts_on<=today&&item.ends_on>=today);
  const week=routeWeek??weeks.find(item=>item.id===id)??current??range.at(-1);
  const latest=range.findIndex(item=>item.starts_on===week?.starts_on);
  const sessions=week?scheduleWeek(week,activeData,today):[];
  const focused=routeWeek&&/^[0-9]{1,3}$/.test(location.params.get('session')??'')?Number(location.params.get('session')):null;
  const selected=selectedDay&&week&&selectedDay>=week.starts_on&&selectedDay<=week.ends_on?selectedDay:
    sessions[focused??-1]?.item.date??(week&&today>=week.starts_on&&today<=week.ends_on?today:week?.starts_on);
  const selectedItems=sessions.filter(row=>row.item.date===selected&&row.item.kind!=='synced');
  const ordered=[...sessions].sort((a,b)=>(a.item.date??'9999').localeCompare(b.item.date??'9999')||a.index-b.index);
  const planned=sessions.filter(row=>countsAsPlanned(row.item));
  const done=planned.filter(row=>row.state==='done').length;
  const pending=planned.filter(row=>row.active||row.state==='partial').length;
  const events=historicalWeek?history.data?.events.filter(event=>event.kind==='competition')??[]:competitions;
  const related=week?events.filter(event=>event.event_date>=week.starts_on&&event.event_date<=week.ends_on):[];
  const suggestions=week?activeData.messages.filter(row=>row.week_id===week.id&&row.document.kind==='exception'):[];
  const baseCount=new Set(data.baseVersions.map(row=>row.base_id)).size;
  const habitCount=[0,1,2,3,4,5,6].filter(day=>data.routine.find(row=>row.weekday===day&&row.effective_on<=today)?.base_id).length;
  function select(item:Week) {
    setId(item.id);setSelectedDay('');setPriority(null);
    if(routeWeek) window.location.hash=areaLink('week',{week:item.id,date:item.starts_on});
  }

  return <div className="module-stack">
    {unavailable&&<p role="alert">Parte do planejamento está temporariamente indisponível.</p>}
    {history.loading&&<p role="status">Carregando a semana histórica…</p>}
    {((routeId&&!routeWeek&&!history.loading)||history.error)&&<p role="status">A revisão ou parte dos registros históricos está indisponível.</p>}
    {!week?<section className="panel"><EmptyState title="Aguardando planilha" icon="calendar"/></section>:<>
      <section className="panel week-navigation">
        <div className="sectionhead calendar-head">
          <button type="button" className="secondary" aria-label="Semana anterior" disabled={latest<=0} onClick={()=>select(range[latest-1])}>‹</button>
          <div><strong>{shortDate(week.starts_on)} – {shortDate(week.ends_on)}</strong>
            <small>{week.id===current?.id?'Semana vigente':week.starts_on>today?'Semana futura':'Histórico'}</small></div>
          <button type="button" className="secondary" aria-label="Semana seguinte" disabled={latest<0||latest>=range.length-1} onClick={()=>select(range[latest+1])}>›</button>
        </div>
        <WeekStrip start={week.starts_on} selected={selected??week.starts_on} today={today}
          markers={date=>[...new Set([...sessions.filter(row=>row.item.date===date&&row.item.kind!=='synced').map(row=>sessionKind[row.item.kind]),
            ...related.filter(event=>event.event_date===date).map(()=> 'Competição')])]}
          select={date=>{setSelectedDay(date);setPriority(null);}}/>
        <div className="week-options">
          {current&&current.id!==week.id&&<button type="button" className="secondary" onClick={()=>select(current)}>Semana atual</button>}
          <details className="report"><summary>Semanas e revisões</summary><label className="field">Semana e revisão<select value={week.id} onChange={event=>{
            const item=weeks.find(value=>value.id===event.target.value);if(item)select(item);
          }}>{[...weeks].sort((a,b)=>b.starts_on.localeCompare(a.starts_on)||b.revision-a.revision).map(item=><option key={item.id} value={item.id}>
            {fullDate(item.starts_on)} – {shortDate(item.ends_on)} · Revisão {item.revision}</option>)}</select></label></details>
        </div>
      </section>
      <section className="panel day-brief">
        <header><h2>{selected===today?'Treino de hoje':selected?'Dia '+shortDate(selected):'Treinos'}</h2>
          {selected&&<a href={areaLink('calendar',{date:selected})}>Ver na Agenda</a>}</header>
        {selectedItems.map(row=><a className="day-activity" href={areaLink('week',{week:week.id,session:row.index,date:row.item.date??week.starts_on})}
          key={row.index} onClick={()=>setPriority(row.index)}>
          <span><strong>{sessionTitle(row)}</strong><small>{sessionKind[row.item.kind]}{essential(row)&&' · '+essential(row)}</small></span>
          <Icon name="chevron" size={16}/>
        </a>)}
        {!selectedItems.length&&<p>Sem atividade prescrita nesta data.</p>}
      </section>
      <section className="module-stack weekly-program">
        <header className="schedule-head"><h2>Agenda da semana</h2>
          {planned.length>0&&<small>{planned.length} previstas · {done} realizadas · {pending} pendentes</small>}</header>
        {ordered.filter(row=>row.item.kind!=='synced').map(row=><SessionDetails key={week.id+':'+row.index} session={row} today={today}
          focused={(focused??priority)===row.index} reviewUnavailable={reviewUnavailable}/>)}
        {related.map(event=><a className="panel day-activity" href={areaLink('calendar',{date:event.event_date})} key={event.id}>
          <span><strong>{event.title}</strong><small>{shortDate(event.event_date)} · Competição</small></span><Icon name="chevron" size={16}/>
        </a>)}
      </section>
      {(suggestions.length>0||Boolean(strengthContext?.recommendations.length))&&<details className="panel report">
        <summary>Recomendações e contexto</summary>
        {strengthContext?.recommendations.map(item=><p key={item.evidence}>{item.evidence} {item.suggestion}</p>)}
        {suggestions.map(({id,document:item})=>item.kind==='exception'&&<details key={id} className="report">
          <summary>{item.reason}</summary><p className="report-body">{item.evidence}{'\n'}{item.proposal}{'\n'}{item.impact}</p>
        </details>)}
        {current?.id===week.id&&<a href="/area/weekly-context" download>Baixar contexto da semana</a>}
      </details>}
    </>}
    <a className="more-link panel" href="#bases"><span className="icon-tile"><Icon name="sport"/></span><span><strong>Gerenciar fichas base</strong>
      <small>{basesUnavailable?'Central temporariamente indisponível':
        baseCount+(baseCount===1?' ficha cadastrada':' fichas cadastradas')+' · '+habitCount+(habitCount===1?' dia vinculado':' dias vinculados')}</small></span>
      <Icon name="chevron" size={17}/></a>
    {(exceptions.length>0||ordered.some(row=>row.item.kind==='synced'))&&<details className="panel report"><summary>Importações e registros do SisRUN</summary>
      {exceptions.map((item,index)=><p key={index}>{fullDate(item.imported_at)} · {item.reasons.length?
        [...new Set(item.reasons.map(reason=>importReasons[reason]??'Estrutura a conferir no documento original'))].join(' · '):'Revisão de importação'}</p>)}
      {ordered.filter(row=>row.item.kind==='synced').map(row=><SessionDetails key={row.index} session={row} today={today} reviewUnavailable focused={false}/>)}
    </details>}
  </div>;
}
