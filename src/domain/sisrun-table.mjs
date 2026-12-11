const fold=value=>value.normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase();
const weekdays=['dom','seg','ter','qua','qui','sex','sab'];
const table=/^data modalidade tipo intensidade distancia percurso$/;
const columns=line=>table.test(fold(line).replace(/\s+/g,' '));
const sessionDay='(dom|seg|ter|qua|qui|sex|sab)';
const dateLine=/^(\d{2})\/(\d{2})(?:\s+(.+))?$/;
const sync=/^treino adicionado automaticamente na sincronizacao\.?$/;

export function isSisrunTable(lines) {
  return lines.some(columns);
}

function asDate(value){
  const [d,m,y]=value.split('/');
  const iso=y+'-'+m+'-'+d;
  return new Date(iso).toJSON()?.slice(0,10)===iso?iso:null;
}

function header(line){
  const value=fold(line);
  const leading=value.match(new RegExp('^'+sessionDay+'(?:\\s+(.+))?$'));
  if(leading) return {weekday:leading[1],mode:leading[2]??''};
  const trailing=value.match(new RegExp('^(.+)\\s+'+sessionDay+'$'));
  return trailing?{weekday:trailing[2],mode:trailing[1]}:null;
}

function seconds(value){
  const clock=value.match(/^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)$/);
  if(clock&&(!clock[1]||Number(clock[2])<60)) return Number(clock[1]??0)*3600+Number(clock[2])*60+Number(clock[3]);
  const minutes=value.match(/^(\d{1,3})\s*min\b/i);
  if(minutes) return Number(minutes[1])*60;
  const quote=value.match(/^(\d{1,3})\s*['’′]\s*([0-5]?\d)\s*(?:['’′]{2}|["”″])/);
  return quote?Number(quote[1])*60+Number(quote[2]):null;
}

function quantity(value,unit){
  const decimal=value.includes(',')?value.replaceAll('.','').replace(',','.'):
    unit==='m'&&/^\d{1,3}(\.\d{3})+$/.test(value)?value.replaceAll('.',''):value;
  return {decimal,unit,original:value+(unit?' '+unit:'')};
}

function blocksFrom(lines,reasons){
  const entries=[];
  let entry=null;
  for(const line of lines){
    const marker=line.match(/^(\d+\.|-)\s+(.*)$/);
    if(marker||!entry){
      entry={marker:marker?.[1]??'',parts:[marker?.[2]??line],original:[line]};
      entries.push(entry);
    } else {
      entry.parts.push(line);
      entry.original.push(line);
    }
  }
  const blocks=[];
  let group=null;
  for(const {marker,parts,original} of entries){
    const value=parts.join(' ');
    const raw=original.join('\n');
    if(marker!=='-') group=null;
    const repeat=fold(value).match(/^repetir\s+(\d{1,2})x$/);
    if(repeat&&marker!=='-'){
      group={kind:'repeat',count:Number(repeat[1]),steps:[],original:raw};
      blocks.push(group);
      continue;
    }
    const step=value.match(/^(Aquecer|Correr|Descansar|Desaquecer)\s+por\s+(.+)$/i);
    if(!step||(marker==='-'&&!group)){
      reasons.push('unrecognized_coach_lines');
      continue;
    }
    const [,verb,detail]=step;
    const pace=detail.match(/\bPace:\s*(\d{1,2}:[0-5]\d)\s+a\s+(\d{1,2}:[0-5]\d)\s+min\/km\b/i);
    const speed=detail.match(/\bVelocidade:\s*(\d+(?:[,.]\d+)?)\s+a\s+(\d+(?:[,.]\d+)?)\s+km\/h\b/i);
    const intensity=detail.match(/\bIntensidade\s+(Z[1-9])\s+-\s+([^()]+?)\s*(?=\(|$)/i);
    const distance=detail.match(/^(\d+(?:[.,]\d+)*)\s*(km|m)\b/i);
    const duration=seconds(detail);
    const zone=detail.match(/\bIntensidade\s+(Z[1-9])\b/i)?.[1]?.toUpperCase()??null;
    const role=fold(verb)==='descansar'||(group&&zone==='Z1'&&/caminhada|trote bem leve/.test(fold(detail)))?'recovery':undefined;
    const kind=({aquecer:'aquecimento',correr:'corrida',descansar:'recuperacao',desaquecer:'desaquecimento'})[fold(verb)];
    if(!distance&&duration===null) reasons.push('missing_block_quantity');
    if((/\bPace:/i.test(detail)&&!pace)||(/\bVelocidade:/i.test(detail)&&!speed)) reasons.push('invalid_intensity_range');
    (group?.steps??blocks).push({kind,original:raw,distance:distance?quantity(distance[1],distance[2].toLowerCase()):null,
      duration_seconds:duration,zone,intensity:intensity?.[2]?.trim()??null,
      pace:pace?{from:pace[1],to:pace[2],unit:'min/km'}:null,
      speed:speed?{from:speed[1].replace(',','.'),to:speed[2].replace(',','.'),unit:'km/h'}:null,
      ...(role?{role}:{}),
    });
  }
  if(blocks.some(item=>item.kind==='repeat'&&(!item.count||!item.steps.length))) reasons.push('invalid_repeat');
  return blocks;
}

function tableSession(row){
  const reasons=[];
  const metrics={modality:row.mode||null};
  const observations=[];
  const raw=row.body;
  const hasSync=raw.some(line=>sync.test(fold(line)));
  const synced=hasSync&&raw.length===1;
  if(hasSync&&!synced) reasons.push('ambiguous_sync_marker');
  const kind=synced?'synced':({corrida:'coach',musculacao:'strength_placeholder','day off':'rest'})[row.mode]??'unknown';
  let blocks=[];
  if(kind==='coach'){
    const [summary,...detail]=raw;
    const totals=summary?.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(?:(km)\s+)?(Plano)$/i);
    if(totals){
      metrics.training_type=totals[1].trim();
      metrics.planned_distance=quantity(totals[2],totals[3]?'km':null);
      metrics.percurso=totals[4];
    } else {
      reasons.push('unrecognized_coach_summary');
    }
    const instructions=[];
    let descriptive=false;
    for(const line of detail){
      if(/^\(\s*\|\s*\)$/.test(line)) continue;
      const time=line.match(/^Tempo\s+(M[ií]nimo|M[aá]ximo):\s*(.*)$/i);
      if(time){
        const value=seconds(time[2]);
        if(value===null) reasons.push('invalid_duration');
        metrics[fold(time[1])==='minimo'?'minimum_duration_seconds':'maximum_duration_seconds']=value;
      } else if(/^Descri[cç][aã]o:/i.test(line)||descriptive){
        descriptive=true;
        observations.push(line);
      } else instructions.push(line);
    }
    if(metrics.minimum_duration_seconds>metrics.maximum_duration_seconds) reasons.push('invalid_duration_range');
    blocks=blocksFrom(instructions,reasons);
    if(!blocks.length) reasons.push('missing_workout_details');
  } else observations.push(...raw);
  const title=kind==='coach'?metrics.training_type??'Corrida':
    kind==='synced'?(row.mode?'Sincronização · '+row.mode:'Atividade sincronizada'):kind==='rest'?'Descanso':kind==='strength_placeholder'?'Musculação':row.mode||'Atividade';
  return {date:row.date,kind,title,original:row.original.join('\n'),metrics,blocks,observations,reasons};
}

export function parseSisrunTable(lines,expectedAthlete){
  const reasons=new Set();
  const periods=lines.filter(line=>/^semana\s*:/i.test(line));
  const p=periods.length===1?lines.indexOf(periods[0]):-1;
  const bounds=periods[0]?.match(/^Semana:\s*(\d{2}\/\d{2}\/\d{4})\s+at[eé]\s+(\d{2}\/\d{2}\/\d{4})$/i);
  const starts=bounds?asDate(bounds[1]):null;
  const ends=bounds?asDate(bounds[2]):null;
  if(!expectedAthlete||p!==1||fold(lines[0])!==fold(expectedAthlete)) reasons.add('athlete_mismatch');
  const validWeek=starts&&ends&&Date.parse(ends)-Date.parse(starts)===6*86400000;
  if(!validWeek) reasons.add('invalid_week');
  if(!columns(lines[p+1]??'')) reasons.add('unrecognized_header');
  const dates=new Map();
  if(validWeek){
    for(let i=0;i<7;i++){
      const date=new Date(Date.parse(starts)+i*86400000);
      const iso=date.toISOString().slice(0,10);
      dates.set(iso.slice(8,10)+'/'+iso.slice(5,7),{iso,weekday:weekdays[date.getUTCDay()]});
    }
  }
  const sessions=[];
  let row=null;
  let finished=false;
  for(let i=Math.max(0,p+2);i<lines.length;i++){
    const line=lines[i];
    if(/^legendas$/i.test(line)){finished=true;break;}
    if(columns(line)) continue;
    const next=lines[i+1]?.match(dateLine);
    const entry=next&&header(line);
    if(entry){
      if(row) sessions.push(tableSession(row));
      const date=dates.get(next[1]+'/'+next[2]);
      if(!date||date.weekday!==entry.weekday) reasons.add('invalid_session_date');
      row={...entry,date:date?.iso??null,original:[line,lines[i+1]],body:next[3]?[next[3]]:[]};
      i++;
    } else if(row){
      row.original.push(line);
      row.body.push(line);
    } else reasons.add('unrecognized_header');
  }
  if(row) sessions.push(tableSession(row));
  if(!finished) reasons.add('missing_table_footer');
  if(!sessions.length) reasons.add('no_sessions');
  const prescribed=new Set();
  for(const item of sessions){
    if(item.kind==='unknown') reasons.add('unknown_session');
    if(item.kind==='coach'||item.kind==='rest'){
      if(prescribed.has(item.date)) reasons.add('conflicting_sessions');
      prescribed.add(item.date);
    }
    for(const reason of item.reasons) reasons.add(reason);
  }
  return {starts_on:starts,ends_on:ends,sessions,reasons:[...reasons]};
}
