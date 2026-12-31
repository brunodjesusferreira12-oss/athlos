// src/domain/analysis-context.ts
export const ANALYSIS_TZ = 'America/Fortaleza';
export const ANALYSIS_SCHEMA_VERSION = 'analysis-context-v1';

export type AnyRecord = Record<string, unknown>;

export interface SportsObservationRow {
  id?: string;
  external_id?: string | null;
  source: string;
  kind: 'workout' | 'sleep' | 'hrv' | 'resting_hr' | 'movement' | string;
  local_date: string;
  started_at: string | null;
  ended_at: string | null;
  observed_at: string | null;
  revision: number | null;
  data: AnyRecord | null;
}

export interface AnalysisContextInput {
  now: Date;
  windowDays: number;
  observations: SportsObservationRow[];
  receipts: AnyRecord[];
  sisrunWeeks: AnyRecord[];
  calendarEvents: AnyRecord[];
  recoveryEntries: AnyRecord[];
  strengthBases: AnyRecord[];
  strengthRoutine: AnyRecord[];
  shoesSummary: AnyRecord[];
  shoeAssignments: AnyRecord[];
  weightReadings: AnyRecord[];
  dailyEnergy: AnyRecord[];
  anthropometry: AnyRecord[];
  bodyAssessments: AnyRecord[];
  nutritionPlans: AnyRecord[];
  nutritionDaily: AnyRecord[];
  warnings?: string[];
}

const RACE_TARGETS = [
  { label: '5 km sub-21', distance_km: 5, target_time_s: 1260, target_pace_s_km: 252 },
  { label: '10 km sub-45', distance_km: 10, target_time_s: 2700, target_pace_s_km: 270 },
  { label: 'Meia maratona sub-1h40', distance_km: 21.0975, target_time_s: 6000, target_pace_s_km: 284, horizon: '2027-08' },
];

const LOWER_BODY_TERMS = [
  'perna', 'quadr', 'posterior', 'isquio', 'glute', 'glúte',
  'panturr', 'soleo', 'sóleo', 'tibial', 'adutor', 'abdutor',
  'leg press', 'afundo', 'agach', 'romeno', 'rdl', 'flexora', 'extensora', 'passada',
];

function asRecord(v: unknown): AnyRecord {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as AnyRecord) : {};
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function pickNumber(obj: AnyRecord, keys: string[]): number | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const n = Number(val);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

function pickString(obj: AnyRecord, keys: string[]): string | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim() !== '') return val.trim();
  }
  return null;
}

