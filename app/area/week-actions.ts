'use server';

import {revalidatePath} from 'next/cache';
import {requireAthlete} from '../../src/auth/server';

export async function saveWeeklySession(_state:string,form:FormData) {
  const {client,user}=await requireAthlete(true);
  const week=String(form.get('week')??''),index=String(form.get('index')??''),state=String(form.get('state')??'');
  if(!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(week)||!/^\d{1,3}$/.test(index)||
      !['planned','done','partial','postponed','cancelled','missed','awaiting_link','review'].includes(state)) return 'Revise os dados da sessão.';
  const choice=String(form.get('workout')??'');
  const split=choice.indexOf(':');
  const source=split<0?null:choice.slice(0,split),workout=split<0?null:choice.slice(split+1);
  if(choice&&(!source||!workout||!['health_export_kit','hypertro'].includes(source))) return 'A atividade selecionada é inválida.';
  const {error}=await client.from('weekly_session_updates').insert({
    user_id:user.id,week_id:week,session_index:Number(index),state,workout_source:source,workout_id:workout,
  });
  if(error) return 'Não foi possível registrar a situação.';
  revalidatePath('/area');
  return 'Situação registrada.';
}
