'use client';

import {useEffect,useState} from 'react';
import type {AgendaBundle} from './agenda/route';

export function useAgendaMonth(month:string|null,revision:string) {
  const key=month?month+'|'+revision:null;
  const [result,setResult]=useState<{key:string;data:AgendaBundle|null}|null>(null);
  useEffect(()=>{
    if(!key||!month) return;
    const controller=new AbortController();
    fetch('/area/agenda?'+new URLSearchParams({month}),{cache:'no-store',signal:controller.signal})
      .then(response=>{
        if(!response.ok||response.redirected) throw Error('agenda_unavailable');
        return response.json() as Promise<AgendaBundle>;
      }).then(data=>{if(!controller.signal.aborted) setResult({key,data});})
      .catch(()=>{if(!controller.signal.aborted) setResult({key,data:null});});
    return ()=>controller.abort();
  },[key,month]);
  return {data:key&&result?.key===key?result.data:null,loading:!!key&&result?.key!==key,error:!!key&&result?.key===key&&!result.data};
}