export function toLocalDateISO(date: Date, timeZone = ANALYSIS_TZ): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function addDaysISO(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function diffDaysISO(fromISO: string, toISO: string): number {
  const [y1, m1, d1] = fromISO.split('-').map(Number);
  const [y2, m2, d2] = toISO.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

function round(val: number | null, digits = 2): number | null {
  if (val === null || !Number.isFinite(val)) return null;
  const f = 10 ** digits;
  return Math.round(val * f) / f;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function robustStats(values: number[]) {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) {
    return { count: 0, median: null, q1: null, q3: null, iqr: null, mean: null, min: null, max: null };
  }
  const q1 = percentile(clean, 0.25);
  const med = percentile(clean, 0.5);
  const q3 = percentile(clean, 0.75);
  const mean = clean.reduce((acc, v) => acc + v, 0) / clean.length;
  return {
    count: clean.length,
    median: round(med, 2),
    q1: round(q1, 2),
    q3: round(q3, 2),
    iqr: round(q3 - q1, 2),
    mean: round(mean, 2),
    min: round(clean[0], 2),
    max: round(clean[clean.length - 1], 2),
  };
}

// A classificação deve usar exatamente os números publicados (2 casas).
export function compareDisplayedMean(
  recent: ReturnType<typeof robustStats>,
  baseline: ReturnType<typeof robustStats>
) {
  const value = round(recent.mean, 2);
  const median = round(baseline.median, 2);
  const q1 = round(baseline.q1, 2);
  const q3 = round(baseline.q3, 2);
  const position: 'unavailable' | 'below_q1' | 'above_q3' | 'within_iqr' = value === null || q1 === null || q3 === null ? 'unavailable'
    : value < q1 ? 'below_q1'
    : value > q3 ? 'above_q3'
    : 'within_iqr'; // igualdade em Q1 ou Q3 pertence à faixa
  const delta = value === null || median === null ? null : round(value - median, 2);
  return {
    value, median, q1, q3, position, delta,
    delta_pct: delta === null || median === null || median === 0 ? null : round(100 * delta / median, 2),
    recent_count: recent.count, baseline_count: baseline.count,
  };
}

function epochMs(iso: string | null): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

function isStrengthType(obs: SportsObservationRow): boolean {
  if (obs.source === 'hypertro') return true;
  const d = asRecord(obs.data);
  const rawType = (pickString(d, ['type', 'workout_type', 'modality']) ?? '').toLowerCase();
  return rawType.includes('strength') || rawType.includes('muscul');
}

function isRunningType(obs: SportsObservationRow): boolean {
  const d = asRecord(obs.data);
  const rawType = (pickString(d, ['type', 'workout_type', 'modality']) ?? '').toLowerCase();
  return rawType.includes('running') || rawType.includes('corrida');
}

function isLowerBodyText(text: string): boolean {
  const lower = text.toLowerCase();
  return LOWER_BODY_TERMS.some((term) => lower.includes(term));
}

function isMobilitySession(workoutName: string | null, knownVolumeSets: number): boolean {
  if (knownVolumeSets !== 0 || !workoutName) return false;
  const normalized = workoutName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return /(mobilidade|mobility|alongamento|stretch|soltura|liberacao|flexibilidade|recovery|regenerativo)/.test(
    normalized
  );
}

function findMatchingHypertroIndex(
  obs: SportsObservationRow,
  hypertroObs: SportsObservationRow[]
): number {
  const start = epochMs(obs.started_at);
  const end = epochMs(obs.ended_at);
  if (start === null || end === null || end <= start) return -1;

  const matchedIndices: number[] = [];
  for (let i = 0; i < hypertroObs.length; i += 1) {
    const candidate = hypertroObs[i];
    const otherStart = epochMs(candidate.started_at);
    const otherEnd = epochMs(candidate.ended_at);
    if (otherStart === null || otherEnd === null || otherEnd <= otherStart) continue;
    const overlap = Math.min(end, otherEnd) - Math.max(start, otherStart);
    if (overlap > 0 && overlap >= 0.7 * Math.max(end - start, otherEnd - otherStart)) {
      matchedIndices.push(i);
    }
  }
  return matchedIndices.length === 1 ? matchedIndices[0] : -1;
}

function parseHypertroWorkout(obs: SportsObservationRow) {
  const d = asRecord(obs.data);
  const workoutMeta = asRecord(d.workout);
  const exercisesRaw = asArray(d.exercises);

  let totalWorkSets = 0;
  let knownVolumeSets = 0;
  let knownVolumeKg = 0;
  let hasLowerBody = false;
  let rpeCount = 0;
  let rirCount = 0;
  const exercises: AnyRecord[] = [];

  for (const exItem of exercisesRaw) {
    const ex = asRecord(exItem);
    const name = pickString(ex, ['name', 'exercise_name']) ?? 'Exercicio sem nome';
    const primary = pickString(ex, ['primary_muscle']) ?? '';
    const secondaries = asArray(ex.secondary_muscles).map((s) => String(s ?? '')).join(' ');
    if (isLowerBodyText(`${name} ${primary} ${secondaries}`)) {
      hasLowerBody = true;
    }

    const setsRaw = asArray(ex.sets);
    let exWorkSets = 0;
    let exKnownSets = 0;
    let exVolumeKg = 0;
    const setsCompact: AnyRecord[] = [];

    for (const sItem of setsRaw) {
      const s = asRecord(sItem);
      const setType = (pickString(s, ['type', 'set_type', 'set_type_raw']) ?? 'work').toLowerCase();
      if (setType.includes('warm') || setType.includes('aquec')) continue;

      const weight = pickNumber(s, ['weight_kg', 'weightKg']);
      const reps = pickNumber(s, ['reps']);
      const rir = pickNumber(s, ['rir']);
      const rpe = pickNumber(s, ['rpe']);

      totalWorkSets += 1;
      exWorkSets += 1;
      if (rir !== null) rirCount += 1;
      if (rpe !== null) rpeCount += 1;

      if (weight !== null && reps !== null) {
        knownVolumeSets += 1;
        exKnownSets += 1;
        const vol = weight * reps;
        knownVolumeKg += vol;
        exVolumeKg += vol;
      }

      setsCompact.push({ weight_kg: weight, reps, rir, rpe });
    }

    const maxWeights = setsCompact
      .map((x) => x.weight_kg as number | null)
      .filter((x): x is number => x !== null);

    exercises.push({
      exercise_id: pickString(ex, ['id', 'exercise_id']) ?? name.toLowerCase(),
      name,
      primary_muscle: primary || null,
      equipment: pickString(ex, ['equipment']),
      work_sets: exWorkSets,
      known_volume_sets: exKnownSets,
      known_volume_kg: exKnownSets > 0 ? round(exVolumeKg, 1) : null,
      max_weight_kg: maxWeights.length ? Math.max(...maxWeights) : null,
      total_reps: setsCompact.reduce((acc, x) => acc + ((x.reps as number | null) ?? 0), 0),
    });
  }

  const workoutName = pickString(workoutMeta, ['name']) ?? pickString(d, ['name']);
  const isMobility = isMobilitySession(workoutName, knownVolumeSets);

  return {
    source: 'hypertro',
    kind: 'strength',
    session_id: obs.external_id ?? pickString(d, ['session_id']) ?? obs.id ?? null,
    local_date: obs.local_date,
    started_at: obs.started_at,
    ended_at: obs.ended_at,
    duration_sec: pickNumber(d, ['durationSec', 'duration_seconds']),
    workout_name: workoutName,
    muscle_groups: asArray(workoutMeta.muscle_groups),
    is_mobility: isMobility,
    has_lower_body: isMobility ? false : hasLowerBody,
    total_work_sets: totalWorkSets,
    known_volume_sets: knownVolumeSets,
    known_volume_kg: knownVolumeSets > 0 ? round(knownVolumeKg, 1) : null,
    volume_coverage_pct: totalWorkSets > 0 ? round((knownVolumeSets / totalWorkSets) * 100, 1) : null,
    rpe_logged_sets: rpeCount,
    rir_logged_sets: rirCount,
    exercises,
    hr_complement: null as AnyRecord | null,
  };
}

function parseLatestRowsByRevision(rows: SportsObservationRow[]): SportsObservationRow[] {
  const map = new Map<string, SportsObservationRow>();
  for (const r of rows) {
    const d = asRecord(r.data);
    const key =
      r.external_id ??
      pickString(d, ['session_id', 'id']) ??
      `${r.source}|${r.kind}|${r.local_date}|${r.started_at ?? ''}|${pickString(d, ['type']) ?? ''}`;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, r);
      continue;
    }
    const rRev = r.revision ?? 0;
    const pRev = prev.revision ?? 0;
    const rObs = epochMs(r.observed_at) ?? 0;
    const pObs = epochMs(prev.observed_at) ?? 0;
    if (rRev > pRev || (rRev === pRev && rObs >= pObs)) {
      map.set(key, r);
    }
  }
  return Array.from(map.values());
}

