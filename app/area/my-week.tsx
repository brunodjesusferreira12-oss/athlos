'use client';

import {useActionState,useState} from 'react';
import {distinctWorkouts,measurement,sport,type SportsRow} from '../../src/domain/sports-summary.mjs';
import type {SisrunSession} from '../../src/domain/sisrun.mjs';
import type {WeeklyMessage} from '../../src/domain/weekly-planning';
import {EmptyState,Icon,StatusIndicator,fullDate,number} from '../ui/premium';
import {saveWeeklySession} from './week-actions';

export type Week = {id:string;starts_on:string;ends_on:string;revision:number;sessions:SisrunSession[]};
export type Update = {id:number;week_id:string;session_index:number;state:keyof typeof states;workout_id:string|null;workout_source:string|null};
export type PlanningRow = {id:string;week_id:string;document:WeeklyMessage};
export type DocumentState = {imported_at:string;status:string;reasons:string[];week_id:string|null};

const states={planned:'Previsto',done:'Realizado',partial:'Parcialmente realizado',postponed:'Adiado',cancelled:'Cancelado',
  missed:'Não realizado',awaiting_link:'Aguardando associação',review:'Revisão necessária'};
const labels={coach:'Treinador · SisRUN',synced:'Registro sincronizado · SisRUN',strength_placeholder:'Musculação prevista · Sem ficha do treinador',
  rest:'Descanso · SisRUN',unknown:'Revisão necessária'};

function BlockList({blocks}:{blocks:SisrunSession['blocks']}) {
  return <ol>{blocks.map((block,index)=><li key={index}>
    {block.original}{block.steps?.length?<BlockList blocks={block.steps}/>:null}
  </li>)}</ol>;
}

