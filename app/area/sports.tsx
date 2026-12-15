'use client';

import {useActionState,useEffect,useState} from 'react';
import {
  distinctWorkouts,maximumLoads,measurement,recordedAverage,recordedTotal,shiftedDay,sleepOnsetSpread,sport,workoutSummary,type SportsRow,
} from '../../src/domain/sports-summary.mjs';
import {BottomSheet,EmptyState,Icon,SectionHeader} from '../ui/premium';
import {useHistoryPeriod,WindowChart} from './history-period';
import {series} from './overview';
import type {CalendarEvent} from './planning';
import {saveRecovery} from './recovery-actions';
import {paceLabel as pace} from '../ui/format';
import {areaLink,useAreaLocation} from './location';
import {workoutKey} from '../../src/domain/schedule';
import {readableDiaryNote} from '../../src/domain/recovery-note.mjs';

export type RecoveryEntry = {local_date:string;fatigue:number|null;exertion:number|null;discomfort:string|null};
const modes = [['running','Corrida'],['strength','Musculação'],['football','Futebol'],['calisthenics','Calistenia'],['other','Outras atividades']] as const;
const format = (value:number|null,unit='')=>value===null?'—':value.toLocaleString('pt-BR',{maximumFractionDigits:1})+(unit?' '+unit:'');
const minutes = (value:number|null)=>value===null?null:value/60;
const label = (value:unknown,fallback:string)=>typeof value==='string'?value:fallback;
const dateLabel = (value:string)=>value.split('-').reverse().join('/');

