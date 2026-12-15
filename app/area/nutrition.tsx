'use client';

import {useActionState,useState} from 'react';
import {EmptyState,Icon,StatusIndicator,fullDate} from '../ui/premium';
import {approveNutritionPlan,createNutritionPlan} from './planning-actions';

const topics=[
  ['running','Corrida'],['strength','Musculação'],['football','Futebol'],['calisthenics','Calistenia'],
  ['rest','Dias de descanso'],['hydration','Hidratação'],['meals','Sugestões alimentares'],
  ['pre_workout','Pré-treino'],['post_workout','Pós-treino'],['competition','Competições'],
] as const;
const fields=[
  ['goals','Objetivos esportivos'],['context','Fundamentação e contexto'],['guidelines','Orientações alimentares'],
  ['strategy','Estratégia nutricional'],['hydration','Hidratação'],
] as const;
type Content = Partial<Record<(typeof fields)[number][0]|'starts_on'|'ends_on',string>> & {
  sections?:Partial<Record<(typeof topics)[number][0],string>>;
};
export type Plan = {id:string;month_start:string;revision:number;content:Content};

const tabs=[['current','Plano vigente'],['proposals','Propostas'],['history','Histórico']] as const;
const monthFormat=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'});
const monthLabel=(month:string)=>monthFormat.format(new Date(month.slice(0,7)+'-01T12:00:00Z'));
function validity({month_start,content}:Plan) {
  const anchor=new Date(month_start+'T12:00:00Z');
  const last=new Date(Date.UTC(anchor.getUTCFullYear(),anchor.getUTCMonth()+1,0)).toISOString().slice(0,10);
  return fullDate(content.starts_on||month_start)+' – '+fullDate(content.ends_on||last);
}

function Approval({id}:{id:string}) {
  const [message,action,pending]=useActionState(approveNutritionPlan,'');
  return <form className="insight-approval" action={action}>
    <label><input className="check" type="checkbox" name="confirm" value="yes" required/> Aprovo esta revisão para o mês indicado.</label>
    <input type="hidden" name="plan_id" value={id}/>
    <button className="primary" disabled={pending}>Confirmar aprovação</button>
    {message&&<p role="status">{message}</p>}
  </form>;
}

function entries(content:Content) {
  const sections: Array<readonly [string,string|undefined]> = [
    ...fields.map(([key,label])=>[label,content[key]] as const),
    ...topics.map(([key,label])=>[label,content.sections?.[key]] as const),
  ];
  const grouped=new Map<string,string>();
  for(const [label,value] of sections) {
    if(typeof value!=='string'||!value.trim()) continue;
    const existing=grouped.get(label);
    grouped.set(label,existing&&existing!==value?existing+'\n\n'+value:value);
  }
  return [...grouped];
}

function PlanContent({plan,pinned=[]}:{plan:Plan;pinned?:string[]}) {
  return <div className="module-stack">
    {entries(plan.content).map(([label,value],index)=>pinned.includes(label)?
      <section key={index} className="insight-text"><h3>{label}</h3><p className="report-body">{value}</p></section>:
      <details className="report insight-disclosure" key={index}><summary>{label}</summary><p className="report-body">{value}</p></details>)}
  </div>;
}

function Comparison({base,proposal}:{base:Plan;proposal:Plan}) {
  const original=new Map([['Vigência',validity(base)],...entries(base.content)]);
  const next=new Map([['Vigência',validity(proposal)],...entries(proposal.content)]);
  const changed=[...new Set([...original.keys(),...next.keys()])].filter(label=>original.get(label)!==next.get(label));
  return <details className="report insight-disclosure">
    <summary>Alterações em relação ao plano vigente</summary>
    {!changed.length&&<p>Os campos de conteúdo disponíveis são iguais.</p>}
    {changed.map(label=><section key={label} className="insight-text">
      <h3>{label}</h3><div className="insight-comparison">
        <div><small>Vigente</small><p className="report-body">{original.get(label)??'Sem conteúdo neste campo.'}</p></div>
        <div><small>Proposta</small><p className="report-body">{next.get(label)??'Sem conteúdo neste campo.'}</p></div>
      </div>
    </section>)}
  </details>;
}

