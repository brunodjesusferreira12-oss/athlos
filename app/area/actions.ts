'use server';

import {redirect} from 'next/navigation';
import {revalidatePath} from 'next/cache';
import {requireAthlete, serverAuth} from '../../src/auth/server';
import {authConfigured} from '../../src/auth/client';

export async function logout() {
  if (authConfigured()) {
    const client = await serverAuth(true);
    const {error} = await client.auth.signOut({scope: 'local'});
    if (error) redirect('/area?session=error');
  }
  redirect('/login');
}

export async function saveProfile(_state: string, form: FormData) {
  const {client,user} = await requireAthlete(true);
  const height = form.get('height');
  const sex = form.get('sex');
  const birth = form.get('birth');
  const zone = form.get('timezone');
  const invalid = 'Revise os dados do perfil.';
  if (typeof height !== 'string' || typeof birth !== 'string' || typeof zone !== 'string' ||
      (sex !== '' && sex !== 'male' && sex !== 'female')) return invalid;
  const cm = height === '' ? null : Number(height);
  if (cm !== null && (!Number.isFinite(cm) || cm < 100 || cm > 250)) return invalid;
  if (birth && (!/^\d{4}-\d{2}-\d{2}$/.test(birth) ||
      new Date(birth).toJSON()?.slice(0,10) !== birth || birth > new Date().toISOString().slice(0,10))) return invalid;
  if (!zone || zone.length > 100) return invalid;
  try { new Intl.DateTimeFormat('pt-BR', {timeZone: zone}); } catch { return invalid; }

  const {error} = await client.from('profiles').upsert({
    user_id: user.id, height_cm: cm, birth_date: birth || null, equation_sex: sex || null, timezone: zone,
  });
  if (error) return 'Não foi possível salvar o perfil. Tente novamente.';
  revalidatePath('/area');
  return 'Perfil salvo.';
}
