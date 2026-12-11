'use client';

import {useActionState, useRef, useState} from 'react';
import {bilateralDifference, calculateAnthropometry} from '../../src/domain/anthropometry.mjs';
import {coreFields, extraFields, limbs} from '../../src/anthropometry/fields';
import {saveAssessment} from './assessment-actions';
import {ChartCard,EmptyState,MetricCard,SectionHeader,fullDate} from '../ui/premium';

type Weight = {id: string; measured_at: string; weight_kg: number};
type Result = ReturnType<typeof calculateAnthropometry>;
export type Evaluation = {height_cm?:number|null;waist_natural_cm?:number|null;hip_cm?:number|null;neck_cm?:number|null;id: string; measured_at: string; protocol_version: string; weight_kg: number | null; other_measurements: {local_date_time?: string; result?: Result}};

const format = (value:number|null|undefined, precision = 1) =>
  value == null ? '—' : value.toLocaleString('pt-BR',{maximumFractionDigits:precision, minimumFractionDigits:precision});
const methodNames = {navy: 'US Navy', rfm: 'RFM', deurenberg: 'Deurenberg'} as const;

export function Assessment({weights,history,available}:{weights:Weight[];history:Evaluation[];available:boolean}) {
  const [view,setView]=useState<'assessment'|'history'|'comparison'>('assessment');
  const [step,setStep]=useState(0);
  const stages=['Informações gerais','Tronco','Membros superiores','Membros inferiores','Revisão'];
  const fieldsRef=useRef<HTMLFormElement>(null);
  const [values,setValues] = useState<Record<string,string>>({});
  const [sex,setSex] = useState('');
  const [date,setDate] = useState('');
  const [weightId,setWeightId] = useState('');
  const [message, save, pending] = useActionState(saveAssessment, '');
  const numeric = Object.fromEntries(Object.entries(values).filter(([,value]) => value !== '').map(([key,value]) => [key,Number(value)]));
  const weight = weights.find(reading => reading.id === weightId)?.weight_kg ?? null;
  const result = calculateAnthropometry({...numeric,weight_kg:weight,equation_sex:sex});
  const parsedDate = date ? new Date(date) : null;

  function field(key:string,label:string,unit:string,min:number,max:number,hint?:string) {
    return <label className="field" key={key}><span>{label} <small>{unit}</small></span>
      <input name={key} type="number" inputMode="decimal" min={min} max={max} step={key === 'age_years' ? '1' : 'any'}
        value={values[key] ?? ''} onChange={event => setValues(previous => ({...previous,[key]:event.target.value}))} />
      {hint && <small>{hint}</small>}
    </label>;
  }

  function move(next:number) {
    if (next>step) {
      const invalid=fieldsRef.current?.querySelector<HTMLInputElement>('fieldset:not([hidden]) input:invalid, fieldset:not([hidden]) select:invalid');
      if (invalid) {invalid.reportValidity();return;}
    }
    setStep(next);
  }
  const last=history[0];
  const saved=last?.other_measurements.result;
  return <div className="module-stack">
    <div className="segmented" role="group" aria-label="Medidas">
      {([['assessment','Avaliação'],['history','Histórico'],['comparison','Comparativos']] as const).map(([key,title])=>
        <button key={key} onClick={()=>setView(key)} aria-pressed={view===key}>{title}</button>)}
    </div>
    {view==='assessment'&&<section className="panel">
      <SectionHeader title="Última avaliação" description={last?fullDate(last.measured_at):'Nenhuma avaliação registrada'}/>
      <div className="metric-grid assessment-metrics">
        <MetricCard label="Peso da avaliação" value={last?.weight_kg??null} unit="kg" icon="scale"/>
        <MetricCard label="Altura" value={last?.height_cm??null} unit="cm" icon="measure"/>
        <MetricCard label="Cintura natural" value={last?.waist_natural_cm??null} unit="cm" icon="measure"/>
        <MetricCard label="Quadril" value={last?.hip_cm??null} unit="cm" icon="measure"/>
        <MetricCard label="Pescoço" value={last?.neck_cm??null} unit="cm" icon="measure"/>
        <MetricCard label="IMC" value={saved?.bmi??null} unit="kg/m²" icon="trend"/>
      </div>
    </section>}
    <section className="panel" hidden={view!=='assessment'}>
      <SectionHeader title="Registrar avaliação" description="Use fita horizontal, sem comprimir a pele."/>
      <div className="wizard-progress" aria-label={'Etapa '+(step+1)+' de '+stages.length}>
        {stages.map((title,i)=><span key={title} data-completed={i<=step}/>)}
      </div>
      <h3>{stages[step]} <small>· {step+1} de {stages.length}</small></h3>
      <form ref={fieldsRef} action={save}>
        <fieldset hidden={step!==0}>
        <label className="field">Data e hora da avaliação
          <input name="local_date_time" type="datetime-local" value={date} onChange={event => setDate(event.target.value)} required />
        </label>
        <input type="hidden" name="measured_at" value={parsedDate?.toJSON() ?? ''} />
        <label className="field">Peso da balança inteligente
          <select name="weight_id" value={weightId} onChange={event=>setWeightId(event.target.value)}>
            <option value="">{weights.length ? 'Sem pesagem selecionada' : 'Sem pesagens sincronizadas'}</option>
            {weights.map(reading=><option key={reading.id} value={reading.id}>{format(reading.weight_kg)} kg · {new Date(reading.measured_at).toLocaleString('pt-BR')}</option>)}
          </select>
        </label>
        <label className="field">Sexo utilizado na equação
          <select name="equation_sex" value={sex} onChange={event=>setSex(event.target.value)}>
            <option value="">Selecione</option><option value="male">Masculino</option><option value="female">Feminino</option>
          </select>
        </label>
        <div className="grid fields">{coreFields.slice(0,2).map(([key,label,unit,hint,min,max])=>field(key,label,unit,min,max,hint))}</div>
        </fieldset>
        <fieldset hidden={step!==1}><div className="grid fields">
          {[...coreFields.slice(2),...extraFields].map(([key,label,unit,hint,min,max])=>field(key,label,unit,min,max,hint))}
        </div></fieldset>
        {[2,3].map((stage,index)=><fieldset key={stage} hidden={step!==stage}>
          {(index===0?limbs.slice(0,3):limbs.slice(3)).map(([key,label])=>{
            const right=key+'_right_cm', left=key+'_left_cm';
            const difference=bilateralDifference(numeric[right]??null,numeric[left]??null);
            return <div className="limb" key={key}><h4>{label}</h4><div className="grid fields">
              {field(right,'Direito','cm',1,250)}{field(left,'Esquerdo','cm',1,250)}
            </div><small>Diferença absoluta {format(difference?.absolute_difference_cm)} cm · {format(difference?.difference_pct)}%</small></div>;
          })}
        </fieldset>)}
        <fieldset hidden={step!==4}>
          <p>Confira os resultados estimados e salve a avaliação.</p>
          <p>Peso {format(weight)} kg · IMC {format(result.bmi)}</p>
        </fieldset>
        <div className="filters">
          {step>0&&<button type="button" className="secondary" onClick={()=>move(step-1)}>Voltar</button>}
          {step<4&&<button type="button" className="primary" onClick={()=>move(step+1)}>Continuar</button>}
          {step===4&&<button className="primary" disabled={pending||!available}>{pending?'Salvando…':'Salvar avaliação'}</button>}
          <button type="button" className="secondary" onClick={()=>{setValues({});setSex('');setDate('');setWeightId('');setStep(0);}}>Limpar</button>
        </div>
        {message&&<p role="status">{message}</p>}
      </form>
    </section>
    {view==='assessment'&&step===4&&<section className="panel">
      <h2>Resultados estimados</h2>
      <div className="grid">{Object.entries(result.estimates).map(([key,value])=><div className="result" key={key}>
        <span>{methodNames[key as keyof typeof methodNames]}</span><strong>{format(value?.fat_pct)} %</strong>
        <small>Gordura {format(value?.fat_kg)} kg</small><small>Massa livre de gordura {format(value?.fat_free_kg)} kg</small>
        <small>FFMI {format(value?.ffmi)}</small>
      </div>)}</div>
      <p>IMC {format(result.bmi)} · Cintura/altura {format(result.waist_height_ratio,2)} · Cintura/quadril {format(result.waist_hip_ratio,2)}</p>
      <small>Equações v{result.formula_version}. YMCA aguarda validação científica.</small>
    </section>}
    {view!=='assessment'&&<section className="panel">
      <h2>{view==='history'?'Histórico de avaliações':'Comparativo de métodos'}</h2>
      {available ? <AssessmentHistory history={history} compare={view==='comparison'} /> : <p>O histórico está temporariamente indisponível.</p>}
    </section>}
  </div>;
}

