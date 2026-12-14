'use client';

import {useRouter} from 'next/navigation';
import {startTransition} from 'react';

export default function AreaError({reset}: {reset: () => void}) {
  const router = useRouter();
  return <main className="login-shell"><div className="login-content">
    <section className="panel login-panel">
      <h1>Não foi possível abrir o ATHLOS</h1>
      <p>Verifique sua conexão e tente novamente.</p>
      <button type="button" className="primary" onClick={() => {
        startTransition(() => {
          router.refresh();
          reset();
        });
      }}>Tentar novamente</button>
    </section>
  </div></main>;
}
