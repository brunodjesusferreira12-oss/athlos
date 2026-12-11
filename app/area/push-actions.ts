'use server';

import {allowedEndpoint, deliverPush} from '../../src/integrations/push';
import {requireAthlete} from '../../src/auth/server';

export async function setPushSubscription(input:{endpoint:string;p256dh:string;auth:string}) {
  const {client,user} = await requireAthlete(true);
  if (!process.env.ATHLOS_VAPID_PRIVATE_KEY || !allowedEndpoint(input?.endpoint) ||
      typeof input.p256dh!=='string' || !/^[A-Za-z0-9_-]{87}$/.test(input.p256dh) ||
      typeof input.auth!=='string' || !/^[A-Za-z0-9_-]{22}$/.test(input.auth)) return false;
  const {error} = await client.from('push_subscriptions').upsert({
    user_id:user.id,endpoint:input.endpoint,p256dh:input.p256dh,auth:input.auth,
  });
  return !error;
}

export async function removePushSubscription(endpoint:string) {
  const {client,user} = await requireAthlete(true);
  if (!allowedEndpoint(endpoint)) return false;
  const {error} = await client.from('push_subscriptions').delete().eq('user_id',user.id).eq('endpoint',endpoint);
  return !error;
}

export async function sendPushTest(endpoint:string) {
  const {client,user} = await requireAthlete(true);
  const {ATHLOS_VAPID_PUBLIC_KEY:publicKey,ATHLOS_VAPID_PRIVATE_KEY:privateKey,ATHLOS_VAPID_SUBJECT:subject} = process.env;
  if (!publicKey || !privateKey || !subject || !allowedEndpoint(endpoint)) return false;
  const {data,error} = await client.from('push_subscriptions').select('endpoint,p256dh,auth')
    .eq('user_id',user.id).eq('endpoint',endpoint).maybeSingle();
  if (error || !data || !allowedEndpoint(data.endpoint)) return false;
  const status = await deliverPush(data);
  if (status==='expired') {
    await client.from('push_subscriptions').delete().eq('user_id',user.id).eq('endpoint',endpoint)
      .eq('p256dh',data.p256dh).eq('auth',data.auth);
  }
  return status==='sent';
}
