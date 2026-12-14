'use client';

import {useEffect,useRef,useState,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {Brand,Icon,type IconName} from '../ui/premium';

const principal = [
  ['home','Início','home'],['evolution','Evolução','trend'],['reports','Relatórios','report'],
  ['body','Medidas','measure'],['more','Mais','more'],
] as const;
const additional = [
  ['week','Minha Semana','calendar'],['sports','Desempenho','sport'],['recovery','Recuperação','heart'],['nutrition','Nutrição','nutrition'],
  ['calendar','Calendário e metas','calendar'],['sync','Sincronização','sync'],['settings','Configurações','settings'],
] as const;
const tabs=[...principal,...additional] as const;
type Tab=typeof tabs[number][0];
type Views=Record<Exclude<Tab,'more'>,ReactNode>;
const descriptions:Partial<Record<Tab,string>> = {
  week:'Prescrições, atividades e revisões do seu planejamento semanal.',
  evolution:'Compare os dados que você registrou ao longo do tempo.',
  sports:'Acompanhe suas sessões e compare períodos.',
  recovery:'Sono, sinais cardíacos e registros de recuperação.',
  body:'Avaliações antropométricas e evolução corporal.',
  reports:'Análises e recomendações do seu histórico esportivo.',
  nutrition:'Estratégias e revisões do seu planejamento.',
  calendar:'Planeje seus próximos compromissos e metas.',
  sync:'Confira o último recebimento de cada fonte.',
  settings:'Perfil, notificações e sessão.',
};
const validTab = (value:string): value is Tab => tabs.some(tab=>tab[0]===value);

export default function Dashboard({views,today,unread}:{views:Views;today:string;unread:number|null}) {
  const router=useRouter();
  const [tab,setTab]=useState<Tab>('home');
  const heading=useRef<HTMLHeadingElement>(null);
  const initial=useRef(true);

  useEffect(()=>{
    let lastCheck=0;
    function refreshSession(){
      if(document.visibilityState!=='visible'||!navigator.onLine||Date.now()-lastCheck<5000) return;
      lastCheck=Date.now();
      router.refresh();
    }
    function restorePage(event:PageTransitionEvent){
      if(event.persisted) refreshSession();
    }
    document.addEventListener('visibilitychange',refreshSession);
    window.addEventListener('pageshow',restorePage);
    window.addEventListener('online',refreshSession);
    return ()=>{
      document.removeEventListener('visibilitychange',refreshSession);
      window.removeEventListener('pageshow',restorePage);
      window.removeEventListener('online',refreshSession);
    };
  },[router]);
  useEffect(()=>{
    function restore() {
      const next=window.location.hash.slice(1);
      if (!next || validTab(next)) setTab(next&&validTab(next)?next:'home');
    }
    restore();
    window.addEventListener('hashchange',restore);
    return ()=>window.removeEventListener('hashchange',restore);
  },[]);
  useEffect(()=>{
    if (initial.current) {initial.current=false;return;}
    window.scrollTo({top:0,behavior:'instant'});
    heading.current?.focus({preventScroll:true});
  },[tab]);

  function link(item:readonly [Tab,string,IconName],mobile=false) {
    const [id,label,icon]=item;
    const active=tab===id||(mobile&&id==='more'&&additional.some(item=>item[0]===tab));
    return <a key={id} className={active?'nav-link active':'nav-link'} href={'#'+id} aria-current={active?'page':undefined}>
      <Icon name={icon} size={21}/><span>{label}</span>
    </a>;
  }

  return <div className="premium-shell">
    <a className="skip-link" href="#athlos-content">Ir para o conteúdo</a>
    <aside className="premium-sidebar"><a href="#home" aria-label="ATHLOS, início"><Brand/></a>
      <nav aria-label="Navegação desktop">{[...principal.filter(row=>row[0]!=='more'),...additional].map(item=>link(item))}</nav>
      <div className="sidebar-foot"><Icon name="lock" size={16}/>Área privada do atleta</div>
    </aside>
    <main id="athlos-content" className="premium-main">
      <header className="premium-header">
        <a className="mobile-brand" href="#home" aria-label="ATHLOS, início"><Brand/></a>
        <div className="desktop-context">{today}</div>
        <div className="header-actions">
          <a href="#reports" aria-label={unread? `Relatórios, ${unread} não lidos`:'Relatórios'} className="icon-button"><Icon name="bell"/>{!!unread&&<i/>}</a>
          <a href="#settings" aria-label="Perfil e configurações" className="icon-button"><Icon name="user"/></a>
        </div>
      </header>
      <div className={'screen-heading'+(tab==='home'?' home-heading':'')}>
        {tab==='home'&&<><time>{today}</time><span className="screen-context">Central do atleta</span></>}
        <h1 ref={heading} tabIndex={-1}>{tabs.find(item=>item[0]===tab)?.[1]}</h1>
        {descriptions[tab]&&<p>{descriptions[tab]}</p>}
      </div>
      {tab==='more' ? <div className="more-grid">{additional.map(([key,label,icon])=>
        <a className="more-link panel" href={'#'+key} key={key}><span className="icon-tile"><Icon name={icon}/></span><span><strong>{label}</strong><small>{descriptions[key]}</small></span><Icon name="chevron" size={17}/></a>
      )}</div> : views[tab]}
    </main>
    <nav className="premium-bottom" aria-label="Navegação principal">{principal.map(item=>link(item,true))}</nav>
  </div>;
}
