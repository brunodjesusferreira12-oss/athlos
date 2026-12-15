'use client';

import {useActionState,useState} from 'react';
import type {BaseExercise,BaseVersion,RoutineRevision,StrengthBase} from '../../src/domain/strength-base';
import {fullDate} from '../ui/premium';
import {saveStrengthBase,saveStrengthRoutine} from './strength-base-actions';

const days=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
const emptyExercise:BaseExercise={name:'',exercise_id:null,sets:3,reps_min:null,reps_max:null,weight_kg:null,rest_seconds:90,notes:null};
const emptyBase:StrengthBase={name:'',objective:null,notes:null,duration_minutes:null,exercises:[emptyExercise]};
const numeric=(value:string)=>value===''?null:Number(value);

export function BaseDetails({base}:{base:BaseVersion}) {
  return <div className="module-stack">
    {base.document.objective&&<p>{base.document.objective}</p>}
    {base.document.duration_minutes&&<p>Duração prevista · {base.document.duration_minutes} min</p>}
    <ol>{base.document.exercises.map((exercise,index)=><li key={index}>
      <strong>{exercise.name}</strong> · {exercise.sets} séries
      {exercise.reps_min!==null||exercise.reps_max!==null?' · '+(exercise.reps_min??'—')+' a '+(exercise.reps_max??'—')+' repetições':''}
      {exercise.weight_kg!==null?' · '+exercise.weight_kg+' kg previstos':''} · {exercise.rest_seconds} s
      {exercise.notes&&<p className="report-body">{exercise.notes}</p>}
    </li>)}</ol>
    {base.document.notes&&<p className="report-body">{base.document.notes}</p>}
  </div>;
}

function BaseEditor({version}:{version?:BaseVersion}) {
  const [base,setBase]=useState(version?.document??emptyBase);
  const [message,action,pending]=useActionState(saveStrengthBase,'');
  function setExercise(index:number,change:Partial<BaseExercise>){
    setBase(previous=>({...previous,exercises:previous.exercises.map((row,i)=>i===index?{...row,...change}:row)}));
  }
  return <form className="module-stack" action={action}>
    <input type="hidden" name="intent" value="edit"/>
    <input type="hidden" name="base_id" value={version?.base_id??''}/>
    <input type="hidden" name="revision" value={version?.revision??''}/>
    <input type="hidden" name="prescription" value={JSON.stringify(base)}/>
    <label className="field">Nome<input required minLength={2} maxLength={120} value={base.name}
      onChange={event=>setBase({...base,name:event.target.value})}/></label>
    <label className="field">Objetivo<input maxLength={1000} value={base.objective??''}
      onChange={event=>setBase({...base,objective:event.target.value||null})}/></label>
    <label className="field">Duração estimada em minutos<input type="number" min={1} max={600} value={base.duration_minutes??''}
      onChange={event=>setBase({...base,duration_minutes:numeric(event.target.value)})}/></label>
    <label className="field">Observações da ficha<textarea maxLength={2000} value={base.notes??''}
      onChange={event=>setBase({...base,notes:event.target.value||null})}/></label>
    {base.exercises.map((row,i)=><fieldset className="panel module-stack" key={i}>
      <legend>Exercício {i+1}</legend>
      <label className="field">Nome<input required maxLength={180} value={row.name}
        onChange={event=>setExercise(i,{name:event.target.value,exercise_id:null})}/></label>
      <label className="field">Séries<input type="number" required min={1} max={20} value={row.sets}
        onChange={event=>setExercise(i,{sets:Number(event.target.value)})}/></label>
      <label className="field">Repetições mínimas<input type="number" min={1} max={1000} value={row.reps_min??''}
        onChange={event=>setExercise(i,{reps_min:numeric(event.target.value)})}/></label>
      <label className="field">Repetições máximas<input type="number" min={1} max={1000} value={row.reps_max??''}
        onChange={event=>setExercise(i,{reps_max:numeric(event.target.value)})}/></label>
      <label className="field">Carga prevista em kg<input type="number" min={0} max={99999.99} step=".01" value={row.weight_kg??''}
        onChange={event=>setExercise(i,{weight_kg:numeric(event.target.value)})}/></label>
      <label className="field">Intervalo em segundos<input type="number" required min={0} max={1800} value={row.rest_seconds}
        onChange={event=>setExercise(i,{rest_seconds:Number(event.target.value)})}/></label>
      <label className="field">Orientações<textarea maxLength={2000} value={row.notes??''}
        onChange={event=>setExercise(i,{notes:event.target.value||null})}/></label>
      {base.exercises.length>1&&<button type="button" className="secondary"
        onClick={()=>setBase({...base,exercises:base.exercises.filter((_,index)=>index!==i)})}>Remover exercício</button>}
    </fieldset>)}
    {base.exercises.length<40&&<button type="button" className="secondary"
      onClick={()=>setBase({...base,exercises:[...base.exercises,{...emptyExercise}]})}>Adicionar exercício</button>}
    <button className="secondary" disabled={pending}>Salvar {version?'nova versão':'ficha base'}</button>
    {message&&<p role="status">{message}</p>}
  </form>;
}

