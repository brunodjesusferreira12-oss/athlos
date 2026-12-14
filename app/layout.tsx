import type {Metadata,Viewport} from 'next';
import {InstallSupport} from './install';
import './premium.css';

export const metadata:Metadata = {
  title:'ATHLOS | A ciência da evolução',
  description:'Central pessoal de inteligência esportiva',
  manifest:'/manifest.webmanifest',
  robots:{index:false,follow:false},
  appleWebApp:{capable:true,statusBarStyle:'black-translucent',title:'ATHLOS'},
  other:{'apple-mobile-web-app-capable':'yes'},
  icons:{
    icon:[{url:'/athlos-32.png',sizes:'32x32',type:'image/png'}],
    apple:[{url:'/athlos-home.png',sizes:'180x180',type:'image/png'}],
  },
};

export const viewport:Viewport = {width:'device-width',initialScale:1,viewportFit:'cover',themeColor:'#0b1016'};

export default function Layout({children}:{children:React.ReactNode}) {
  return <html lang="pt-BR"><body><InstallSupport />{children}</body></html>;
}
