import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createContext,runInContext} from 'node:vm';

const script=readFileSync(new URL('../integrations/sisrun/capture.gs',import.meta.url),'utf8');
const pdf=readFileSync(new URL('../integrations/fixtures/sisrun/semana-sintetica.pdf',import.meta.url));
const digest=createHash('sha256').update(pdf).digest('hex');

test('capture preserves originals, validates sender alignment and archives only after a matching receipt',()=>{
  const folders={ORIGINALS:'folderOriginals',PENDING:'folderPending',PROCESSED:'folderProcessed',REVIEW:'folderReview',FAILURES:'folderFailures'};
  const properties=Object.fromEntries(Object.entries(folders).map(([key,value])=>['SISRUN_'+key,value]));
  const now=Date.now();
  Object.assign(properties,{SISRUN_CAPTURE_ENABLED:'true',SISRUN_DELIVERY_ENABLED:'true',
    SISRUN_START_AT:new Date(now-100000).toISOString(),SISRUN_TOKEN:'test-token'.repeat(5),
    SISRUN_RECEIVER:'https://example.test/api/integrations/sisrun'});
  const store={getProperties:()=>({...properties}),getProperty:key=>properties[key],setProperty:(key,value)=>{properties[key]=value;}};
  const files=[];
  let mimeType='application/octet-stream',sender='naoresponda@sisrun.com.br',bytes=pdf,attachmentSize=pdf.length,downloads=0;
  const payload=aligned=>({
    headers:[
      {name:'From',value:'SisRUN <'+sender+'>'},{name:'Subject',value:'Planilha de Treinos'},
      {name:'Authentication-Results',value:aligned?'mx.google.com; dmarc=pass (p=NONE sp=NONE dis=NONE) header.from=sisrun.com.br':'mx.google.com; dmarc=fail header.from=sisrun.com.br'},
    ],parts:[{filename:'documento.pdf',mimeType,body:{size:attachmentSize,attachmentId:'attachment1'}}],
  });
  let aligned=false,status=503,checksum=digest;
  const context=createContext({
    PropertiesService:{getScriptProperties:()=>store},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
    ScriptApp:{getOAuthToken:()=> 'local-test-token'},
    Gmail:{Users:{Messages:{list:()=>({messages:[{id:'synthetic1'}]}),
      get:()=>({id:'synthetic1',internalDate:String(now),payload:payload(aligned)}),
      Attachments:{get:()=>{downloads++;return {data:bytes.toString('base64url')};}}}}},
    Utilities:{DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(algo,bytes)=>Array.from(createHash(algo).update(Buffer.from(bytes)).digest()),
      base64DecodeWebSafe:encoded=>Array.from(Buffer.from(encoded,'base64url')),newBlob:(bytes)=>({getBytes:()=>bytes})},
    Drive:{Files:{
      list:({q})=>({files:files.filter(file=>q.includes('appProperties')?
        q.includes("value='"+file.appProperties.athlosHash+"'")&&q.includes("value='"+file.appProperties.athlosKind+"'"):
        file.parents.includes(folders.PENDING))}),
      create:(metadata,blob)=>{const file={...metadata,id:'syntheticFile'+(files.length+1),blob};files.push(file);return file;},
      update:(metadata,id,_media,{addParents})=>{const file=files.find(item=>item.id===id);Object.assign(file,metadata,{parents:[addParents]});return file;},
    }},
    UrlFetchApp:{fetch:url=>url.startsWith('https://www.googleapis.com')?{getBlob:()=>files[0].blob}:
      {getResponseCode:()=>status,getContentText:()=>JSON.stringify({sha256:checksum,receipt_id:'syntheticReceipt',status:'imported'})}},
  });
  runInContext(script,context);
  runInContext('captureSisrun()',context);
  assert.equal(files.length,0);
  assert.equal(downloads,0);
  aligned=true;
  sender='another@example.com';
  runInContext('captureSisrun()',context);
  assert.equal(downloads,0);
  sender='naoresponda@sisrun.com.br';
  attachmentSize=2*1024*1024+1;
  runInContext('captureSisrun()',context);
  assert.equal(downloads,0);
  attachmentSize=pdf.length;
  bytes=Buffer.alloc(pdf.length,65);
  runInContext('captureSisrun()',context);
  assert.equal(downloads,1);
  assert.equal(files.length,0);
  bytes=pdf;
  runInContext('captureSisrun();captureSisrun()',context);
  assert.equal(files.length,2);
  assert.equal(files[0].parents[0],folders.ORIGINALS);
  assert.equal(files[0].appProperties.athlosHash,digest);
  assert.equal(files[1].parents[0],folders.PENDING);
  assert.equal(files[1].appProperties.athlosSource,'gmail');
  assert.equal(JSON.parse(files[1].description).source,'gmail');
  runInContext('deliverSisrun()',context);
  assert.equal(files[1].parents[0],folders.PENDING);
  assert.equal(files[2].parents[0],folders.FAILURES);
  status=200;checksum='incorrect';
  runInContext('deliverSisrun()',context);
  assert.equal(files[1].parents[0],folders.PENDING);
  checksum=digest;
  runInContext('deliverSisrun()',context);
  assert.equal(files[1].parents[0],folders.PROCESSED);
  assert.equal(files[0].parents[0],folders.ORIGINALS);
  assert.equal(JSON.parse(files[1].description).receipt.sha256,digest);
});

