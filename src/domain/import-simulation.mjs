import {parseHealthExport} from './health-import.mjs';
import {parseHypertro} from './sports-import.mjs';

export function simulateImport(files) {
  const output = {available_files:0,accepted_files:0,rejected_files:0,valid_records:0,duplicates:0,
    conflicts:0,rejected_records:0,incomplete_records:0,superseded_records:0,period:null,
    temporal_coverage:{},metrics:[],estimated_payload_bytes:0};
  const seen = new Map();
  const covered = new Map();
  const uniqueDays = new Set();
  for (const bytes of files) {
    output.available_files++;
    let rows;
    try {
      const doc = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
      if (doc?.source==='hypertro') {
        const row = parseHypertro(doc);
        rows = [{type:'strength_hypertro',key:row.external_id,order:row.revision,day:row.local_date,values:row.data}];
      } else {
        const result = parseHealthExport(doc);
        rows = [
          ...result.weights.map(row=>({type:'weight',key:row.measured_at,order:null,day:row.measured_at.slice(0,10),values:{weight_kg:row.weight_kg}})),
          ...result.energy.map(row=>({type:'energy',key:row.timezone+'/'+row.local_date,order:row.exported_at,day:row.local_date,
            values:{active_kcal:row.active_kcal,resting_kcal:row.resting_kcal}})),
          ...result.observations.map(row=>({type:row.kind,key:row.external_id,order:row.observed_at,day:row.local_date,
            values:{...row.data,timezone:row.timezone,started_at:row.started_at,ended_at:row.ended_at}})),
        ];
      }
      if (!rows.length) throw new Error();
    } catch {
      output.rejected_files++;
      continue;
    }

    // Evaluate the whole file before accepting any records from it.
    let duplicates=0, superseded=0, conflicts=0;
    const pending = new Map();
    for (const row of rows) {
      const id = row.type+':'+row.key;
      const prior = pending.get(id) ?? seen.get(id);
      const same = prior && JSON.stringify(prior.values)===JSON.stringify(row.values);
      if (prior && (prior.order===null || prior.order===row.order)) {
        if (same) duplicates++;
        else conflicts++;
        continue;
      }
      if (prior && prior.order>row.order) { superseded++;continue; }
      if (prior && same) duplicates++;
      else if (prior) superseded++;
      pending.set(id,row);
    }
    if (conflicts) {
      output.conflicts+=conflicts;
      output.rejected_files++;
      output.rejected_records+=rows.length;
      continue;
    }
    output.duplicates+=duplicates;
    output.superseded_records+=superseded;
    output.accepted_files++;
    for (const [key,row] of pending) seen.set(key,row);
  }
  for (const row of seen.values()) {
    if (!covered.has(row.type)) covered.set(row.type,new Set());
    covered.get(row.type).add(row.day);
    uniqueDays.add(row.day);
    if (Object.entries(row.values).some(([key,value])=>value===null && !['started_at','ended_at','deviceSource','aggregation'].includes(key))) {
      output.incomplete_records++;
    }
    output.estimated_payload_bytes+=new TextEncoder().encode(JSON.stringify(row)).length;
  }
  const dates=[...uniqueDays].sort();
  output.valid_records=seen.size;
  output.metrics=[...covered.keys()].sort();
  output.period=dates.length?{first:dates[0],last:dates.at(-1),observed_days:dates.length}:null;
  output.temporal_coverage=Object.fromEntries([...covered].map(([type,days])=>[type,days.size]));
  return output;
}