function deduplicateWorkouts(rows: SportsObservationRow[]) {
  const deduped = parseLatestRowsByRevision(rows);
  const hypertroObs = deduped.filter((r) => {
    const d = asRecord(r.data);
    const status = (pickString(d, ['status']) ?? 'completed').toLowerCase();
    return r.source === 'hypertro' && status === 'completed';
  });
  const otherObs = deduped.filter((r) => r.source !== 'hypertro');

  const strengthSessions = hypertroObs.map(parseHypertroWorkout);
  const otherSessions: AnyRecord[] = [];
  let mergedCount = 0;

  for (const obs of otherObs) {
    const d = asRecord(obs.data);
    if (isStrengthType(obs)) {
      const matchIdx = findMatchingHypertroIndex(obs, hypertroObs);
      if (matchIdx >= 0) {
        mergedCount += 1;
        strengthSessions[matchIdx].hr_complement = {
          source: obs.source,
          duration_sec: pickNumber(d, ['durationSec', 'duration_seconds']),
          avg_hr_bpm: pickNumber(d, ['averageHeartRateBpm', 'avg_hr_bpm', 'avgHeartRateBpm']),
          min_hr_bpm: pickNumber(d, ['minHeartRateBpm', 'min_hr_bpm']),
          max_hr_bpm: pickNumber(d, ['maxHeartRateBpm', 'max_hr_bpm']),
          active_energy_kcal: pickNumber(d, ['activeEnergyKcal', 'totalEnergyKcal']),
        };
        continue;
      }
    }

    const distanceKm = pickNumber(d, ['distanceKm', 'distance_km']);
    const durationSec = pickNumber(d, ['durationSec', 'duration_seconds']);
    const avgHr = pickNumber(d, ['averageHeartRateBpm', 'avg_hr_bpm', 'avgHeartRateBpm']);
    const avgPace =
      pickNumber(d, ['averagePaceSecPerKm', 'avg_pace_sec_per_km']) ??
      (distanceKm && durationSec && distanceKm > 0 ? durationSec / distanceKm : null);

    otherSessions.push({
      source: obs.source,
      observation_id: obs.id ?? null,
      external_id: obs.external_id ?? null,
      kind: isRunningType(obs) ? 'running' : isStrengthType(obs) ? 'strength' : 'other',
      type: pickString(d, ['type', 'workout_type', 'name']),
      local_date: obs.local_date,
      started_at: obs.started_at,
      ended_at: obs.ended_at,
      duration_sec: round(durationSec, 0),
      distance_km: round(distanceKm, 3),
      avg_pace_sec_per_km: round(avgPace, 1),
      avg_hr_bpm: round(avgHr, 1),
      min_hr_bpm: round(pickNumber(d, ['minHeartRateBpm', 'min_hr_bpm']), 1),
      max_hr_bpm: round(pickNumber(d, ['maxHeartRateBpm', 'max_hr_bpm']), 1),
      avg_power_w: round(pickNumber(d, ['averagePowerW', 'avg_power_w']), 1),
      avg_stride_m: round(pickNumber(d, ['averageStrideLengthM', 'avg_stride_m']), 2),
      elevation_ascended_m: round(pickNumber(d, ['elevationAscendedM', 'elevation_gain_m']), 1),
      active_energy_kcal: round(pickNumber(d, ['activeEnergyKcal', 'totalEnergyKcal']), 0),
      is_indoor: Boolean(d.isIndoor ?? d.is_indoor ?? false),
      // Velocidade (m/min) dividida por FC media: proxy simples de eficiencia aerobica em treinos comparaveis
      efficiency_factor:
        distanceKm && durationSec && avgHr && durationSec > 0 && avgHr > 0
          ? round((distanceKm * 1000) / (durationSec / 60) / avgHr, 3)
          : null,
      splits: asArray(d.splits).map((sp) => {
        const sr = asRecord(sp);
        return {
          idx: pickNumber(sr, ['index']),
          distance_m: pickNumber(sr, ['distanceMeters', 'distance_m']),
          pace_sec_per_km: round(pickNumber(sr, ['paceSecPerKm', 'pace_sec_per_km']), 1),
          avg_hr_bpm: round(pickNumber(sr, ['avgHeartRateBpm', 'avg_hr_bpm']), 1),
        };
      }),
    });
  }

  strengthSessions.sort(
    (a, b) =>
      a.local_date.localeCompare(b.local_date) ||
      (a.started_at ?? '').localeCompare(b.started_at ?? '')
  );

  return { strengthSessions, otherSessions, mergedHealthStrengthDuplicates: mergedCount };
}

