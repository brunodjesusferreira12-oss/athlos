type Receiver='SISRUN'|'WEEKLY_PLAN';
type Environment=Record<string,string|undefined>;

function withinIntakeWindow(limit:string|undefined,now:number) {
  if(!limit||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(limit)) return false;
  const remaining=Date.parse(limit)-now;
  return remaining>0&&remaining<=2*60*60*1000;
}

export function planningIntake(receiver:Receiver,env:Environment=process.env,now=Date.now()) {
  const prefix='ATHLOS_'+receiver;
  const mode=receiver==='WEEKLY_PLAN'&&env.ATHLOS_WEEKLY_PLAN_PRODUCTION_ENABLED==='true'&&env.VERCEL_ENV==='production'
    ?'weekly_production':env.ATHLOS_PLANNING_INGEST_MODE;
  if(env[prefix+'_ENABLED']!=='true'||(mode!=='synthetic'&&mode!=='real'&&mode!=='pilot'&&
    mode!=='sisrun_recurring'&&mode!=='weekly_production')) return null;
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
  if(mode==='pilot') {
    const approved=env.ATHLOS_SISRUN_PILOT_SHA256;
    if(receiver!=='SISRUN'||!production||!approved||!/^[a-f0-9]{64}$/.test(approved)||
      !withinIntakeWindow(env.ATHLOS_PLANNING_PILOT_UNTIL,now)) return null;
    if([env.ATHLOS_WEEKLY_PLAN_TOKEN,env.ATHLOS_SISRUN_SYNTHETIC_TOKEN,env.ATHLOS_WEEKLY_PLAN_SYNTHETIC_TOKEN].includes(token)||
      [env.ATHLOS_SISRUN_SYNTHETIC_OWNER_ID,env.ATHLOS_WEEKLY_PLAN_SYNTHETIC_OWNER_ID].some(id=>id?.toLowerCase()===owner.toLowerCase())) return null;
    return {mode,owner,token,athlete,key,url,allows:(digest:string)=>digest===approved};
  }
  if(mode==='sisrun_recurring'||mode==='weekly_production') {
    if((mode==='sisrun_recurring'&&receiver!=='SISRUN')||!production||
      [env.ATHLOS_HEALTH_TOKEN,env.ATHLOS_HYPERTRO_TOKEN,env.ATHLOS_REPORTS_TOKEN,env.ATHLOS_NUTRITION_TOKEN,
        receiver==='SISRUN'?env.ATHLOS_WEEKLY_PLAN_TOKEN:env.ATHLOS_SISRUN_TOKEN,
        env.ATHLOS_SISRUN_SYNTHETIC_TOKEN,env.ATHLOS_WEEKLY_PLAN_SYNTHETIC_TOKEN].includes(token)||
      [env.ATHLOS_SISRUN_SYNTHETIC_OWNER_ID,env.ATHLOS_WEEKLY_PLAN_SYNTHETIC_OWNER_ID].some(id=>id?.toLowerCase()===owner.toLowerCase())) return null;
    return {mode,owner,token,athlete,key,url,allows:(_digest:string)=>true};
  }
  if(mode==='real') {
    if(!production||!realEnabled) return null;
    return {mode,owner,token,athlete,key,url,allows:(_digest:string)=>true};
  }
  const otherReceiver=receiver==='SISRUN'?'WEEKLY_PLAN':'SISRUN';
  if(realEnabled||env['ATHLOS_'+otherReceiver+'_SYNTHETIC_TOKEN']===token||[env.ATHLOS_SISRUN_OWNER_ID,env.ATHLOS_WEEKLY_PLAN_OWNER_ID].some(id=>id?.toLowerCase()===owner.toLowerCase())||
    [env.ATHLOS_SISRUN_TOKEN,env.ATHLOS_WEEKLY_PLAN_TOKEN].includes(token)) return null;
  const hashes=new Set((env[prefix+'_SYNTHETIC_SHA256']??'').split(',').map(hash=>hash.trim()).filter(Boolean));
  if(!hashes.size||[...hashes].some(hash=>!/^[a-f0-9]{64}$/.test(hash))) return null;
  const expires=env.ATHLOS_PLANNING_SYNTHETIC_UNTIL;
  if((production||expires!==undefined)&&!withinIntakeWindow(expires,now)) return null;
  return {mode,owner,token,athlete,key,url,allows:(digest:string)=>hashes.has(digest)};
}
