'use client';

import {useId,useRef,useState,type ReactNode} from 'react';

const paths = {
  home:'m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  trend:'M3 3v18h18M7 15l4-5 4 2 5-6',
  report:'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6',
  measure:'m12 3 9 5-9 5-9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5',
  more:'M5 12h.01M12 12h.01M19 12h.01',
  sport:'m13 2-9 12h7l-1 8 10-13h-8z',
  heart:'M20.8 4.6c-2.2-2.2-5.8-2.2-8 0l-.8.8-.8-.8c-2.2-2.2-5.8-2.2-8 0s-2.2 5.8 0 8L12 21l8.8-8.4c2.2-2.2 2.2-5.8 0-8z',
  moon:'M20.9 13.4A9 9 0 0 1 10.6 3.1 9 9 0 1 0 20.9 13.4z',
  pulse:'M2 12h5l3-8 4 16 3-8h5',
  scale:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm3 5a5 5 0 0 1 8 0m-4 2 2-3',
  energy:'M12 22c4 0 7-3 7-7 0-3-2-6-4-8 0 3-2 4-3 4 1-4-1-7-3-9 .5 4-2 6-3 8-1 2-1 3-1 5 0 4 3 7 7 7z',
  nutrition:'M5 3v6a3 3 0 0 0 6 0V3M8 3v19M19 3c-3 2-4 5-4 9h4m0-9v19',
  calendar:'M4 6h16v15H4zM8 3v6m8-6v6M4 11h16m-12 5h2m4 0h2',
  sync:'M4 10a8 8 0 0 1 14-4l2 2m0-5v5h-5M20 14A8 8 0 0 1 6 18l-2-2m0 5v-5h5',
  settings:'M4 7h16M4 17h16M8 4v6m8 4v6',
  user:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 8a7 7 0 0 1 14 0',
  bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9zm-8 12a2 2 0 0 0 4 0',
  arrow:'M4 12h15m-6-6 6 6-6 6',
  chevron:'m9 5 7 7-7 7',
  eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
  inbox:'m3 5 2-2h14l2 2v15H3zm0 8h5l2 3h4l2-3h5',
  close:'m5 5 14 14M19 5 5 19',
  flag:'M5 22V3c4-4 9 4 14 0v12c-5 4-10-4-14 0',
} as const;
export type IconName=keyof typeof paths;

