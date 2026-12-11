'use client';
import {useState,type ReactNode} from 'react';
import {ChartCard, EmptyState, PeriodSelector, type Point} from '../ui/premium';
import {distinctWorkouts,shiftedDay,sport,type SportsRow,measurement} from '../../src/domain/sports-summary.mjs';
import {recordedEnergy,type DailyEnergy} from '../../src/domain/health-import.mjs';
import {series,type Weight} from './overview';
import type {Evaluation} from './assessment';

const tabs=['Geral','Corrida','Musculação','Corporal','Recuperação','Energia'] as const;
export function Evolution({today,weights,energy,rows,history,historical,unavailable}:{today:string;weights:Weight[];energy:DailyEnergy[];
  rows:SportsRow[];history:Evaluation[];historical:ReactNode;unavailable:boolean}) {
  const [category,setCategory]=useState<typeof tabs[number]>('Geral');
  const [days,setDays]=useState(30);
  const start=shiftedDay(today,1-days);
  function period(points:Point[]) {
    return points.filter(point=>point.date.slice(0,10)>=start&&point.date.slice(0,10)<=today).sort((a,b)=>a.date.localeCompare(b.date));
  }
  const byWorkout=distinctWorkouts(rows);
  function chart(title:string,unit:string,points:Point[],tone?:string,bars=false) {
    const prior=points.filter(point=>point.date.slice(0,10)>=shiftedDay(start,-days)&&point.date.slice(0,10)<start);
    const previousAverage=prior.length?prior.reduce((sum,point)=>sum+point.value,0)/prior.length:null;
    return <ChartCard key={title+days} title={title} unit={unit} points={period(points)} tone={tone} bars={bars} previousAverage={previousAverage}/>;
  }
  const weight=chart('Peso corporal','kg',weights.map(w=>({date:w.measured_at,value:w.weight_kg})));
  const calories=chart('Energia total registrada','kcal',energy.flatMap(row=>{const value=recordedEnergy(row);return value===null?[]:[{date:row.local_date,value}];}),'energy',true);
  const daily=(observations:SportsRow[],key:string)=>Object.entries(observations.reduce<Record<string,number>>((all,row)=>{
    const value=measurement(row.data[key]);
    if(value!==null)all[row.local_date]=(all[row.local_date]??0)+value;
    return all;
  },{})).map(([date,value])=>({date,value}));
  return <div className="module-stack">
    <section className="panel">
      <div className="segmented" role="group" aria-label="Categoria da evolução">{tabs.map(item=><button key={item} aria-pressed={item===category} onClick={()=>setCategory(item)}>{item}</button>)}</div>
      <PeriodSelector value={days} onChange={setDays}/>
      {unavailable&&<p role="alert">Há fontes temporariamente indisponíveis.</p>}
      <small>Somente registros observados aparecem nos gráficos.</small>
    </section>
    <div className="charts-grid">
      {(category==='Geral'||category==='Corporal')&&weight}
      {(category==='Geral'||category==='Energia')&&calories}
      {category==='Corrida'&&chart('Distância de corrida por dia','km',daily(byWorkout.filter(w=>sport(w)==='running'),'distanceKm'),undefined,true)}
      {category==='Musculação'&&chart('Volume de carga registrado','kg',daily(byWorkout.filter(w=>sport(w)==='strength'),'volumeKg'),undefined,true)}
      {category==='Corporal'&&(['navy','rfm','deurenberg'] as const).map((method,i)=>chart(['US Navy','RFM','Deurenberg'][i],'%',history.flatMap(row=>{
        const value=row.other_measurements.result?.estimates[method]?.fat_pct;
        return value==null?[]:[{date:row.measured_at,value}];
      })))}
      {category==='Recuperação'&&[
        chart('Duração do sono','min',series(rows,'sleep','asleepSec',true),'sleep'),
        chart('HRV diária','ms',series(rows,'hrv','value',true),'water'),
        chart('FC de repouso','bpm',series(rows,'resting_hr','value',true),'heart'),
      ]}
      {category==='Energia'&&[
        chart('Energia ativa','kcal',energy.flatMap(row=>row.active_kcal===null?[]:[{date:row.local_date,value:row.active_kcal}]),'energy',true),
        chart('Energia de repouso','kcal',energy.flatMap(row=>row.resting_kcal===null?[]:[{date:row.local_date,value:row.resting_kcal}]),'water',true),
      ]}
    </div>
    {(category==='Geral'||category==='Energia'||category==='Corporal')&&<details className="panel report"><summary>Tabelas de peso e energia</summary>{historical}</details>}
    {!unavailable&&category==='Geral'&&!weights.length&&!energy.length&&<EmptyState title="Aguardando primeira sincronização"/>}
  </div>;
}
