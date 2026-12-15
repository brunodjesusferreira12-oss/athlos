'use client';

import {useActionState,useEffect,useState} from 'react';
import {EmptyState,Icon,StatusIndicator,fullDate,number} from '../ui/premium';
import {shortDate} from '../ui/format';
import {adaptationStatus,monday,newestWeeks,scheduleWeek,sessionStates,sessionTitle,sportName,workoutKey,
  type ScheduledSession} from '../../src/domain/schedule';
import {distinctWorkouts,matchingHypertroWorkout,measurement,shiftedDay,sport,type SportsRow} from '../../src/domain/sports-summary.mjs';
import {completeEvent,createEvent} from './planning-actions';
import {areaLink,useAreaLocation} from './location';
import {essential,sessionKind} from './my-week';
import {useAgendaMonth} from './agenda-data';
import {WeekStrip} from './week-strip';

export {Nutrition,type Plan} from './nutrition';
export type CalendarEvent = {id:string;event_date:string;title:string;objective:string|null;completed:boolean;result:string|null;kind:string};

const kinds = {activity:'Atividade',competition:'Competição',assessment:'Avaliação antropométrica',goal:'Meta esportiva',nutrition:'Revisão nutricional'};
const weekdays=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
const validDay=(value:string|null)=>!!value&&/^(19\d{2}|20\d{2}|21\d{2})-\d{2}-\d{2}$/.test(value)&&new Date(value).toJSON()?.slice(0,10)===value;
const sources={coach:'Treinador · SisRUN',habit:'Rotina habitual',adaptation:'Adaptação aprovada',health_export_kit:'Apple Saúde',hypertro:'Hypertro',manual:'Agenda ATHLOS'};
type Entry=({type:'plan';session:ScheduledSession}|{type:'workout';workout:SportsRow}|{type:'event';event:CalendarEvent})&
  {key:string;day:string;category:string;source:keyof typeof sources;title:string;state:string};

function Completion({event,updated}:{event:CalendarEvent;updated:()=>void}) {
  const [message,action,pending]=useActionState(async (previous:string,form:FormData)=>{
    const result=await completeEvent(previous,form);
    if(result==='Resultado registrado.')updated();
    return result;
  },'');
  return <form action={action}>
    <input type="hidden" name="event_id" value={event.id}/>
    <label className="field">Resultado<textarea name="result" defaultValue={event.result??''} maxLength={2000}/></label>
    <button className="secondary" disabled={pending}>{event.completed?'Atualizar resultado':'Concluir compromisso'}</button>
    {message&&<p role="status">{message}</p>}
  </form>;
}

function TimelineItem({item,updated}:{item:Entry;updated:()=>void}) {
  if(item.type==='event') return <details className="panel report schedule-item">
    <summary><span className="report-meta"><strong>{item.title}</strong><small>{item.category} · {item.state}</small></span></summary>
    {item.event.objective&&<p className="report-body">{item.event.objective}</p>}
    {item.event.result&&<p className="report-body">{item.event.result}</p>}
    <Completion event={item.event} updated={updated}/>
  </details>;
  const details=item.type==='plan'?essential(item.session):[
    measurement(item.workout.data.distanceKm)!==null?number(measurement(item.workout.data.distanceKm))+' km':null,
    measurement(item.workout.data.durationSec)!==null?number(measurement(item.workout.data.durationSec)!/60)+' min':null,
  ].filter(Boolean).join(' · ');
  return <a className="panel day-activity schedule-item"
    href={item.type==='plan'?areaLink('week',{week:item.session.week.id,session:item.session.index,date:item.day}):
      areaLink('sports',{date:item.day,workout:workoutKey(item.workout)})}>
    <span><strong>{item.title}</strong><small>{item.category} · {sources[item.source]}{details&&' · '+details}</small>
      {item.type==='plan'&&adaptationStatus(item.session.adaptation)&&<small>{adaptationStatus(item.session.adaptation)}</small>}
      {item.type==='plan'&&item.session.actual&&<small>Execução associada · {sources[item.session.actual.source]}</small>}</span>
    <StatusIndicator tone={item.state==='Realizado'?'lime':'neutral'}>{item.state}</StatusIndicator><Icon name="chevron" size={15}/>
  </a>;
}

