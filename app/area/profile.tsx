'use client';

import {useActionState} from 'react';
import {saveProfile} from './actions';

export type ProfileValues = {
  height_cm: number | null;
  birth_date: string | null;
  equation_sex: string | null;
  timezone: string;
};

export function Profile({profile}:{profile: ProfileValues | null}) {
  const [message, action, pending] = useActionState(saveProfile, '');
  return (
    <section className="panel">
      <h2>Perfil do atleta</h2>
      <form action={action}>
        <div className="grid fields">
          <label className="field">Altura (cm)<input name="height" type="number" min={100} max={250} step="0.1" defaultValue={profile?.height_cm ?? ''} /></label>
          <label className="field">Data de nascimento<input name="birth" type="date" defaultValue={profile?.birth_date ?? ''} /></label>
          <label className="field">Sexo utilizado nas equações<select name="sex" defaultValue={profile?.equation_sex ?? ''}><option value="">Selecione</option><option value="male">Masculino</option><option value="female">Feminino</option></select></label>
          <label className="field">Fuso horário<input name="timezone" maxLength={100} required defaultValue={profile?.timezone ?? 'America/Fortaleza'} /></label>
        </div>
        <button className="primary" disabled={pending}>{pending ? 'Salvando…' : 'Salvar perfil'}</button>
        {message && <p role="status">{message}</p>}
      </form>
    </section>
  );
}
