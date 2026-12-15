'use server';

import {revalidatePath} from 'next/cache';
import {requireAthlete} from '../../src/auth/server';
import {recoveryNote} from '../../src/domain/recovery-note.mjs';

export async function saveRecovery(_state:string,form:FormData) {
  const {client,user} = await requireAthlete(true);
  const date = form.get('date'), fatigue = form.get('fatigue'), exertion = form.get('exertion'), discomfort = form.get('discomfort');
  const extra={
    'Peso nas pernas':form.get('legs')??'', 'Sono percebido':form.get('sleep_quality')??'',
    Disposição:form.get('readiness')??'', 'Local da dor':form.get('pain_site')??'', Observações:form.get('notes')??'',
  };
  if(Object.values(extra).some(value=>typeof value!=='string'||value.length>500)) return 'Revise as observações do diário.';
  const context=recoveryNote(typeof discomfort==='string'?discomfort:'',extra as Record<string,string>);
  if (typeof date!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toJSON()?.slice(0,10)!==date ||
      typeof fatigue!=='string' || (fatigue!=='' && !/^[1-5]$/.test(fatigue)) ||
      typeof exertion!=='string' || (exertion!=='' && !/^(?:[1-9]|10)$/.test(exertion)) ||
      typeof discomfort!=='string' || context.length>1000 || (!fatigue && !exertion && !context)) {
    return 'Informe a data e ao menos uma observação válida.';
  }
  const {error} = await client.from('recovery_entries').upsert({
    user_id:user.id,local_date:date,fatigue:fatigue ? Number(fatigue) : null,
    exertion:exertion ? Number(exertion) : null,discomfort:context || null,
  });
  if (error) return 'Não foi possível salvar o registro.';
  revalidatePath('/area');
  return 'Registro diário salvo.';
}
