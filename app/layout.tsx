import type {Metadata,Viewport} from 'next';
import {InstallSupport} from './install';
import './globals.css';

export const metadata:Metadata = {
  title:'ATHLOS | A ciência da evolução',
  description:'Central pessoal de inteligência esportiva',
  manifest:'/manifest.webmanifest',
  robots:{index:false,follow:false},
  appleWebApp:{capable:true,statusBarStyle:'black-translucent',title:'ATHLOS'},
  icons:{apple:[{url:'/athlos-180.png',sizes:'180x180',type:'image/png'}]},
};

export const viewport:Viewport = {width:'device-width',initialScale:1,themeColor:'#101820'};

export default function Layout({children}:{children:React.ReactNode}) {
  return <html lang="pt-BR"><body><InstallSupport />{children}</body></html>;
}
