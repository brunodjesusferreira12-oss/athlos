import {fullDate,number,shortDate} from '../ui/format';
import {Icon,MetricCard,SectionHeader,type Point} from '../ui/premium';
import {recordedEnergy,type DailyEnergy} from '../../src/domain/health-import.mjs';
import {distinctWorkouts,inPeriod,measurement,recordedTotal,shiftedDay,sport,workoutSummary,type SportsRow} from '../../src/domain/sports-summary.mjs';
import type {Report} from './reports';
import type {CalendarEvent} from './planning';
import {sportName,workoutKey} from '../../src/domain/schedule';
import {areaLink} from './links';
import type {ReactNode} from 'react';

export type Weight = {id:string;measured_at:string;weight_kg:number};
export function series(rows:SportsRow[],kind:SportsRow['kind'],field:string,pointInTime=false):Point[] {
  return rows.filter(row=>row.kind===kind).flatMap(row=>{
    const value=measurement(row.data[field]);
    return value===null?[]:[{date:pointInTime?(row.started_at??row.local_date):row.local_date,value:kind==='sleep'?value/60:value}];
  }).sort((a,b)=>a.date.localeCompare(b.date));
}
function recently(points:Point[],today:string) {
  return points.filter(point=>point.date.slice(0,10)>=shiftedDay(today,-6)&&point.date.slice(0,10)<=today);
}
function change(points:Point[],unit:string) {
  if (points.length<2) return undefined;
  const delta=points.at(-1)!.value-points[0].value;
  return (delta>0?'+':'')+number(delta)+' '+unit+' · 7 dias';
}
export function Overview({weights,energy,rows,reports,events,today,unavailable,attention,recommendations,training}:{
  weights:Weight[];energy:DailyEnergy[];rows:SportsRow[];reports:Report[];events:CalendarEvent[];
  today:string;unavailable:boolean;attention:number;recommendations:{evidence:string;suggestion:string}[];training:ReactNode;
}) {
  const weightPoints=weights.map(item=>({date:item.measured_at,value:item.weight_kg})).reverse();
  const energyPoints=energy.flatMap(row=>{const value=recordedEnergy(row);return value===null?[]:[{date:row.local_date,value}];}).reverse();
  const sleepValues=series(rows,'sleep','asleepSec');
  const sleep=[...new Set(sleepValues.map(row=>row.date))].map(date=>({date,value:recordedTotal(sleepValues.filter(row=>row.date===date).map(row=>row.value))!}));
  const hrv=series(rows,'hrv','value');
  const heart=series(rows,'resting_hr','value');
  const daily=reports.find(report=>report.kind==='daily');
  const latestEnergy=energy[0];
  const week=inPeriod(distinctWorkouts(rows),today,7);
  const todayWorkouts=week.filter(row=>row.local_date===today);
  const competition=events.find(event=>event.kind==='competition');
  const recovery=[['Sono',sleep,'min','moon','sleep'],['HRV diária',hrv,'ms','pulse','water'],
    ['FC de repouso',heart,'bpm','heart','heart']] as const;
  const recent=recovery.some(([,points])=>recently(points,today).length);
  const summary=daily?.details.presentation?.summary??daily?.details.sections?.executive_summary;
  const usefulRecommendations=recommendations.filter(row=>!row.evidence.startsWith('Sem observações'));

  return <>
    {unavailable&&<p role="alert">Parte dos dados está temporariamente indisponível.</p>}
    {daily&&<section className="panel day-brief daily-publication">
      <header><h2>{daily.period_end===today?'Análise de hoje':'Última análise diária'}</h2></header>
      <div className="day-report"><strong>{daily.title}</strong><small>{fullDate(daily.period_end)} · Revisão {daily.revision}</small>
        {summary&&<p>{summary}</p>}
      </div>
      {!!daily.details.recommendations?.length&&<ul>{daily.details.recommendations.slice(0,2).map((item,i)=><li key={i}>{item}</li>)}</ul>}
      <a href={areaLink('reports',{report:daily.id})} className="primary">Ler análise integral <Icon name="arrow" size={17}/></a>
    </section>}
    {training}
    <section className="panel day-recovery">
      <SectionHeader title="Recuperação"><a href="#recovery" className="section-link">Ver detalhes <Icon name="chevron" size={14}/></a></SectionHeader>
      {!recent&&<p>Sem medições de recuperação nos últimos sete dias.</p>}
      <div className="metric-grid recovery-grid">{recovery.map(([label,points,unit,icon,tone])=>{
        const last=points.at(-1);
        return <MetricCard key={label} label={label} value={last?.value??null} unit={unit} icon={icon} tone={tone} detail={last?shortDate(last.date):'Sem registros'}/>;
      })}</div>
    </section>
    {(attention>0||usefulRecommendations.length>0)&&<section className="panel day-brief">
      <header><h2>Atenção hoje</h2></header>
      {usefulRecommendations.slice(0,1).map(row=><p key={row.evidence}>{row.evidence} <a href="#recovery">Ver diário</a></p>)}
      {attention>0&&<a href="#week">{attention===1?'Uma adaptação aguarda':'Adaptações aguardam'} aprovação</a>}
    </section>}
    <section className="panel day-brief">
      <header><h2>Realizado hoje</h2><a href="#sports">Desempenho</a></header>
      {!todayWorkouts.length&&<p>Sem atividades registradas para hoje.</p>}
      {todayWorkouts.map(row=><a className="day-activity" key={workoutKey(row)} href={areaLink('sports',{date:today,workout:workoutKey(row)})}>
        <span><strong>{String(row.data.name??sportName[sport(row)])}</strong><small>{row.source==='hypertro'?'Hypertro':'Apple Saúde'}</small></span>
        <Icon name="chevron" size={16}/>
      </a>)}
      {competition&&<a className="day-activity" href={areaLink('calendar',{date:competition.event_date})}>
        <span><strong>{competition.title}</strong><small>Próxima competição · {shortDate(competition.event_date)}</small></span><Icon name="chevron" size={16}/>
      </a>}
    </section>
    <details className="panel report"><summary>Resumo de treino, peso e energia</summary>
      <p>Últimos 7 dias · {week.length?week.length+' sessões registradas':'Sem sessões registradas'}
        {week.some(row=>sport(row)==='running')&&' · '+number(workoutSummary(week.filter(row=>sport(row)==='running')).distance)+' km de corrida'}</p>
      <div className="metric-grid">
        <MetricCard label="Peso corporal" value={weightPoints.at(-1)?.value??null} unit="kg" icon="scale"
          detail={change(recently(weightPoints,today),'kg')??(weightPoints.length?fullDate(weightPoints.at(-1)!.date):'Sem pesagens')}/>
        <MetricCard label="Energia registrada" value={latestEnergy?recordedEnergy(latestEnergy):null} unit="kcal" icon="energy" tone="energy"
          detail={latestEnergy?fullDate(latestEnergy.local_date):'Sem registros'} points={recently(energyPoints,today)}/>
      </div>
      <a href="#evolution">Ver evolução</a>
    </details>
  </>;
}
