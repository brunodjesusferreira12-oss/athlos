'use client';

import {useEffect} from 'react';

export function InstallSupport() {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js', {updateViaCache: 'none'}).catch(() => {
        // Registration is optional for the online application.
      });
    }
  }, []);
  return null;
}
