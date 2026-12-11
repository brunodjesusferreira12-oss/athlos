'use client';
import {useState} from 'react';
const tabs=[['home','Início','⌂'],['evolution','Evolução','↗'],['sports','Desempenho','◉'],['recovery','Recuperação','◇'],['body','Medidas','◎'],['reports','Relatórios','▤'],['nutrition','Nutrição','◈'],['calendar','Calendário','▦'],['settings','Configurações','⚙']] as const;
export default function Dashboard({account,assessment,health,reports,nutrition,calendar,performance,recovery,overview}:{overview:React.ReactNode;account:React.ReactNode;assessment:React.ReactNode;health:React.ReactNode;reports:React.ReactNode;nutrition:React.ReactNode;calendar:React.ReactNode;performance:React.ReactNode;recovery:React.ReactNode}){
 const [tab,setTab]=useState<string>('home');

 return <div className="shell"><aside><div className="brand"><img src="/athlos.svg" alt="" width="44" height="44"/><div>ATHLOS<small>A ciência da evolução.</small></div></div><nav aria-label="Navegação principal">{tabs.map(([id,label,icon])=><button key={id} aria-current={tab===id?'page':undefined} className={tab===id?'active':''} onClick={()=>setTab(id)}><span aria-hidden="true">{icon}</span>{label}</button>)}</nav><div className="asidefoot">Área do atleta</div></aside><main><header><span className="eyebrow">CENTRAL DO ATLETA</span><span className="status">Área privada</span></header><div className="intro"><h1>{tabs.find(t=>t[0]===tab)?.[1]}</h1><p>Inteligência esportiva integrada.</p></div>
 {tab==='home'&&<>
   {overview}
   <div className="filters">
     <button className="primary" onClick={()=>setTab('body')}>Registrar avaliação</button>
     <button className="secondary" onClick={()=>setTab('reports')}>Abrir relatórios</button>
     <button className="secondary" onClick={()=>setTab('settings')}>Ver sincronização</button>
   </div>
 </>}
 {tab==='evolution'&&<>{health}</>}
 {tab==='sports'&&performance}
 {tab==='recovery'&&recovery}
 {tab==='body'&&assessment}
 {tab==='reports'&&reports}
 {tab==='nutrition'&&nutrition}
 {tab==='calendar'&&calendar}
 {tab==='settings'&&<>{account}</>}
 <footer>ATHLOS · A ciência da evolução</footer></main></div>
}