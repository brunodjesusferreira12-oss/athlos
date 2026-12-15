export function routineForWeek(sessions,routine,versions,today){
  return sessions.flatMap((item,index)=>{
    if(item.kind!=='strength_placeholder'||!item.date) return [];
    const date=item.date,weekday=new Date(date+'T12:00:00Z').getUTCDay();
    const asOf=date<today?date:today;
    const slot=routine.find(row=>row.weekday===weekday&&row.effective_on<=asOf);
    const base=slot?.base_id?versions.find(row=>row.base_id===slot.base_id&&row.effective_on<=asOf):undefined;
    return [{index,date,base}];
  });
}