test('PDF part detection requires the original attachment name and ID for both observed MIME types',()=>{
  const context=createContext({});
  runInContext(script,context);
  const parts=runInContext(`sisrunPdfParts({parts:[
    {filename:'documento.pdf',mimeType:'application/pdf',body:{attachmentId:'pdf'}},
    {filename:'DOCUMENTO.PDF',mimeType:'application/octet-stream',body:{attachmentId:'generic'}},
    {filename:'other.pdf',mimeType:'application/octet-stream',body:{attachmentId:'wrongName'}},
    {filename:'documento.pdf',mimeType:'text/plain',body:{attachmentId:'wrongType'}},
    {filename:'documento.pdf',mimeType:'application/octet-stream',body:{}}
  ]}).map(part=>part.body.attachmentId).join(',')`,context);
  assert.equal(parts,'pdf,generic');
});

test('historical Gmail scan retains its own cursor, rejects messages outside the cutoff and finishes once',()=>{
  const saved=new Map();
  const cutoff=Date.parse('2026-12-14T12:00:00Z');
  const props={SISRUN_HISTORY_START_AT:'2026-11-15T12:00:00Z'};
  const pages=[],captured=[];
  const acceptedHeaders=[{name:'From',value:'naoresponda@sisrun.com.br'},{name:'Subject',value:'Planilha de Treinos'},
    {name:'Authentication-Results',value:'mx.google.com; dmarc=pass header.from=sisrun.com.br'}];
  const context=createContext({
    console:{log:()=>{}},
    store:{getProperty:property=>saved.get(property),setProperty:(property,value)=>saved.set(property,value)},
    props,cutoff,
    Gmail:{Users:{Messages:{
      list:(_user,{pageToken})=>{pages.push(pageToken);return pageToken?{messages:[{id:'other'}]}:
        {messages:[{id:'earlier'},{id:'current'}],nextPageToken:'history-page'};},
      get:(_user,id)=>({id,internalDate:String(id==='current'?cutoff:cutoff-10000),payload:{
        headers:acceptedHeaders,mimeType:'application/pdf',filename:'documento.pdf',body:{attachmentId:'attach'},
      }}),
    }}},
  });
  runInContext(script,context);
  context.sisrunSave=message=>captured.push(message.id);
  runInContext('sisrunCaptureHistory(store,props,cutoff);sisrunCaptureHistory(store,props,cutoff);sisrunCaptureHistory(store,props,cutoff);',context);
  assert.deepEqual(pages,[undefined,'history-page']);
  assert.deepEqual(captured,['earlier','other']);
  assert.equal(saved.has('SISRUN_SCAN'),false);
  assert.equal(JSON.parse(saved.get('SISRUN_HISTORY_SCAN')).done,true);
});

