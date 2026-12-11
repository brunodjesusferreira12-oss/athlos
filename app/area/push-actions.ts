'use server';

import * as webpush from 'web-push';
import {requireAthlete} from '../../src/auth/server';

const hosts = new Set(['web.push.apple.com','fcm.googleapis.com','updates.push.services.mozilla.com']);

function allowedEndpoint(value:unknown):value is string {
  if (typeof value!=='string' || value.length>2048) return false;
  try {
    const url = new URL(value);
    return url.protocol==='https:' && hosts.has(url.hostname) && !url.port &&
      !url.username && !url.password && !url.hash && url.pathname!=='/' &&
      value.startsWith('https://'+url.hostname+'/');
  } catch { return false; }
}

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
  try {
    await webpush.sendNotification({endpoint:data.endpoint,keys:{p256dh:data.p256dh,auth:data.auth}},
      null,{vapidDetails:{subject,publicKey,privateKey},TTL:60,timeout:5000});
    return true;
  } catch (failure) {
    if (failure instanceof webpush.WebPushError && [404,410].includes(failure.statusCode)) {
      await client.from('push_subscriptions').delete().eq('user_id',user.id).eq('endpoint',endpoint);
    }
    return false;
  }
}
