import {createHash, timingSafeEqual} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';

const maxBytes = 2 * 1024 * 1024;
export const hash = (input: string | Buffer) => createHash('sha256').update(input).digest();

export function reply(status: number, body: Record<string, unknown>) {
  return Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
}

export async function boundedBody(request: Request) {
  if (!request.body || Number(request.headers.get('content-length')) > maxBytes) return null;
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const {done,value} = await reader.read();
    if (done) return Buffer.concat(parts,length);
    length += value.byteLength;
    if (length > maxBytes) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
}


export function hasToken(request: Request, token: string) {
  return timingSafeEqual(hash(request.headers.get('authorization') ?? ''),hash('Bearer '+token));
}

export function integrationDatabase(url: string, key: string) {
  return createClient(url,key,{
    auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false},
    global:{fetch:(input,init)=>fetch(input,{...init,cache:'no-store'})},
  });
}

export function previewAllows(digest:string,env=process.env) {
  const allowlist = env.ATHLOS_PREVIEW_APPROVED_SHA256;
  if (env.VERCEL_ENV==='preview' || allowlist!==undefined) {
    return (allowlist ?? '').split(',').map(item=>item.trim()).includes(digest);
  }
  return env.VERCEL!=='1' ||
    (env.VERCEL_ENV==='production' && env.ATHLOS_REAL_IMPORTS_ENABLED==='true');
}

export function sourceAllows(digest:string,source:'HEALTH'|'HYPERTRO'|'REPORTS',env=process.env) {
  return (env.VERCEL_ENV==='production' && env['ATHLOS_'+source+'_PRODUCTION_ENABLED']==='true') ||
    previewAllows(digest,env);
}
