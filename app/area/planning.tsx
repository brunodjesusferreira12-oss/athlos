'use client';

import {useActionState} from 'react';
import {approveNutritionPlan,completeEvent,createEvent,createNutritionPlan} from './planning-actions';

export type Plan = {id:string; month_start:string; revision:number; content:{guidelines?:string;strategy?:string;context?:string;goals?:string;hydration?:string;starts_on?:string;ends_on?:string}};
export type CalendarEvent = {id:string; event_date:string; title:string; objective:string|null; completed:boolean; result:string|null; kind:string};

function Approval({id}:{id:string}) {
  const [message,action,pending] = useActionState(approveNutritionPlan,'');
  return <form action={action}>
    <input type="hidden" name="plan_id" value={id} />
    <p><label><input className="check" type="checkbox" name="confirm" value="yes" required /> Aprovo esta revisão para o mês indicado.</label></p>
    <button className="secondary" disabled={pending}>Confirmar aprovação</button>
    {message && <p role="status">{message}</p>}
  </form>;
}

export function Nutrition({plans,approved,today,unavailable}:{
  plans:Plan[];approved:{plan_id:string;approved_at:string}[];today:string;unavailable:boolean;
}) {
  const [message,action,pending] = useActionState(createNutritionPlan,'');
  const month = today.slice(0,7);
  const approvals = new Map(approved.map(item=>[item.plan_id,item.approved_at]));
  const active = new Map<string,string>();
  for (const plan of plans) {
    const effective = plan.month_start.startsWith(month) && (!plan.content.starts_on || plan.content.starts_on<=today) &&
      (!plan.content.ends_on || plan.content.ends_on>=today);
    if (effective && approvals.has(plan.id) && !active.has(plan.month_start)) active.set(plan.month_start,plan.id);
  }
  return <>
    <section className="panel">
      <h2>Nova revisão nutricional</h2>
      <p>Registre o planejamento discutido com o ChatGPT, com contexto dos períodos anteriores e das próximas atividades.</p>
      {unavailable ? <p role="alert">O planejamento está temporariamente indisponível.</p> : <form action={action}>
        <label className="field">Mês<input name="month" type="month" defaultValue={month} required /></label>
        <label className="field">Contexto e comparação com períodos anteriores<textarea name="context" maxLength={6000} /></label>
        <label className="field">Orientações alimentares<textarea name="guidelines" maxLength={6000} required /></label>
        <label className="field">Estratégias por tipo de treinamento<textarea name="strategy" maxLength={6000} required /></label>
        <button className="primary" disabled={pending}>Salvar para aprovação</button>
        {message && <p role="status">{message}</p>}
      </form>}
    </section>
    <section className="panel">
      <h2>Planos e revisões</h2>
      {!plans.length && <p>Nenhum plano disponível.</p>}
      {plans.map(plan=>{
        const accepted = approvals.has(plan.id);
        const current = active.get(plan.month_start)===plan.id;
        return <details className="report" key={plan.id} open={plan.month_start.startsWith(month) && current}>
          <summary>{plan.month_start.slice(0,7)} · revisão {plan.revision} · {current ? 'Vigente' : accepted ? 'Revisão aprovada' : 'Aguardando aprovação'}</summary>
          {plan.content.starts_on && <p>Vigência {plan.content.starts_on} a {plan.content.ends_on}</p>}
          {accepted && <p>Aprovado em {approvals.get(plan.id)?.slice(0,10)}</p>}
          {plan.content.goals && <><h3>Objetivos esportivos</h3><p className="report-body">{plan.content.goals}</p></>}
          {plan.content.hydration && <><h3>Hidratação</h3><p className="report-body">{plan.content.hydration}</p></>}
          {plan.content.context && <><h3>Contexto e comparação</h3><p className="report-body">{plan.content.context}</p></>}
          {plan.content.guidelines && <><h3>Orientações alimentares</h3><p className="report-body">{plan.content.guidelines}</p></>}
          {plan.content.strategy && <><h3>Estratégias por treinamento</h3><p className="report-body">{plan.content.strategy}</p></>}
          {!accepted && !unavailable && <Approval id={plan.id} />}
        </details>;
      })}
    </section>
  </>;
}

const kinds = {activity:'Atividade',competition:'Competição',assessment:'Avaliação antropométrica',goal:'Meta esportiva',nutrition:'Revisão nutricional'};

function Completion({event}:{event:CalendarEvent}) {
  const [message,action,pending] = useActionState(completeEvent,'');
  return <form action={action}>
    <input type="hidden" name="event_id" value={event.id} />
    <label className="field">Resultado<textarea name="result" defaultValue={event.result ?? ''} maxLength={2000} /></label>
    <button className="secondary" disabled={pending}>{event.completed ? 'Atualizar resultado' : 'Concluir compromisso'}</button>
    {message && <p role="status">{message}</p>}
  </form>;
}

export function Calendar({events,unavailable,today}:{events:CalendarEvent[];unavailable:boolean;today:string}) {
  const [message,action,pending] = useActionState(createEvent,'');
  const upcoming = events.filter(item=>!item.completed && item.event_date >= today);
  const overdue = events.filter(item=>!item.completed && item.event_date < today);
  const past = events.filter(item=>item.completed).reverse();

  function timeline(title:string,list:CalendarEvent[]) {
    return <section className="panel"><h2>{title}</h2>
      {!list.length && <p>Nenhum compromisso.</p>}
      {list.map(item=><details className="report" key={item.id}>
        <summary>{item.event_date.split('-').reverse().join('/')} · {item.title}</summary>
        <small>{kinds[item.kind as keyof typeof kinds]}</small>
        {item.objective && <p className="report-body">{item.objective}</p>}
        <Completion event={item} />
      </details>)}
    </section>;
  }

  if (unavailable) return <p role="alert">O calendário está temporariamente indisponível.</p>;
  return <>
    <section className="panel">
      <h2>Novo compromisso</h2>
      <form action={action}>
        <label className="field">Título<input name="title" maxLength={160} required /></label>
        <div className="grid fields">
          <label className="field">Data<input name="date" type="date" required /></label>
          <label className="field">Tipo<select name="kind" required>{Object.entries(kinds).map(([kind,label])=><option key={kind} value={kind}>{label}</option>)}</select></label>
        </div>
        <label className="field">Objetivo<textarea name="objective" maxLength={2000} /></label>
        <button className="primary" disabled={pending}>Registrar compromisso</button>
        {message && <p role="status">{message}</p>}
      </form>
    </section>
    {timeline('Próximos compromissos',upcoming)}
    {overdue.length > 0 && timeline('Compromissos pendentes',overdue)}
    {timeline('Histórico e resultados',past)}
  </>;
}
