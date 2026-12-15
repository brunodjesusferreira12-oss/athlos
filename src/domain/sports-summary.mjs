export function shiftedDay(day, offset) {
  const date = new Date(day+'T00:00:00Z');
  date.setUTCDate(date.getUTCDate()+offset);
  return date.toISOString().slice(0,10);
}

export function inPeriod(rows, end, days) {
  const start = shiftedDay(end,1-days);
  return rows.filter(row=>row.local_date>=start && row.local_date<=end);
}

export function measurement(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function recordedTotal(values) {
  const present = values.filter(value=>value!==null);
  return present.length ? present.reduce((total,value)=>total+value,0) : null;
}

export function recordedAverage(values) {
  const present = values.filter(value=>value!==null);
  return present.length ? recordedTotal(present)/present.length : null;
}

export function sport(row) {
  const type = String(row.data.type??'').toLowerCase();
  if (type.includes('running') || type.includes('corrida')) return 'running';
  if (type.includes('strength') || type.includes('musculação')) return 'strength';
  if (type.includes('soccer') || type.includes('futebol') || type.includes('football')) return 'football';
  if (type.includes('calisthenics') || type.includes('calistenia')) return 'calisthenics';
  return 'other';
}

export function matchingHypertroWorkout(row,strength) {
  if(row.source==='hypertro'||sport(row)!=='strength'||!row.started_at||!row.ended_at) return undefined;
  const start=Date.parse(row.started_at),end=Date.parse(row.ended_at);
  const matches=strength.filter(candidate=>{
      const otherStart = Date.parse(candidate.started_at), otherEnd = Date.parse(candidate.ended_at);
      const overlap = Math.min(end,otherEnd)-Math.max(start,otherStart);
      return overlap>0 && overlap>=0.7*Math.max(end-start,otherEnd-otherStart);
  });
  return matches.length===1?matches[0]:undefined;
}

export function distinctWorkouts(rows) {
  const workouts = rows.filter(row=>row.kind==='workout');
  const strength = workouts.filter(row=>row.source==='hypertro');
  return workouts.filter(row=>!matchingHypertroWorkout(row,strength));
}

export function workoutSummary(rows) {
  const durations = rows.map(row=>measurement(row.data.durationSec));
  const distances = rows.map(row=>measurement(row.data.distanceKm));
  const paired = rows.filter(row=>measurement(row.data.durationSec)>0 && measurement(row.data.distanceKm)>0);
  const distance = recordedTotal(distances);
  const pace = paired.length
    ? recordedTotal(paired.map(row=>row.data.durationSec))/recordedTotal(paired.map(row=>row.data.distanceKm))
    : null;
  return {count:rows.length,duration:recordedTotal(durations),distance,pace,paceCount:paired.length,
    distanceCount:distances.filter(value=>value!==null).length,
    heart:recordedAverage(rows.map(row=>measurement(row.data.averageHeartRateBpm))),
    volume:recordedTotal(rows.map(row=>measurement(row.data.volumeKg)))};
}

export function sleepOnsetSpread(rows) {
  const zones = new Set(rows.map(row=>row.timezone));
  if (zones.size!==1) return null;
  const clock = new Intl.DateTimeFormat('en-GB',{timeZone:rows[0].timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const byNight = new Map();
  for (const row of rows) {
    if (row.started_at && (!byNight.has(row.local_date) || row.started_at<byNight.get(row.local_date))) {
      byNight.set(row.local_date,row.started_at);
    }
  }
  const starts = [...byNight.values()].map(start=>{
    const [hour,minute] = clock.format(new Date(start)).split(':').map(Number);
    // Compare bedtime around midnight, using local noon as the boundary.
    return ((hour+12)%24)*60+minute;
  });
  return starts.length>=2?Math.max(...starts)-Math.min(...starts):null;
}

export function maximumLoads(rows) {
  const lifts = new Map();
  for (const row of rows) {
    for (const exercise of Array.isArray(row.data.exercises)?row.data.exercises:[]) {
      const loads = exercise.sets.map(set=>measurement(set.weight_kg)).filter(value=>value!==null);
      if (!loads.length) continue;
      const previous = lifts.get(exercise.id);
      const current = Math.max(...loads);
      if (!previous || current>previous.kg) lifts.set(exercise.id,{name:exercise.name,kg:current});
    }
  }
  return lifts;
}
