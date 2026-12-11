'use client';
import {useState} from 'react';
const tabs=[['home','Início','⌂'],['evolution','Evolução','↗'],['body','Medidas','◎'],['reports','Relatórios','▤'],['nutrition','Nutrição','◈'],['calendar','Calendário','▦'],['settings','Configurações','⚙']] as const;
export default function Dashboard({account,assessment,health,reports,nutrition,calendar}:{account:React.ReactNode;assessment:React.ReactNode;health:React.ReactNode;reports:React.ReactNode;nutrition:React.ReactNode;calendar:React.ReactNode}){
 const [tab,setTab]=useState<string>('home');
 const empty=(title:string,description:string)=><section className="panel empty"><span className="eyebrow">AGUARDANDO INTEGRAÇÃO</span><h2>{title}</h2><p>{description}</p></section>;
 return <div className="shell"><aside><div className="brand"><img src="/athlos.svg" alt="" width="44" height="44"/><div>ATHLOS<small>A ciência da evolução.</small></div></div><nav aria-label="Navegação principal">{tabs.map(([id,label,icon])=><button key={id} aria-current={tab===id?'page':undefined} className={tab===id?'active':''} onClick={()=>setTab(id)}><span aria-hidden="true">{icon}</span>{label}</button>)}</nav><div className="asidefoot">Área do atleta</div></aside><main><header><span className="eyebrow">CENTRAL DO ATLETA</span><span className="status">Área privada</span></header><div className="intro"><h1>{tabs.find(t=>t[0]===tab)?.[1]}</h1><p>Inteligência esportiva integrada.</p></div>
 {tab==='home'&&<><section className="hero"><span className="eyebrow">SEU PRÓXIMO NÍVEL</span><h2>Transforme dados em evolução.</h2><p>Treinamento, recuperação, composição corporal e nutrição em um só lugar.</p><button className="primary" onClick={()=>setTab('body')}>Registrar avaliação</button></section><div className="grid">{['Peso corporal','Energia registrada','HRV','FC de repouso'].map(t=><section className="panel metric" key={t}><span>{t}</span><strong>—</strong><small>Sem dados sincronizados</small></section>)}</div>{empty('Sua análise diária','Os relatórios do ChatGPT aparecerão aqui após homologação da integração.')}</>}
 {tab==='evolution'&&<>{health}{empty('Recuperação e desempenho','Sono, corrida e musculação serão integrados em etapas posteriores.')}</>}
 {tab==='body'&&assessment}
 {tab==='reports'&&reports}
 {tab==='nutrition'&&nutrition}
 {tab==='calendar'&&calendar}
 {tab==='settings'&&<>{account}{empty('Sincronização e notificações','Apple Saúde, Google Drive, Hypertro e Web Push serão conectados após testes de segurança.')}</>}
 <footer>ATHLOS · A ciência da evolução</footer></main></div>
}