'use server';

import {createClient} from '@supabase/supabase-js';
import {redirect} from 'next/navigation';

function recoveryClient() {
  const {ATHLOS_EMAIL_RECOVERY_ENABLED:enabled,NEXT_PUBLIC_SUPABASE_URL:url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:key} = process.env;
  if (enabled!=='true' || !url || !key) return null;
  return createClient(url,key,{
    auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false},
    global:{fetch:(input,init)=>fetch(input,{...init,cache:'no-store'})},
  });
}

function address(form:FormData) {
  const email = form.get('email');
  return typeof email==='string' && email.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ? email.trim() : null;
}

export async function requestRecovery(_previous:string,form:FormData) {
  const client = recoveryClient(), email = address(form);
  if (!client || !email) return 'Confira o e-mail ou procure o administrador.';
  await client.auth.resetPasswordForEmail(email);
  return 'Se o endereço estiver autorizado, você receberá um código de recuperação.';
}

export async function finishRecovery(_previous:string,form:FormData) {
  const client = recoveryClient(), email = address(form), token = form.get('token'), password = form.get('password');
  if (!client || !email || typeof token!=='string' || !/^\d{6,10}$/.test(token.trim()) ||
      typeof password!=='string' || password.length<14 || Buffer.byteLength(password)>72 ||
      !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password) || !/[^a-zA-Z0-9\s]/.test(password)) {
    return 'Confira o código e os requisitos da senha.';
  }
  const verified = await client.auth.verifyOtp({email,token:token.trim(),type:'recovery'});
  if (verified.error || !verified.data.session) return 'Código inválido ou expirado.';
  const changed = await client.auth.updateUser({password});
  if (changed.error) {
    await client.auth.signOut({scope:'local'});
    return 'Não foi possível atualizar a senha. Solicite outro código.';
  }
  const revoked = await client.auth.signOut({scope:'global'});
  if (revoked.error) return 'Senha atualizada. A revogação das outras sessões requer ajuda do administrador.';
  redirect('/login');
}
