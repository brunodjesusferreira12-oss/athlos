import * as webpush from 'web-push';

const hosts = new Set(['web.push.apple.com','fcm.googleapis.com','updates.push.services.mozilla.com']);

export function allowedEndpoint(value:unknown):value is string {
  if (typeof value!=='string' || value.length>2048) return false;
  try {
    const url = new URL(value);
    return url.protocol==='https:' && hosts.has(url.hostname) && !url.port &&
      !url.username && !url.password && !url.hash && url.pathname!=='/' &&
      value.startsWith('https://'+url.hostname+'/');
  } catch { return false; }
}

export async function deliverPush(data:{endpoint:string;p256dh:string;auth:string}) {
  const {ATHLOS_VAPID_PUBLIC_KEY:publicKey,ATHLOS_VAPID_PRIVATE_KEY:privateKey,ATHLOS_VAPID_SUBJECT:subject} = process.env;
  if (!publicKey || !privateKey || !subject || !allowedEndpoint(data.endpoint)) return 'unavailable';
  try {
    await webpush.sendNotification({endpoint:data.endpoint,keys:{p256dh:data.p256dh,auth:data.auth}},
      null,{vapidDetails:{subject,publicKey,privateKey},TTL:60,timeout:5000});
    return 'sent';
  } catch (failure) {
    return failure instanceof webpush.WebPushError && [404,410].includes(failure.statusCode) ? 'expired' : 'unavailable';
  }
}
