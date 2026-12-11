'use client';

import {useActionState,useState} from 'react';
import {
  distinctWorkouts,inPeriod,maximumLoads,measurement,recordedAverage,recordedTotal,shiftedDay,sleepOnsetSpread,sport,workoutSummary,type SportsRow,
} from '../../src/domain/sports-summary.mjs';
import type {CalendarEvent} from './planning';
import {saveRecovery} from './recovery-actions';

export type RecoveryEntry = {local_date:string;fatigue:number|null;exertion:number|null;discomfort:string|null};
const modes = [['running','Corrida'],['strength','Musculação'],['football','Futebol'],['calisthenics','Calistenia'],['other','Outras atividades']] as const;
const format = (value:number|null,unit='')=>value===null?'—':value.toLocaleString('pt-BR',{maximumFractionDigits:1})+(unit?' '+unit:'');
const minutes = (value:number|null)=>value===null?null:value/60;
function pace(value:number|null) {
  if (value===null) return '—';
  const seconds = Math.round(value);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' min/km';
}
const label = (value:unknown,fallback:string)=>typeof value==='string'?value:fallback;
const dateLabel = (value:string)=>value.split('-').reverse().join('/');

function PeriodChooser({days,onChange}:{days:number;onChange:(days:number)=>void}) {
  return <label className="field">Período
    <select value={days} onChange={event=>onChange(Number(event.target.value))}>
      <option value={7}>Últimos 7 dias</option><option value={30}>Últimos 30 dias</option>
    </select>
  </label>;
}

export function Performance({rows,today,events,unavailable}:{rows:SportsRow[];today:string;events:CalendarEvent[];unavailable:boolean}) {
  const [mode,setMode] = useState<typeof modes[number][0]>('running');
  const [days,setDays] = useState(7);
  const records = distinctWorkouts(rows).filter(row=>sport(row)===mode);
  const current = inPeriod(records,today,days);
  const previous = inPeriod(records,shiftedDay(today,-days),days);
  const loads = mode==='strength' ? maximumLoads(current) : new Map();
  const previousLoads = mode==='strength' ? maximumLoads(previous) : new Map();
  return <section className="panel">
    <h2>Desempenho esportivo</h2>
    {unavailable && <p role="alert">Não foi possível carregar todo o histórico.</p>}
    <div className="filters" role="group" aria-label="Modalidade">
      {modes.map(([key,title])=><button key={key} aria-pressed={key===mode} className={key===mode?'selected':''} onClick={()=>setMode(key)}>{title}</button>)}
    </div>
    <PeriodChooser days={days} onChange={setDays} />
    <div className="grid">{[current,previous].map((list,i)=>{
      const summary = workoutSummary(list);
      return <div className="result" key={i}>
        <span>{i===0?'Período atual':'Período anterior'}</span>
        <small>{summary.count} sessões registradas</small>
        <small>Duração registrada {format(minutes(summary.duration),'min')}</small>
        {mode==='running' && <><small>Distância registrada {format(summary.distance,'km')} · {summary.distanceCount} sessões</small>
          <small>Pace ponderado {pace(summary.pace)} · {summary.paceCount} sessões</small></>}
        <small>FC média entre sessões {format(summary.heart,'bpm')}</small>
        {mode==='strength' && <small>Volume de carga registrado {format(summary.volume,'kg')}</small>}
      </div>;
    })}</div>
    {loads.size>0 && <><h3>Maior carga registrada por exercício</h3>
      <div className="data-table"><table><thead><tr><th>Exercício</th><th>Período atual</th><th>Período anterior</th></tr></thead>
        <tbody>{[...loads].map(([id,lift])=><tr key={id}><td>{lift.name}</td><td>{format(lift.kg,'kg')}</td>
          <td>{format(previousLoads.get(id)?.kg??null,'kg')}</td></tr>)}</tbody></table></div></>}
    <h3>Histórico do período</h3>
    {!current.length && <p>Nenhuma sessão registrada no período.</p>}
    {current.map(row=><details className="report" key={row.source+row.external_id}>
      <summary>{dateLabel(row.local_date)} · {label(row.data.name,label(row.data.type,'Atividade'))}</summary>
      <p>{row.source==='hypertro'?'Hypertro':'Health Export Kit'} · duração {format(minutes(measurement(row.data.durationSec)),'min')} · FC {format(measurement(row.data.averageHeartRateBpm),'bpm')}</p>
      {mode==='running' && <p>Pace {pace(measurement(row.data.averagePaceSecPerKm))} · velocidade {format(measurement(row.data.averageSpeedKmh),'km/h')} · ganho de elevação {format(measurement(row.data.elevationAscendedM),'m')}</p>}
      {Array.isArray(row.data.exercises) && <ul>{row.data.exercises.map(exercise=><li key={exercise.occurrenceId}>
        {exercise.name} · {exercise.sets.map((set:{weight_kg:number|null;reps:number|null})=>format(set.reps,'rep')+' × '+format(set.weight_kg,'kg')).join(' / ')}
      </li>)}</ul>}
    </details>)}
    <h3>Metas e competições do calendário</h3>
    {!events.length && <p>Nenhuma meta ou competição registrada no período.</p>}
    {events.map(event=><p key={event.id}>{dateLabel(event.event_date)} · {event.title}</p>)}
  </section>;
}

