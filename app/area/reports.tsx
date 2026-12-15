'use client';

import {useActionState,useEffect,useRef,useState} from 'react';
import type {ChatGPTReport} from '../../src/domain/report-import.mjs';
import {ChartCard,EmptyState,Icon,StatusIndicator,fullDate} from '../ui/premium';
import {markReportRead} from './report-actions';
import {useAreaLocation} from './location';
import {ReportMarkdown} from './report-markdown';

type Kind = ChatGPTReport['kind'];
type ReportSections = Partial<Record<'executive_summary'|'highlights'|'training'|'recovery',string>>;
export type Report = Pick<ChatGPTReport,'kind'|'period_start'|'period_end'|'revision'|'title'|'body'|'indicators'|'provenance'> & {
  id:string; external_id:string|null; generated_at:string;received_at?:string;
  details:Partial<Pick<ChatGPTReport,'recommendations'|'gaps'|'presentation'>> & {sections?:ReportSections};
};
const filters = [['all','Todos'],['daily','Diários'],['weekly','Semanais'],['monthly','Mensais']] as const;
const kinds = {
  daily:{label:'Diário',icon:'sport'},
  weekly:{label:'Semanal',icon:'trend'},
  monthly:{label:'Mensal',icon:'calendar'},
} as const;
const sectionLabels = [
  ['executive_summary','Resumo executivo'],['highlights','Principais destaques'],
  ['training','Análise do treinamento'],['recovery','Análise da recuperação'],
] as const;

function ReadButton({id,read}:{id:string;read:boolean}) {
  const [message,action,pending] = useActionState(markReportRead,'');
  return <form action={action}>
    <input type="hidden" name="report_id" value={id} />
    {!read&&<button className="secondary" disabled={pending}>Marcar como lido</button>}
    {message && <p role="status">{message}</p>}
  </form>;
}

function Period({report}:{report:Report}) {
  return <span>{fullDate(report.period_start)}{report.period_start!==report.period_end&&' – '+fullDate(report.period_end)}</span>;
}

function Indicators({report,limit}:{report:Report;limit?:number}) {
  const entries=Object.entries(report.indicators);
  if (!entries.length) return null;
  return <section className="insight-indicators">
    <h3>Indicadores do período</h3>
    <small><Period report={report}/></small>
    <dl>{entries.slice(0,limit).map(([key,item])=><div key={key}>
      <dt>{key.replaceAll('_',' ')}</dt>
      <dd>{typeof item?.value==='number'?<>{item.value.toLocaleString('pt-BR')} <small>{item.unit}</small></>:'Indisponível'}</dd>
    </div>)}</dl>
  </section>;
}

function ReadState({read}:{read:boolean}) {
  return <StatusIndicator tone={read?'neutral':'lime'}>{read?'Lido':'Não lido'}</StatusIndicator>;
}

function ReportList({title,items}:{title:string;items?:string[]}) {
  if (!items?.length) return null;
  return <section className="panel insight-text"><h3>{title}</h3><ul>{items.map((item,index)=><li key={index}>{item}</li>)}</ul></section>;
}

function ReportDetail({report,revisions,read,open,back}:{report:Report;revisions:Report[];read:string[];open:(id:string)=>void;back:()=>void}) {
  return <article className="module-stack insight-reader" aria-labelledby="report-title">
    <button className="secondary insight-back" onClick={back}>Voltar aos relatórios</button>
    <section className="panel insight-feature" data-kind={report.kind}>
      <div className="insight-top"><span>Relatório {kinds[report.kind].label.toLowerCase()}</span><ReadState read={read.includes(report.id)}/></div>
      <h2 id="report-title" tabIndex={-1}>{report.title}</h2>
      <small><Period report={report}/> · Revisão {report.revision} · Emitido em {fullDate(report.generated_at)}
        {report.received_at&&' · Recebido em '+fullDate(report.received_at)}</small>
      <ReadButton key={report.id} id={report.id} read={read.includes(report.id)}/>
    </section>
    <ReportMarkdown key={report.id} body={report.body}/>
    {!report.details.presentation&&sectionLabels.map(([key,label])=>{
      const value=report.details.sections?.[key];
      return typeof value==='string'&&value.trim()&&<section className="panel insight-text" key={key}><h3>{label}</h3><p className="report-body">{value}</p></section>;
    })}
    {report.details.presentation?.series.map((series,i)=>{
      const points=series.points.flatMap(point=>point.value===null?[]:[{date:point.date,value:point.value}]);
      return <ChartCard key={i} title={series.title} unit={series.unit} points={points}
        bars={series.style==='bars'||points.length!==series.points.length}
        description={points.length!==series.points.length?`${series.points.length-points.length} datas sem observação`:undefined}/>;
    })}
    <ReportList title="Recomendações" items={report.details.recommendations}/>
    <ReportList title="Lacunas" items={report.details.gaps}/>
    <Indicators report={report}/>
    {!!report.provenance.length&&<details className="panel report"><summary>Fontes e proveniência</summary>
      <ul>{report.provenance.map((item,index)=><li key={index}>{item.source} · {item.scope}</li>)}</ul></details>}
    {revisions.length>1&&<section className="panel insight-text"><h3>Histórico de revisões</h3>
      <ul className="insight-list">{revisions.map(item=><li key={item.id}>
        {item.id===report.id?<span aria-current="true">Revisão {item.revision} · {fullDate(item.generated_at)} · Em leitura</span>:
          <button className="secondary" onClick={()=>open(item.id)}>Revisão {item.revision} · {fullDate(item.generated_at)}</button>}
      </li>)}</ul>
    </section>}
  </article>;
}

