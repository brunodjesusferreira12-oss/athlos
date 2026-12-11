'use server';

import {revalidatePath} from 'next/cache';
import {requireAthlete} from '../../src/auth/server';

function field(form:FormData, name:string, limit:number) {
  const value = form.get(name);
  return typeof value === 'string' && value.length <= limit ? value.trim() : null;
}

const uuid = (value: FormDataEntryValue | null): value is string =>
  typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
const day = (value:string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value).toJSON()?.slice(0,10) === value;

export async function createNutritionPlan(_state:string,form:FormData) {
  const {client,user} = await requireAthlete(true);
  const month = field(form,'month',7);
  const guidelines = field(form,'guidelines',6000);
  const strategy = field(form,'strategy',6000);
  const context = field(form,'context',6000);
  if (!month || !day(month+'-01') || !guidelines || !strategy || context === null) {
    return 'Informe o mês, as orientações e as estratégias.';
  }
  const monthStart = month+'-01';
  const {data,error} = await client.from('nutrition_plans').select('revision').eq('user_id',user.id)
    .eq('month_start',monthStart).order('revision',{ascending:false}).limit(1).maybeSingle();
  if (error) return 'Não foi possível consultar as revisões do mês.';
  const created = await client.from('nutrition_plans').insert({
    user_id:user.id,month_start:monthStart,revision:(data?.revision ?? 0)+1,content:{guidelines,strategy,context},
  });
  if (created.error?.code === '23505') return 'Uma revisão foi criada simultaneamente. Tente novamente.';
  if (created.error) return 'Não foi possível salvar a revisão.';
  revalidatePath('/area');
  return 'Revisão salva para aprovação.';
}

export async function approveNutritionPlan(_state:string,form:FormData) {
  const {client,user} = await requireAthlete(true);
  const id = form.get('plan_id');
  if (!uuid(id) || form.get('confirm') !== 'yes') return 'Confirme a aprovação desta revisão.';
  const {error} = await client.from('nutrition_approvals').upsert({user_id:user.id,plan_id:id},{
    onConflict:'user_id,plan_id',ignoreDuplicates:true,
  });
  if (error) return 'Não foi possível aprovar a revisão.';
  revalidatePath('/area');
  return 'Revisão aprovada.';
}

export async function createEvent(_state:string,form:FormData) {
  const {client,user} = await requireAthlete(true);
  const title = field(form,'title',160);
  const date = field(form,'date',10);
  const kind = field(form,'kind',20);
  const objective = field(form,'objective',2000);
  if (!title || !date || !day(date) || !kind || objective === null ||
      !['activity','competition','assessment','goal','nutrition'].includes(kind)) return 'Revise os dados do compromisso.';
  const {error} = await client.from('calendar_events').insert({
    user_id:user.id,event_date:date,kind,title,objective:objective || null,
  });
  if (error) return 'Não foi possível criar o compromisso.';
  revalidatePath('/area');
  return 'Compromisso registrado.';
}

export async function completeEvent(_state:string,form:FormData) {
  const {client,user} = await requireAthlete(true);
  const id = form.get('event_id');
  const result = field(form,'result',2000);
  if (!uuid(id) || result === null) return 'Revise os dados do resultado.';
  const {data,error} = await client.from('calendar_events').update({completed:true,result:result || null})
    .eq('id',id).eq('user_id',user.id).select('id').maybeSingle();
  if (error || !data) return 'Não foi possível atualizar o compromisso.';
  revalidatePath('/area');
  return 'Resultado registrado.';
}
