import {shiftedDay} from './sports-summary.mjs';

const date = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return new Date(value).toJSON()?.slice(0,10)===value;
};

export function resolvePeriod(today,mode,from,to) {
  if (!date(today)) throw new Error('Invalid reference date');
  const start=mode==='month'?today.slice(0,7)+'-01':
    mode==='custom'&&date(from)?from:shiftedDay(today,mode==='30'?-29:-6);
  const end=mode==='custom'&&date(to)?to:today;
  const ordered=start<=end&&end<=today;
  const days=ordered?Math.round((Date.parse(end)-Date.parse(start))/86400000)+1:0;
  const valid=ordered&&days<=366&&(mode!=='custom'||(date(from)&&date(to)));
  return {start,end,days,valid,previousEnd:shiftedDay(start,-1),previousStart:shiftedDay(start,-days)};
}

export function rowsInWindow(rows,start,end) {
  return rows.filter(row=>row.local_date>=start&&row.local_date<=end);
}
