'use client';

import {useEffect,useState} from 'react';

type InstallMode = {
  iosStandalone: boolean | undefined;
  displayStandalone: boolean | undefined;
  ios: boolean;
  origin: string;
};

export function InstallSupport() {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js', {scope: '/', updateViaCache: 'none'}).catch(() => {
        // Registration is optional for the online application.
      });
    }
  }, []);
  return null;
}

function useInstallMode() {
  const [mode,setMode]=useState<InstallMode|null>(null);
  useEffect(() => {
    const iosNavigator = navigator as Navigator & {standalone?: boolean};
    const display = window.matchMedia?.('(display-mode: standalone)');
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const readMode=()=>setMode({
      iosStandalone: iosNavigator.standalone,
      displayStandalone: display?.matches,
      ios,
      origin: window.location.origin,
    });
    readMode();
    if (display?.addEventListener) display.addEventListener('change',readMode);
    else display?.addListener(readMode);
    window.addEventListener('pageshow',readMode);
    return () => {
      if (display?.removeEventListener) display.removeEventListener('change',readMode);
      else display?.removeListener(readMode);
      window.removeEventListener('pageshow',readMode);
    };
  }, []);
  return mode;
}

function isStandalone(mode:InstallMode) {
  return mode.iosStandalone===true || mode.displayStandalone===true;
}

function InstallHelp() {
  return <p className="install-instructions">No Safari, use <strong>Compartilhar</strong>, escolha <strong>Adicionar à Tela de Início</strong> e ative <strong>Abrir como App da Web</strong>, se a opção aparecer. Abra o ATHLOS pelo ícone.</p>;
}

export function InstallInstructions() {
  const mode=useInstallMode();
  return mode?.ios && !isStandalone(mode) ? <InstallHelp/> : null;
}

function signal(value:boolean|undefined) {
  if (value===undefined) return 'Indisponível';
  return value?'Sim':'Não';
}

export function InstallDiagnosis() {
  const mode=useInstallMode();
  const standalone=mode && isStandalone(mode);
  const unknown=mode && mode.iosStandalone===undefined && mode.displayStandalone===undefined;
  return <section aria-labelledby="install-mode-title">
    <h3 id="install-mode-title">Modo de abertura</h3>
    <p role="status">{!mode?'Verificando…':unknown?'Modo indeterminado':standalone?'Modo instalado (standalone)':'Navegador'}</p>
    {mode&&<dl>
      <div className="sync-row"><dt>Origem desta janela</dt><dd>{mode.origin}</dd></div>
      <div className="sync-row"><dt>navigator.standalone</dt><dd>{signal(mode.iosStandalone)}</dd></div>
      <div className="sync-row"><dt>display-mode: standalone</dt><dd>{signal(mode.displayStandalone)}</dd></div>
    </dl>}
    {mode?.ios && !standalone && <>
      <InstallHelp/>
      <p className="install-instructions">Se o ícone antigo ainda abre com as barras do navegador, adicione o ATHLOS novamente e teste o novo ícone antes de remover o anterior.</p>
    </>}
  </section>;
}
