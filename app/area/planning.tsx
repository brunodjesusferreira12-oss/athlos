'use client';

import {useActionState,useState} from 'react';
import {EmptyState,Icon,SectionHeader,StatusIndicator,fullDate} from '../ui/premium';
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
  const [view,setView]=useState<'all'|'current'|'proposals'|'history'>('all');
  const approvals = new Map(approved.map(item=>[item.plan_id,item.approved_at]));
  const active = new Map<string,string>();
  for (const plan of plans) {
    const effective = plan.month_start.startsWith(month) && (!plan.content.starts_on || plan.content.starts_on<=today) &&
      (!plan.content.ends_on || plan.content.ends_on>=today);
    if (effective && approvals.has(plan.id) && !active.has(plan.month_start)) active.set(plan.month_start,plan.id);
  }
  const currentPlan=plans.find(plan=>active.get(plan.month_start)===plan.id);
  const visible=plans.filter(plan=>view==='all'||(view==='current'&&plan.id===currentPlan?.id)||
    (view==='proposals'&&!approvals.has(plan.id))||(view==='history'&&approvals.has(plan.id)&&plan.id!==currentPlan?.id));
  return <div className="module-stack">
    <section className="panel">
      <SectionHeader title="Planejamento mensal" description="Orientações aprovadas e propostas de revisão."/>
      <div className="segmented" role="group" aria-label="Planos nutricionais">
        {([['all','Todos'],['current','Vigente'],['proposals','Propostas'],['history','Histórico']] as const).map(([key,label])=>
          <button key={key} aria-pressed={view===key} onClick={()=>setView(key)}>{label}</button>)}
      </div>
      {!visible.length&&<EmptyState title="Nenhum plano nesta seleção" icon="nutrition"/>}
      {visible.map(plan=>{
        const accepted=approvals.has(plan.id);
        const current=plan.id===currentPlan?.id;
        const content=plan.content;
        return <details className="report plan-card" key={plan.id} open={current||undefined}>
          <summary><span className="icon-tile"><Icon name="nutrition" size={18}/></span><span className="report-meta">
            <strong>{plan.month_start.slice(0,7)} · Revisão {plan.revision}</strong>
            <small>{current?'Vigente':accepted?'Revisão aprovada':'Aguardando aprovação'}</small></span></summary>
          {content.starts_on&&<p>Vigência {content.starts_on} a {content.ends_on}</p>}
          {accepted&&<p>Aprovado em {approvals.get(plan.id)?.slice(0,10)}</p>}
          {([['goals','Objetivos esportivos'],['hydration','Hidratação'],['context','Fundamentação e contexto'],['guidelines','Orientações alimentares'],
            ['strategy','Estratégias por treinamento']] as const).map(([key,label])=>content[key]&&<div key={key}><h3>{label}</h3><p className="report-body">{content[key]}</p></div>)}
          {!accepted&&currentPlan&&<details className="report"><summary>Consultar plano vigente para comparar</summary>
            {currentPlan.content.goals&&<p className="report-body">{currentPlan.content.goals}</p>}
            {currentPlan.content.guidelines&&<p className="report-body">{currentPlan.content.guidelines}</p>}
            {currentPlan.content.strategy&&<p className="report-body">{currentPlan.content.strategy}</p>}
          </details>}
          {!accepted&&!unavailable&&<Approval id={plan.id}/>}
        </details>;
      })}
    </section>
    <details className="panel report"><summary>Nova revisão nutricional</summary>
      <p>Registre o planejamento discutido com o ChatGPT, com contexto dos períodos anteriores e das próximas atividades.</p>
      {unavailable ? <p role="alert">O planejamento está temporariamente indisponível.</p> : <form action={action}>
        <label className="field">Mês<input name="month" type="month" defaultValue={month} required /></label>
        <label className="field">Contexto e comparação com períodos anteriores<textarea name="context" maxLength={6000} /></label>
        <label className="field">Orientações alimentares<textarea name="guidelines" maxLength={6000} required /></label>
        <label className="field">Estratégias por tipo de treinamento<textarea name="strategy" maxLength={6000} required /></label>
        <button className="primary" disabled={pending}>Salvar para aprovação</button>
        {message && <p role="status">{message}</p>}
      </form>}
    </details>
  </div>;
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
  const [month,setMonth]=useState(today.slice(0,7));
  const [selected,setSelected]=useState(today);
  const [showGoals,setShowGoals]=useState(false);
  const monthStart=new Date(month+'-01T12:00:00Z');
  const weekday=(monthStart.getUTCDay()+6)%7;
  const year=monthStart.getUTCFullYear(), index=monthStart.getUTCMonth();
  const numberOfDays=new Date(Date.UTC(year,index+1,0)).getUTCDate();
  const dayEvents=events.filter(item=>item.event_date===selected);
  const activeGoals=events.filter(item=>item.kind==='goal'&&!item.completed);
  const monthLabel=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(monthStart);
  function shiftMonth(delta:number) {
    const value=new Date(Date.UTC(year,index+delta,1)).toISOString().slice(0,7);
    setMonth(value);setSelected(value+'-01');
  }
  const upcoming = events.filter(item=>!item.completed && item.event_date >= today);
  const overdue = events.filter(item=>!item.completed && item.event_date < today);
  const past = events.filter(item=>item.completed).reverse();

  function timeline(title:string,list:CalendarEvent[]) {
    return <section className="panel"><h2>{title}</h2>
      {!list.length && <EmptyState title="Nenhum compromisso" icon="calendar"/>}
      {list.map(item=><details className="report" key={item.id}>
        <summary><Icon name={item.kind==='goal'?'flag':'calendar'} size={17}/>{fullDate(item.event_date)} · {item.title}{item.completed&&<StatusIndicator>Concluído</StatusIndicator>}</summary>
        <small>{kinds[item.kind as keyof typeof kinds]}</small>
        {item.objective && <p className="report-body">{item.objective}</p>}
        <Completion event={item} />
      </details>)}
    </section>;
  }

  if (unavailable) return <p role="alert">O calendário está temporariamente indisponível.</p>;
  return <div className="module-stack">
    <section className="panel">
      <div className="segmented" role="group" aria-label="Calendário e metas"><button aria-pressed={!showGoals} onClick={()=>setShowGoals(false)}>Calendário</button><button aria-pressed={showGoals} onClick={()=>setShowGoals(true)}>Metas</button></div>
      {showGoals? <p>{activeGoals.length?activeGoals.length+' metas em andamento':'Nenhuma meta ativa.'}</p> : <>
        <div className="sectionhead calendar-head"><button className="secondary" onClick={()=>shiftMonth(-1)} aria-label="Mês anterior">‹</button>
          <h2>{monthLabel}</h2><button className="secondary" onClick={()=>shiftMonth(1)} aria-label="Próximo mês">›</button></div>
        <div className="calendar-grid">{['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].map(day=><small key={day}>{day}</small>)}
          {Array.from({length:weekday},(_,i)=><span key={'space'+i}/>)}
          {Array.from({length:numberOfDays},(_,i)=>{
            const date=month+'-'+String(i+1).padStart(2,'0');
            const hasEvents=events.some(item=>item.event_date===date);
            return <button key={date} aria-label={fullDate(date)+(hasEvents?' com compromissos':'')} aria-pressed={date===selected}
              data-events={hasEvents} onClick={()=>setSelected(date)}>{i+1}</button>;
          })}
        </div>
      </>}
    </section>
    {showGoals?timeline('Objetivos ativos',activeGoals):timeline('Compromissos de '+fullDate(selected),dayEvents)}
    <details className="panel report"><summary>Novo compromisso</summary>
      <form action={action}>
        <label className="field">Título<input name="title" maxLength={160} required /></label>
        <div className="grid fields">
          <label className="field">Data<input key={selected} name="date" type="date" defaultValue={selected} required /></label>
          <label className="field">Tipo<select name="kind" required>{Object.entries(kinds).map(([kind,label])=><option key={kind} value={kind}>{label}</option>)}</select></label>
        </div>
        <label className="field">Objetivo<textarea name="objective" maxLength={2000} /></label>
        <button className="primary" disabled={pending}>Registrar compromisso</button>
        {message && <p role="status">{message}</p>}
      </form>
    </details>
    {timeline('Próximos compromissos',upcoming)}
    {overdue.length > 0 && timeline('Compromissos pendentes',overdue)}
    {timeline('Histórico e resultados',past)}
  </div>;
}
