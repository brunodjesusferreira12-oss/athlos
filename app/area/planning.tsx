'use client';

import {useActionState,useState} from 'react';
import {EmptyState,Icon,SectionHeader,StatusIndicator,fullDate} from '../ui/premium';
import {completeEvent,createEvent} from './planning-actions';

export {Nutrition,type Plan} from './nutrition';
export type CalendarEvent = {id:string; event_date:string; title:string; objective:string|null; completed:boolean; result:string|null; kind:string};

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
