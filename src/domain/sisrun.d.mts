export type SisrunSession = {
  date:string|null; kind:'coach'|'synced'|'strength_placeholder'|'rest'|'unknown'; title:string;original:string;
  metrics:{planned_distance?:{decimal:string;unit:string;original:string}|null;executed_distance?:{decimal:string;unit:string;original:string}|null;minimum_duration_seconds?:number;maximum_duration_seconds?:number;[key:string]:unknown};
  blocks:{kind:string;original:string;count?:number;steps?:SisrunSession['blocks'];zone?:string|null;duration_seconds?:number|null}[];
  observations:string[];reasons:string[];
};
export type SisrunWeek = {starts_on:string|null;ends_on:string|null;sessions:SisrunSession[];reasons:string[]};
export function parseSisrun(text:string,expectedAthlete:string):SisrunWeek;
export function semanticSisrun(week:SisrunWeek):unknown;
