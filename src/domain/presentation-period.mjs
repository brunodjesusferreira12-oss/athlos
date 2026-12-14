import {shiftedDay} from './sports-summary.mjs';

export const historyModes=[['7','7 dias'],['28','28 dias'],['90','90 dias'],['180','180 dias'],['365','365 dias'],['all','Histórico completo'],['custom','Personalizado']];
export const historyStart='1900-01-01';
const daysByMode={7:7,28:28,30:30,90:90,180:180,365:365};

const date = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return new Date(value).toJSON()?.slice(0,10)===value;
};

export function resolvePeriod(today,mode,from,to) {
  if (!date(today)) throw new Error('Invalid reference date');
  const start=mode==='month'?today.slice(0,7)+'-01':
    mode==='all'?historyStart:
    mode==='custom'&&date(from)?from:shiftedDay(today,1-(daysByMode[mode]??7));
  const end=mode==='custom'&&date(to)?to:today;
  const ordered=start<=end&&end<=today;
  const days=ordered?Math.round((Date.parse(end)-Date.parse(start))/86400000)+1:0;
  const valid=ordered&&start>=historyStart&&(mode!=='custom'||(date(from)&&date(to)));
  return {start,end,days,valid,previousEnd:mode==='all'?null:shiftedDay(start,-1),
    previousStart:mode==='all'?null:shiftedDay(start,-days)};
}

export function rowsInWindow(rows,start,end) {
  return rows.filter(row=>row.local_date>=start&&row.local_date<=end);
}

export function chartBuckets(points,days,method) {
  if (days===null && points.length) {
    const dates=points.map(point=>Date.parse(point.date.slice(0,10))).filter(Number.isFinite);
    if(dates.length) {
      let first=dates[0],last=dates[0];
      for(const date of dates){first=Math.min(first,date);last=Math.max(last,date);}
      days=(last-first)/86400000+1;
    }
  }
  if(days<=90&&points.length<=180) return {points,group:null};
  const group=days>3650?'ano':days>180?'mês':'semana';
  const buckets=new Map();
  for(const point of points) {
    const day=point.date.slice(0,10);
    if(!date(day)||!Number.isFinite(point.value)) continue;
    const key=group==='ano'?day.slice(0,4)+'-01-01':group==='mês'?day.slice(0,7)+'-01':
      shiftedDay(day,-((new Date(day+'T00:00:00Z').getUTCDay()+6)%7));
    const previous=buckets.get(key);
    buckets.set(key,{count:(previous?.count??0)+1,total:(previous?.total??0)+point.value,
      max:Math.max(previous?.max??point.value,point.value),first:!previous||day<previous.first?day:previous.first,
      lastDate:!previous||point.date>=previous.lastDate?point.date:previous.lastDate,
      lastValue:!previous||point.date>=previous.lastDate?point.value:previous.lastValue});
  }
  return {group,points:[...buckets.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([,value])=>({
    date:method==='latest'?value.lastDate:value.first,
    value:method==='sum'?value.total:method==='max'?value.max:method==='latest'?value.lastValue:value.total/value.count,
  }))};
}