test('recurring trigger processes permanent planning only when enabled and isolates a SisRUN failure',()=>{
  const props={SISRUN_DELIVERY_MODE:'recurring',SISRUN_CAPTURE_ENABLED:'true',SISRUN_DELIVERY_ENABLED:'true'};
  const context=createContext({
    PropertiesService:{getScriptProperties:()=>({getProperties:()=>({...props})})},
  });
  runInContext(script,context);
  const calls=[];
  context.captureSisrun=()=>{calls.push('capture');};
  context.deliverSisrun=()=>{calls.push('sisrun');};
  context.deliverAthlosPermanentWeekly=()=>{calls.push('weekly');};
  context.syncSisrunRecurring();
  props.ATHLOS_PERMANENT_ENABLED='true';
  props.WEEKLY_DELIVERY_ENABLED='true';
  context.captureSisrun=()=>{throw Error('capture fixture');};
  assert.throws(()=>context.syncSisrunRecurring(),/capture fixture/);
  assert.deepEqual(calls,['capture','sisrun','weekly']);
});

test('assisted delivery downloads and sends only the PDF with the approved checksum',()=>{
  const otherHash='e'.repeat(64);
  const queueRecord=(id,hash)=>({id,appProperties:{athlosHash:hash,athlosKind:'queue'},
    description:JSON.stringify({driveId:`originalFile${id}`,messageId:'message1',receivedAt:'2026-12-12T12:00:00Z',sha256:hash})});
  const files=[queueRecord('other',otherHash),queueRecord('approved',digest)];
  const options={SISRUN_DELIVERY_ENABLED:'true',SISRUN_PILOT_SHA256:'invalid',SISRUN_TOKEN:'x'.repeat(32),
    SISRUN_RECEIVER:'https://example.test/api/integrations/sisrun',SISRUN_PENDING:'pending',
    SISRUN_PROCESSED:'processed',SISRUN_REVIEW:'review'};
  const calls=[];
  const context=createContext({
    PropertiesService:{getScriptProperties:()=>({getProperties:()=>({...options})})},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
    Drive:{Files:{list:({q})=>{assert.ok(q.includes(digest));return {files};},update:(_body,id)=>calls.push(id)}},
    Utilities:{DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(algo,bytes)=>Array.from(createHash(algo).update(bytes).digest())},
    ScriptApp:{getOAuthToken:()=> 'fixture'},
    UrlFetchApp:{fetch:(url,request)=>{
      calls.push(url);
      if(url.startsWith('https://www.googleapis.com/')) return {getBlob:()=>({getBytes:()=>pdf})};
      assert.equal(request.headers['X-Athlos-Sha256'],digest);
      return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({sha256:digest,receipt_id:'receipt',status:'imported'})};
    }},
  });
  runInContext(script,context);
  assert.throws(()=>runInContext('deliverSisrun()',context),/SISRUN_INVALID_PILOT_SHA256/);
  assert.equal(calls.length,0);
  options.SISRUN_PILOT_SHA256=digest;
  runInContext('deliverSisrun()',context);
  assert.deepEqual(calls,[ 'https://www.googleapis.com/drive/v3/files/originalFileapproved?alt=media',options.SISRUN_RECEIVER,'approved' ]);
});

