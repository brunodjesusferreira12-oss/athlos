import {isSisrunTable,parseSisrunTable} from "./sisrun-table.mjs";

const normal = value => value.normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase();
const datePattern = '(\\d{2}/\\d{2}/\\d{4})';
const day = value => {
  const [d,m,y]=value.split('/');
  const iso=y+'-'+m+'-'+d;
  return new Date(iso).toJSON()?.slice(0,10)===iso?iso:null;
};

function category(line,original) {
  if (/treino adicionado automaticamente na sincronizacao/.test(normal(original))) return 'synced';
  const text=normal(line);
  if (/^(?:dia de )?(?:descanso|folga)\b/.test(text)) return 'rest';
  if (/^(?:musculacao|fortalecimento|treino de forca)\b/.test(text)) return 'strength_placeholder';
  if (/^(?:corrida|rodagem|intervalad[oa]|fartlek|longao|trote|educativos)\b/.test(text)) return 'coach';
  return 'unknown';
}

function distance(line) {
  const match=line.match(/(?<![\d.,])(\d{1,3}(?:\.\d{3})+,\d+|\d{1,3}(?:\.\d{3})+(?= *m\b)|\d+(?:[,.]\d+)?)\s*(km|metros?|m)\b/i);
  if(!match) return null;
  const [,raw,unit]=match;
  const decimal=raw.includes(',')?raw.replaceAll('.','').replace(',','.'):unit.toLowerCase()!=='km'&&/^\d{1,3}(\.\d{3})+$/.test(raw)?raw.replaceAll('.',''):raw;
  return {decimal,unit:unit.toLowerCase()==='km'?'km':'m',original:match[0]};
}

function duration(line) {
  const match=normal(line).match(/(\d{1,3})\s*(?:minutos?|min)\b(?:\s*(?:e\s+)?(\d{1,2})\s*(?:segundos?|seg|s)\b)?/);
  return match?Number(match[1])*60+Number(match[2]??0):null;
}

function session(date,lines) {
  if(!lines.length) lines=[''];
  const original=lines.join('\n');
  const kind=category(lines[0],original);
  const blocks=[];
  let group=null;
  const observations=[];
  const metrics={};
  const reasons=[];
  for(const line of lines.slice(1)) {
    const text=normal(line);
    const reps=text.match(/^(?:repetir\s+)?(\d{1,2})\s*(?:vezes|x)\s*:?$/);
    if(reps) {
      group={kind:'repeat',count:Number(reps[1]),steps:[],original:line};
      blocks.push(group);
      continue;
    }
    const step=text.match(/^(aquecimento|educativos?|corrida|recuperacao|des aquecimento|desaquecimento|bloco principal)\b/);
    if(step) {
      const label=step[1].replaceAll(' ','');
      const value={kind:label,original:line,distance:distance(line),duration_seconds:duration(line),zone:text.match(/\b[zZ][1-9]\b/)?.[0]?.toUpperCase()??null};
      if(label==='desaquecimento'||label==='aquecimento') group=null;
      (group?.steps??blocks).push(value);
      continue;
    }
    const field=line.match(/^([^:]+):\s*(.+)$/);
    const key=field&&normal(field[1]);
    if(key==='distancia'||key==='distancia estimada') {
      metrics.planned_distance=distance(field[2]);
      if(!metrics.planned_distance) reasons.push('invalid_distance');
    } else if(key==='distancia executada') {
      metrics.executed_distance=distance(field[2]);
    } else if(key==='duracao minima'||key==='duracao maxima') {
      const seconds=duration(field[2]);
      if(seconds===null) reasons.push('invalid_duration');
      metrics[key.endsWith('minima')?'minimum_duration_seconds':'maximum_duration_seconds']=seconds;
    } else if(['percurso','zona','pace','velocidade'].includes(key)) {
      metrics[key]=field[2];
    } else {
      observations.push(line);
      if(kind==='coach'&&!/^(?:obs(?:ervacoes?)?\b|orientacoes\b)/.test(text)) reasons.push('unrecognized_coach_lines');
    }
  }
  if(kind==='coach'&&!blocks.length&&!metrics.planned_distance&&!metrics.minimum_duration_seconds&&!metrics.maximum_duration_seconds) reasons.push('missing_workout_details');
  if(kind==='coach'&&blocks.some(block=>block.kind==='repeat'&&(!block.count||!block.steps.length))) reasons.push('invalid_repeat');
  if(metrics.minimum_duration_seconds>metrics.maximum_duration_seconds) reasons.push('invalid_duration_range');
  return {date,kind,title:lines[0],original,metrics,blocks,observations,reasons};
}

