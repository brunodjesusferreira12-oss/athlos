'use client';

import {createElement,Fragment,useMemo,type ReactNode} from 'react';
import {marked,type Token,type Tokens} from 'marked';

const entities:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:'\u00a0'};
function decoded(text:string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(raw:string,key:string)=>{
    if(!key.startsWith('#'))return entities[key.toLowerCase()]??raw;
    const value=key[1]?.toLowerCase()==='x'?Number.parseInt(key.slice(2),16):Number(key.slice(1));
    return value>0&&value<=0x10ffff?String.fromCodePoint(value):raw;
  });
}

function safeUrl(value:string) {
  try {const url=new URL(value);return url.protocol==='https:'||url.protocol==='http:'?url.href:null;}
  catch {return null;}
}

function inline(tokens:Token[]):ReactNode {
  return tokens.map((token,i)=>{
    const key=i;
    switch(token.type){
      case 'strong':return <strong key={key}>{inline((token as Tokens.Strong).tokens)}</strong>;
      case 'em':return <em key={key}>{inline((token as Tokens.Em).tokens)}</em>;
      case 'del':return <del key={key}>{inline((token as Tokens.Del).tokens)}</del>;
      case 'codespan':return <code key={key}>{(token as Tokens.Codespan).text}</code>;
      case 'br':return <br key={key}/>;
      case 'link':{
        const link=token as Tokens.Link,href=safeUrl(link.href);
        return href?<a key={key} href={href} rel="noreferrer noopener">{inline(link.tokens)}</a>:
          <Fragment key={key}>{inline(link.tokens)}</Fragment>;
      }
      case 'image':return <span key={key}>{decoded((token as Tokens.Image).text)}</span>;
      case 'text':
      case 'escape':{
        const t=token as Tokens.Text;
        return <Fragment key={key}>{t.tokens?inline(t.tokens):decoded(t.text)}</Fragment>;
      }
      default:return <Fragment key={key}>{token.raw}</Fragment>;
    }
  });
}

function blocks(tokens:Token[],path='report-section'):ReactNode {
  return tokens.map((token,i)=>{
    const id=path+'-'+i;
    switch(token.type){
      case 'space':
      case 'def':return null;
      case 'heading':{
        const heading=token as Tokens.Heading;
        return createElement('h'+Math.min(6,heading.depth+2),{key:id,id,tabIndex:-1},inline(heading.tokens));
      }
      case 'paragraph':return <p key={id}>{inline((token as Tokens.Paragraph).tokens)}</p>;
      case 'blockquote':{
        const quote=token as Tokens.Blockquote;
        const tone=/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i.exec(quote.text)?.[1]?.toLowerCase();
        return <blockquote key={id} data-tone={tone}>{blocks(quote.tokens,id)}</blockquote>;
      }
      case 'hr':return <hr key={id}/>;
      case 'code':return <pre key={id}><code>{(token as Tokens.Code).text}</code></pre>;
      case 'list':{
        const list=token as Tokens.List;
        return createElement(list.ordered?'ol':'ul',{key:id,...(list.ordered?{start:list.start}:{} )},
          list.items.map((item,j)=><li key={j}>{item.task&&<input type="checkbox" readOnly disabled checked={Boolean(item.checked)} aria-label="Estado da tarefa"/>}
          {blocks(item.tokens,id+'-'+j)}</li>));
      }
      case 'table':{
        const table=token as Tokens.Table;
        return <div key={id} className="report-table-scroll" tabIndex={0} role="region" aria-label="Tabela do relatório">
          <table><thead><tr>{table.header.map((cell,j)=><th key={j} scope="col" style={{textAlign:cell.align??undefined}}>
            {inline(cell.tokens)}</th>)}</tr></thead><tbody>{table.rows.map((row,j)=><tr key={j}>{row.map((cell,k)=>
            <td key={k} style={{textAlign:cell.align??undefined}}>{inline(cell.tokens)}</td>)}</tr>)}</tbody></table>
        </div>;
      }
      case 'text':{
        const t=token as Tokens.Text;
        return <Fragment key={id}>{t.tokens?inline(t.tokens):decoded(t.text)}</Fragment>;
      }
      case 'html':return <pre className="report-raw-markup" key={id}>{token.raw}</pre>;
      default:return <p key={id}>{token.raw}</p>;
    }
  });
}

export function ReportMarkdown({body}:{body:string}) {
  const tokens=useMemo(()=>{
    try {return marked.lexer(body,{gfm:true,breaks:true});} catch {return null;}
  },[body]);
  if(!tokens)return <div className="panel"><p className="report-body">{body}</p></div>;
  const headings=tokens.flatMap((token,i)=>{
    if(token.type!=='heading')return [];
    const heading=token as Tokens.Heading;
    return [{id:'report-section-'+i,depth:heading.depth,tokens:heading.tokens}];
  });
  return <>
    {headings.length>1&&<nav aria-label="Sumário do relatório" className="panel report-toc">
      <h3>Nesta análise</h3><ol>{headings.filter(h=>h.depth<=3).map(h=><li key={h.id}>
        <button type="button" className="section-link" onClick={()=>{
          const el=document.getElementById(h.id);el?.focus({preventScroll:true});el?.scrollIntoView({block:'start'});
        }}>{headingText(h.tokens)}</button>
      </li>)}</ol>
    </nav>}
    <div className="panel report-markdown">{blocks(tokens)}</div>
  </>;
}

function headingText(tokens:Token[]):string {
  return tokens.map(token=>{
    const t=token as Tokens.Text;
    return t.tokens?headingText(t.tokens):decoded(t.text??token.raw);
  }).join('');
}
