'use server';

import {revalidatePath} from 'next/cache';
import {requireAthlete} from '../../src/auth/server';

export async function markReportRead(_state:string, form:FormData) {
  const {client,user} = await requireAthlete(true);
  const id = form.get('report_id');
  if (typeof id !== 'string' || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)) return 'Relatório inválido.';
  const {error} = await client.from('report_reads').upsert({report_id:id,user_id:user.id},{
    onConflict:'user_id,report_id',ignoreDuplicates:true,
  });
  if (error) return 'Não foi possível registrar a leitura.';
  revalidatePath('/area');
  return 'Leitura registrada.';
}
