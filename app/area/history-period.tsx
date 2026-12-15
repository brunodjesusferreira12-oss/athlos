'use client';

import {useEffect,useState} from 'react';
import {chartBuckets,historyModes,historyStart,resolvePeriod,rowsInWindow,type PeriodMode} from '../../src/domain/presentation-period.mjs';
import {shiftedDay,type SportsRow} from '../../src/domain/sports-summary.mjs';
import type {DailyEnergy} from '../../src/domain/health-import.mjs';
import type {RecoveryEntry} from './sports';
import type {Evaluation} from './assessment';
import type {Weight} from './overview';
import {ChartCard,type Point} from '../ui/premium';

export type HistoryData={rows:SportsRow[];samples:SportsRow[];entries:RecoveryEntry[];weights:Weight[];energy:DailyEnergy[];
  evaluations:Pick<Evaluation,'id'|'measured_at'|'other_measurements'>[]};
const empty:HistoryData={rows:[],samples:[],entries:[],weights:[],energy:[],evaluations:[]};
type Scope='performance'|'recovery'|'evolution';

export function WindowChart({points,days,method,title,...props}:{
  points:Point[];days:number|null;method:'sum'|'avg'|'max'|'latest';title:string;unit:string;bars?:boolean;tone?:string;previousAverage?:number|null;
}) {
  const grouped=chartBuckets(points,days,method);
  const description=grouped.group?
    ({sum:'Soma',avg:'Média das observações',max:'Maior valor',latest:'Última observação'}[method])+' por '+grouped.group+' · '+grouped.points.length+' períodos com dados':undefined;
  return <ChartCard {...props} title={title} points={grouped.points} description={description}/>;
}

export function useHistoryPeriod(today:string,scope:Scope,revision:string,initialMode:PeriodMode='7',requestedDate?:string) {
  const [mode,setMode]=useState<PeriodMode>(initialMode);
  const [from,setFrom]=useState(shiftedDay(today,-6));
  const [to,setTo]=useState(today);
  const [attempt,setAttempt]=useState(0);
  const preference='athlos-period-'+scope;
  useEffect(()=>{
    if(requestedDate&&resolvePeriod(today,'custom',requestedDate,requestedDate).valid){
      setFrom(requestedDate);setTo(requestedDate);setMode('custom');return;
    }
    try {
      const value=window.localStorage.getItem(preference);
      if(value&&value!=='custom'&&historyModes.some(([key])=>key===value)) setMode(value as PeriodMode);
    } catch {}
  },[preference,requestedDate,today]);
  const range=resolvePeriod(today,mode,from,to);
  const start=range.previousStart&&range.previousStart>=historyStart?range.previousStart:historyStart;
  const end=range.end;
  const pointSamples=scope==='recovery'&&range.days<=28;
  const key=range.valid?[scope,start,end,pointSamples,revision,attempt].join('|'):'';
  const [result,setResult]=useState<{key:string;data:HistoryData;error:boolean}|null>(null);
  useEffect(()=>{
    if(!key) return;
    const controller=new AbortController();
    async function fetchHistory() {
      const data:HistoryData={rows:[],samples:[],entries:[],weights:[],energy:[],evaluations:[]};
      for(let page=0;page<=1000;page++){
        const query=new URLSearchParams({scope,start,end,page:String(page),samples:pointSamples?'1':'0'});
        const response=await fetch('/area/history?'+query,{cache:'no-store',signal:controller.signal});
        if(!response.ok||response.redirected) throw Error('history_unavailable');
        const batch:{data:HistoryData;more:boolean}=await response.json();
        data.rows.push(...batch.data.rows);
        data.samples.push(...batch.data.samples);
        data.entries.push(...batch.data.entries);
        data.weights.push(...batch.data.weights);
        data.energy.push(...batch.data.energy);
        data.evaluations.push(...batch.data.evaluations);
        if(!batch.more){
          if(!controller.signal.aborted) setResult({key,data,error:false});
          return;
        }
      }
      throw Error('history_limit');
    }
    void fetchHistory().catch(()=>{if(!controller.signal.aborted) setResult({key,data:empty,error:true});});
    return ()=>controller.abort();
  },[key,scope,start,end,pointSamples]);

  const currentResult=result?.key===key?result:null;
  const loading=!!key&&!currentResult;
  const error=!!currentResult?.error;
  const selector=<>
    <label className="field">Período<select aria-label="Período" value={mode} onChange={event=>{
      const value=event.target.value as PeriodMode;setMode(value);
      if(value!=='custom') try { window.localStorage.setItem(preference,value); } catch {}
    }}>
      {historyModes.map(([value,label])=><option key={value} value={value}>{label}</option>)}
    </select></label>
    {mode==='custom'&&<div className="grid">
      <label className="field">De<input type="date" min={historyStart} max={today} value={from} onChange={event=>setFrom(event.target.value)}/></label>
      <label className="field">Até<input type="date" min={historyStart} max={today} value={to} onChange={event=>setTo(event.target.value)}/></label>
    </div>}
    {!range.valid&&<p role="status">Escolha as duas datas em ordem, até hoje.</p>}
    {loading&&<p role="status">Carregando histórico do período.</p>}
    {error&&<p role="alert">Não foi possível carregar o histórico. <button type="button" className="secondary" onClick={()=>setAttempt(n=>n+1)}>Tentar novamente</button></p>}
  </>;
  return {mode,range,selector,pointSamples,chartDays:mode==='all'?null:range.days,
    ready:range.valid&&!!currentResult&&!error,data:currentResult?.data??empty,
    current:<T extends {local_date:string}>(rows:T[])=>range.valid?rowsInWindow(rows,range.start,range.end):[],
    previous:<T extends {local_date:string}>(rows:T[])=>range.valid&&range.previousStart&&range.previousEnd?
      rowsInWindow(rows,range.previousStart,range.previousEnd):[]};
}
