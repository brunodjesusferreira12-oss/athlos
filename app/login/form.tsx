'use client';
import {useActionState,useState} from 'react';
import {Icon} from '../ui/premium';
import {login} from './actions';

export function LoginForm() {
  const [message,action,pending]=useActionState(login,'');
  const [visible,setVisible]=useState(false);
  return <form action={action}>
    <label className="field">E-mail<input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
    <label className="field" htmlFor="premium-password">Senha</label>
    <div className="password-input"><input id="premium-password" name="password" type={visible?'text':'password'} autoComplete="current-password" maxLength={1024} required/>
      <button type="button" aria-label={visible?'Ocultar senha':'Mostrar senha'} aria-pressed={visible} onClick={()=>setVisible(value=>!value)}><Icon name="eye" size={19}/></button>
    </div>
    {message&&<p role="alert">{message}</p>}
    <button className="primary" disabled={pending}>{pending?'Entrando…':'Entrar'}</button>
  </form>;
}
