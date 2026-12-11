'use client';

import {useActionState,useState} from 'react';
import type {ChatGPTReport} from '../../src/domain/report-import.mjs';
import {markReportRead} from './report-actions';

type Kind = ChatGPTReport['kind'];
export type Report = Pick<ChatGPTReport,'kind'|'period_start'|'period_end'|'revision'|'title'|'body'|'indicators'|'provenance'> & {
  id:string; details:Partial<Pick<ChatGPTReport,'recommendations'|'gaps'>>;
};
const filters = [['all','Todos'],['daily','Diários'],['weekly','Semanais'],['monthly','Mensais']] as const;

function ReadButton({id}:{id:string}) {
  const [message,action,pending] = useActionState(markReportRead,'');
  return <form action={action}>
    <input type="hidden" name="report_id" value={id} />
    <button className="secondary" disabled={pending}>Marcar como lido</button>
    {message && <p role="status">{message}</p>}
  </form>;
}

export function Reports({reports,read,unavailable}:{reports:Report[];read:string[];unavailable:boolean}) {
  const [filter,setFilter] = useState<'all'|Kind>('all');
  const selected = reports.filter(report=>filter === 'all' || report.kind === filter);
  return <section className="panel">
    <h2>Caixa de entrada</h2>
    <div className="filters" role="group" aria-label="Tipo de relatório">
      {filters.map(([kind,label])=><button key={kind} className={filter === kind ? 'selected' : ''} aria-pressed={filter === kind} onClick={()=>setFilter(kind)}>{label}</button>)}
    </div>
    {unavailable && <p role="alert">Os relatórios ou as confirmações de leitura estão temporariamente indisponíveis.</p>}
    {!selected.length && !unavailable && <p>Nenhum relatório nesta categoria.</p>}
    {selected.map(report=><details className="report" key={report.id}>
      <summary>{report.title} · revisão {report.revision} · {read.includes(report.id) ? 'Lido' : 'Não lido'}</summary>
      <small>{report.period_start} a {report.period_end}</small>
      <p className="report-body">{report.body}</p>
      {Object.entries(report.indicators).length > 0 && <dl>
        {Object.entries(report.indicators).map(([key,indicator])=><div key={key}><dt>{key.replaceAll('_',' ')}</dt>
          <dd>{typeof indicator?.value === 'number' ? indicator.value.toLocaleString('pt-BR')+' '+indicator.unit : '—'}</dd></div>)}
      </dl>}
      <ReportList title="Recomendações" items={report.details.recommendations} />
      <ReportList title="Lacunas" items={report.details.gaps} />
      <ReportList title="Proveniência" items={report.provenance.map(item=>item.source+' · '+item.scope)} />
      {!read.includes(report.id) && <ReadButton id={report.id} />}
    </details>)}
  </section>;
}

function ReportList({title,items}:{title:string;items?:string[]}) {
  if (!items?.length) return null;
  return <><h3>{title}</h3><ul>{items.map((item,index)=><li key={index}>{item}</li>)}</ul></>;
}
