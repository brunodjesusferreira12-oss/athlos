import Link from 'next/link';
import {notFound} from 'next/navigation';
import {RecoveryForms} from './form';

export const dynamic = 'force-dynamic';

export default function RecoveryPage() {
  if (process.env.ATHLOS_EMAIL_RECOVERY_ENABLED!=='true') notFound();
  return <main className="panel">
    <h1>Recuperar acesso</h1>
    <RecoveryForms />
    <p><Link href="/login">Voltar ao login</Link></p>
  </main>;
}