function summarizeDailyMetric(
  rows: SportsObservationRow[],
  valueExtractor: (data: AnyRecord) => number | null
): Map<string, number> {
  const byDay = new Map<string, { val: number; rev: number; obs: number }>();
  for (const r of rows) {
    const val = valueExtractor(asRecord(r.data));
    if (val === null) continue;
    const prev = byDay.get(r.local_date);
    const rev = r.revision ?? 0;
    const obs = epochMs(r.observed_at) ?? 0;
    if (!prev || rev > prev.rev || (rev === prev.rev && obs >= prev.obs)) {
      byDay.set(r.local_date, { val, rev, obs });
    }
  }
  const out = new Map<string, number>();
  byDay.forEach((v, k) => out.set(k, v.val));
  return out;
}

function stageTotalSec(stages: unknown, normalizedTerms: string[]): number | null {
  let total = 0;
  let found = false;
  for (const item of asArray(stages)) {
    const st = asRecord(item);
    const rawStage = pickString(st, ['stage']);
    if (!rawStage) continue;
    const normalized = rawStage.toLowerCase().replace(/[\s_-]+/g, '');
    if (!normalizedTerms.some((term) => normalized.includes(term))) continue;
    let sec = pickNumber(st, ['durationSec', 'duration_sec']);
    if (sec === null) {
      const s0 = epochMs(pickString(st, ['start', 'started_at']));
      const s1 = epochMs(pickString(st, ['end', 'ended_at']));
      if (s0 !== null && s1 !== null && s1 >= s0) {
        sec = (s1 - s0) / 1000;
      }
    }
    if (sec !== null) {
      total += sec;
      found = true;
    }
  }
  return found ? total : null;
}

function windowValues(map: Map<string, number>, reportDay: string, days: number): number[] {
  const cutoff = addDaysISO(reportDay, -(days - 1));
  const out: number[] = [];
  map.forEach((v, day) => {
    if (day >= cutoff && day <= reportDay) out.push(v);
  });
  return out;
}