export function Recovery({rows,entries,today,unavailable}:{rows:SportsRow[];entries:RecoveryEntry[];today:string;unavailable:boolean}) {
  const [days,setDays] = useState(7);
  const workouts = distinctWorkouts(rows);
  const [message,action,pending] = useActionState(saveRecovery,'');
  return <section className="panel">
    <h2>Recuperação</h2>
    {unavailable && <p role="alert">Não foi possível carregar todo o histórico.</p>}
    <PeriodChooser days={days} onChange={setDays} />
    <div className="grid">{[today,shiftedDay(today,-days)].map((end,i)=>{
      const period = inPeriod(rows,end,days);
      const diary = inPeriod(entries,end,days);
      const sleep = period.filter(row=>row.kind==='sleep');
      const sleepDays = [...new Set(sleep.map(row=>row.local_date))];
      const nightly = sleepDays.map(day=>recordedTotal(sleep.filter(row=>row.local_date===day).map(row=>measurement(row.data.asleepSec))));
      const known = nightly.filter((value):value is number=>value!==null);
      const spread = known.length>=2?Math.max(...known)-Math.min(...known):null;
      return <div className="result" key={end}>
        <span>{i===0?'Período atual':'Período anterior'}</span>
        <small>Sono médio registrado {format(minutes(recordedAverage(nightly)),'min')} · {known.length} dias com duração</small>
        <small>Variação da duração do sono {format(minutes(spread),'min')}</small>
        <small>Variação do horário de início {format(sleepOnsetSpread(sleep),'min')}</small>
        <small>HRV diária média {format(recordedAverage(period.filter(r=>r.kind==='hrv').map(r=>measurement(r.data.value))),'ms')}</small>
        <small>FC de repouso média {format(recordedAverage(period.filter(r=>r.kind==='resting_hr').map(r=>measurement(r.data.value))),'bpm')}</small>
        <small>Fadiga média {format(recordedAverage(diary.map(item=>item.fatigue)),'/ 5')}</small>
        <small>Esforço percebido médio {format(recordedAverage(diary.map(item=>item.exertion)),'/ 10')}</small>
        <small>Duração de treinos registrada {format(minutes(workoutSummary(inPeriod(workouts,end,days)).duration),'min')}</small>
        <small>Passos registrados {format(recordedTotal(period.filter(r=>r.kind==='movement').map(r=>measurement(r.data.steps))))}</small>
        <small>Distância diária registrada {format(recordedTotal(period.filter(r=>r.kind==='movement').map(r=>measurement(r.data.distanceKm))),'km')}</small>
      </div>;
    })}</div>
    <h3>Histórico de sono e sinais de recuperação</h3>
    {inPeriod(rows,today,days).filter(row=>['sleep','hrv','resting_hr'].includes(row.kind)).map(row=><details className="report" key={row.kind+row.external_id}>
      <summary>{dateLabel(row.local_date)} · {row.kind==='sleep'?'Sono '+format(minutes(measurement(row.data.asleepSec)),'min'):
        row.kind==='hrv'?'HRV '+format(measurement(row.data.value),'ms'):'FC de repouso '+format(measurement(row.data.value),'bpm')}</summary>
      <p>Health Export Kit · {row.timezone}</p>
      {Array.isArray(row.data.stages) && <ul>{row.data.stages.map((stage,i)=><li key={i}>{stage.stage} · {format(minutes(measurement(stage.durationSec)),'min')}</li>)}</ul>}
    </details>)}
    <h3>Registro voluntário</h3>
    <p>Salvar na mesma data substitui os campos do registro diário.</p>
    <form action={action}>
      <label className="field">Data<input name="date" type="date" defaultValue={today} required /></label>
      <label className="field">Fadiga percebida (1–5)<input name="fatigue" type="number" min={1} max={5} /></label>
      <label className="field">Esforço percebido (1–10)<input name="exertion" type="number" min={1} max={10} /></label>
      <label className="field">Dores ou desconfortos<textarea name="discomfort" maxLength={1000} /></label>
      <button className="primary" disabled={pending}>Salvar registro</button>
      {message && <p role="status">{message}</p>}
    </form>
    {inPeriod(entries,today,days).map(row=><p key={row.local_date}>{dateLabel(row.local_date)} · Fadiga {format(row.fatigue)} · Esforço {format(row.exertion)}{row.discomfort&&' · '+row.discomfort}</p>)}
  </section>;
}