export function Performance({today,events,revision,unavailable}:{today:string;events:CalendarEvent[];revision:string;unavailable:boolean}) {
  const [mode,setMode] = useState<typeof modes[number][0]>('running');
  const [exercise,setExercise]=useState('');
  const [exerciseSearch,setExerciseSearch]=useState('');
  const [visible,setVisible]=useState(24);
  const location=useAreaLocation();
  const focusedKey=location.params.get('workout');
  const date=location.params.get('date')??undefined;
  const period=useHistoryPeriod(today,'performance',revision,'7',date);
  const {rows}=period.data;
  const focused=rows.find(row=>workoutKey(row)===focusedKey);
  useEffect(()=>{if(focused)setMode(sport(focused));},[focused]);
  const records = distinctWorkouts(rows).filter(row=>sport(row)===mode);
  const current = period.current(records);
  const previous = period.previous(records);
  const loads = mode==='strength' ? maximumLoads(current) : new Map();
  const previousLoads = mode==='strength' ? maximumLoads(previous) : new Map();
  const matching=[...loads].filter(([,lift])=>lift.name.toLocaleLowerCase('pt-BR').includes(exerciseSearch.trim().toLocaleLowerCase('pt-BR')));
  const selected=matching.some(([id])=>id===exercise)?exercise:matching[0]?.[0];
  const progression=selected?current.flatMap(row=>{
    const peak=maximumLoads([row]).get(selected)?.kg;
    return peak===undefined?[]:[{date:row.local_date,value:peak}];
  }).sort((a,b)=>a.date.localeCompare(b.date)):[];
  const calendar=period.current(events.map(event=>({...event,local_date:event.event_date})));
  return <section className="panel">
    <SectionHeader title="Treinamento por modalidade"/>
    {date&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&<a href={areaLink('calendar',{date})}>Voltar à data na Agenda</a>}
    {unavailable && <p role="alert">Não foi possível carregar todo o histórico.</p>}
    <div className="filters" role="group" aria-label="Modalidade">
      {modes.map(([key,title])=><button key={key} aria-pressed={key===mode} className={key===mode?'selected':''} onClick={()=>{setMode(key);setVisible(24);}}>{title}</button>)}
    </div>
    {period.selector}
    {period.ready&&<>
    <div className="grid">{(period.range.previousStart?[current,previous]:[current]).map((list,i)=>{
      const summary = workoutSummary(list);
      return <div className="result" key={i}>
        <span>{i?'Período anterior':period.mode==='all'?'Histórico completo':'Período selecionado'}</span>
        <small>{summary.count?summary.count+' sessões registradas':'Sem sessões registradas'}</small>
        <small>Duração registrada {format(minutes(summary.duration),'min')}</small>
        {mode==='running' && <><small>Distância registrada {format(summary.distance,'km')} · {summary.distanceCount} sessões</small>
          <small>Ritmo ponderado {pace(summary.pace)} · {summary.paceCount} sessões</small></>}
        <small>FC média entre sessões {format(summary.heart,'bpm')}</small>
        {mode==='strength' && <small>Volume de carga registrado {format(summary.volume,'kg')}</small>}
      </div>;
    })}</div>
    {current.length>0&&<details className="report"><summary>Gráficos do período</summary><div className="module-stack sport-charts">
      {mode==='running' && <WindowChart title="Distância de corrida registrada" days={period.chartDays} method="sum" unit="km" points={series(current,'workout','distanceKm',true)} bars/>}
      {mode==='running' && current.some(row=>measurement(row.data.averageHeartRateBpm)!==null) &&
        <WindowChart title="FC média registrada na corrida" days={period.chartDays} method="avg" unit="bpm"
          points={series(current,'workout','averageHeartRateBpm',true)} tone="heart"/>}
      {mode==='strength' && <WindowChart title="Volume de carga registrado" days={period.chartDays} method="sum" unit="kg" points={series(current,'workout','volumeKg',true)} bars/>}
      {['football','calisthenics','other'].includes(mode) && <WindowChart title="Duração registrada" days={period.chartDays} method="sum" unit="min"
        points={series(current,'workout','durationSec',true).map(point=>({...point,value:point.value/60}))} bars/>}
    </div></details>}
    {loads.size>0 && <details className="report"><summary>Cargas realizadas por exercício</summary>
      <label className="field">Buscar exercício<input type="search" value={exerciseSearch} onChange={event=>setExerciseSearch(event.target.value)}/></label>
      {!matching.length&&<p>Nenhum exercício corresponde à busca.</p>}
      {!!matching.length&&<>
      <label className="field">Evolução por exercício<select value={selected??''} onChange={event=>setExercise(event.target.value)}>
        {matching.map(([id,lift])=><option key={id} value={id}>{lift.name}</option>)}
      </select></label>
      {progression.length>0&&<p>Última execução no período · {dateLabel(progression.at(-1)!.date)} · {format(progression.at(-1)!.value,'kg')}</p>}
      <WindowChart title={loads.get(selected??'')?.name??'Carga registrada'} days={period.chartDays} method="max" unit="kg" points={progression}/>
      <div className="data-table"><table><thead><tr><th>Exercício</th><th>Período selecionado</th>{period.range.previousStart&&<th>Período anterior</th>}</tr></thead>
        <tbody>{matching.map(([id,lift])=><tr key={id}><td>{lift.name}</td><td>{format(lift.kg,'kg')}</td>
          {period.range.previousStart&&<td>{format(previousLoads.get(id)?.kg??null,'kg')}</td>}</tr>)}</tbody></table></div></>}
    </details>}
    <h3>Histórico do período</h3>
    {!current.length && <EmptyState title="Nenhuma sessão registrada no período" icon="sport"/>}
    {[...(focused&&sport(focused)===mode&&!current.includes(focused)?[focused]:[]),...current.slice(0,visible)].map(row=>{
      const activityName=label(row.data.name,row.source==='hypertro'?'Treino de musculação':label(row.data.type,'Atividade'));
      const duration=measurement(row.data.durationSec), heart=measurement(row.data.averageHeartRateBpm);
      return <article className="report activity-card" key={row.source+row.external_id}>
        <BottomSheet label={activityName} openOnLoad={workoutKey(row)===focusedKey} trigger={<><span className="icon-tile"><Icon name="sport" size={17}/></span>
          <span className="report-meta"><strong>{activityName}</strong><small>{dateLabel(row.local_date)} · {row.source==='hypertro'?'Sessão executada · Hypertro':'Sessão registrada · Apple Saúde'}</small></span>
          <Icon name="chevron" size={17}/></>}>
          <p>{dateLabel(row.local_date)} · {row.source==='hypertro'?'Treino executado no Hypertro':'Importado pelo Health Export Kit'}</p>
          {duration!==null&&<p>Duração {format(minutes(duration),'min')}</p>}
          {heart!==null&&<p>FC média {format(heart,'bpm')}</p>}
          {mode==='running'&&<dl>
            {measurement(row.data.distanceKm)!==null&&<><dt>Distância</dt><dd>{format(measurement(row.data.distanceKm),'km')}</dd></>}
            {measurement(row.data.averagePaceSecPerKm)!==null&&<><dt>Ritmo</dt><dd>{pace(measurement(row.data.averagePaceSecPerKm))}</dd></>}
            {measurement(row.data.averageSpeedKmh)!==null&&<><dt>Velocidade</dt><dd>{format(measurement(row.data.averageSpeedKmh),'km/h')}</dd></>}
            {measurement(row.data.elevationAscendedM)!==null&&<><dt>Ganho de elevação</dt><dd>{format(measurement(row.data.elevationAscendedM),'m')}</dd></>}
          </dl>}
          {Array.isArray(row.data.exercises)&&<ul>{row.data.exercises.map((exercise,index)=><li key={exercise.occurrenceId??exercise.id+'-'+index}>
            {exercise.name} · {exercise.sets.map((set:{weight_kg:number|null;reps:number|null})=>format(set.reps,'rep')+' × '+format(set.weight_kg,'kg')).join(' / ')}
          </li>)}</ul>}
        </BottomSheet>
      </article>;
    })}
    {current.length>visible&&<button className="secondary" type="button" onClick={()=>setVisible(n=>n+24)}>Mostrar mais sessões</button>}
    <h3>Metas e competições do calendário</h3>
    {!calendar.length && <p>Nenhuma meta ou competição registrada no período.</p>}
    {calendar.map(event=><p key={event.id}>{dateLabel(event.event_date)} · {event.title}{event.result?' · '+event.result:''}</p>)}
    </>}
  </section>;
}

