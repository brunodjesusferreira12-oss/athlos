import type {Metadata,Viewport} from 'next';
import './globals.css';
export const metadata:Metadata={title:'ATHLOS | A ciência da evolução',description:'Central pessoal de inteligência esportiva',manifest:'/manifest.webmanifest',robots:{index:false,follow:false}};
export const viewport:Viewport={width:'device-width',initialScale:1,themeColor:'#101820'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="pt-BR"><body>{children}</body></html>}