export function Calendar({today,revision,goals}:{today:string;revision:string;goals:CalendarEvent[]}) {
  const [view,setView]=useState<'month'|'week'|'list'|'goals'>('month');
  const [filter,setFilter]=useState('');
  const [origin,setOrigin]=useState('');
  const [state,setState]=useState('');
  const [attempt,setAttempt]=useState(0);
  const updated=()=>setAttempt(n=>n+1);
  const [message,action,pending]=useActionState(async (previous:string,form:FormData)=>{
    const result=await createEvent(previous,form);
    if(result==='Compromisso registrado.'){
      const date=form.get('date');
      if(typeof date==='string'&&validDay(date)) select(date);
      updated();
    }
    return result;
  },'');
  useEffect(()=>{
    try {
      const saved=window.sessionStorage.getItem('athlos-agenda-view');
      if(saved==='month'||saved==='week'||saved==='list'||saved==='goals')setView(saved);
    } catch {}
  },[]);
  const location=useAreaLocation();
  const date=location.params.get('date');
  const selected=validDay(date)?date!:today;
  const month=selected.slice(0,7);
  const query=useAgendaMonth(view==='goals'?null:month,revision+'|'+attempt);
  const bundle=query.data;
  const monthStart=new Date(month+'-01T12:00:00Z');
  const firstDay=month+'-01';
  const weekday=(monthStart.getUTCDay()+6)%7;
  const monthLabel=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(monthStart);
  const days=new Date(Date.UTC(monthStart.getUTCFullYear(),monthStart.getUTCMonth()+1,0)).getUTCDate();
  const manual=(view==='goals'?goals:bundle?.events??[]).map<Entry>(event=>({type:'event',event,key:'event:'+event.id,day:event.event_date,
    title:event.title,category:kinds[event.kind as keyof typeof kinds]??'Compromisso',source:'manual',
    state:event.completed?'Concluído':event.event_date<today?'Pendente':'Previsto'}));
  const scheduled=bundle?newestWeeks(bundle.schedule.weeks).flatMap(week=>scheduleWeek(week,bundle.schedule,today)):[];
  const scheduledEntries=scheduled.flatMap<Entry>(session=>{
    const {item}=session;
    if(!item.date||item.kind==='synced') return [];
    return [{type:'plan',session,key:session.week.id+':'+session.index,day:item.date,title:sessionTitle(session),
      category:sessionKind[item.kind],source:session.adaptation?.approved?'adaptation':session.base?'habit':'coach',
      state:item.kind==='rest'?'Descanso':item.kind==='unknown'?'Revisão necessária':sessionStates[session.state]}];
  });
  const hypertro=bundle?.schedule.workouts.filter(row=>row.source==='hypertro')??[];
  const linked=new Set(scheduled.flatMap(session=>session.actual?
    [workoutKey(matchingHypertroWorkout(session.actual,hypertro)??session.actual)]:[]));
  const performed=distinctWorkouts(bundle?.schedule.workouts??[]).filter(row=>!linked.has(workoutKey(row))).map<Entry>(workout=>({
    type:'workout',workout,key:workoutKey(workout),day:workout.local_date,title:String(workout.data.name??sportName[sport(workout)]),
    category:sportName[sport(workout)],source:workout.source,state:'Executado · sem vínculo',
  }));
  const entries=[...scheduledEntries,...performed,...manual].sort((a,b)=>a.day.localeCompare(b.day));
  const filtered=entries.filter(value=>(!filter||value.category===filter)&&(!origin||value.source===origin)&&(!state||value.state===state));
  const display=view==='list'?filtered.filter(item=>item.day.startsWith(month)):
    view==='goals'?manual:filtered.filter(item=>item.day===selected);
  const timelineDays=[...new Set(display.map(item=>item.day))];
  const markers=(day:string)=>[...new Set(filtered.filter(item=>item.day===day).map(item=>item.category))];
  function select(day:string){window.location.hash=areaLink('calendar',{date:day});}
  function shift(amount:number) {
    if(view==='week'){select(shiftedDay(selected,7*amount));return;}
    const value=new Date(monthStart);
    value.setUTCMonth(value.getUTCMonth()+amount);
    select(value.toISOString().slice(0,10));
  }

  return <div className="module-stack">
    <section className="panel week-navigation">
      <div className="segmented agenda-views" role="group" aria-label="Visualização da Agenda">
        {([['month','Mês'],['week','Semana'],['list','Lista'],['goals','Metas']] as const).map(([key,label])=>
          <button type="button" key={key} aria-pressed={view===key} onClick={()=>{
            setView(key);try{window.sessionStorage.setItem('athlos-agenda-view',key);}catch{}
          }}>{label}</button>)}
      </div>
      {view!=='goals'&&<>
        <div className="sectionhead calendar-head">
          <button className="secondary" onClick={()=>shift(-1)} aria-label={view==='week'?'Semana anterior':'Mês anterior'}>‹</button>
          <div><strong>{view==='week'?shortDate(monday(selected))+' – '+shortDate(shiftedDay(monday(selected),6)):monthLabel}</strong>
            {selected!==today&&<button type="button" className="calendar-today" onClick={()=>select(today)}>Hoje</button>}</div>
          <button className="secondary" onClick={()=>shift(1)} aria-label={view==='week'?'Semana seguinte':'Próximo mês'}>›</button>
        </div>
        {view==='week'&&<WeekStrip start={monday(selected)} today={today} selected={selected} select={select} markers={markers}/>}
        {view==='month'&&<div className="calendar-grid">
          {weekdays.map(day=><small key={day}>{day}</small>)}{Array.from({length:weekday},(_,i)=><span key={'pad'+i}/>)}
          {Array.from({length:days},(_,i)=>{
            const day=shiftedDay(firstDay,i);
            const labels=markers(day);
            return <button key={day} type="button" aria-label={[fullDate(day),...labels].join(' · ')}
              aria-current={day===today?'date':undefined} aria-pressed={day===selected} onClick={()=>select(day)}>
              {i+1}<span className="day-markers" aria-hidden="true">{labels.slice(0,3).map(label=><i key={label} data-marker={label}/>)}</span>
            </button>;
          })}
        </div>}
      </>}
    </section>
    {view!=='goals'&&<details className="panel report"><summary>Filtrar atividades</summary><div className="grid fields">
      <label className="field">Modalidade<select value={filter} onChange={event=>setFilter(event.target.value)}>
        <option value="">Todas</option>{[...new Set(entries.map(value=>value.category).concat(filter?[filter]:[]))].sort().map(value=><option key={value}>{value}</option>)}
      </select></label>
      <label className="field">Origem<select value={origin} onChange={event=>setOrigin(event.target.value)}>
        <option value="">Todas</option>{Object.entries(sources).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select></label>
      <label className="field">Situação<select value={state} onChange={event=>setState(event.target.value)}>
        <option value="">Todas</option>{[...new Set(entries.map(value=>value.state).concat(state?[state]:[]))].sort().map(value=><option key={value}>{value}</option>)}
      </select></label>
      {(filter||origin||state)&&<button type="button" className="secondary" onClick={()=>{setFilter('');setOrigin('');setState('');}}>Limpar filtros</button>}
    </div></details>}
    <section className="module-stack">
      <h2>{view==='goals'?'Metas esportivas':view==='list'?'Atividades do mês':'Atividades de '+fullDate(selected)}</h2>
      {query.loading&&<p role="status">Carregando atividades…</p>}
      {query.error&&<p role="alert">A agenda está temporariamente indisponível. <button className="secondary" onClick={()=>setAttempt(n=>n+1)}>Tentar novamente</button></p>}
      {!query.loading&&!query.error&&!display.length&&<div className="panel"><EmptyState title="Nenhuma atividade nesta seleção" icon="calendar"/></div>}
      {timelineDays.map(day=><div className="module-stack" key={day}>
        {(view==='list'||view==='goals')&&<h3>{fullDate(day)}</h3>}
        {display.filter(item=>item.day===day).map(item=><TimelineItem key={item.key} item={item} updated={updated}/>)}
      </div>)}
    </section>
    <details className="panel report"><summary>Novo compromisso</summary>
      <form action={action}>
        <label className="field">Título<input name="title" maxLength={160} required/></label>
        <div className="grid fields">
          <label className="field">Data<input key={selected} name="date" type="date" defaultValue={selected} required/></label>
          <label className="field">Tipo<select name="kind" required>{Object.entries(kinds).map(([kind,label])=><option key={kind} value={kind}>{label}</option>)}</select></label>
        </div>
        <label className="field">Objetivo<textarea name="objective" maxLength={2000}/></label>
        <button className="primary" disabled={pending}>Registrar compromisso</button>
        {message&&<p role="status">{message}</p>}
      </form>
    </details>
  </div>;
}
