'use client';

import {useEffect,useState} from 'react';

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

export function InstallInstructions() {
  const [show,setShow]=useState(false);
  useEffect(() => {
    const hasStandalone = (navigator as Navigator & {standalone?: boolean}).standalone === true;
    const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    setShow(isIOS && !hasStandalone && !matchMedia('(display-mode: standalone)').matches);
  }, []);

  if (!show) return null;
  return <p className="install-instructions">No Safari, use <strong>Compartilhar</strong>, escolha <strong>Adicionar à Tela de Início</strong> e mantenha <strong>Abrir como App da Web</strong> ativado, se a opção aparecer. Depois, abra o ATHLOS pelo ícone.</p>;
}
