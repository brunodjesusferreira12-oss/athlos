export type PeriodMode = '7'|'28'|'30'|'90'|'180'|'365'|'all'|'month'|'custom';
export const historyModes: ReadonlyArray<readonly [PeriodMode,string]>;
export const historyStart:string;
export function resolvePeriod(today:string,mode:PeriodMode,from:string,to:string): {
  start:string;end:string;days:number;valid:boolean;previousEnd:string|null;previousStart:string|null;
};
export function rowsInWindow<T extends {local_date:string}>(rows:T[],start:string,end:string):T[];
export function chartBuckets(points:{date:string;value:number}[],days:number|null,method:'sum'|'avg'|'max'|'latest'): {
  points:{date:string;value:number}[];group:'semana'|'mês'|'ano'|null;
};
