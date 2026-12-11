import Link from 'next/link';
import {authConfigured} from '../../src/auth/client';
import {Brand} from '../ui/premium';
import {LoginForm} from './form';

export const dynamic = 'force-dynamic';

export default function Login() {
  return <main className="login-shell"><div className="login-content">
    <Brand/>
    <section className="panel login-panel">
      <h1>Entrar no ATHLOS</h1>
      <p>Acesse sua central de treinamento e recuperação.</p>
      {authConfigured()?<LoginForm/>:<p role="status">A autenticação está indisponível neste ambiente.</p>}
      {authConfigured()&&process.env.ATHLOS_EMAIL_RECOVERY_ENABLED==='true'&&<p><Link href="/login/recovery">Recuperar acesso</Link></p>}
    </section>
  </div></main>;
}
