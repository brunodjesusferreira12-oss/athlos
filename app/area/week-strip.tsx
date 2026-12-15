'use client';

import {weekDays} from '../../src/domain/schedule';
import {fullDate} from '../ui/format';

const shortDays=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];

export function WeekStrip({start,today,selected,markers,select}:{start:string;today:string;selected:string;markers:(day:string)=>string[];select:(day:string)=>void}) {
  return <div className="week-strip" aria-label="Dias da semana">
    {weekDays(start).map((date,index)=>{
      const labels=markers(date);
      return <button type="button" key={date} aria-pressed={date===selected} aria-current={date===today?'date':undefined}
        aria-label={[fullDate(date),...labels].join(' · ')} onClick={()=>select(date)}>
        <small>{shortDays[index]}</small><strong>{Number(date.slice(-2))}</strong>
        <span className="day-markers" aria-hidden="true">{labels.slice(0,3).map((label,i)=><i key={i} data-marker={label}/>)}</span>
      </button>;
    })}
  </div>;
}
