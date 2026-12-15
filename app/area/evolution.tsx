'use client';

import {useState} from 'react';
import {EmptyState,type Point} from '../ui/premium';
import {distinctWorkouts,sport,type SportsRow,measurement} from '../../src/domain/sports-summary.mjs';
import {recordedEnergy} from '../../src/domain/health-import.mjs';
import {series} from './overview';
import {HealthHistory} from './health';
import {useHistoryPeriod,WindowChart} from './history-period';

const tabs=['Geral','Corrida','Musculação','Corporal','Recuperação','Energia'] as const;
type Method='sum'|'avg'|'max'|'latest';

export function Evolution({today,timezone,revision}:{today:string;timezone:string;revision:string}) {
  const [category,setCategory]=useState<typeof tabs[number]>('Geral');
  const [visible,setVisible]=useState(30);
  const period=useHistoryPeriod(today,'evolution',revision,'28');
  const {weights,energy,rows,evaluations}=period.data;
  const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:timezone});
  const localDay=(date:string)=>date.includes('T')?dayFormat.format(new Date(date)):date;
  const byWorkout=distinctWorkouts(rows);
  function chart(title:string,unit:string,points:Point[],method:Method,tone?:string,bars=false) {
    const dated=points.map(point=>({...point,local_date:localDay(point.date)}));
    const current=period.current(dated).sort((a,b)=>a.date.localeCompare(b.date));
    const previous=period.previous(dated);
    const coverage=[current,previous].map(values=>new Set(values.map(point=>point.local_date)).size);
    const comparable=Math.min(...coverage)>=3&&Math.min(...coverage)/Math.max(...coverage)>=0.7;
    const average=comparable?previous.reduce((sum,point)=>sum+point.value,0)/previous.length:null;
    return <div key={title+period.range.start+period.range.end}>
      <WindowChart title={title} unit={unit}
      points={current.map(point=>({...point,date:point.local_date}))} days={period.chartDays} method={method}
      tone={tone} bars={bars} previousAverage={average}/>
      {period.range.previousStart&&<p className="quiet">{coverage[0]} dias com dados no período · {coverage[1]} no anterior
        {!comparable&&' · Cobertura insuficiente para comparação'}</p>}
    </div>;
  }
  const weight=chart('Peso corporal','kg',weights.map(w=>({date:w.measured_at,value:w.weight_kg})),'latest');
  const calories=chart('Energia total registrada','kcal',energy.flatMap(row=>{const value=recordedEnergy(row);return value===null?[]:[{date:row.local_date,value}];}),'avg','energy',true);
  const daily=(observations:SportsRow[],key:string)=>Object.entries(observations.reduce<Record<string,number>>((all,row)=>{
    const value=measurement(row.data[key]);
    if(value!==null)all[row.local_date]=(all[row.local_date]??0)+value;
    return all;
  },{})).map(([date,value])=>({date,value}));
  const selectedWeight=period.current(weights.map(row=>({...row,local_date:localDay(row.measured_at)})));
  const selectedEnergy=period.current(energy);
  return <div className="module-stack">
    <section className="panel">
      <div className="segmented" role="group" aria-label="Categoria da evolução">{tabs.map(item=><button key={item} aria-pressed={item===category} onClick={()=>setCategory(item)}>{item}</button>)}</div>
      {period.selector}
      <small>Somente registros observados aparecem nos gráficos.</small>
    </section>
    {period.ready&&<>
    <div className="charts-grid">
      {(category==='Geral'||category==='Corporal')&&weight}
      {(category==='Geral'||category==='Energia')&&calories}
      {category==='Corrida'&&chart('Distância de corrida registrada','km',daily(byWorkout.filter(w=>sport(w)==='running'),'distanceKm'),'sum',undefined,true)}
      {category==='Musculação'&&chart('Volume de carga registrado','kg',daily(byWorkout.filter(w=>sport(w)==='strength'),'volumeKg'),'sum',undefined,true)}
      {category==='Corporal'&&(['navy','rfm','deurenberg'] as const).map((method,i)=>chart(['US Navy · Estimativa de gordura','RFM · Estimativa de gordura','Deurenberg · Estimativa de gordura'][i],'%',evaluations.flatMap(row=>{
        const value=row.other_measurements.result?.estimates[method]?.fat_pct;
        return value==null?[]:[{date:row.measured_at,value}];
      }),'latest'))}
      {category==='Recuperação'&&[
        chart('Duração do sono por noite','min',daily(rows.filter(row=>row.kind==='sleep'),'asleepSec').map(point=>({...point,value:point.value/60})),'avg','sleep'),
        chart('HRV diária','ms',series(rows,'hrv','value',true),'avg','water'),
        chart('FC de repouso','bpm',series(rows,'resting_hr','value',true),'avg','heart'),
      ]}
      {category==='Energia'&&[
        chart('Energia ativa','kcal',energy.flatMap(row=>row.active_kcal===null?[]:[{date:row.local_date,value:row.active_kcal}]),'avg','energy',true),
        chart('Energia de repouso','kcal',energy.flatMap(row=>row.resting_kcal===null?[]:[{date:row.local_date,value:row.resting_kcal}]),'avg','water',true),
      ]}
    </div>
    {(category==='Geral'||category==='Energia'||category==='Corporal')&&<details className="panel report">
      <summary>Tabelas de peso e energia do período</summary>
      <HealthHistory weights={selectedWeight.slice(0,visible)} energy={selectedEnergy.slice(0,visible)} timezone={timezone} unavailable={false}/>
      {Math.max(selectedWeight.length,selectedEnergy.length)>visible&&<button type="button" className="secondary" onClick={()=>setVisible(n=>n+30)}>Mostrar mais medições</button>}
    </details>}
    {category==='Geral'&&!selectedWeight.length&&!selectedEnergy.length&&<EmptyState title="Sem peso ou energia registrados no período"/>}
    </>}
  </div>;
}
