export const number=(value:number|null|undefined)=>typeof value==='number'&&Number.isFinite(value)?value.toLocaleString('pt-BR',{maximumFractionDigits:1}):'—';
export const shortDate=(date:string)=>date.slice(0,10).split('-').reverse().slice(0,2).join('/');
export const fullDate=(date:string)=>date.slice(0,10).split('-').reverse().join('/');
export function paceLabel(value:number|null|undefined) {
  if(typeof value!=='number'||!Number.isFinite(value)||value<=0) return '—';
  const seconds=Math.round(value);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' min/km';
}
