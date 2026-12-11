export type Observation = {
  kind: 'movement' | 'hrv' | 'resting_hr' | 'hrv_sample' | 'workout' | 'sleep';
  external_id: string;
  local_date: string;
  timezone: string;
  started_at: string | null;
  ended_at: string | null;
  observed_at: string;
  revision: number;
  data: Record<string, unknown>;
};
export function healthObservations(document: unknown, timezone: string): Observation[];
export function parseHypertro(document: unknown): Observation;