export function StrengthBasePanel({versions,routine,today,unavailable}:{versions:BaseVersion[];routine:RoutineRevision[];today:string;unavailable:boolean}) {
  const [source,setSource]=useState('');
  const [area,setArea]=useState('library');
  const [edit,setEdit]=useState<string|null>(null);
  const [importMessage,importAction,importPending]=useActionState(saveStrengthBase,'');
  const [routineMessage,routineAction,routinePending]=useActionState(saveStrengthRoutine,'');
  const latest=versions.filter((row,index)=>versions.findIndex(item=>item.base_id===row.base_id)===index);
  const choice=(day:number)=>routine.find(row=>row.weekday===day&&row.effective_on<=today)?.base_id??'';
  if(unavailable) return <section className="panel"><h2>Fichas base</h2><p>Central temporariamente indisponível.</p></section>;
  return <section className="panel module-stack">
    <div className="segmented" role="group" aria-label="Central de Fichas Base">
      {([['library','Fichas'],['routine','Rotina'],['new','Nova ficha'],['import','Importar']] as const).map(([key,label])=>
        <button type="button" key={key} aria-pressed={area===key} onClick={()=>{setArea(key);setEdit(null);}}>{label}</button>)}
    </div>
    {area==='new'&&<><h2>Cadastrar ficha base</h2><BaseEditor/></>}
    {area==='import'&&<section className="module-stack"><h2>Importar prescrições do Hypertro</h2>
      <form className="module-stack" action={importAction}>
        <input type="hidden" name="intent" value="import"/>
        <label className="field">Arquivo JSON de fichas base<input type="file" accept=".json,application/json" onChange={async event=>{
          const file=event.target.files?.[0];setSource(file&&file.size<=262144?await file.text():'');
        }}/></label>
        <label className="field">Ou cole o JSON de prescrições<textarea name="prescription" required maxLength={262144} value={source}
          onChange={event=>setSource(event.target.value)}/></label>
        <button className="secondary" disabled={importPending||!source}>Importar fichas</button>
        {importMessage&&<p role="status">{importMessage}</p>}
      </form>
    </section>}
    {area==='library'&&!latest.length&&<p>Nenhuma ficha base cadastrada.</p>}
    {area==='library'&&latest.map(base=><details key={base.base_id} className="report insight-disclosure">
      <summary>{base.document.name} · v{base.revision} · {base.source==='hypertro'?'Hypertro':'ATHLOS'}</summary>
      {!!base.document.source_weekdays?.length&&<p>Dias de origem no Hypertro · {base.document.source_weekdays.map(day=>days[day]).join(', ')}</p>}
      <BaseDetails base={base}/>
      <button type="button" className="secondary" aria-expanded={edit===base.base_id} onClick={()=>setEdit(edit===base.base_id?null:base.base_id)}>
        {edit===base.base_id?'Fechar edição':'Editar ficha base'}
      </button>
      {edit===base.base_id&&<BaseEditor key={base.id} version={base}/>}
      <details className="report"><summary>Histórico de versões</summary>
        {versions.filter(row=>row.base_id===base.base_id).map(row=><details className="report" key={row.id}>
          <summary>Versão {row.revision} · {fullDate(row.effective_on)}</summary><BaseDetails base={row}/>
        </details>)}
      </details>
    </details>)}
    {area==='routine'&&<section className="module-stack"><h2>Vincular rotina semanal</h2>
      {!latest.length&&<p>Cadastre uma ficha para vincular a rotina.</p>}
      {!!latest.length&&
      <form action={routineAction} className="module-stack" key={routine.map(row=>row.base_id??'').join('|')}>
        {[1,2,3,4,5,6,0].map(day=><label className="field" key={day}>{days[day]}
          <select name={'day_'+day} defaultValue={choice(day)}>
            <option value="">Sem ficha habitual</option>
            {latest.map(base=><option key={base.base_id} value={base.base_id}>{base.document.name}</option>)}
          </select>
        </label>)}
        <button className="secondary" disabled={routinePending}>Salvar rotina</button>
        {routineMessage&&<p role="status">{routineMessage}</p>}
      </form>}
    </section>}
  </section>;
}
