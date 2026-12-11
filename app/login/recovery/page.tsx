import {Brand} from '../../ui/premium';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {RecoveryForms} from './form';

export const dynamic = 'force-dynamic';

export default function RecoveryPage() {
  if (process.env.ATHLOS_EMAIL_RECOVERY_ENABLED!=='true') notFound();
  return <main className="login-shell"><div className="login-content"><Brand/><section className="panel login-panel">
    <h1>Recuperar acesso</h1>
    <RecoveryForms />
    <p><Link href="/login">Voltar ao login</Link></p>
  </section></div></main>;
}