test('recurring delivery requires explicit production configuration and skips diagnostic or unmarked files',()=>{
  const receiver='https://athlos-lake.vercel.app/api/integrations/sisrun';
  const options={SISRUN_DELIVERY_ENABLED:'true',SISRUN_RECEIVER:receiver,SISRUN_TOKEN:'x'.repeat(32),
    SISRUN_PENDING:'pending',SISRUN_PROCESSED:'processed',SISRUN_REVIEW:'review'};
  const queue=(id,source,messageId='officialMessage')=>({id,
    appProperties:{athlosHash:digest,athlosKind:'queue',athlosSource:source},
    description:JSON.stringify({driveId:'original'+id,source,messageId,attachmentId:'attachment1',
      receivedAt:'2026-12-14T15:00:00Z',sha256:digest})});
  const files=[queue('diagnostic','diagnostic'),queue('legacy',undefined),
    queue('markedFixture','gmail','syntheticSisrunFixture'),queue('official','gmail')];
  const calls=[];
  const context=createContext({
    PropertiesService:{getScriptProperties:()=>({getProperties:()=>({...options})})},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
    Drive:{Files:{list:({q})=>{assert.match(q,/key='athlosSource' and value='gmail'/);return {files};},
      update:(_body,id)=>calls.push(id)}},
    Utilities:{DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(algo,bytes)=>Array.from(createHash(algo).update(bytes).digest())},
    ScriptApp:{getOAuthToken:()=> 'fixture'},
    UrlFetchApp:{fetch:(url,request)=>{
      calls.push(url);
      if(url.startsWith('https://www.googleapis.com/')) return {getBlob:()=>({getBytes:()=>pdf})};
      assert.equal(request.headers['X-Athlos-Sisrun-Source'],'gmail');
      return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({sha256:digest,receipt_id:'receipt',status:'imported'})};
    }},
  });
  runInContext(script,context);
  const deliver=()=>runInContext('deliverSisrun()',context);
  assert.throws(deliver,/SISRUN_PRODUCTION_MODE_REQUIRED/);
  options.SISRUN_DELIVERY_MODE='recurring';
  options.SISRUN_PILOT_SHA256=digest;
  assert.throws(deliver,/SISRUN_INVALID_RECURRING_CONFIGURATION/);
  delete options.SISRUN_PILOT_SHA256;
  options.SISRUN_RECEIVER='https://example.test/api/integrations/sisrun';
  assert.throws(deliver,/SISRUN_INVALID_RECURRING_CONFIGURATION/);
  options.SISRUN_RECEIVER=receiver;
  assert.equal(calls.length,0);
  deliver();
  assert.deepEqual(calls,['https://www.googleapis.com/drive/v3/files/originalofficial?alt=media',receiver,'official']);
});

test('SisRUN attachment accepts signed, unsigned and Base64URL bytes with identical binary output',()=>{
  const expected=[37,80,68,70,45,-1,-128,22];
  const ordinary=Buffer.from(expected).toString('base64').replace(/=+$/,'');
  let response;
  const decoded=[];
  const context=createContext({
    Gmail:{Users:{Messages:{Attachments:{get:()=>response}}}},
    Utilities:{base64DecodeWebSafe:value=>{
      decoded.push(value);
      return Array.from(Buffer.from(value,'base64url'));
    }},
  });
  runInContext(script,context);
  const extract=()=>runInContext('sisrunAttachmentBytes({id:"message"},{body:{attachmentId:"attachment",size:8}})',context);
  for(const data of [expected,Array.from(Buffer.from(expected)),ordinary,Buffer.from(expected).toString('base64url')]){
    response={size:8,data};
    assert.deepEqual(Array.from(extract()),expected);
  }
  assert.deepEqual(decoded,Array(2).fill(Buffer.from(expected).toString('base64url')+'='));
  for(const data of [[...expected.slice(0,7),256],[...expected.slice(0,7),-129],[...expected.slice(0,7),1.5],
    [...expected.slice(0,7),'1'],expected.slice(0,7),[0,...expected.slice(1)],ordinary+'!',ordinary+'==']){
    response={size:8,data};
    assert.equal(extract(),null);
  }
  response={size:7,data:expected};
  assert.equal(extract(),null);
});
