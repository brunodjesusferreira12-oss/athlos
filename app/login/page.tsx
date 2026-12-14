import Link from 'next/link';
import {redirect} from 'next/navigation';
import {authConfigured} from '../../src/auth/client';
import {serverAuth} from '../../src/auth/server';
import {Brand} from '../ui/premium';
import {InstallInstructions} from '../install';
import {LoginForm} from './form';

export const dynamic = 'force-dynamic';

export default async function Login() {
  const configured=authConfigured();
  if (configured) {
    const client=await serverAuth();
    const {data:{user},error}=await client.auth.getUser();
    if (!error && user && !user.is_anonymous) redirect('/area');
  }
  return <main className="login-shell"><div className="login-content">
    <Brand/>
    <section className="panel login-panel">
      <h1>Entrar no ATHLOS</h1>
      <p>Acesse sua central de treinamento e recuperação.</p>
      {configured?<LoginForm/>:<p role="status">A autenticação está indisponível neste ambiente.</p>}
      {configured&&process.env.ATHLOS_EMAIL_RECOVERY_ENABLED==='true'&&<p><Link href="/login/recovery">Recuperar acesso</Link></p>}
    </section>
    <InstallInstructions/>
  </div></main>;
}
