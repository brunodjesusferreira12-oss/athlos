'use server';

import {redirect} from 'next/navigation';
import {authConfigured} from '../../src/auth/client';
import {serverAuth} from '../../src/auth/server';

export async function login(_state: string, form: FormData) {
  if (!authConfigured()) return 'A autenticação está indisponível neste ambiente.';
  const email = form.get('email');
  const password = form.get('password');
  const failure = 'Não foi possível entrar. Verifique os dados ou tente novamente.';
  if (typeof email !== 'string' || typeof password !== 'string' ||
      !email.trim() || email.length > 254 || !password || password.length > 1024) return failure;
  const client = await serverAuth(true);
  const {error} = await client.auth.signInWithPassword({email: email.trim(), password});
  if (error) return failure;
  redirect('/area');
}
