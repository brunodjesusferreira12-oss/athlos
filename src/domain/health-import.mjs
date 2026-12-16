import {dailyExportCoverage,healthObservations} from './sports-import.mjs';
// Pure parser. No network, storage or credentials.
const finite=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const iso=(v)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
const day=(v)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
export function parseHealthExport(doc){
 if(doc?.meta?.schemaVersion!==2||doc?.meta?.app!=='Health Export Kit'||!iso(doc.meta.exportedAt))throw new Error('Unsupported export');
 const zone=doc.activity?.timeZone??doc.meta.timeZone;
 if(typeof zone!=='string')throw new Error('Missing timezone');
 try{new Intl.DateTimeFormat('en',{timeZone:zone})}catch{throw new Error('Invalid timezone')}
 const weights=new Map(), energy=new Map();
 const body=doc.additional?.body;
 if(body?.readings?.bodyMass!==undefined){
 if(body.units?.bodyMass!=='kg'||!Array.isArray(body.readings.bodyMass))throw new Error('Invalid weight units or readings');
 for(const row of body.readings.bodyMass){
 if(!iso(row.time)||!finite(row.value,20,400))throw new Error('Invalid weight');
 const key=new Date(row.time).toISOString();
 if(weights.has(key)&&weights.get(key).weight_kg!==row.value)throw new Error('Conflicting weight');
 weights.set(key,{measured_at:key,weight_kg:row.value,source:'health_export_kit'});
 }}
 for(const row of doc.activity?.daily??[]){
 if(!day(row.date))throw new Error('Invalid date');
 const active=row.activeEnergyKcal??null,resting=row.basalEnergyKcal??null;
 if([active,resting].some(v=>v!==null&&!finite(v,0,100000)))throw new Error('Invalid energy');
 const next={local_date:row.date,timezone:zone,active_kcal:active,resting_kcal:resting,
   ...dailyExportCoverage(doc.meta,zone,row.date),exported_at:new Date(doc.meta.exportedAt).toISOString()};
 if(active===null&&resting===null)continue;
 if(energy.has(row.date)&&JSON.stringify(energy.get(row.date))!==JSON.stringify(next))throw new Error('Conflicting daily energy');
 energy.set(row.date,next);
 }
 return {weights:[...weights.values()],energy:[...energy.values()],observations:healthObservations(doc,zone)};
}
export function recordedEnergy(row){return row.active_kcal==null||row.resting_kcal==null?null:row.active_kcal+row.resting_kcal;}
