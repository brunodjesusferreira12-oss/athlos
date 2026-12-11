'use client';

import {useActionState,useState} from 'react';
import type {ChatGPTReport} from '../../src/domain/report-import.mjs';
import {EmptyState,Icon,SectionHeader,StatusIndicator,fullDate} from '../ui/premium';
import {markReportRead} from './report-actions';

type Kind = ChatGPTReport['kind'];
export type Report = Pick<ChatGPTReport,'kind'|'period_start'|'period_end'|'revision'|'title'|'body'|'indicators'|'provenance'> & {
  id:string; generated_at:string; details:Partial<Pick<ChatGPTReport,'recommendations'|'gaps'>>;
};
const filters = [['all','Todos'],['daily','Diários'],['weekly','Semanais'],['monthly','Mensais']] as const;
const kinds = {daily:'Diário',weekly:'Semanal',monthly:'Mensal'};

function ReadButton({id}:{id:string}) {
  const [message,action,pending] = useActionState(markReportRead,'');
  return <form action={action}>
    <input type="hidden" name="report_id" value={id} />
    <button className="secondary" disabled={pending}>Marcar como lido</button>
    {message && <p role="status">{message}</p>}
  </form>;
}

function ReportCard({report,read}:{report:Report;read:boolean}) {
  const preview=report.body.trim().replace(/\s+/g,' ');
  return <details className="panel report inbox-card">
    <summary>
      <span className="icon-tile"><Icon name="report" size={19}/></span>
      <span className="report-meta"><strong>{report.title}</strong><small>{kinds[report.kind]} · {fullDate(report.generated_at)} · Revisão {report.revision}</small><span className="report-preview">{preview.slice(0,185)}{preview.length>185?'…':''}</span></span>
      <StatusIndicator tone={read?'neutral':'lime'}>{read?'Lido':'Novo'}</StatusIndicator>
    </summary>
    <div className="report-content">
      <p><small>Período {fullDate(report.period_start)} a {fullDate(report.period_end)}</small></p>
      <section><h3>Análise recebida</h3><p className="report-body">{report.body}</p></section>
      {Object.keys(report.indicators).length>0&&<section><h3>Indicadores</h3><dl className="report-indicators">
        {Object.entries(report.indicators).map(([key,indicator])=><div className="result" key={key}>
          <dt>{key.replaceAll('_',' ')}</dt>
          <dd>{typeof indicator?.value==='number'?indicator.value.toLocaleString('pt-BR')+' '+indicator.unit:'—'}</dd>
        </div>)}
      </dl></section>}
      <ReportList title="Recomendações" items={report.details.recommendations}/>
      <ReportList title="Lacunas" items={report.details.gaps}/>
      <ReportList title="Fontes e proveniência" items={report.provenance.map(item=>item.source+' · '+item.scope)}/>
      {!read&&<ReadButton id={report.id}/>}
    </div>
  </details>;
}

export function Reports({reports,read,unavailable}:{reports:Report[];read:string[];unavailable:boolean}) {
  const [filter,setFilter]=useState<'all'|Kind>('all');
  const selected=reports.filter(report=>filter==='all'||report.kind===filter);
  return <div className="module-stack">
    <section>
      <SectionHeader title="Caixa de entrada"/>
      <div className="segmented" role="group" aria-label="Tipo de relatório">
        {filters.map(([kind,label])=><button key={kind} aria-pressed={filter===kind} onClick={()=>setFilter(kind)}>{label}</button>)}
      </div>
    </section>
    {unavailable&&<p role="alert">Os relatórios ou as confirmações de leitura estão temporariamente indisponíveis.</p>}
    {!selected.length&&!unavailable&&<section className="panel"><EmptyState title="Nenhum relatório nesta categoria" description="As análises recebidas serão exibidas aqui."/></section>}
    {selected.map(report=><ReportCard key={report.id} report={report} read={read.includes(report.id)}/>)}
  </div>;
}

function ReportList({title,items}:{title:string;items?:string[]}) {
  if (!items?.length) return null;
  return <section><h3>{title}</h3><ul>{items.map((item,index)=><li key={index}>{item}</li>)}</ul></section>;
}