function AssessmentHistory({history,compare}:{history:Evaluation[];compare:boolean}) {
  const [method,setMethod] = useState<keyof typeof methodNames>('navy');
  if (!history.length) return <EmptyState title="Nenhuma avaliação salva" icon="measure"/>;
  const points=history.flatMap(item=>{
    const estimate=item.other_measurements.result?.estimates[method];
    return estimate?[{date:item.measured_at,value:estimate.fat_pct}]:[];
  }).reverse();
  return <>
    {compare&&<div className="grid assessment-metrics">{Object.entries(methodNames).map(([key,label])=>{
      const estimate=history[0].other_measurements.result?.estimates[key as keyof typeof methodNames];
      return <div className="result" key={key}><strong>{label}</strong><span>{format(estimate?.fat_pct)} %</span>
        <small>Gordura {format(estimate?.fat_kg)} kg · Massa livre {format(estimate?.fat_free_kg)} kg · FFMI {format(estimate?.ffmi)}</small></div>;
    })}</div>}
    <label className="field">Método de comparação
      <select value={method} onChange={event=>setMethod(event.target.value as keyof typeof methodNames)}>
        {Object.entries(methodNames).map(([key,name])=><option key={key} value={key}>{name}</option>)}
      </select>
    </label>
    {compare&&<ChartCard title={methodNames[method]+' · Gordura estimada'} unit="%" points={points}/> }
    <ol className="assessment-history">{history.map(item=>{
      const estimate = item.other_measurements.result?.estimates[method];
      const date = (item.other_measurements.local_date_time || item.measured_at).slice(0,16).replace('T',' ');
      return <li key={item.id}>
        <strong>{date}</strong> <small>Protocolo {item.protocol_version} · Equações {item.other_measurements.result?.formula_version ?? '—'}</small>
        <div>{format(estimate?.fat_pct)} % · Peso {format(item.weight_kg)} kg · Gordura {format(estimate?.fat_kg)} kg · Massa livre de gordura {format(estimate?.fat_free_kg)} kg · FFMI {format(estimate?.ffmi)}</div>
        {estimate && <meter min={0} max={100} value={estimate.fat_pct} aria-label={methodNames[method] + ' em ' + date} />}
      </li>;
    })}</ol>
  </>;
}