export function Icon({name,size=22}:{name:IconName;size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={name==='more'?3:1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

export function Brand() {
  return <div className="premium-brand"><img src="/athlos.svg" alt="" width="38" height="38" />
    <span>ATHLOS<small>A ciência da evolução.</small></span></div>;
}

export function SectionHeader({title,description,children}:{title:string;description?:string;children?:ReactNode}) {
  return <header className="sectionhead"><div><h2>{title}</h2>{description&&<p>{description}</p>}</div>{children}</header>;
}

export function EmptyState({title,description,icon='inbox'}:{title:string;description?:string;icon?:IconName}) {
  return <div className="premium-empty"><Icon name={icon} /><strong>{title}</strong>{description&&<small>{description}</small>}</div>;
}

export type Point = {date:string;value:number};
export const number=(value:number|null|undefined)=>typeof value==='number'&&Number.isFinite(value)?value.toLocaleString('pt-BR',{maximumFractionDigits:1}):'—';
export const shortDate=(date:string)=>date.slice(0,10).split('-').reverse().slice(0,2).join('/');
export const fullDate=(date:string)=>date.slice(0,10).split('-').reverse().join('/');

export function Sparkline({points,bars=false,onPick}:{points:Point[];bars?:boolean;onPick?:(index:number)=>void}) {
  const id=useId();
  if (points.length<2) return null;
  const min=bars?0:Math.min(...points.map(item=>item.value));
  const max=Math.max(...points.map(item=>item.value));
  const spread=max-min||1;
  const first=Date.parse(points[0].date), last=Date.parse(points.at(-1)!.date);
  const coords=points.map(({date,value},i)=>{
    const offset=last>first&&!bars?(Date.parse(date)-first)/(last-first):i/(points.length-1);
    return [3+114*offset,35-28*(value-min)/spread];
  });
  const path=coords.map((p,i)=> (i?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');
  return <svg className="sparkline" viewBox="0 0 120 39" preserveAspectRatio="none" aria-hidden="true"
    onPointerDown={onPick?event=>{
      const rect=event.currentTarget.getBoundingClientRect();
      if (!rect.width) return;
      const x=(event.clientX-rect.left)/rect.width*120;
      const nearest=coords.reduce((best,coordinate,i)=>Math.abs(coordinate[0]-x)<Math.abs(coords[best][0]-x)?i:best,0);
      onPick(nearest);
    }:undefined}>
    <defs><linearGradient id={id} x2="0" y2="1"><stop stopColor="currentColor" stopOpacity=".32"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>
    {bars ? coords.map(([x,y],i)=><rect key={i} x={Math.min(115,x)} y={y} width={Math.max(2,80/coords.length)} height={37-y} rx="1.5" fill={i===coords.length-1?'currentColor':`url(#${id})`}/>) :
      <><path d={path+' L117,39 L3,39 Z'} fill={`url(#${id})`}/><path d={path} fill="none" stroke="currentColor" strokeWidth="1.8" vectorEffect="non-scaling-stroke"/></>}
  </svg>;
}

export function MetricCard({label,value,unit,icon,tone='lime',detail,points,bars}:{label:string;value:number|null;unit:string;icon:IconName;tone?:string;detail?:string;points?:Point[];bars?:boolean}) {
  return <article className="panel metric-card" data-tone={tone}>
    <span className="metric-label"><Icon name={icon} size={17} />{label}</span>
    <strong>{number(value)} {value!==null&&<small>{unit}</small>}</strong>
    {detail&&<small>{detail}</small>}
    {points&&<Sparkline points={points} bars={bars}/>}
  </article>;
}

export function ChartCard({title,unit,points,bars=false,tone='lime',previousAverage}:{title:string;unit:string;points:Point[];bars?:boolean;tone?:string;previousAverage?:number|null}) {
  const [chosen,setChosen]=useState<number|null>(null);
  const index=chosen!==null&&chosen<points.length?chosen:points.length-1;
  const point=points[index];
  return <section className="panel chart-card" data-tone={tone}>
    <SectionHeader title={title} description={points.length?points.length+' registros no período':undefined}/>
    {point ? <><div className="chart-reading"><strong>{number(point.value)} <small>{unit}</small></strong><time dateTime={point.date}>{fullDate(point.date)}</time></div>
      {points.length>1 ? <><Sparkline points={points} bars={bars} onPick={setChosen}/><label className="field chart-point"><span>Consultar registro</span>
      <select value={index} onChange={event=>setChosen(Number(event.target.value))}>{points.map((row,i)=><option value={i} key={i}>{fullDate(row.date)}{row.date.includes('T')?' · '+row.date.slice(11,16)+' UTC':''} · {number(row.value)} {unit}</option>)}</select></label></>:
      <p>Uma amostra no período.</p>}
      {previousAverage!=null&&<small>Média por registro no período anterior: {number(previousAverage)} {unit}</small>}</> : <EmptyState title="Sem registros no período" icon="trend"/>}
  </section>;
}

export function StatusIndicator({children,tone='lime'}:{children:ReactNode;tone?:string}) {
  return <span className="premium-status" data-tone={tone}>{children}</span>;
}

export function PeriodSelector({value,onChange}:{value:number;onChange:(days:number)=>void}) {
  return <div className="segmented" role="group" aria-label="Período">
    {[7,30,90].map(days=><button key={days} aria-pressed={value===days} onClick={()=>onChange(days)}>{days} dias</button>)}
  </div>;
}

export function Modal({label,trigger,children,sheet=false}:{label:string;trigger:ReactNode;children:ReactNode;sheet?:boolean}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const opener=useRef<HTMLButtonElement>(null);
  const id=useId();
  return <>
    <button type="button" className="detail-opener" ref={opener} onClick={()=>dialog.current?.showModal()}>{trigger}</button>
    <dialog ref={dialog} aria-labelledby={id} onClose={()=>opener.current?.focus()} className={sheet?'premium-modal bottom-sheet':'premium-modal'}>
      <div className="sectionhead"><h2 id={id}>{label}</h2>
        <form method="dialog"><button className="icon-button" aria-label="Fechar detalhes"><Icon name="close" size={19}/></button></form>
      </div>
      {children}
    </dialog>
  </>;
}

export function BottomSheet(props:Omit<Parameters<typeof Modal>[0],'sheet'>) {
  return <Modal {...props} sheet/>;
}

export function SkeletonLoader() {
  return <div className="panel premium-skeleton" role="status" aria-label="Carregando área do atleta">
    <span aria-hidden="true"/><span aria-hidden="true"/><span aria-hidden="true"/>
  </div>;
}
