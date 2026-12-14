'use client';

import {useActionState,useState} from 'react';
import {
  distinctWorkouts,maximumLoads,measurement,recordedAverage,recordedTotal,shiftedDay,sleepOnsetSpread,sport,workoutSummary,type SportsRow,
} from '../../src/domain/sports-summary.mjs';
import {BottomSheet,ChartCard,EmptyState,Icon,SectionHeader} from '../ui/premium';
import {resolvePeriod,rowsInWindow,type PeriodMode} from '../../src/domain/presentation-period.mjs';
import {series} from './overview';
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

function useSportPeriod(today:string) {
  const [mode,setMode]=useState<PeriodMode>('7');
  const [from,setFrom]=useState(shiftedDay(today,-6));
  const [to,setTo]=useState(today);
  const range=resolvePeriod(today,mode,from,to);
  const selector=<>
    <div className="segmented" role="group" aria-label="Período">
      {([['7','7 dias'],['30','30 dias'],['month','Mês'],['custom','Personalizado']] as const).map(([key,label])=>
        <button key={key} aria-pressed={mode===key} onClick={()=>setMode(key)}>{label}</button>)}
    </div>
    {mode==='custom'&&<div className="grid">
      <label className="field">De<input type="date" max={today} value={from} onChange={event=>setFrom(event.target.value)}/></label>
      <label className="field">Até<input type="date" max={today} value={to} onChange={event=>setTo(event.target.value)}/></label>
    </div>}
    {!range.valid&&<p role="status">Escolha um intervalo válido de até 366 dias.</p>}
  </>;
  function current<T extends {local_date:string}>(rows:T[]) {
    return range.valid ? rowsInWindow(rows,range.start,range.end):[];
  }
  function previous<T extends {local_date:string}>(rows:T[]) {
    return range.valid ? rowsInWindow(rows,range.previousStart,range.previousEnd):[];
  }
  return {selector,current,previous};
}

