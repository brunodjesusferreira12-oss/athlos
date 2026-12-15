import type {SisrunSession} from './sisrun.mjs';
import type {BaseVersion,RoutineRevision} from './strength-base';
export function routineForWeek(sessions:SisrunSession[],routine:RoutineRevision[],versions:BaseVersion[],today:string):
  {index:number;date:string;base:BaseVersion|undefined}[];
