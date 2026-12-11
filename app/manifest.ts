import type {MetadataRoute} from 'next';

export default function manifest():MetadataRoute.Manifest {
  return {
    id:'/', name:'ATHLOS — A ciência da evolução', short_name:'ATHLOS', start_url:'/', scope:'/',
    display:'standalone', background_color:'#101820', theme_color:'#101820', lang:'pt-BR',
    icons:[
      {src:'/athlos-192.png',sizes:'192x192',type:'image/png',purpose:'any'},
      {src:'/athlos-512.png',sizes:'512x512',type:'image/png',purpose:'any'},
      {src:'/athlos-maskable.png',sizes:'512x512',type:'image/png',purpose:'maskable'},
    ],
  };
}
