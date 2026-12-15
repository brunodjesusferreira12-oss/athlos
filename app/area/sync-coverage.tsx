'use client';

import {useEffect,useState} from 'react';
import {shiftedDay} from '../../src/domain/sports-summary.mjs';
import {fullDate} from '../ui/premium';

const sources={
  health_export_kit:'Apple Saúde',hypertro:'Hypertro',chatgpt_report:'Relatórios do ChatGPT',
  chatgpt_nutrition:'Propostas nutricionais',athlos:'ATHLOS',
};
const metrics={
  workout:'Treinos executados',sleep:'Duração do sono',hrv:'HRV diária',hrv_sample:'HRV pontual',resting_hr:'FC de repouso',
  steps:'Passos',distance:'Distância diária',activity_hr:'FC média em atividades',weight:'Peso',
  active_energy:'Energia ativa',resting_energy:'Energia de repouso',anthropometry:'Antropometria',
};
type Coverage={
  receipts:{source:keyof typeof sources;last_received_at:string;receipts:number}[];
  metrics:{source:keyof typeof sources;metric:keyof typeof metrics;first_day:string;last_day:string;
    days_observed:number;last_origin_update:string|null}[];
};

export default function SyncCoverage({today,timezone,revision}:{today:string;timezone:string;revision:string}){
  const [result,setResult]=useState<{revision:string;data:Coverage|null}|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      const response=await fetch('/area/sync-coverage',{cache:'no-store',signal:controller.signal});
      if(!response.ok||response.redirected) throw Error('coverage_unavailable');
      const data:Coverage=await response.json();
      if(!controller.signal.aborted) setResult({revision,data});
    }
    void load().catch(()=>{if(!controller.signal.aborted) setResult({revision,data:null});});
    return ()=>controller.abort();
  },[revision]);
  if(!result||result.revision!==revision) return <p role="status">Carregando cobertura e recibos.</p>;
  if(!result.data) return <p role="alert">Cobertura e recibos temporariamente indisponíveis.</p>;
  const data=result.data;
  const time=new Intl.DateTimeFormat('pt-BR',{timeZone:timezone,dateStyle:'short',timeStyle:'short'});
  const date=(value:string)=>time.format(new Date(value));
  return <>
    <dl>{Object.entries(sources).slice(0,4).map(([key,label])=>{
      const receipt=data.receipts.find(row=>row.source===key);
      const latest=data.metrics.filter(row=>row.source===key).sort((a,b)=>b.last_day.localeCompare(a.last_day))[0];
      const old=latest&&latest.last_day<shiftedDay(today,-6);
      return <div className="sync-row" key={key}><dt>{label}</dt><dd>
        <span>{receipt?'Último recebimento · '+date(receipt.last_received_at):'Aguardando primeiro recibo'}</span>
        {latest&&<small>Última observação · {fullDate(latest.last_day)}{old?' · Desatualizada':''}</small>}
      </dd></div>;
    })}</dl>
    <details className="report insight-disclosure">
      <summary>Cobertura e última observação por indicador</summary>
      <ul>{data.receipts.filter(row=>row.source in sources).map(row=><li key={row.source}>{sources[row.source]} · {row.receipts} recibos confirmados</li>)}</ul>
      {!data.metrics.length&&<p>Nenhuma observação disponível.</p>}
      <dl>{data.metrics.map(row=><div className="sync-row" key={row.source+'/'+row.metric}>
        <dt>{metrics[row.metric]} · {sources[row.source]}</dt>
        <dd>{fullDate(row.first_day)} a {fullDate(row.last_day)} · {row.days_observed} dias com dados
          {row.last_day<shiftedDay(today,-6)&&<small> · Sem observação nos últimos 7 dias</small>}
          {row.last_origin_update&&<small> · Atualização na origem {date(row.last_origin_update)}</small>}
        </dd>
      </div>)}</dl>
      <p>A contagem de dias indica observações disponíveis. Os recibos registram entregas confirmadas.</p>
    </details>
  </>;
}