export function Performance({rows,today,events,unavailable}:{rows:SportsRow[];today:string;events:CalendarEvent[];unavailable:boolean}) {
  const [mode,setMode] = useState<typeof modes[number][0]>('running');
  const period = useSportPeriod(today);
  const records = distinctWorkouts(rows).filter(row=>sport(row)===mode);
  const current = period.current(records);
  const previous = period.previous(records);
  const loads = mode==='strength' ? maximumLoads(current) : new Map();
  const previousLoads = mode==='strength' ? maximumLoads(previous) : new Map();
  return <section className="panel">
    <SectionHeader title="Treinamento por modalidade" description="Sessões registradas e evolução no período."/>
    {unavailable && <p role="alert">Não foi possível carregar todo o histórico.</p>}
    <div className="filters" role="group" aria-label="Modalidade">
      {modes.map(([key,title])=><button key={key} aria-pressed={key===mode} className={key===mode?'selected':''} onClick={()=>setMode(key)}>{title}</button>)}
    </div>
    {period.selector}
    <div className="grid">{[current,previous].map((list,i)=>{
      const summary = workoutSummary(list);
      return <div className="result" key={i}>
        <span>{i===0?'Período atual':'Período anterior'}</span>
        <small>{summary.count?summary.count+' sessões registradas':'Sem sessões registradas'}</small>
        <small>Duração registrada {format(minutes(summary.duration),'min')}</small>
        {mode==='running' && <><small>Distância registrada {format(summary.distance,'km')} · {summary.distanceCount} sessões</small>
          <small>Pace ponderado {pace(summary.pace)} · {summary.paceCount} sessões</small></>}
        <small>FC média entre sessões {format(summary.heart,'bpm')}</small>
        {mode==='strength' && <small>Volume de carga registrado {format(summary.volume,'kg')}</small>}
      </div>;
    })}</div>
    {current.length>0&&<div className="module-stack sport-charts">
      {mode==='running' && <ChartCard title="Distância por sessão" unit="km" points={series(current,'workout','distanceKm',true)} bars/>}
      {mode==='strength' && <ChartCard title="Volume por sessão" unit="kg" points={series(current,'workout','volumeKg',true)} bars/>}
      {['football','calisthenics','other'].includes(mode) && <ChartCard title="Duração por sessão" unit="min"
        points={series(current,'workout','durationSec',true).map(point=>({...point,value:point.value/60}))} bars/>}
    </div>}
    {loads.size>0 && <><h3>Maior carga registrada por exercício</h3>
      <div className="data-table"><table><thead><tr><th>Exercício</th><th>Período atual</th><th>Período anterior</th></tr></thead>
        <tbody>{[...loads].map(([id,lift])=><tr key={id}><td>{lift.name}</td><td>{format(lift.kg,'kg')}</td>
          <td>{format(previousLoads.get(id)?.kg??null,'kg')}</td></tr>)}</tbody></table></div></>}
    <h3>Histórico do período</h3>
    {!current.length && <EmptyState title="Nenhuma sessão registrada no período" icon="sport"/>}
    {current.map(row=>{
      const activityName=label(row.data.name,row.source==='hypertro'?'Treino de musculação':label(row.data.type,'Atividade'));
      const duration=measurement(row.data.durationSec), heart=measurement(row.data.averageHeartRateBpm);
      return <article className="report activity-card" key={row.source+row.external_id}>
        <BottomSheet label={activityName} trigger={<><span className="icon-tile"><Icon name="sport" size={17}/></span>
          <span className="report-meta"><strong>{activityName}</strong><small>{dateLabel(row.local_date)} · {row.source==='hypertro'?'Sessão executada · Hypertro':'Sessão registrada · Apple Saúde'}</small></span>
          <Icon name="chevron" size={17}/></>}>
          <p>{dateLabel(row.local_date)} · {row.source==='hypertro'?'Treino executado no Hypertro':'Importado pelo Health Export Kit'}</p>
          {duration!==null&&<p>Duração {format(minutes(duration),'min')}</p>}
          {heart!==null&&<p>FC média {format(heart,'bpm')}</p>}
          {mode==='running'&&<dl>
            {measurement(row.data.distanceKm)!==null&&<><dt>Distância</dt><dd>{format(measurement(row.data.distanceKm),'km')}</dd></>}
            {measurement(row.data.averagePaceSecPerKm)!==null&&<><dt>Pace</dt><dd>{pace(measurement(row.data.averagePaceSecPerKm))}</dd></>}
            {measurement(row.data.averageSpeedKmh)!==null&&<><dt>Velocidade</dt><dd>{format(measurement(row.data.averageSpeedKmh),'km/h')}</dd></>}
            {measurement(row.data.elevationAscendedM)!==null&&<><dt>Ganho de elevação</dt><dd>{format(measurement(row.data.elevationAscendedM),'m')}</dd></>}
          </dl>}
          {Array.isArray(row.data.exercises)&&<ul>{row.data.exercises.map((exercise,index)=><li key={exercise.occurrenceId??exercise.id+'-'+index}>
            {exercise.name} · {exercise.sets.map((set:{weight_kg:number|null;reps:number|null})=>format(set.reps,'rep')+' × '+format(set.weight_kg,'kg')).join(' / ')}
          </li>)}</ul>}
        </BottomSheet>
      </article>;
    })}
    <h3>Metas e competições do calendário</h3>
    {!events.length && <p>Nenhuma meta ou competição registrada no período.</p>}
    {events.map(event=><p key={event.id}>{dateLabel(event.event_date)} · {event.title}</p>)}
  </section>;
}

