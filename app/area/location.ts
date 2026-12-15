'use client';

import {useSyncExternalStore} from 'react';

let lastNavigation='';
const listeners=new Set<()=>void>();

function navigate() {
  const hash=window.location.hash;
  if(hash!==lastNavigation) {
    lastNavigation=hash;
    // Sync hash links with the router before a server action replaces its URL.
    window.history.replaceState(null,'',window.location.href);
  }
  listeners.forEach(change=>change());
}

function subscribe(change:()=>void) {
  if(!listeners.size){
    lastNavigation=window.location.hash;
    window.addEventListener('hashchange',navigate);
    window.addEventListener('popstate',navigate);
  }
  listeners.add(change);
  return ()=>{
    listeners.delete(change);
    if(!listeners.size){
      window.removeEventListener('hashchange',navigate);
      window.removeEventListener('popstate',navigate);
    }
  };
}

export function useAreaLocation() {
  const hash=useSyncExternalStore(subscribe,()=>window.location.hash||lastNavigation,()=>'');
  const [tab,params='']=hash.slice(1).split('?');
  return {tab,params:new URLSearchParams(params),hash};
}

export {areaLink} from './links';