export function Reports({reports,read,unavailable}:{reports:Report[];read:string[];unavailable:boolean}) {
  const [filter,setFilter]=useState<'all'|Kind>('all');
  const [selectedId,open]=useState<string|null>(null);
  const routeId=useAreaLocation().params.get('report');
  const root=useRef<HTMLDivElement>(null);
  const returning=useRef(false);
  const activeId=selectedId??routeId;
  useEffect(()=>{
    if(activeId) root.current?.querySelector<HTMLElement>('#report-title')?.focus();
    else if(returning.current) {
      root.current?.querySelector<HTMLElement>('.segmented [aria-pressed=true]')?.focus();
      returning.current=false;
    }
  },[activeId]);
  const selected=reports.find(report=>report.id===activeId);
  const ordered=[...reports].sort((a,b)=>Date.parse(b.generated_at)-Date.parse(a.generated_at)||b.revision-a.revision);
  const matching=ordered.filter(report=>filter==='all'||report.kind===filter);
  const [latest,...history]=matching;
  if(selected) {
    const revisions=selected.external_id?ordered.filter(report=>report.external_id===selected.external_id).sort((a,b)=>b.revision-a.revision):[selected];
    return <div ref={root}><ReportDetail report={selected} revisions={revisions} read={read} open={open} back={()=>{
      returning.current=true;open(null);if(routeId) window.location.hash='reports';
    }}/></div>;
  }
  return <div ref={root} className="module-stack focus-module">
    <div className="segmented" role="group" aria-label="Tipo de relatório">
      {filters.map(([kind,label])=><button key={kind} aria-pressed={filter===kind} onClick={()=>setFilter(kind)}>{label}</button>)}
    </div>
    {unavailable&&<p role="alert">Os relatórios ou as confirmações de leitura estão temporariamente indisponíveis.</p>}
    {!latest&&!unavailable&&<section className="panel"><EmptyState title="Nenhum relatório nesta categoria" description="As análises recebidas serão exibidas aqui."/></section>}
    {latest&&<section className="panel insight-feature" data-kind={latest.kind}>
      <div className="insight-top"><span><Icon name={kinds[latest.kind].icon} size={18}/> Análise mais recente</span><ReadState read={read.includes(latest.id)}/></div>
      <h2>{latest.title}</h2>
      <small>{kinds[latest.kind].label} · <Period report={latest}/> · Revisão {latest.revision}</small>
      {latest.details.presentation?.summary||latest.details.sections?.executive_summary?<p className="insight-excerpt">
        {latest.details.presentation?.summary??latest.details.sections?.executive_summary}
      </p>:null}
      <Indicators report={latest} limit={4}/>
      <button className="primary" onClick={()=>open(latest.id)}>Ler análise completa <Icon name="arrow" size={17}/></button>
    </section>}
    {!!history.length&&<section className="module-stack"><h2>Histórico</h2>
      {history.map(report=><button className="panel insight-row" data-kind={report.kind} key={report.id} onClick={()=>open(report.id)}>
        <span className="icon-tile"><Icon name={kinds[report.kind].icon} size={19}/></span>
        <span className="report-meta"><strong>{report.title}</strong><small>{kinds[report.kind].label} · {fullDate(report.generated_at)} · Revisão {report.revision}</small></span>
        <ReadState read={read.includes(report.id)}/>
        <Icon name="chevron" size={16}/>
      </button>)}
    </section>}
  </div>;
}
