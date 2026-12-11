'use client';

import {useActionState, useState} from 'react';
import {bilateralDifference, calculateAnthropometry} from '../../src/domain/anthropometry.mjs';
import {coreFields, extraFields, limbs} from '../../src/anthropometry/fields';
import {saveAssessment} from './assessment-actions';

type Weight = {id: string; measured_at: string; weight_kg: number};
type Result = ReturnType<typeof calculateAnthropometry>;
export type Evaluation = {id: string; measured_at: string; protocol_version: string; weight_kg: number | null; other_measurements: {local_date_time?: string; result?: Result}};

const format = (value:number|null|undefined, precision = 1) =>
  value == null ? '—' : value.toLocaleString('pt-BR',{maximumFractionDigits:precision, minimumFractionDigits:precision});
const methodNames = {navy: 'US Navy', rfm: 'RFM', deurenberg: 'Deurenberg'} as const;

export function Assessment({weights,history,available}:{weights:Weight[];history:Evaluation[];available:boolean}) {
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

  return <>
    <section className="panel">
      <h2>Avaliação antropométrica</h2>
      <p>Use fita horizontal, sem comprimir a pele. Informe os pontos medidos no protocolo 1.0.</p>
      <form action={save}>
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
        <div className="grid fields">{[...coreFields,...extraFields].map(([key,label,unit,hint,min,max])=>field(key,label,unit,min,max,hint))}</div>
        <h3>Membros</h3>
        {limbs.map(([key,label]) => {
          const right = key + '_right_cm', left = key + '_left_cm';
          const difference = bilateralDifference(numeric[right] ?? null,numeric[left] ?? null);
          return <div className="limb" key={key}><h4>{label}</h4>
            <div className="grid fields">{field(right,'Direito','cm',1,250)}{field(left,'Esquerdo','cm',1,250)}</div>
            <small>Diferença absoluta {format(difference?.absolute_difference_cm)} cm · {format(difference?.difference_pct)}%</small>
          </div>;
        })}
        <div className="sectionhead">
          <button type="button" className="secondary" onClick={()=>{setValues({});setSex('');setDate('');setWeightId('');}}>Limpar</button>
          <button className="primary" disabled={pending || !available}>{pending ? 'Salvando…' : 'Salvar avaliação'}</button>
        </div>
        {message && <p role="status">{message}</p>}
      </form>
    </section>
    <section className="panel">
      <h2>Resultados estimados</h2>
      <div className="grid">{Object.entries(result.estimates).map(([key,value])=><div className="result" key={key}>
        <span>{methodNames[key as keyof typeof methodNames]}</span><strong>{format(value?.fat_pct)} %</strong>
        <small>Gordura {format(value?.fat_kg)} kg</small><small>Massa livre de gordura {format(value?.fat_free_kg)} kg</small>
        <small>FFMI {format(value?.ffmi)}</small>
      </div>)}</div>
      <p>IMC {format(result.bmi)} · Cintura/altura {format(result.waist_height_ratio,2)} · Cintura/quadril {format(result.waist_hip_ratio,2)}</p>
      <small>Equações v{result.formula_version}. YMCA aguarda validação científica.</small>
    </section>
    <section className="panel">
      <h2>Histórico de avaliações</h2>
      {available ? <AssessmentHistory history={history} /> : <p>O histórico está temporariamente indisponível.</p>}
    </section>
  </>;
}

function AssessmentHistory({history}:{history:Evaluation[]}) {
  const [method,setMethod] = useState<keyof typeof methodNames>('navy');
  if (!history.length) return <p>Nenhuma avaliação salva.</p>;
  return <>
    <label className="field">Método de comparação
      <select value={method} onChange={event=>setMethod(event.target.value as keyof typeof methodNames)}>
        {Object.entries(methodNames).map(([key,name])=><option key={key} value={key}>{name}</option>)}
      </select>
    </label>
    <ol className="assessment-history">{history.map(item=>{
      const estimate = item.other_measurements.result?.estimates[method];
      const date = (item.other_measurements.local_date_time || item.measured_at).slice(0,16).replace('T',' ');
      return <li key={item.id}>
        <strong>{date}</strong> <small>Protocolo {item.protocol_version} · Equações {item.other_measurements.result?.formula_version ?? '—'}</small>
        <div>{format(estimate?.fat_pct)} % · Peso {format(item.weight_kg)} kg · Massa livre de gordura {format(estimate?.fat_free_kg)} kg</div>
        {estimate && <meter min={0} max={100} value={estimate.fat_pct} aria-label={methodNames[method] + ' em ' + date} />}
      </li>;
    })}</ol>
  </>;
}