function nightlySleep(rows:SportsRow[]) {
  const nights=new Map<string,number>();
  for(const row of rows){
    const seconds=row.kind==='sleep'?measurement(row.data.asleepSec):null;
    if(seconds!==null) nights.set(row.local_date,(nights.get(row.local_date)??0)+seconds);
  }
  return [...nights.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([date,value])=>({date,value}));
}

export function Recovery({today,revision}:{today:string;revision:string}) {
  const [visible,setVisible]=useState(24);
  const [diaryRevision,setDiaryRevision]=useState(0);
  const [message,action,pending] = useActionState(async (previous:string,form:FormData)=>{
    const result=await saveRecovery(previous,form);
    setDiaryRevision(value=>value+1);
    return result;
  },'');
  const windows=useHistoryPeriod(today,'recovery',revision+'|'+diaryRevision);
  const {rows,samples,entries}=windows.data;
  const workouts = distinctWorkouts(rows);
  const observed=windows.current(rows).filter(row=>['sleep','hrv','resting_hr'].includes(row.kind));
  const recordedSleep=nightlySleep(windows.current(rows));
  const latestSignals=[
    ['Sono',recordedSleep.map(row=>({...row,value:row.value/60})),'min'],
    ['HRV',series(windows.current(rows),'hrv','value'),'ms'],
    ['FC de repouso',series(windows.current(rows),'resting_hr','value'),'bpm'],
  ] as const;
  return <section className="panel">
    <SectionHeader title="Sinais de recuperação" description="Sono, séries cardíacas e percepção do atleta."/>
    {windows.selector}
    {windows.ready&&<div className="metric-grid recovery-grid">
      {latestSignals.map(([name,points,unit])=>{
        const latest=points.at(-1);
        const baseline=recordedAverage(points.slice(0,-1).map(row=>row.value));
        return <div className="result" key={name}><span>{name}</span>
          <strong>{latest?format(latest.value,unit):'Sem registros'}</strong>
          {latest&&<small>{dateLabel(latest.date)}{latest.date<shiftedDay(today,-6)&&' · Sem medição recente'}</small>}
          {points.length>=4&&baseline!==null&&<small>Média das {points.length-1} medições anteriores · {format(baseline,unit)}</small>}
        </div>;
      })}
    </div>}
    <details className="report"><summary>Registrar como me sinto</summary>
      <form action={action}>
        <label className="field">Data<input name="date" type="date" max={today} defaultValue={today} required/></label>
        <label className="field">Cansaço geral<select name="fatigue"><option value="">Selecionar</option>
          {['Muito baixo','Baixo','Moderado','Alto','Muito alto'].map((label,i)=><option key={label} value={i+1}>{i+1} · {label}</option>)}
        </select></label>
        <label className="field">Esforço percebido (1–10)<input name="exertion" type="number" min={1} max={10}/></label>
        <div className="grid fields">
          {([['legs','Peso nas pernas'],['sleep_quality','Sono percebido'],['readiness','Disposição']] as const).map(([key,label])=><label className="field" key={key}>{label}
            <select name={key}><option value="">Selecionar</option>{(key==='legs'?['Leve','Moderado','Forte']:['Baixo','Regular','Bom']).map(value=><option key={value}>{value}</option>)}</select>
          </label>)}
        </div>
        <label className="field">Dor ou desconforto<input name="discomfort" maxLength={260}/></label>
        <label className="field">Local da dor<input name="pain_site" maxLength={100}/></label>
        <label className="field">Observações<textarea name="notes" maxLength={450}/></label>
        <small>Salvar na mesma data atualiza o registro daquele dia.</small>
        <button className="primary" disabled={pending}>Salvar registro</button>
      </form>
    </details>
    {message&&<p role="status">{message}</p>}
    {windows.ready&&<>
    <div className="grid">{(windows.range.previousStart?[windows.current,windows.previous]:[windows.current]).map((window,i)=>{
      const period = window(rows);
      const diary = window(entries);
      const sleep = period.filter(row=>row.kind==='sleep');
      const known=nightlySleep(sleep).map(item=>item.value);
      const spread = known.length>=2?Math.max(...known)-Math.min(...known):null;
      return <div className="result" key={i}>
        <span>{i?'Período anterior':windows.mode==='all'?'Histórico completo':'Período selecionado'}</span>
        <small>Sono médio registrado {format(minutes(recordedAverage(known)),'min')} · {known.length} dias com duração</small>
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
      <WindowChart title="Duração do sono por noite" days={windows.chartDays} method="avg" unit="min" points={recordedSleep.map(item=>({...item,value:item.value/60}))} tone="sleep"/>
      <WindowChart title="HRV diária" days={windows.chartDays} method="avg" unit="ms" points={series(windows.current(rows),'hrv','value',true)} tone="water"/>
      {windows.pointSamples&&<WindowChart title="HRV pontual · SDNN" days={windows.chartDays} method="avg" unit="ms" points={series(windows.current(samples),'hrv_sample','value',true)} tone="water"/>}
      <WindowChart title="FC de repouso" days={windows.chartDays} method="avg" unit="bpm" points={series(windows.current(rows),'resting_hr','value',true)} tone="heart"/>
      <WindowChart title="Duração de treinos registrada" days={windows.chartDays} method="sum" unit="min" bars
        points={series(windows.current(workouts),'workout','durationSec',true).map(point=>({...point,value:point.value/60}))}/>
    </div>
    <h3>Histórico de sono e sinais de recuperação</h3>
    {observed.slice(0,visible).map(row=><details className="report" key={row.kind+row.external_id}>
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
    {observed.length>visible&&<button className="secondary" type="button" onClick={()=>setVisible(n=>n+24)}>Mostrar mais registros</button>}
    </>}
    {windows.current(entries).length>0&&<details className="report"><summary>Diário de recuperação</summary>
      {windows.current(entries).slice(0,visible).map(row=><div key={row.local_date}><p>{dateLabel(row.local_date)} · Fadiga {format(row.fatigue)} · Esforço {format(row.exertion)}</p>
        {row.discomfort&&<p className="report-body">{readableDiaryNote(row.discomfort)}</p>}</div>)}
    </details>}
  </section>;
}