export function parseSisrun(text,expectedAthlete) {
  const lines=text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  if(isSisrunTable(lines)) return parseSisrunTable(lines,expectedAthlete);
  const reasons=new Set();
  const identity=lines.filter(line=>/^atleta\s*:/i.test(line));
  const period=lines.filter(line=>/^(?:semana|per[ií]odo)\s*:/i.test(line));
  if(!lines.some(line=>/\bsisrun\b/i.test(line))) reasons.add('unrecognized_source');
  if(identity.length!==1||!expectedAthlete||normal(identity[0].split(':').slice(1).join(':'))!==normal(expectedAthlete)) reasons.add('athlete_mismatch');
  const dates=period.length===1&&period[0].match(new RegExp('^.*?:\\s*'+datePattern+'\\s*(?:a|até|[-–])\\s*'+datePattern+'$','i'));
  const startsOn=dates?day(dates[1]):null,endsOn=dates?day(dates[2]):null;
  if(!startsOn||!endsOn||Date.parse(endsOn)-Date.parse(startsOn)!==6*86400000) reasons.add('invalid_week');
  const sessions=[];
  let current=null;
  for(const line of lines) {
    if(identity.includes(line)||period.includes(line)) continue;
    const header=line.match(new RegExp('^'+datePattern+'(?:\\s*[-–:]\\s*|\\s+)?(.*)$'));
    if(header) {
      if(current) sessions.push(session(current.date,current.lines));
      const date=day(header[1]);
      if(!date||!startsOn||!endsOn||date<startsOn||date>endsOn) reasons.add('invalid_session_date');
      current={date,lines:header[2]?[header[2]]:[]};
    } else if(current) current.lines.push(line);
    else if(!/^(?:sisrun|planilha de treinos|tinocoach run)\b/i.test(line)) reasons.add('unrecognized_header');
  }
  if(current) sessions.push(session(current.date,current.lines));
  if(!sessions.length) reasons.add('no_sessions');
  const prescriptive=new Set();
  for(const item of sessions) {
    if(item.kind==='unknown') reasons.add('unknown_session');
    if(item.kind==='coach'||item.kind==='rest') {
      if(prescriptive.has(item.date)) reasons.add('conflicting_sessions');
      prescriptive.add(item.date);
    }
    for(const code of item.reasons) reasons.add(code);
  }
  return {starts_on:startsOn,ends_on:endsOn,sessions,reasons:[...reasons]};
}

function canonicalBlock({original,distance,steps,...block}) {
  return {...block,original:normal(original),distance:distance?{decimal:distance.decimal,unit:distance.unit}:null,
    ...(steps?{steps:steps.map(canonicalBlock)}:{})};
}

export function semanticSisrun(week) {
  return week.sessions.filter(item=>item.kind!=='synced').map(({date,kind,title,metrics,blocks,observations})=>({
    date,kind,title:normal(title),metrics:{...metrics,planned_distance:metrics.planned_distance&&(({decimal,unit})=>({decimal,unit}))(metrics.planned_distance)},
    blocks:blocks.map(canonicalBlock),observations:observations.map(normal),
  })).sort((a,b)=>a.date.localeCompare(b.date)||a.kind.localeCompare(b.kind)||a.title.localeCompare(b.title));
}
