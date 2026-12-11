'use client';

import {useActionState} from 'react';
import {login} from './actions';

export function LoginForm() {
  const [message, action, pending] = useActionState(login, '');
  return (
    <form action={action}>
      <label className="field">E-mail<input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
      <label className="field">Senha<input name="password" type="password" autoComplete="current-password" maxLength={1024} required /></label>
      {message && <p role="alert">{message}</p>}
      <button className="primary" disabled={pending}>{pending ? 'Entrando…' : 'Entrar'}</button>
    </form>
  );
}
