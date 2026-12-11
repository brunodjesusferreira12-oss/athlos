import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';

export async function extractSisrunText(bytes:Buffer) {
  if(bytes.subarray(0,5).toString()!=='%PDF-') throw new Error('invalid_pdf');
  const loading=getDocument({
    data:new Uint8Array(bytes),disableFontFace:true,
    useSystemFonts:false,stopAtErrors:true,maxImageSize:0,
  });
  try {
    const pdf=await loading.promise;
    if(pdf.numPages<1||pdf.numPages>12) throw new Error('unsupported_page_count');
    const pages:string[]=[];
    let characters=0;
    for(let i=1;i<=pdf.numPages;i++){
      const page=await pdf.getPage(i);
      const content=await page.getTextContent();
      const lines:string[]=[];
      let line='', y:number|undefined;
      for(const item of content.items){
        if(!('str' in item)) continue;
        const nextY=item.transform[5];
        if(y!==undefined&&Math.abs(nextY-y)>2){lines.push(line);line='';}
        if(item.str) line+=(line&&!line.endsWith(' ')&&!item.str.startsWith(' ')?' ':'')+item.str;
        y=nextY;
        characters+=item.str.length;
        if(characters>60000) throw new Error('excessive_text');
        if(item.hasEOL){lines.push(line);line='';y=undefined;}
      }
      pages.push([...lines,line].join('\n'));
      page.cleanup();
    }
    return pages.join('\n');
  } finally {
    await loading.destroy();
  }
}
