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

export interface PushDeliveryResult {
  status: 'sent' | 'expired' | 'unavailable';
  host: string | null;
  statusCode: number | null;
  reason: string | null;
}

function safeEndpointHost(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    return new URL(value).hostname || null;
  } catch {
    return null;
  }
}

export async function deliverPushDetailed(data: {
  endpoint: string;
  p256dh: string;
  auth: string;
}): Promise<PushDeliveryResult> {
  const {
    ATHLOS_VAPID_PUBLIC_KEY: publicKey,
    ATHLOS_VAPID_PRIVATE_KEY: privateKey,
    ATHLOS_VAPID_SUBJECT: subject,
  } = process.env;
  const host = safeEndpointHost(data.endpoint);
  if (!publicKey || !privateKey || !subject) {
    return { status: 'unavailable', host, statusCode: null, reason: 'missing_vapid_env' };
  }
  if (!allowedEndpoint(data.endpoint)) {
    return { status: 'unavailable', host, statusCode: null, reason: 'disallowed_endpoint' };
  }
  try {
    await webpush.sendNotification(
      { endpoint: data.endpoint, keys: { p256dh: data.p256dh, auth: data.auth } },
      null,
      { vapidDetails: { subject, publicKey, privateKey }, TTL: 3600, timeout: 8000 }
    );
    return { status: 'sent', host, statusCode: 201, reason: null };
  } catch (failure) {
    if (failure instanceof webpush.WebPushError) {
      return {
        status: [404, 410].includes(failure.statusCode) ? 'expired' : 'unavailable',
        host,
        statusCode: failure.statusCode,
        reason: `web_push_http_${failure.statusCode}`,
      };
    }
    const isTimeout =
      failure instanceof Error &&
      (failure.name === 'TimeoutError' ||
        failure.name === 'AbortError' ||
        failure.message.toLowerCase().includes('timeout'));
    return {
      status: 'unavailable',
      host,
      statusCode: null,
      reason: isTimeout ? 'timeout' : 'network_or_runtime_error',
    };
  }
}

export async function deliverPush(data: { endpoint: string; p256dh: string; auth: string }) {
  return (await deliverPushDetailed(data)).status;
}
