import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {isAuthRetryableFetchError} from '@supabase/supabase-js';
import {authConfigured, createAuthClient} from './client';

export async function serverAuth(writable = false) {
  const jar = await cookies();
  return createAuthClient({
    getAll: () => jar.getAll(),
    setAll: (updates) => {
      if (writable) updates.forEach(({name,value,options}) => jar.set(name,value,options));
    },
  });
}

export async function requireAthlete(writable = false) {
  if (!authConfigured()) redirect('/login');
  const client = await serverAuth(writable);
  const {data, error} = await client.auth.getUser();
  if (error && (isAuthRetryableFetchError(error) || error.status === 429 || (error.status ?? 0) >= 500)) {
    throw new Error('Não foi possível verificar a sessão.');
  }
  if (error || !data.user || data.user.is_anonymous) redirect('/login');
  return {client, user: data.user};
}