function buildExerciseTrends(strengthSessions: ReturnType<typeof parseHypertroWorkout>[]) {
  const grouped = new Map<string, AnyRecord[]>();
  const sorted = [...strengthSessions].sort((a, b) => a.local_date.localeCompare(b.local_date));

  for (const s of sorted) {
    for (const ex of s.exercises) {
      const id = String(ex.exercise_id);
      const list = grouped.get(id) ?? [];
      list.push({
        local_date: s.local_date,
        name: ex.name,
        equipment: ex.equipment,
        work_sets: ex.work_sets,
        known_volume_kg: ex.known_volume_kg,
        max_weight_kg: ex.max_weight_kg,
        total_reps: ex.total_reps,
      });
      grouped.set(id, list);
    }
  }

  const trends: AnyRecord[] = [];
  grouped.forEach((entries, exerciseId) => {
    const latest = entries[entries.length - 1];
    const previous = entries.length >= 2 ? entries[entries.length - 2] : null;
    const prevVol = previous ? (previous.known_volume_kg as number | null) : null;
    const curVol = latest.known_volume_kg as number | null;
    const sameEquip =
      previous && (!previous.equipment || !latest.equipment || previous.equipment === latest.equipment);

    trends.push({
      exercise_id: exerciseId,
      name: latest.name,
      sessions_observed: entries.length,
      latest,
      previous,
      comparable_equipment: Boolean(sameEquip),
      delta_volume_kg: sameEquip && prevVol !== null && curVol !== null ? round(curVol - prevVol, 1) : null,
      delta_max_weight_kg:
        sameEquip &&
        previous?.max_weight_kg !== null &&
        latest.max_weight_kg !== null
          ? round((latest.max_weight_kg as number) - (previous!.max_weight_kg as number), 1)
          : null,
    });
  });

  return trends.sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

export function buildAnalysisContext(input: AnalysisContextInput) {
  const reportDay = toLocalDateISO(input.now, ANALYSIS_TZ);
  const cutoff14d = addDaysISO(reportDay, -13);
  const cutoff28d = addDaysISO(reportDay, -27);
  const cutoff90d = addDaysISO(reportDay, -89);

  const workoutObs = input.observations.filter((o) => o.kind === 'workout');
  const sleepObs = input.observations.filter((o) => o.kind === 'sleep');
  const hrvObs = input.observations.filter((o) => o.kind === 'hrv');
  const rhrObs = input.observations.filter((o) => o.kind === 'resting_hr');
  const movementObs = input.observations.filter((o) => o.kind === 'movement');

  const { strengthSessions, otherSessions, mergedHealthStrengthDuplicates } = deduplicateWorkouts(workoutObs);
  const runs = otherSessions.filter((s) => s.kind === 'running');

  // Sono: separa sessao principal de cochilos (maior sessao por data de despertar)
  const sleepMainByDay = new Map<string, AnyRecord>();
  const sleepByDayRaw = new Map<string, SportsObservationRow[]>();
  for (const s of sleepObs) {
    const arr = sleepByDayRaw.get(s.local_date) ?? [];
    arr.push(s);
    sleepByDayRaw.set(s.local_date, arr);
  }
  const sleepMinutesMap = new Map<string, number>();
  sleepByDayRaw.forEach((items, day) => {
    const ranked = items
      .map((item) => {
        const d = asRecord(item.data);
        const asleepSec = pickNumber(d, ['asleepSec', 'asleep_sec']);
        const durationSec = pickNumber(d, ['durationSec', 'duration_sec']);
        const inBedSec =
          pickNumber(d, ['inBedSec', 'in_bed_sec']) ??
          stageTotalSec(d.stages, ['inbed']);
        const score = asleepSec ?? durationSec ?? 0;
        return { item, d, asleepSec, durationSec, inBedSec, score };
      })
      .sort((a, b) => b.score - a.score);
    const main = ranked[0];
    if (!main || main.asleepSec === null) return;
    const min = round(main.asleepSec / 60, 1)!;
    const deepSec = pickNumber(main.d, ['deepSec', 'deep_sec']) ?? stageTotalSec(main.d.stages, ['deep']);
    const remSec = pickNumber(main.d, ['remSec', 'rem_sec']) ?? stageTotalSec(main.d.stages, ['rem']);
    const lightSec = pickNumber(main.d, ['lightSec', 'coreSec', 'light_sec']) ?? stageTotalSec(main.d.stages, ['core', 'light']);
    const awakeSec = pickNumber(main.d, ['awakeSec', 'awake_sec']) ?? stageTotalSec(main.d.stages, ['awake']);

    sleepMinutesMap.set(day, min);
    sleepMainByDay.set(day, {
      local_date: day,
      asleep_min: min,
      duration_min: round(main.durationSec !== null ? main.durationSec / 60 : null, 1),
      in_bed_min: round(main.inBedSec !== null ? main.inBedSec / 60 : null, 1),
      in_bed_partial: Boolean(main.d.inBedPartial ?? main.d.in_bed_partial ?? false),
      deep_min: round(deepSec !== null ? deepSec / 60 : null, 1),
      rem_min: round(remSec !== null ? remSec / 60 : null, 1),
      light_min: round(lightSec !== null ? lightSec / 60 : null, 1),
      awake_min: round(awakeSec !== null ? awakeSec / 60 : null, 1),
      nap_count: Math.max(0, items.length - 1),
    });
  });

  const hrvMap = summarizeDailyMetric(hrvObs, (d) =>
    pickNumber(d, ['avgMs', 'sdnnMs', 'value', 'hrvMs', 'hrv_ms', 'sdnn_ms'])
  );
  const rhrMap = summarizeDailyMetric(rhrObs, (d) =>
    pickNumber(d, ['bpm', 'value', 'restingHrBpm', 'resting_hr_bpm'])
  );
  const stepsMap = summarizeDailyMetric(movementObs, (d) =>
    pickNumber(d, ['steps'])
  );

  // Peso diario (apenas balanca inteligente / health_export_kit; mantem leitura mais recente do dia)
  const weightLatestByDay = new Map<string, { kg: number; ts: number }>();
  for (const w of input.weightReadings) {
    const source = pickString(w, ['source']);
    if (source !== null && source !== 'health_export_kit') continue;
    const measuredAt = pickString(w, ['measured_at']);
    const measuredTs = epochMs(measuredAt);
    let day = pickString(w, ['local_date', 'measured_date', 'date']);
    if (!day && measuredTs !== null) {
      day = toLocalDateISO(new Date(measuredTs), ANALYSIS_TZ);
    }
    const kg = pickNumber(w, ['weight_kg', 'weightKg', 'value_kg', 'value']);
    if (!day || kg === null) continue;
    const ts = measuredTs ?? 0;
    const prev = weightLatestByDay.get(day);
    if (!prev || ts >= prev.ts) {
      weightLatestByDay.set(day, { kg, ts });
    }
  }
  const weightMap = new Map<string, number>();
  weightLatestByDay.forEach((v, k) => weightMap.set(k, v.kg));

  // Energia diaria (prefere fuso ANALYSIS_TZ ou exported_at mais recente)
  const energyByDay = new Map<
    string,
    { basal: number | null; active: number | null; steps: number | null; coverage: string | null; isPreferredTz: boolean; exportedMs: number }
  >();
  for (const e of input.dailyEnergy) {
    const day = pickString(e, ['local_date', 'date']);
    if (!day) continue;
    const tz = pickString(e, ['timezone']);
    const isPreferredTz = tz === ANALYSIS_TZ;
    const exportedMs = epochMs(pickString(e, ['exported_at'])) ?? 0;
    const prev = energyByDay.get(day);
    if (
      prev &&
      ((prev.isPreferredTz && !isPreferredTz) ||
        (prev.isPreferredTz === isPreferredTz && prev.exportedMs > exportedMs))
    ) {
      continue;
    }
    energyByDay.set(day, {
      basal: pickNumber(e, ['resting_kcal', 'basal_kcal', 'basal_energy_kcal', 'basalEnergyKcal']),
      active: pickNumber(e, ['active_kcal', 'active_energy_kcal', 'activeEnergyKcal']),
      steps: pickNumber(e, ['steps']),
      coverage: pickString(e, ['coverage']),
      isPreferredTz,
      exportedMs,
    });
  }

  // Semana SisRUN vigente (maior revisao por starts_on)
  const latestWeeksMap = new Map<string, AnyRecord>();
  for (const w of input.sisrunWeeks) {
    const key = String(w.starts_on ?? '');
    if (!key) continue;
    const prev = latestWeeksMap.get(key);
    if (!prev || Number(w.revision ?? 0) >= Number(prev.revision ?? 0)) {
      latestWeeksMap.set(key, w);
    }
  }
  const latestWeeks = Array.from(latestWeeksMap.values()).sort((a, b) =>
    String(a.starts_on).localeCompare(String(b.starts_on))
  );
  const currentSisrunWeek =
    latestWeeks.find((w) => String(w.starts_on) <= reportDay && reportDay <= String(w.ends_on)) ?? null;

  // O pareamento diário nunca usa a distância ou a última corrida da semana.
  const plannedRunsToday = asArray(currentSisrunWeek?.sessions)
    .map(asRecord)
    .filter((s) => s.date === reportDay && s.kind === 'coach' &&
      (asRecord(s.metrics).modality === 'corrida' ||
        asArray(s.blocks).some((b) => asRecord(b).kind === 'corrida')));
  const runsToday = runs.filter((r) => {
    if (r.local_date !== reportDay) return false;
    const start = epochMs(pickString(r, ['started_at']));
    // Se o instante existir e divergir da data de origem, não associar.
    return start === null || toLocalDateISO(new Date(start)) === reportDay;
  });
  const runToday = runsToday.length === 1 ? runsToday[0] : null;
  const dailyRunStatus: 'pending' | 'no_run_recorded' | 'needs_review' | 'same_day_candidate' | 'unplanned_run' = runsToday.length === 0
    ? (plannedRunsToday.length > 0 ? 'pending' : 'no_run_recorded')
    : runsToday.length > 1 || plannedRunsToday.length > 1
      ? 'needs_review'
      : plannedRunsToday.length === 1 ? 'same_day_candidate' : 'unplanned_run';

  // Corridas nos ultimos 28d sem vinculo de tenis
  const assignedKeys = new Set(
    input.shoeAssignments
      .flatMap((a) => [pickString(a, ['external_workout_key']), pickString(a, ['observation_id'])])
      .filter((v): v is string => v !== null)
  );
  const runs28d = runs.filter((r) => String(r.local_date) >= cutoff28d);
  const unassignedRuns = runs28d.filter((r) => {
    const key = `${r.source}:${r.local_date}:${r.started_at ?? ''}`;
    const extId = typeof r.external_id === 'string' ? r.external_id : null;
    const obsId = typeof r.observation_id === 'string' ? r.observation_id : null;
    return !assignedKeys.has(key) && (!extId || !assignedKeys.has(extId)) && (!obsId || !assignedKeys.has(obsId));
  });

  // Calibracao de TDEE (janela de 28 dias, apenas se houver >= 14 dias de kcal nao-checklist e peso)
  const kcal28d = input.nutritionDaily
    .filter((n) => {
      const day = pickString(n, ['local_date']);
      const level = pickString(n, ['log_level']);
      return day && day >= cutoff28d && day <= reportDay && level !== 'checklist' && pickNumber(n, ['calories_kcal']) !== null;
    })
    .map((n) => ({ day: String(n.local_date), kcal: pickNumber(n, ['calories_kcal'])! }));
  const weightDays28 = Array.from(weightMap.entries())
    .filter(([d]) => d >= cutoff28d && d <= reportDay)
    .sort((a, b) => a[0].localeCompare(b[0]));

  let tdeeCalibration: AnyRecord = {
    estimated_tdee_kcal: null,
    status: 'insufficient_data',
    reason: 'Requer ao menos 14 dias com ingestao calorica e peso nas extremidades da janela de 28 dias.',
  };
  if (kcal28d.length >= 14 && weightDays28.length >= 6) {
    const firstSlice = weightDays28.slice(0, Math.min(7, Math.floor(weightDays28.length / 2)));
    const lastSlice = weightDays28.slice(-Math.min(7, Math.floor(weightDays28.length / 2)));
    const avgStart = firstSlice.reduce((a, x) => a + x[1], 0) / firstSlice.length;
    const avgEnd = lastSlice.reduce((a, x) => a + x[1], 0) / lastSlice.length;
    const midStartDay = firstSlice[Math.floor(firstSlice.length / 2)][0];
    const midEndDay = lastSlice[Math.floor(lastSlice.length / 2)][0];
    const spanDays = diffDaysISO(midStartDay, midEndDay);
    if (spanDays >= 10) {
      const avgIntake = kcal28d.reduce((a, x) => a + x.kcal, 0) / kcal28d.length;
      const deltaKg = avgEnd - avgStart;
      const estTdee = avgIntake - (deltaKg * 7700) / spanDays;
      tdeeCalibration = {
        estimated_tdee_kcal: round(estTdee, 0),
        avg_intake_kcal: round(avgIntake, 0),
        delta_weight_kg: round(deltaKg, 2),
        span_days: spanDays,
        kcal_sample_days: kcal28d.length,
        weight_sample_days: weightDays28.length,
        confidence: kcal28d.length >= 21 && spanDays >= 18 ? 'medium' : 'low',
        status: 'estimated',
      };
    }
  }

  // Tendencias semanais de corrida (ultimas 12 semanas civis)
  const weeklyRunningMap = new Map<string, { runs: number; km: number; duration_sec: number; long_km: number }>();
  for (const r of runs) {
    const day = String(r.local_date);
    if (day < cutoff90d) continue;
    const [y, m, d] = day.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const dow = (dt.getUTCDay() + 6) % 7; // 0 = segunda
    const mon = new Date(Date.UTC(y, m - 1, d - dow)).toISOString().slice(0, 10);
    const cur = weeklyRunningMap.get(mon) ?? { runs: 0, km: 0, duration_sec: 0, long_km: 0 };
    const km = (r.distance_km as number | null) ?? 0;
    const dur = (r.duration_sec as number | null) ?? 0;
    cur.runs += 1;
    cur.km += km;
    cur.duration_sec += dur;
    cur.long_km = Math.max(cur.long_km, km);
    weeklyRunningMap.set(mon, cur);
  }
  const weeklyRunningVolume = Array.from(weeklyRunningMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([week_start, v]) => ({
      week_start,
      runs: v.runs,
      total_km: round(v.km, 2),
      duration_min: round(v.duration_sec / 60, 1),
      longest_run_km: round(v.long_km, 2),
    }));

  // Fadiga recente de inferiores (ultimas 48h)
  const cutoff48h = addDaysISO(reportDay, -2);
  const recentLowerBody = strengthSessions.filter((s) => s.local_date >= cutoff48h && s.has_lower_body);

  // Lacunas detectadas automaticamente
  const gaps: string[] = [...(input.warnings ?? [])];
  if (!sleepMainByDay.has(reportDay)) gaps.push(`sleep_missing_for_${reportDay}`);
  if (!hrvMap.has(reportDay)) gaps.push(`hrv_missing_for_${reportDay}`);
  if (!rhrMap.has(reportDay)) gaps.push(`resting_hr_missing_for_${reportDay}`);
  if (!currentSisrunWeek) gaps.push('sisrun_current_week_missing');
  if (input.recoveryEntries.filter((r) => String(r.local_date) >= addDaysISO(reportDay, -6)).length === 0) {
    gaps.push('recovery_diary_empty_7d');
  }
  if (unassignedRuns.length > 0) {
    gaps.push(`runs_without_shoe_assignment_28d:${unassignedRuns.length}`);
  }
  if (strengthSessions.slice(-3).some((s) => s.rpe_logged_sets === 0 && s.rir_logged_sets === 0)) {
    gaps.push('hypertro_rpe_rir_missing_recent');
  }
  if (input.nutritionDaily.filter((n) => String(n.local_date) >= addDaysISO(reportDay, -6)).length === 0) {
    gaps.push('nutrition_daily_empty_7d');
  }
  if (input.shoesSummary.some((s) => s.alert_status === 'preserve_near_peak_limit')) {
    gaps.push('race_shoe_near_peak_limit');
  }

  const baselines = {
    sleep_min: {
      d7: robustStats(windowValues(sleepMinutesMap, reportDay, 7)),
      d28: robustStats(windowValues(sleepMinutesMap, reportDay, 28)),
      d90: robustStats(windowValues(sleepMinutesMap, reportDay, 90)),
      d365: robustStats(windowValues(sleepMinutesMap, reportDay, 365)),
    },
    hrv_ms: {
      d7: robustStats(windowValues(hrvMap, reportDay, 7)),
      d28: robustStats(windowValues(hrvMap, reportDay, 28)),
      d90: robustStats(windowValues(hrvMap, reportDay, 90)),
      d365: robustStats(windowValues(hrvMap, reportDay, 365)),
    },
    resting_hr_bpm: {
      d7: robustStats(windowValues(rhrMap, reportDay, 7)),
      d28: robustStats(windowValues(rhrMap, reportDay, 28)),
      d90: robustStats(windowValues(rhrMap, reportDay, 90)),
      d365: robustStats(windowValues(rhrMap, reportDay, 365)),
    },
    weight_kg: {
      d7: robustStats(windowValues(weightMap, reportDay, 7)),
      d28: robustStats(windowValues(weightMap, reportDay, 28)),
      d90: robustStats(windowValues(weightMap, reportDay, 90)),
    },
  };
  const dailyFacts = {
    date: reportDay,
    run_status: dailyRunStatus,
    planned_runs: plannedRunsToday,
    observed_runs: runsToday,
    strength_today: strengthSessions.filter((s) => s.local_date === reportDay),
    // null também quando múltiplas corridas exigirem associação explícita.
    run_metrics: {
      distance_km: runToday ? pickNumber(runToday, ['distance_km']) : null,
      duration_sec: runToday ? pickNumber(runToday, ['duration_sec']) : null,
      avg_pace_sec_per_km: runToday ? pickNumber(runToday, ['avg_pace_sec_per_km']) : null,
      avg_hr_bpm: runToday ? pickNumber(runToday, ['avg_hr_bpm']) : null,
    },
    recovery: {
      hrv: {
        daily_value: round(hrvMap.get(reportDay) ?? null, 2),
        ...compareDisplayedMean(baselines.hrv_ms.d7, baselines.hrv_ms.d28),
      },
      resting_hr: {
        daily_value: round(rhrMap.get(reportDay) ?? null, 2),
        ...compareDisplayedMean(baselines.resting_hr_bpm.d7, baselines.resting_hr_bpm.d28),
      },
      sleep: {
        daily_value: round(sleepMinutesMap.get(reportDay) ?? null, 2),
        ...compareDisplayedMean(baselines.sleep_min.d7, baselines.sleep_min.d28),
      },
    },
  };

  return {
    schema_version: ANALYSIS_SCHEMA_VERSION,
    timezone: ANALYSIS_TZ,
    generated_at: input.now.toISOString(),
    report_day: reportDay,
    window_days: input.windowDays,
    goals: {
      targets: RACE_TARGETS,
      calendar_events: input.calendarEvents,
      physical_context:
        'Histórico de desconforto lateral no joelho / banda iliotibial (ITB). Nenhum dos quatro tênis ativos de corrida é tênis de estabilidade; ter cautela com Qiaodan Leili GT 2.0 e Adidas Adizero Adios Pro 4 sob fadiga muscular acentuada ou instabilidade nos tornozelos, sem presumir que determinado modelo previna ou provoque lesão e sem diagnóstico médico.',
    },
    deduplication: {
      health_strength_merged_into_hypertro: mergedHealthStrengthDuplicates,
      runs_total_in_window: runs.length,
      strength_sessions_in_window: strengthSessions.length,
    },
    receipts: input.receipts,
    baselines,
    daily_facts: dailyFacts,
    daily_recent_14d: Array.from({ length: 14 }, (_, idx) => {
      const day = addDaysISO(cutoff14d, idx);
      const en = energyByDay.get(day);
      const steps = stepsMap.get(day);
      const nut = input.nutritionDaily.find((n) => String(n.local_date) === day) ?? null;
      const rec = input.recoveryEntries.find((r) => String(r.local_date) === day) ?? null;
      return {
        date: day,
        sleep: sleepMainByDay.get(day) ?? null,
        hrv_ms: hrvMap.get(day) ?? null,
        resting_hr_bpm: rhrMap.get(day) ?? null,
        weight_kg: weightMap.get(day) ?? null,
        energy:
          en || steps !== undefined
            ? {
                basal: en?.basal ?? null,
                active: en?.active ?? null,
                steps: steps ?? en?.steps ?? null,
                coverage: en?.coverage ?? null,
              }
            : null,
        recovery: rec
          ? {
              fatigue: rec.fatigue ?? null,
              exertion: rec.exertion ?? null,
              discomfort: rec.discomfort ?? null,
            }
          : null,
        nutrition: nut
          ? {
              log_level: nut.log_level,
              is_estimated: nut.is_estimated,
              calories_kcal: nut.calories_kcal,
              protein_g: nut.protein_g,
              carbs_g: nut.carbs_g,
              fat_g: nut.fat_g,
              water_ml: nut.water_ml,
              check_protein_ok: nut.check_protein_ok,
              check_pre_post_carb_ok: nut.check_pre_post_carb_ok,
              check_hydration_ok: nut.check_hydration_ok,
              intra_workout_carbs_g: nut.intra_workout_carbs_g,
              sweat_loss_l: nut.sweat_loss_l,
            }
          : null,
      };
    }),
    sisrun: {
      current_week: currentSisrunWeek,
      latest_weeks: latestWeeks.slice(-4),
    },
    running: {
      weekly_volume_90d: weeklyRunningVolume,
      sessions_last_28d: runs28d.sort((a, b) => String(b.local_date).localeCompare(String(a.local_date))),
      unassigned_shoe_keys_28d: unassignedRuns.map((r) => ({
        date: r.local_date,
        distance_km: r.distance_km,
        type: r.type,
        external_workout_key: `${r.source}:${r.local_date}:${r.started_at ?? ''}`,
      })),
    },
    strength: {
      recent_lower_body_48h: recentLowerBody.map((s) => ({
        date: s.local_date,
        workout_name: s.workout_name,
        known_volume_kg: s.known_volume_kg,
      })),
      sessions_last_28d: strengthSessions
        .filter((s) => s.local_date >= cutoff28d)
        .sort((a, b) => b.local_date.localeCompare(a.local_date)),
      exercise_trends: buildExerciseTrends(strengthSessions),
      habitual_bases: input.strengthBases,
      habitual_routine: input.strengthRoutine,
    },
    shoes: {
      inventory: input.shoesSummary,
      recent_assignments_28d: input.shoeAssignments.filter((a) => String(a.local_date) >= cutoff28d),
    },
    body_composition: {
      assessments_latest_12: input.bodyAssessments.slice(0, 12),
      legacy_anthropometry_latest_6: input.anthropometry.slice(0, 6),
    },
    nutrition: {
      active_plans: input.nutritionPlans.slice(0, 3),
      tdee_calibration_28d: tdeeCalibration,
    },
    gaps,
  };
}

export type AnalysisContextPayload = ReturnType<typeof buildAnalysisContext>;
