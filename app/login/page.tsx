import {authConfigured} from '../../src/auth/client';
import {LoginForm} from './form';

export const dynamic = 'force-dynamic';

export default function Login() {
  return (
    <main className="login">
      <div className="brand"><img src="/athlos.svg" alt="" width="44" height="44" /><div>ATHLOS<small>A ciência da evolução.</small></div></div>
      <section className="panel">
        <h1>Entrar no ATHLOS</h1>
        {authConfigured() ? <LoginForm /> : <p>A autenticação está indisponível neste ambiente.</p>}
      </section>
    </main>
  );
}
