export type PeriodMode = '7'|'30'|'month'|'custom';
export function resolvePeriod(today:string,mode:PeriodMode,from:string,to:string): {
  start:string;end:string;days:number;valid:boolean;previousEnd:string;previousStart:string;
};
export function rowsInWindow<T extends {local_date:string}>(rows:T[],start:string,end:string):T[];
