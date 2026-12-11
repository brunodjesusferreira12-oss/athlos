import {open} from 'node:fs/promises';
import {extractSisrunText} from '../src/integrations/sisrun-pdf.ts';
import {parseSisrun,type SisrunSession} from '../src/domain/sisrun.mjs';

const athlete=process.env.ATHLOS_SISRUN_ATHLETE_NAME?.trim();
const paths=process.argv.slice(2);
const maxBytes=2*1024*1024;
if(!athlete||!paths.length){
  console.error('Forneça ATHLOS_SISRUN_ATHLETE_NAME no ambiente e um ou mais caminhos de PDF.');
  process.exit(2);
}

function coverage(sessions:SisrunSession[]) {
  let blocks=0,repetitions=0,recovery=0,zone=0;
  function count(items:SisrunSession['blocks']){
    for(const item of items){
      blocks++;
      if(item.kind==='repeat') repetitions++;
      if(item.kind==='recuperacao') recovery++;
      if(item.zone) zone++;
      if(item.steps) count(item.steps);
    }
  }
  for(const item of sessions) count(item.blocks);
  const fields={
    dates:sessions.filter(item=>item.date!==null).length,
    plannedDistance:sessions.filter(item=>item.metrics.planned_distance).length,
    observedDistance:sessions.filter(item=>item.metrics.executed_distance).length,
    minimumDuration:sessions.filter(item=>item.metrics.minimum_duration_seconds!=null).length,
    maximumDuration:sessions.filter(item=>item.metrics.maximum_duration_seconds!=null).length,
    pace:sessions.filter(item=>item.metrics.pace).length,
    zone:sessions.filter(item=>item.metrics.zona).length,
    observations:sessions.filter(item=>item.observations.length).length,
  };
  const kinds=Object.fromEntries(['coach','synced','strength_placeholder','rest','unknown'].map(
    kind=>[kind,sessions.filter(item=>item.kind===kind).length],
  ));
  return {fields,kinds,blocks:{count:blocks,repetitions,recovery,zone}};
}

for(const [index,path] of paths.entries()){
  try {
    const input=await open(path,'r');
    let bytes:Buffer;
    try {
      const stat=await input.stat();
      if(!stat.isFile()||stat.size<5||stat.size>maxBytes) throw new Error('invalid_pdf_size');
      const buffer=Buffer.alloc(stat.size+1);
      let total=0;
      while(total<buffer.length){
        const {bytesRead}=await input.read(buffer,total,buffer.length-total,total);
        if(!bytesRead) break;
        total+=bytesRead;
      }
      if(total!==stat.size) throw new Error('unstable_file');
      bytes=buffer.subarray(0,total);
    } finally {await input.close();}
    const parsed=parseSisrun(await extractSisrunText(bytes),athlete);
    const review=parsed.reasons.length>0;
    console.log(JSON.stringify({
      sample:index+1,status:review?'review':'recognized',periodDetected:Boolean(parsed.starts_on&&parsed.ends_on),
      reasons:parsed.reasons,...(parsed.reasons.includes('athlete_mismatch')?{}:coverage(parsed.sessions)),
    }));
    if(review) process.exitCode=1;
  } catch {
    console.log(JSON.stringify({sample:index+1,status:'review',reasons:['pdf_unavailable_or_unreadable']}));
    process.exitCode=1;
  }
}
