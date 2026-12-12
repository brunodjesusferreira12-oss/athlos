type Receiver='SISRUN'|'WEEKLY_PLAN';
type Environment=Record<string,string|undefined>;

export function planningIntake(receiver:Receiver,env:Environment=process.env,now=Date.now()) {
  const prefix='ATHLOS_'+receiver;
  const mode=env.ATHLOS_PLANNING_INGEST_MODE;
  if(env[prefix+'_ENABLED']!=='true'||(mode!=='synthetic'&&mode!=='real')) return null;
  const synthetic=mode==='synthetic';
  const suffix=synthetic?'_SYNTHETIC':'';
  const owner=env[prefix+suffix+'_OWNER_ID'];
  const token=env[prefix+suffix+'_TOKEN'];
  const athlete=env['ATHLOS_SISRUN'+suffix+'_ATHLETE_NAME'];
  const key=env.ATHLOS_SUPABASE_SERVER_KEY;
  const url=env.NEXT_PUBLIC_SUPABASE_URL;
  if(!owner||!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(owner)||!token||token.length<32||!key||!url||
    (receiver==='SISRUN'&&!athlete)) return null;
  const production=env.VERCEL_ENV==='production';
  const realEnabled=env.ATHLOS_REAL_IMPORTS_ENABLED==='true';
  if(!synthetic) {
    if(!production||!realEnabled) return null;
    return {mode,owner,token,athlete,key,url,allows:(_digest:string)=>true};
  }
  const otherReceiver=receiver==='SISRUN'?'WEEKLY_PLAN':'SISRUN';
  if(realEnabled||env['ATHLOS_'+otherReceiver+'_SYNTHETIC_TOKEN']===token||[env.ATHLOS_SISRUN_OWNER_ID,env.ATHLOS_WEEKLY_PLAN_OWNER_ID].some(id=>id?.toLowerCase()===owner.toLowerCase())||
    [env.ATHLOS_SISRUN_TOKEN,env.ATHLOS_WEEKLY_PLAN_TOKEN].includes(token)) return null;
  const hashes=new Set((env[prefix+'_SYNTHETIC_SHA256']??'').split(',').map(hash=>hash.trim()).filter(Boolean));
  if(!hashes.size||[...hashes].some(hash=>!/^[a-f0-9]{64}$/.test(hash))) return null;
  if(production) {
    const limit=env.ATHLOS_PLANNING_SYNTHETIC_UNTIL??'';
    const expiry=Date.parse(limit);
    if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(limit)||!Number.isFinite(expiry)||expiry<=now||expiry-now>2*60*60*1000) return null;
  }
  return {mode,owner,token,athlete,key,url,allows:(digest:string)=>hashes.has(digest)};
}
