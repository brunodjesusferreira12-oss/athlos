const time = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
      !Number.isFinite(Date.parse(value))) throw new Error('Invalid timestamp');
  return new Date(value).toISOString();
};
const date = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      new Date(value).toJSON()?.slice(0,10) !== value) throw new Error('Invalid date');
  return value;
};
const number = value => {
  if (value == null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error('Invalid measurement');
  return value;
};
const text = value => {
  if (typeof value !== 'string' || !value.trim() || value.length > 180) throw new Error('Invalid label');
  return value;
};
const localDate = (instant,zone) => {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(instant));
  return ['year','month','day'].map(field=>parts.find(part=>part.type===field).value).join('-');
};
const fields = (row, keys) => Object.fromEntries(keys.map(key=>[key,number(row[key])]));

function exportClock(meta,zone) {
  const formatter = new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const local = timestamp=>formatter.format(timestamp).replace(' ','T');
  const cache = new Map();
  return value=>{
    if (typeof value !== 'string' || !/^\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) return time(value);
    if (cache.has(value)) return cache.get(value);
    const lower = Date.parse(time(meta.rangeStart)), upper = Date.parse(time(meta.rangeEnd));
    if (upper < lower || upper-lower > 370*86400000) throw new Error('Invalid export range');
    // Some sessions straddle the selected interval. Allow one adjacent day on either side.
    const min = lower-86400000, max = upper+86400000;
    const matches = new Set();
    for (let year=Number(local(min).slice(0,4));year<=Number(local(max).slice(0,4));year++) {
      const wall = year+'-'+value.replace(' ','T');
      const naive = Date.parse(wall+'Z');
      if (!Number.isFinite(naive)) continue;
      for (const offsetSample of [naive-86400000,naive,naive+86400000]) {
        const offset = Date.parse(local(offsetSample)+'Z')-offsetSample;
        const instant = naive-offset;
        if (instant>=min && instant<=max && local(instant)===wall) matches.add(new Date(instant).toISOString());
      }
    }
    if (matches.size !== 1) throw new Error('Ambiguous or out-of-range local timestamp');
    const result = [...matches][0];
    cache.set(value,result);
    return result;
  };
}

