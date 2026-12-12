import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createContext,runInContext} from 'node:vm';

const code=['capture.gs','weekly-permanent.gs'].map(name=>
  readFileSync(new URL('../integrations/sisrun/'+name,import.meta.url),'utf8')).join('\n');
const sha=text=>createHash('sha256').update(text).digest('hex');
const root='weeklyRoot12345',contextFolder='contextFolder12345',folderType='application/vnd.google-apps.folder';
const receipt='00000000-0000-4000-8000-000000000001';

function setup(){
  const props={WEEKLY_ROOT:root,WEEKLY_CONTEXT:contextFolder};
  const files=new Map([[root,{id:root,mimeType:folderType,shared:false}],[contextFolder,{id:contextFolder,mimeType:folderType,shared:false}]]);
  let serial=0,posts=0,status=200,receiptSha=null,afterPost=null;
  const blob=text=>{const bytes=Buffer.from(text);return {getBytes:()=>Array.from(bytes),getDataAsString:()=>bytes.toString('utf8')};};
  const metadata=({text,...file})=>text===undefined?file:{...file,size:String(Buffer.byteLength(text)),sha256Checksum:sha(text)};
  const create=(meta,data)=>{
    const id='permanentFile'+(++serial);
    const file={...meta,id,shared:false,trashed:false,version:1,...(data?{text:data.getDataAsString()}: {})};
    files.set(id,file);
    return metadata(file);
  };
  const put=(id,text)=>{
    const file=files.get(id);
    file.text=text;
    file.version++;
    return metadata(file);
  };
  const ctx=createContext({
    PropertiesService:{getScriptProperties:()=>({getProperties:()=>({...props}),getProperty:k=>props[k],setProperty:(k,v)=>{props[k]=v;}})},
    LockService:{getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})},
    Utilities:{newBlob:blob,DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(_algo,bytes)=>[...createHash('sha256').update(Buffer.from(bytes)).digest()]},
    Drive:{Files:{get:id=>metadata(files.get(id)),list:({q})=>({files:[...files.values()].filter(f=>q.includes("name='"+f.name+"'")&&q.includes("'"+f.parents?.[0]+"' in parents")).map(metadata)}),
      create,update:(_meta,id,data)=>put(id,data.getDataAsString())}},
    ScriptApp:{getOAuthToken:()=>'synthetic'},console:{log:()=>{}},
    UrlFetchApp:{fetch:(url,options)=>{
      if(url.startsWith('https://www.googleapis.com/')){
        const id=/files\/([^?]+)/.exec(url)[1];
        return {getBlob:()=>blob(files.get(id).text)};
      }
      posts++;afterPost?.();
      const hash=sha(options.payload);
      assert.equal(hash,options.headers['X-Athlos-Sha256']);
      return {getResponseCode:()=>status,getContentText:()=>JSON.stringify({receipt_id:receipt,sha256:receiptSha??hash})};
    }},
  });
  runInContext(code,ctx);
  const run=name=>runInContext(name+'()',ctx);
  const ids=run('configureAthlosWeeklyPermanent');
  return {ids,files,props,run,create,put,posts:()=>posts,fail:(code,hash=null)=>{status=code;receiptSha=hash;},race:fn=>{afterPost=fn;}};
}
const json=x=>JSON.stringify(x)+'\n';

test('weekly permanent transport retains IDs and waits for a matching persisted receipt',()=>{
  const s=setup(),plan=s.ids.channels.PLAN;
  assert.equal(s.run('configureAthlosWeeklyPermanent').channels.PLAN.message,plan.message);
  assert.equal(s.run('deliverAthlosPermanentWeekly'),undefined);
  Object.assign(s.props,{ATHLOS_PERMANENT_ENABLED:'true',WEEKLY_DELIVERY_ENABLED:'true',
    WEEKLY_RECEIVER:'https://athlos-test.vercel.app/api/integrations/weekly-planning',WEEKLY_TOKEN:'a'.repeat(32)});
  const doc={schema_version:1,lane:'PLAN',writer:'chatgpt',revision:1,previous_sha256:null,
    payload:json({schema_version:1,kind:'weekly_plan'})};
  const original=json(doc);
  s.put(plan.message,original);
  s.fail(503);
  assert.equal(s.run('deliverAthlosPermanentWeekly').PLAN.status,'awaiting_valid_receipt');
  assert.equal(JSON.parse(s.files.get(plan.ack).text).revision,0);
  s.fail(200,'f'.repeat(64));
  assert.equal(s.run('deliverAthlosPermanentWeekly').PLAN.status,'awaiting_valid_receipt');
  s.fail(200);
  s.race(()=>s.put(plan.message,json({...doc,payload:doc.payload+' '})));
  assert.equal(s.run('deliverAthlosPermanentWeekly').PLAN.status,'review_required');
  assert.equal(JSON.parse(s.files.get(plan.ack).text).revision,0);
  s.race(null);
  s.put(plan.message,original);
  assert.equal(s.run('deliverAthlosPermanentWeekly').PLAN.status,'acknowledged');
  const ack=JSON.parse(s.files.get(plan.ack).text);
  assert.equal(ack.receipt_id,receipt);
  assert.equal(ack.message_sha256,sha(original));
  assert.equal(s.run('deliverAthlosPermanentWeekly').PLAN.status,'replayed');
  assert.equal(s.posts(),4);
  assert.equal([...s.files.values()].filter(x=>x.name?.startsWith('athlos-plan-r1-')).length,1);
  s.put(plan.message,json({...doc,revision:3,previous_sha256:ack.message_sha256}));
  assert.equal(s.run('deliverAthlosPermanentWeekly').PLAN.status,'review_required');
  assert.equal(s.posts(),4);
});

test('context requires reviewed bytes and matching acknowledgement before the next revision',()=>{
  const s=setup(),channel=s.ids.channels.CONTEXT;
  const first=json({schema_version:1,kind:'weekly_context',week:{revision:1}});
  const source=s.create({name:'athlos-contexto-semanal.json',mimeType:'application/json',parents:[contextFolder]}, {getDataAsString:()=>first});
  Object.assign(s.props,{ATHLOS_PERMANENT_ENABLED:'true',ATHLOS_PERMANENT_REVIEWED_CONTEXT_ID:source.id});
  assert.throws(()=>s.run('publishAthlosPermanentContext'),/PERMANENT_CONTEXT_NOT_APPROVED/);
  s.props.ATHLOS_PERMANENT_REVIEWED_CONTEXT_SHA256=sha(first);
  const published=s.run('publishAthlosPermanentContext');
  assert.equal(published.revision,1);
  assert.equal(s.run('publishAthlosPermanentContext').status,'awaiting_ack');
  s.put(channel.ack,json({schema_version:1,lane:'CONTEXT',revision:1,message_sha256:published.sha256}));
  assert.equal(s.run('publishAthlosPermanentContext').status,'replayed');
  const second=json({schema_version:1,kind:'weekly_context',week:{revision:2}});
  s.put(source.id,second);
  s.props.ATHLOS_PERMANENT_REVIEWED_CONTEXT_SHA256=sha(second);
  assert.equal(s.run('publishAthlosPermanentContext').revision,2);
  assert.equal(JSON.parse(s.files.get(channel.message).text).previous_sha256,published.sha256);
});