function Track({week,index,item,athleteWorkouts,update}:{week:Week;index:number;item:SisrunSession;athleteWorkouts:SportsRow[];update?:Update}) {
  const [message,action,pending]=useActionState(saveWeeklySession,'');
  const candidateSport=item.kind==='coach'?'running':'strength';
  const choices=athleteWorkouts.filter(row=>sport(row)===candidateSport&&row.local_date>=week.starts_on&&row.local_date<=week.ends_on);
  const observed=athleteWorkouts.find(row=>row.source===update?.workout_source&&row.external_id===update?.workout_id);
  const planned=item.metrics.planned_distance;
  const distance=observed?measurement(observed.data.distanceKm):null;
  const duration=observed?measurement(observed.data.durationSec):null;
  const pace=observed?measurement(observed.data.averagePaceSecPerKm):null;
  return <>
    {observed&&<section className="insight-text">
      <h4>Execução associada · {observed.source==='hypertro'?'Hypertro':'Apple Saúde'}</h4>
      <p>{fullDate(observed.local_date)}{distance!==null?' · '+number(distance)+' km':''}
        {duration!==null?' · '+number(duration/60)+' min':''}{pace!==null?' · '+number(pace)+' s/km':''}</p>
      {distance!==null&&planned&&<p>Distância prevista {planned.original} · Realizada {number(distance)} km</p>}
      {observed.data.averageHeartRateBpm!=null&&<p>FC média {String(observed.data.averageHeartRateBpm)} bpm</p>}
      {observed.source==='hypertro'&&typeof observed.data.volumeKg==='number'&&<p>Volume registrado {number(observed.data.volumeKg)} kg</p>}
    </section>}
    <form className="insight-approval" action={action}>
      <input type="hidden" name="week" value={week.id}/><input type="hidden" name="index" value={index}/>
      <label className="field">Situação<select name="state" defaultValue={update?.state??'planned'}>
        {Object.entries(states).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select></label>
      <label className="field">Atividade registrada<select name="workout" defaultValue={observed?observed.source+':'+observed.external_id:''}>
        <option value="">Sem associação</option>
        {choices.map(row=><option key={row.source+':'+row.external_id} value={row.source+':'+row.external_id}>
          {fullDate(row.local_date)} · {String(row.data.name??row.data.type??'Treino')} · {row.source==='hypertro'?'Hypertro':'Apple Saúde'}
        </option>)}
      </select></label>
      <button className="secondary" disabled={pending}>Registrar situação</button>{message&&<p role="status">{message}</p>}
    </form>
  </>;
}

function Complement({messages}:{messages:PlanningRow[]}) {
  const plans=messages.filter(row=>row.document.kind==='weekly_plan');
  const receipt=messages.filter(row=>row.document.kind==='distribution_receipt');
  return <section className="panel module-stack">
    <h2>Planejamento complementar</h2>
    {!plans.length&&<p>Nenhuma ficha complementar recebida para esta revisão.</p>}
    {plans.map(({id,document:plan})=>plan.kind==='weekly_plan'&&<details key={id} className="report insight-disclosure">
      <summary>Fichas do ChatGPT · Revisão {plan.revision}</summary><p className="report-body">{plan.notes}</p>
      {plan.sessions.map(session=><section key={session.id} className="panel">
        <h3>{fullDate(session.date)} · {session.objective}</h3><p>{session.muscle_groups.join(' · ')}</p>
        {session.estimated_duration_minutes&&<p>Duração estimada {session.estimated_duration_minutes} min</p>}
        {session.estimated_duration_minutes?<a href={'/area/hypertro-handoff?plan='+encodeURIComponent(id)+'&session='+encodeURIComponent(session.id)} download>Baixar ficha para revisão no Hypertro</a>:
          <p>Informe a duração estimada na próxima revisão para preparar a ficha do Hypertro.</p>}
        <ol>{session.exercises.map((exercise,index)=><li key={index}>
          <strong>{exercise.name}</strong> · {exercise.sets} séries de {exercise.repetitions} · {exercise.rest_seconds} s · RIR {exercise.rir}
          <p className="report-body">{exercise.load_guidance}{'\n'}{exercise.notes}</p>
        </li>)}</ol>
      </section>)}
    </details>)}
    {messages.map(({id,document:item})=>item.kind==='exception'&&<details key={id} className="report insight-disclosure">
      <summary>Recomendação excepcional · {item.session_id}</summary>
      <p className="report-body">{item.reason}</p><h3>Evidências</h3><p className="report-body">{item.evidence}</p>
      <h3>Proposta</h3><p className="report-body">{item.proposal}</p><h3>Impacto</h3><p className="report-body">{item.impact}</p>
    </details>)}
    {receipt.map(({id,document:item})=>item.kind==='distribution_receipt'&&<p key={id}>
      {item.session_id} · {item.hypertro_receipt?'Recibos informados para ATHLOS e Hypertro':'Distribuição parcial informada'}
    </p>)}
  </section>;
}

export function WeekTeaser({week,today}:{week?:Week;today:string}) {
  const planned=week?.sessions.filter(item=>item.kind==='coach'||item.kind==='strength_placeholder');
  const next=planned?.filter(item=>item.date&&item.date>=today).sort((a,b)=>a.date!.localeCompare(b.date!))[0];
  return <a href="#week" className="more-link panel">
    <span className="icon-tile"><Icon name="calendar"/></span><span><strong>Minha Semana</strong>
      <small>{next?.date?(next.date===today?'Hoje':fullDate(next.date))+' · '+next.title:week?'Semana recebida · Revisão '+week.revision:'Aguardando planilha vigente'}</small>
    </span><Icon name="chevron" size={17}/>
  </a>;
}

export function MyWeek({weeks,updates,messages,workouts,today,unavailable,exceptions,competitions}:{
  weeks:Week[];updates:Update[];messages:PlanningRow[];workouts:SportsRow[];today:string;unavailable:boolean;exceptions:DocumentState[];
  competitions:{event_date:string;title:string;objective:string|null}[];
}) {
  const [id,setId]=useState('');
  const current=weeks.find(item=>item.starts_on<=today&&item.ends_on>=today);
  const week=weeks.find(item=>item.id===id)??current??weeks[0];
  const observed=distinctWorkouts(workouts);
  return <div className="module-stack">
    {unavailable&&<p role="alert">O planejamento está temporariamente indisponível.</p>}
    {!current&&<section className="panel"><EmptyState title="Nenhuma planilha vigente" description={week?'A última semana recebida está disponível abaixo.':'A prescrição aparecerá após a primeira importação validada.'} icon="calendar"/></section>}
    {!!exceptions.length&&<section className="panel"><h2>Pendências de importação</h2><ul>{exceptions.map((item,index)=><li key={index}>
      {fullDate(item.imported_at)} · {item.reasons.map(reason=>({
        athlete_mismatch:'Identidade do atleta não validada',pdf_unreadable:'PDF ilegível',invalid_week:'Período não validado',
        conflicting_sessions:'Sessões conflitantes',overlapping_week:'Período sobreposto',revision_touches_started_days:'Revisão afeta dias já iniciados',
        unrecognized_source:'Origem não reconhecida',unknown_session:'Atividade não identificada',
      })[reason]??'Estrutura a conferir no documento original').filter((reason,i,all)=>all.indexOf(reason)===i).join(' · ')}
    </li>)}</ul></section>}
    {week&&<>
      <section className="panel insight-feature">
        <div className="insight-top"><span><Icon name="calendar" size={18}/> Prescrição do treinador</span><StatusIndicator>{week.id===current?.id?'Semana vigente':week.starts_on>today?'Semana futura':'Histórico'}</StatusIndicator></div>
        <label className="field">Semana e revisão<select value={week.id} onChange={event=>setId(event.target.value)}>
          {weeks.map(item=><option key={item.id} value={item.id}>{fullDate(item.starts_on)} – {fullDate(item.ends_on)} · Revisão {item.revision}</option>)}
        </select></label>
        <a href="/area/weekly-context" download>Baixar contexto da semana vigente para revisão</a>
      </section>
      <section className="module-stack">
        <h2>Agenda da semana</h2>
        {week.sessions.map((item,index)=>{
          const update=updates.find(row=>row.week_id===week.id&&row.session_index===index);
          return <details className="panel report insight-disclosure" key={week.id+':'+index}>
            <summary><span className="report-meta"><strong>{item.date&&fullDate(item.date)} · {item.title}</strong><small>{labels[item.kind]}</small></span>
              {(item.kind==='coach'||item.kind==='strength_placeholder')&&<StatusIndicator tone="neutral">{states[update?.state??'planned']}</StatusIndicator>}
            </summary>
            {!!item.blocks.length&&<section><h3>Blocos prescritos</h3><BlockList blocks={item.blocks}/></section>}
            <details className="report"><summary>Texto original</summary><p className="report-body">{item.original}</p></details>
            {(item.kind==='coach'||item.kind==='strength_placeholder')&&<Track week={week} index={index} item={item} athleteWorkouts={observed} update={update}/>}
          </details>;
        })}
        {competitions.filter(event=>event.event_date>=week.starts_on&&event.event_date<=week.ends_on).map((event,index)=>
          <article className="panel" key={index}><h3>{fullDate(event.event_date)} · {event.title}</h3><p>Competição · Calendário ATHLOS</p>{event.objective&&<p>{event.objective}</p>}</article>)}
      </section>
      <Complement messages={messages.filter(item=>item.week_id===week.id)}/>
    </>}
  </div>;
}