export function dailyExportCoverage(meta, zone, day) {
  if (!meta.rangeStart || !meta.rangeEnd) return {coverage:'unknown'};
  const rangeStart = time(meta.rangeStart);
  const rangeEnd = time(meta.rangeEnd);
  if (rangeStart >= rangeEnd) return {coverage:'unknown'};
  const clock = new Intl.DateTimeFormat('sv-SE', {timeZone:zone, hourCycle:'h23',
    year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit'});
  const starts = clock.format(new Date(rangeStart));
  const ends = clock.format(new Date(rangeEnd));
  const startsWithinDay = starts.slice(0,10) === day && !starts.endsWith('00:00:00');
  const endsWithinDay = ends.slice(0,10) === day;
  return {coverage:startsWithinDay || endsWithinDay ? 'partial' : 'unknown',
    coverage_start_at:rangeStart, coverage_end_at:rangeEnd};
}

export function healthObservations(doc,zone) {
  const exported = time(doc.meta.exportedAt);
  const at = exportClock(doc.meta,zone);
  const items = new Map();
  function add(kind,key,day,start,end,data) {
    const row = {kind,external_id:key,local_date:day,timezone:zone,started_at:start,ended_at:end,
      observed_at:exported,revision:1,data};
    const identity = kind+':'+key;
    if (items.has(identity) && JSON.stringify(items.get(identity)) !== JSON.stringify(row)) throw new Error('Conflicting observation');
    items.set(identity,row);
  }
  for (const row of doc.activity?.daily ?? []) {
    const data = fields(row,['steps','distanceKm']);
    if (Object.values(data).some(value=>value !== null)) add('movement',zone+'/'+date(row.date),row.date,null,null,
      {...data,...dailyExportCoverage(doc.meta,zone,row.date)});
  }
  const heart = doc.additional?.heart;
  for (const row of heart?.daily ?? []) {
    const hrv = row.values?.hrvAll;
    if (hrv != null && heart.units?.hrvAll === 'ms') add('hrv',zone+'/'+date(row.date),row.date,null,null,
      {value:number(hrv),unit:'ms',aggregation:heart.aggregation?.hrvAll ?? null,...dailyExportCoverage(doc.meta,zone,row.date)});
  }
  const stream = heart?.streams?.hrvSDNN;
  if (stream?.unit==='ms' && Array.isArray(stream.samples) && stream.tupleSchema?.join(',')==='time,value,sourceIdx') {
    for (const tuple of stream.samples) {
      if (!Array.isArray(tuple) || tuple[0]==null || tuple[1]==null) continue;
      const start = at(tuple[0]);
      const name = Number.isInteger(tuple[2]) && typeof stream.sources?.[tuple[2]]==='string'
        ? stream.sources[tuple[2]] : null;
      add('hrv_sample',start+'/'+JSON.stringify(name),localDate(start,zone),start,null,{
        value:number(tuple[1]),unit:'ms',deviceSource:name,
      });
    }
  }
  for (const row of heart?.readings?.restingHR ?? []) {
    if (row.value == null || heart.units?.restingHR !== 'bpm') continue;
    const start = time(row.time);
    add('resting_hr',start,localDate(start,zone),start,null,{value:number(row.value),unit:'bpm'});
  }
  for (const row of doc.activity?.workouts ?? []) {
    if (row.start == null || row.end == null || row.type == null) continue;
    const start = at(row.start), end = at(row.end), type = text(row.type);
    if (end < start) throw new Error('Invalid workout interval');
    if (end === start || end > exported) continue;
    const measurements = fields(row,['durationSec','distanceKm','averageHeartRateBpm','minHeartRateBpm','maxHeartRateBpm',
      'activeEnergyKcal','totalEnergyKcal','averagePaceSecPerKm','averageSpeedKmh','elevationAscendedM',
      'averagePowerW','maxPowerW','averageStrideLengthM']);
    const perMinute = row.perMinute?.map(item=>fields(item,['minute','avgHeartRateBpm'])) ?? [];
    const splits = row.splits?.map(item=>fields(item,['index','distanceMeters','elapsedSec','durationSec','paceSecPerKm','avgHeartRateBpm','maxHeartRateBpm','avgPowerW'])) ?? [];
    add('workout',start+'/'+type,localDate(start,zone),start,end,{type,...measurements,perMinute,splits});
  }
  for (const row of doc.sleep?.sessions ?? []) {
    const start = at(row.start), end = at(row.end);
    if (end < start) throw new Error('Invalid sleep interval');
    if (end === start || end > exported) continue;
    const stages = (row.stages ?? []).map(stage=>{
      const stageStart = at(stage.start), stageEnd = at(stage.end);
      if (stageEnd < stageStart) throw new Error('Invalid sleep stage');
      return {stage:text(stage.stage),start:stageStart,end:stageEnd,durationSec:number(stage.durationSec)};
    });
    add('sleep',start,localDate(end,zone),start,end,{...fields(row,['asleepSec','durationSec','awakeSec']),stages});
  }
  return [...items.values()];
}

export function parseHypertro(doc) {
  if (doc?.source !== 'hypertro' || doc.schema_version !== '1.0' || doc.status !== 'completed' ||
      !Number.isInteger(doc.revision) || doc.revision < 1 || doc.revision > 2147483647 || !Array.isArray(doc.exercises))
    throw new Error('Unsupported Hypertro session');
  const start = time(doc.started_at), end = time(doc.ended_at), updated = time(doc.updated_at);
  const zone = text(doc.timezone), day = date(doc.date);
  new Intl.DateTimeFormat('en',{timeZone:zone});
  if (end < start) throw new Error('Invalid Hypertro interval');
  // Older Hypertro exports explicitly represent an unlinked workout or exercise occurrence as null.
  const linkedLabel=value=>value===null?null:text(value);
  const exercises = doc.exercises.map(exercise=>({
    id:text(exercise.exercise_id),occurrenceId:linkedLabel(exercise.occurrence_id),name:text(exercise.name),
    volumeKg:number(exercise.recorded_load_volume_kg),knownVolumeSets:number(exercise.known_volume_sets),
    sets:exercise.sets.map(set=>({id:text(set.id),type:text(set.set_type),
      ...fields(set,['set_number','weight_kg','reps','rpe','rir','actual_rest_seconds']),
      completedAt:set.completed_at == null ? null : time(set.completed_at)})),
  }));
  return {kind:'workout',external_id:text(doc.session_id),revision:doc.revision,local_date:day,timezone:zone,started_at:start,
    ended_at:end,observed_at:updated,data:{
      type:'Strength Training',workoutId:linkedLabel(doc.workout.id),name:linkedLabel(doc.workout.name),
      durationSec:number(doc.duration_seconds),volumeKg:number(doc.summary?.recorded_load_volume_kg),
      knownVolumeSets:number(doc.summary?.known_volume_sets),totalSets:number(doc.summary?.total_sets),exercises,
    }};
}
