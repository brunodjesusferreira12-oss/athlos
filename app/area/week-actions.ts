'use server';

import {revalidatePath} from 'next/cache';
import {requireAthlete} from '../../src/auth/server';
import {hypertroHandoff} from '../../src/domain/hypertro-handoff';
import {parseWeeklyMessage} from '../../src/domain/weekly-planning';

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

export async function saveStrengthReview(_state:string,form:FormData) {
  const {client,user}=await requireAthlete(true);
  const plan=String(form.get('plan')??''),session=String(form.get('session')??''),decision=String(form.get('decision')??'');
  if(!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(plan)||!/^[\w-]{1,80}$/.test(session)||
    (decision!=='approved'&&decision!=='in_review')) return 'Revise os dados da ficha.';
  if(decision==='approved'){
    const {data,error}=await client.from('weekly_planning_messages').select('document')
      .eq('user_id',user.id).eq('id',plan).eq('kind','weekly_plan').maybeSingle();
    if(error||!data) return 'A ficha está indisponível para aprovação.';
    try {
      const message=parseWeeklyMessage(data.document);
      const selected=message.kind==='weekly_plan'?message.sessions.find(item=>item.id===session):undefined;
      if(!selected||!hypertroHandoff(selected,message.week_id,message.id,message.revision).document){
        return 'A ficha precisa de ajustes para o formato do Hypertro.';
      }
    } catch {
      return 'A ficha precisa de ajustes antes da aprovação.';
    }
  }
  const {error}=await client.from('weekly_strength_reviews').insert({user_id:user.id,plan_id:plan,session_id:session,decision});
  if(error) return 'A decisão não foi registrada. Confira se a ficha continua na revisão vigente.';
  revalidatePath('/area');
  return decision==='approved'?'Ficha aprovada para envio individual.':'Ficha devolvida para revisão.';
}
