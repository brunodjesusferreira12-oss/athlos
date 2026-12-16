import type {Observation} from './sports-import.mjs';
export type WeightReading = {measured_at: string; weight_kg: number; source: 'health_export_kit'};
export type DailyEnergy = {
  local_date: string; timezone: string; active_kcal: number | null; resting_kcal: number | null;
  coverage: 'unknown' | 'partial' | 'reported_full_day'; exported_at: string;
  coverage_start_at?: string; coverage_end_at?: string;
};
export function parseHealthExport(document: unknown): {weights: WeightReading[]; energy: DailyEnergy[]; observations: Observation[]};
export function recordedEnergy(row: DailyEnergy): number | null;
