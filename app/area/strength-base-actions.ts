'use server';

import {revalidatePath} from 'next/cache';
import {requireAthlete} from '../../src/auth/server';
import {parseHypertroBases,parseStrengthBase,uuidPattern} from '../../src/domain/strength-base';

export async function saveStrengthBase(_state:string, form:FormData) {
  const {client}=await requireAthlete(true);
  const baseId=String(form.get('base_id')??''),revision=Number(form.get('revision')??0);
  const raw=String(form.get('prescription')??'');
  if(raw.length>262144) return 'O arquivo é maior do que o limite de importação.';
  let changes;
  try {
    if(form.get('intent')==='import'){
      changes=parseHypertroBases(JSON.parse(raw)).map(row=>({hypertro_id:row.id,document:row.prescription}));
    } else {
      if(baseId&&(!uuidPattern.test(baseId)||!Number.isSafeInteger(revision)||revision<1)) return 'Atualize a versão da ficha.';
      changes=[{...(baseId?{base_id:baseId,expected_revision:revision}:{}),document:parseStrengthBase(JSON.parse(raw))}];
    }
  } catch {return 'Confira o formato e os campos da ficha prescrita.';}
  const result=await client.rpc('save_strength_bases',{p_changes:changes});
  if(result.error) return result.error.message.includes('existing_base_requires_review')
    ?'Já existe uma ficha com esse identificador e conteúdo diferente. Confira o histórico antes de editar.'
    :'Não foi possível salvar. Atualize a página antes de tentar novamente.';
  revalidatePath('/area');
  return result.data? 'Ficha base salva no histórico.':'A ficha base já contém esses dados.';
}

export async function saveStrengthRoutine(_state:string,form:FormData) {
  const {client}=await requireAthlete(true);
  const slots=Array.from({length:7},(_,weekday)=>({weekday,base_id:String(form.get('day_'+weekday)??'')||null}));
  if(slots.some(slot=>slot.base_id&&!uuidPattern.test(slot.base_id))) return 'Confira as fichas vinculadas.';
  const result=await client.rpc('set_strength_routine',{p_slots:slots});
  if(result.error) return 'Não foi possível salvar a rotina. Confira as fichas vinculadas.';
  revalidatePath('/area');
  return 'Rotina semanal atualizada.';
}

export async function requestStrengthAdaptation(_state:string,form:FormData) {
  const {client}=await requireAthlete(true);
  const week=String(form.get('week')??''),index=String(form.get('index')??''),reason=String(form.get('reason')??'').trim();
  const suggestion=String(form.get('suggestion')??'');
  if(!uuidPattern.test(week)||!/^[0-9]{1,3}$/.test(index)||!reason||reason.length>1000||
      (suggestion&&!uuidPattern.test(suggestion))) return 'Confira a sessão e o motivo da adaptação.';
  const result=await client.rpc('request_strength_adaptation',{p_week_id:week,p_index:Number(index),p_reason:reason,p_suggestion_id:suggestion||null});
  if(result.error) return 'Não foi possível solicitar a adaptação. Confira a sessão SisRUN e a ficha base vinculada.';
  revalidatePath('/area');
  return 'Pedido de adaptação registrado. A ficha base permanece disponível.';
}
