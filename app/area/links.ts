export function areaLink(tab:string,values:Record<string,string|number>={}) {
  const params=new URLSearchParams(Object.entries(values).map(([key,value])=>[key,String(value)])).toString();
  return '#'+tab+(params?'?'+params:'');
}
