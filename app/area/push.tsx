'use client';

import {useEffect,useState} from 'react';
import {removePushSubscription,sendPushTest,setPushSubscription} from './push-actions';

export function PushSettings({publicKey}:{publicKey:string|null}) {
  const [endpoint,setEndpoint] = useState('');
  const [supported,setSupported] = useState(false);
  const [pending,setPending] = useState(false);
  const [status,setStatus] = useState('');

  useEffect(()=>{
    const available = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    setSupported(available);
    if (available) void navigator.serviceWorker.getRegistration()
      .then(async registration=>{setEndpoint((await registration?.pushManager.getSubscription())?.endpoint ?? '');})
      .catch(()=>setStatus('Não foi possível consultar a inscrição.'));
  },[]);

  async function change(kind:'register'|'remove'|'test') {
    setPending(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) throw new Error();
      const existing = await registration.pushManager.getSubscription();
      if (kind==='register' && publicKey) {
        if (await Notification.requestPermission()!=='granted') {
          setStatus('O navegador não concedeu permissão de notificação.');
          return;
        }
        const subscription = existing ?? await registration.pushManager.subscribe({
          userVisibleOnly:true,applicationServerKey:publicKey,
        });
        const {p256dh,auth} = subscription.toJSON().keys ?? {};
        if (!p256dh || !auth || !await setPushSubscription({endpoint:subscription.endpoint,p256dh,auth})) {
          if (!existing) await subscription.unsubscribe();
          throw new Error();
        }
        setEndpoint(subscription.endpoint);
        setStatus('Notificações habilitadas neste dispositivo.');
      }
      if (kind==='remove' && existing) {
        if (!await removePushSubscription(existing.endpoint)) throw new Error();
        await existing.unsubscribe();
        setEndpoint('');
        setStatus('Inscrição cancelada.');
      }
      if (kind==='test' && existing) {
        setStatus(await sendPushTest(existing.endpoint)?'Notificação aceita pelo serviço de envio.':'Não foi possível enviar a notificação.');
      }
    } catch {
      setStatus('Não foi possível concluir a operação.');
    } finally {
      setPending(false);
    }
  }

  return <section className="panel">
    <h2>Notificações Web Push</h2>
    {!publicKey && <p>Envio indisponível neste ambiente.</p>}
    {!supported && <p>No iPhone, abra o ATHLOS pelo ícone na Tela de Início para gerenciar notificações.</p>}
    {supported && <div className="filters">
      {!endpoint && publicKey && <button disabled={pending} onClick={()=>void change('register')}>Ativar notificações</button>}
      {endpoint && <button disabled={pending} onClick={()=>void change('remove')}>Cancelar inscrição</button>}
      {endpoint && publicKey && <button disabled={pending} onClick={()=>void change('test')}>Enviar notificação de teste</button>}
    </div>}
    {status && <p role="status">{status}</p>}
  </section>;
}