export function Nutrition({plans,approved,today,unavailable,dayTopics=[]}:{
  plans:Plan[];approved:{plan_id:string;approved_at:string}[];today:string;unavailable:boolean;dayTopics?:readonly (typeof topics)[number][0][];
}) {
  const [message,action,pending]=useActionState(createNutritionPlan,'');
  const [view,setView]=useState<(typeof tabs)[number][0]>('current');
  const month=today.slice(0,7);
  const approvals=new Map(approved.map(item=>[item.plan_id,item.approved_at]));
  const ordered=[...plans].sort((a,b)=>b.month_start.localeCompare(a.month_start)||b.revision-a.revision);
  const current=ordered.find(plan=>approvals.has(plan.id)&&plan.month_start.startsWith(month)&&
    (!plan.content.starts_on||plan.content.starts_on<=today)&&(!plan.content.ends_on||plan.content.ends_on>=today));
  const proposals=ordered.filter(plan=>!approvals.has(plan.id));
  const history=new Map<string,Plan[]>();
  for (const plan of ordered) {
    if (plan.id===current?.id||(!approvals.has(plan.id)&&plan.month_start.slice(0,7)>=month)) continue;
    const revisions=history.get(plan.month_start)??[];
    revisions.push(plan);
    history.set(plan.month_start,revisions);
  }
  return <div className="module-stack focus-module">
    <div className="segmented" role="group" aria-label="Planos nutricionais">
      {tabs.map(([key,label])=><button key={key} aria-pressed={view===key} onClick={()=>setView(key)}>{label}{key==='proposals'&&proposals.length>0&&<small aria-label={proposals.length+' propostas'}>{proposals.length}</small>}</button>)}
    </div>
    {unavailable&&<p role="alert">O planejamento está temporariamente indisponível.</p>}
    {view==='current'&&(current?<section className="panel insight-feature">
      <div className="insight-top"><span><Icon name="nutrition" size={18}/> Estratégia mensal</span><StatusIndicator>Aprovado</StatusIndicator></div>
      <h2>{monthLabel(current.month_start)}</h2>
      <small>Vigência {validity(current)} · Revisão {current.revision}</small>
      <p><small>Aprovado em {fullDate(approvals.get(current.id)!)}</small></p>
      <PlanContent plan={current} pinned={['Orientações alimentares',...topics.filter(([key])=>dayTopics.includes(key)).map(([,label])=>label)]}/>
    </section>:!unavailable&&<section className="panel"><EmptyState title="Nenhum plano vigente" description="Um plano fica vigente dentro do período previsto após aprovação explícita." icon="nutrition"/></section>)}
    {view==='proposals'&&<>
      {!proposals.length&&!unavailable&&<section className="panel"><EmptyState title="Nenhuma proposta pendente" icon="nutrition"/></section>}
      {proposals.map(plan=><details className="panel report insight-disclosure" key={plan.id} open={proposals.length===1||undefined}>
        <summary><span className="icon-tile"><Icon name="nutrition" size={18}/></span><span className="report-meta"><strong>{monthLabel(plan.month_start)}</strong><small>Proposta · Revisão {plan.revision}</small></span></summary>
        <p><small>Vigência {validity(plan)}</small></p>
        <PlanContent plan={plan} pinned={['Objetivos esportivos','Fundamentação e contexto']}/>
        {current&&<Comparison base={current} proposal={plan}/>}
        {!unavailable&&<Approval id={plan.id}/>}
      </details>)}
      <details className="panel report insight-disclosure"><summary>Nova revisão nutricional</summary>
        {!unavailable&&<form action={action}>
          <label className="field">Mês<input name="month" type="month" defaultValue={month} required/></label>
          <label className="field">Contexto e comparação com períodos anteriores<textarea name="context" maxLength={6000}/></label>
          <label className="field">Orientações alimentares<textarea name="guidelines" maxLength={6000} required/></label>
          <label className="field">Estratégias por tipo de treinamento<textarea name="strategy" maxLength={6000} required/></label>
          <button className="primary" disabled={pending}>Salvar para aprovação</button>
          {message&&<p role="status">{message}</p>}
        </form>}
      </details>
    </>}
    {view==='history'&&(!history.size&&!unavailable?<section className="panel"><EmptyState title="Nenhum plano no histórico" icon="calendar"/></section>:
      [...history].map(([period,revisions])=><section className="panel insight-history" key={period}>
        <h2>{monthLabel(period)}</h2>
        {revisions.map(plan=><details className="report insight-disclosure" key={plan.id}>
          <summary>Revisão {plan.revision} <small>{approvals.has(plan.id)?'Aprovada em '+fullDate(approvals.get(plan.id)!):'Aguardando aprovação'}</small></summary>
          <p><small>Vigência {validity(plan)}</small></p><PlanContent plan={plan}/>
        </details>)}
      </section>))}
  </div>;
}
