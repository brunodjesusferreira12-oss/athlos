import {fullDate,number} from '../ui/format';
import {ChartCard,EmptyState,Icon,MetricCard,SectionHeader,StatusIndicator,type Point} from '../ui/premium';
import {recordedEnergy,type DailyEnergy} from '../../src/domain/health-import.mjs';
import {distinctWorkouts,inPeriod,measurement,recordedTotal,shiftedDay,sport,workoutSummary,type SportsRow} from '../../src/domain/sports-summary.mjs';
import type {Report} from './reports';
import type {CalendarEvent} from './planning';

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
const modes=[['running','Corrida'],['strength','Musculação'],['football','Futebol'],['calisthenics','Calistenia'],['other','Outras']] as const;

export function Overview({weights,energy,rows,reports,events,today,unavailable,unread}:{weights:Weight[];energy:DailyEnergy[];
  rows:SportsRow[];reports:Report[];events:CalendarEvent[];today:string;unavailable:boolean;unread:number|null}) {
  const weightPoints=weights.map(item=>({date:item.measured_at,value:item.weight_kg})).reverse();
  const energyPoints=energy.flatMap(row=>{const value=recordedEnergy(row);return value===null?[]:[{date:row.local_date,value}];}).reverse();
  const sleepValues=series(rows,'sleep','asleepSec');
  const days=[...new Set(sleepValues.map(row=>row.date))];
  const sleep=days.map(date=>({date,value:recordedTotal(sleepValues.filter(row=>row.date===date).map(row=>row.value))!}));
  const hrv=series(rows,'hrv','value');
  const heart=series(rows,'resting_hr','value');
  const daily=reports.find(report=>report.kind==='daily');
  const latestEnergy=energy[0];
  const week=inPeriod(distinctWorkouts(rows),today,7);
  const running=workoutSummary(week.filter(row=>sport(row)==='running'));
  const counts=Array.from({length:7},(_,i)=>{
    const date=shiftedDay(today,i-6);
    return {date,count:week.filter(row=>row.local_date===date).length};
  });
  const max=Math.max(1,...counts.map(point=>point.count));
  const weekLabel=new Intl.DateTimeFormat('pt-BR',{weekday:'short',timeZone:'UTC'});

  return <>
    <section className="hero-visual">
      <div className="hero-copy">
        <span className="screen-context">{daily?'Análise diária':'Acompanhamento diário'}</span>
        <h2>{daily?daily.title:'Sua evolução, em movimento.'}</h2>
        <p>{daily?daily.body.trim().replace(/\s+/g,' ').slice(0,155)+(daily.body.length>155?'…':''):
          'Acompanhe seu treino, sinais de recuperação e mudanças ao longo do tempo.'}</p>
        <a href={daily?'#reports':'#recovery'}>{daily?'Abrir relatórios':'Ver recuperação'} <Icon name="arrow" size={17}/></a>
      </div>
    </section>
    {unavailable&&<p className="home-section" role="alert">Parte dos dados está temporariamente indisponível.</p>}
    <div className="home-columns">
      <div>
        <section className="home-section">
          <SectionHeader title="Recuperação"><a href="#recovery" className="section-link">Ver detalhes <Icon name="chevron" size={14}/></a></SectionHeader>
          <div className="metric-grid recovery-grid">
            <MetricCard label="Sono" value={sleep.at(-1)?.value??null} unit="min" icon="moon" tone="sleep" detail={sleep.length?fullDate(sleep.at(-1)!.date):'Sem registros'} points={recently(sleep,today)} />
            <MetricCard label="HRV diária" value={hrv.at(-1)?.value??null} unit="ms" icon="pulse" tone="water" detail={change(recently(hrv,today),'ms')??(hrv.length?fullDate(hrv.at(-1)!.date):'Sem registros')} points={recently(hrv,today)}/>
            <MetricCard label="FC de repouso" value={heart.at(-1)?.value??null} unit="bpm" icon="heart" tone="heart" detail={change(recently(heart,today),'bpm')??(heart.length?fullDate(heart.at(-1)!.date):'Sem registros')} points={recently(heart,today)}/>
          </div>
        </section>
        <section className="home-section">
          <SectionHeader title="Corpo e energia"><a href="#evolution" className="section-link">Ver evolução <Icon name="chevron" size={14}/></a></SectionHeader>
          <div className="metric-grid">
            <MetricCard label="Peso corporal" value={weightPoints.at(-1)?.value??null} unit="kg" icon="scale"
              detail={change(recently(weightPoints,today),'kg')??(weightPoints.length?fullDate(weightPoints.at(-1)!.date):'Sem pesagens')} points={recently(weightPoints,today)}/>
            <MetricCard label="Energia registrada" value={latestEnergy?recordedEnergy(latestEnergy):null} unit="kcal" icon="energy" tone="energy" bars points={recently(energyPoints,today)}
              detail={latestEnergy?`${number(latestEnergy.active_kcal)} ativa · ${number(latestEnergy.resting_kcal)} repouso (kcal)`:'Sem registros'}/>
          </div>
        </section>
      </div>
      <div className="home-rail">
        <section className="panel training-card">
          <SectionHeader title="Treinamento semanal" description="Últimos 7 dias"><a className="icon-button" href="#sports" aria-label="Abrir desempenho"><Icon name="chevron" size={17}/></a></SectionHeader>
          {week.length ? <>
            <strong className="training-number">{number(running.distance)} <small>km de corrida</small></strong>
            <div className="training-bars" aria-label="Distribuição de sessões">
              {counts.map(item=><div key={item.date}><div className="bar-track" title={fullDate(item.date)+' · '+item.count+' sessões'}>{item.count?<b style={{height:`${item.count/max*100}%`}}/>:<i/>}</div><small>{weekLabel.format(new Date(item.date+'T12:00:00Z')).slice(0,3)}</small></div>)}
            </div>
            <ul className="metric-list">{modes.map(([key,label])=>[label,week.filter(row=>sport(row)===key).length] as const).filter(([,count])=>count>0).map(([label,count])=><li key={label}>{label}<span>{count} {count===1?'sessão':'sessões'}</span></li>)}</ul>
          </> : <EmptyState title="Nenhuma sessão registrada" description="As sessões sincronizadas aparecerão aqui." icon="sport"/>}
        </section>
        <section className="panel brief-card">
          <SectionHeader title="Seu próximo passo" />
          <a className="brief-row" href="#reports"><span className="icon-tile"><Icon name="report" size={18}/></span><span><strong>Relatórios</strong><small>{unread===null?'Leituras indisponíveis':unread===0?'Nenhum relatório não lido':unread+' não lido(s)'}</small></span><Icon name="chevron" size={16}/></a>
          <a className="brief-row" href="#calendar"><span className="icon-tile"><Icon name="calendar" size={18}/></span><span><strong>{events[0]?.title??'Calendário e metas'}</strong><small>{events[0]?fullDate(events[0].event_date):'Sem compromissos futuros'}</small></span><Icon name="chevron" size={16}/></a>
          <a className="brief-row" href="#body"><span className="icon-tile"><Icon name="measure" size={18}/></span><span><strong>Avaliação corporal</strong><small>Registrar ou consultar histórico</small></span><Icon name="chevron" size={16}/></a>
        </section>
      </div>
    </div>
  </>;
}
