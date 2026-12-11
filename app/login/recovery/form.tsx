'use client';

import {useActionState} from 'react';
import {finishRecovery,requestRecovery} from './actions';

export function RecoveryForms() {
  const [sent,request,pendingRequest] = useActionState(requestRecovery,'');
  const [updated,finish,pendingFinish] = useActionState(finishRecovery,'');
  return <>
    <form action={request}>
      <label className="field">E-mail autorizado<input name="email" type="email" autoComplete="email" required /></label>
      <button className="secondary" disabled={pendingRequest}>Solicitar código</button>
      {sent && <p role="status">{sent}</p>}
    </form>
    <form action={finish}>
      <label className="field">E-mail da conta<input name="email" type="email" autoComplete="email" required /></label>
      <label className="field">Código de recuperação<input name="token" inputMode="numeric" autoComplete="one-time-code" required /></label>
      <label className="field">Nova senha<input name="password" type="password" autoComplete="new-password" minLength={14} maxLength={72} required /></label>
      <p>Use 14 ou mais caracteres com maiúsculas, minúsculas, números e símbolos.</p>
      <button className="primary" disabled={pendingFinish}>Alterar senha</button>
      {updated && <p role="status">{updated}</p>}
    </form>
  </>;
}