export function Recovery({rows,samples,entries,today,unavailable}:{rows:SportsRow[];samples:SportsRow[];entries:RecoveryEntry[];today:string;unavailable:boolean}) {
  const windows=useSportPeriod(today);
  const workouts = distinctWorkouts(rows);
  const [message,action,pending] = useActionState(saveRecovery,'');
  return <section className="panel">
    <SectionHeader title="Sinais de recuperação" description="Sono, séries cardíacas e percepção do atleta."/>
    {unavailable && <p role="alert">Não foi possível carregar todo o histórico.</p>}
    {windows.selector}
    <div className="grid">{[windows.current,windows.previous].map((window,i)=>{
      const period = window(rows);
      const diary = window(entries);
      const sleep = period.filter(row=>row.kind==='sleep');
      const sleepDays = [...new Set(sleep.map(row=>row.local_date))];
      const nightly = sleepDays.map(day=>recordedTotal(sleep.filter(row=>row.local_date===day).map(row=>measurement(row.data.asleepSec))));
      const known = nightly.filter((value):value is number=>value!==null);
      const spread = known.length>=2?Math.max(...known)-Math.min(...known):null;
      return <div className="result" key={i}>
        <span>{i===0?'Período atual':'Período anterior'}</span>
        <small>Sono médio registrado {format(minutes(recordedAverage(nightly)),'min')} · {known.length} dias com duração</small>
        <small>Variação da duração do sono {format(minutes(spread),'min')}</small>
        <small>Variação do horário de início {format(sleepOnsetSpread(sleep),'min')}</small>
        <small>HRV diária média {format(recordedAverage(period.filter(r=>r.kind==='hrv').map(r=>measurement(r.data.value))),'ms')}</small>
        <small>FC de repouso média {format(recordedAverage(period.filter(r=>r.kind==='resting_hr').map(r=>measurement(r.data.value))),'bpm')}</small>
        <small>Fadiga média {format(recordedAverage(diary.map(item=>item.fatigue)),'/ 5')}</small>
        <small>Esforço percebido médio {format(recordedAverage(diary.map(item=>item.exertion)),'/ 10')}</small>
        <small>Duração de treinos registrada {format(minutes(workoutSummary(window(workouts)).duration),'min')}</small>
        <small>Passos registrados {format(recordedTotal(period.filter(r=>r.kind==='movement').map(r=>measurement(r.data.steps))))}</small>
        <small>Distância diária registrada {format(recordedTotal(period.filter(r=>r.kind==='movement').map(r=>measurement(r.data.distanceKm))),'km')}</small>
      </div>;
    })}</div>
    <div className="charts-grid sport-charts">
      <ChartCard title="Duração do sono" unit="min" points={series(windows.current(rows),'sleep','asleepSec',true)} tone="sleep"/>
      <ChartCard title="HRV diária" unit="ms" points={series(windows.current(rows),'hrv','value',true)} tone="water"/>
      <ChartCard title="HRV pontual · SDNN" unit="ms" points={series(windows.current(samples),'hrv_sample','value',true)} tone="water"/>
      <ChartCard title="FC de repouso" unit="bpm" points={series(windows.current(rows),'resting_hr','value',true)} tone="heart"/>
    </div>
    <h3>Histórico de sono e sinais de recuperação</h3>
    {windows.current(rows).filter(row=>['sleep','hrv','resting_hr'].includes(row.kind)).map(row=><details className="report" key={row.kind+row.external_id}>
      <summary>{dateLabel(row.local_date)} · {row.kind==='sleep'?'Sono '+format(minutes(measurement(row.data.asleepSec)),'min'):
        row.kind==='hrv'?'HRV '+format(measurement(row.data.value),'ms'):'FC de repouso '+format(measurement(row.data.value),'bpm')}</summary>
      <p>Health Export Kit · {row.timezone}</p>
      {row.started_at&&row.ended_at&&<p>{row.started_at.slice(11,16)}–{row.ended_at.slice(11,16)} UTC</p>}
      {Array.isArray(row.data.stages)&&row.data.stages.length>0&&<div className="sleep-stages" aria-label="Estágios registrados em sequência">
        {row.data.stages.map((stage,i)=><span key={i} title={stage.stage+' · '+format(minutes(measurement(stage.durationSec)),'min')}
          style={{flexGrow:Math.max(0,measurement(stage.durationSec)??0)}}/>)}
      </div>}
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
    {windows.current(entries).map(row=><p key={row.local_date}>{dateLabel(row.local_date)} · Fadiga {format(row.fatigue)} · Esforço {format(row.exertion)}{row.discomfort&&' · '+row.discomfort}</p>)}
  </section>;
}
