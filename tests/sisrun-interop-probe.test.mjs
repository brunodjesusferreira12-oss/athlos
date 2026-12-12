import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createContext,runInContext} from 'node:vm';

const code=['capture.gs','interop-probe.gs'].map(name=>
  readFileSync(new URL('../integrations/sisrun/'+name,import.meta.url),'utf8')).join('\n');
const sha=bytes=>createHash('sha256').update(Buffer.from(bytes)).digest('hex');
const folder='privateProbeFolder';
const flags=['SISRUN_CAPTURE_ENABLED','SISRUN_DELIVERY_ENABLED','WEEKLY_DELIVERY_ENABLED'];

function sandbox(){
  const files=new Map();
  const props={SISRUN_DRIVE_ONLY_PROBE_FOLDER_ID:folder};
  let sequence=0,afterRead=null,lockHeld=false;
  const makeBlob=value=>{
    const bytes=Buffer.from(value);
    return {getBytes:()=>Array.from(bytes),getDataAsString:()=>bytes.toString('utf8')};
  };
  function metadata(file){
    return {...file.metadata,version:String(file.version),size:String(file.blob.getBytes().length),
      sha256Checksum:sha(file.blob.getBytes()),shared:false,trashed:false};
  }
  const context=createContext({
    PropertiesService:{getScriptProperties:()=>({getProperties:()=>({...props}),
      getProperty:key=>props[key],setProperty:(key,value)=>{props[key]=value;}})},
    LockService:{getScriptLock:()=>({waitLock:()=>{assert.equal(lockHeld,false);lockHeld=true;},
      releaseLock:()=>{assert.equal(lockHeld,true);lockHeld=false;}})},
    Utilities:{newBlob:makeBlob,DigestAlgorithm:{SHA_256:'sha256'},
      computeDigest:(_algorithm,bytes)=>Array.from(createHash('sha256').update(Buffer.from(bytes)).digest())},
    Drive:{Files:{
      get:id=>id===folder?{name:'ATHLOS — Ensaio de escrita e visibilidade SisRUN',
        mimeType:'application/vnd.google-apps.folder',shared:false}:metadata(files.get(id)),
      create:(info,blob)=>{
        const id='interopFile'+(++sequence);
        const file={metadata:{...info,id},blob,version:1};
        files.set(id,file);
        return metadata(file);
      },
      list:({q})=>({files:[...files.values()].filter(file=>q.includes("name='"+file.metadata.name+"'")).map(metadata)}),
    }},
    ScriptApp:{getOAuthToken:()=>'synthetic'},
    UrlFetchApp:{fetch:url=>{
      assert.match(url,/^https:\/\/www.googleapis.com\/drive\/v3\/files\//);
      const id=/files\/([^?]+)/.exec(url)[1];
      const blob=files.get(id).blob;
      afterRead?.();
      afterRead=null;
      return {getBlob:()=>blob};
    }},
    console:{log:()=>{}},
  });
  runInContext(code,context);
  return {files,props,run:name=>runInContext(name+'()',context),
    replace:(revision,previous_sha256,space='')=>{
      const file=files.get(props.ATHLOS_INTEROP_PROBE_FILE_ID);
      file.blob=makeBlob(JSON.stringify({schema_version:1,kind:'athlos_interop_probe',revision,previous_sha256,synthetic:true})+'\n'+space);
      file.version++;
    },
    onRead:fn=>{afterRead=fn;},
  };
}

test('permanent file snapshots revisions, replays exact bytes, and detects conflicts and skipped revisions',()=>{
  const s=sandbox(),first=s.run('configureAthlosInteropProbe');
  assert.equal(first.status,'accepted');
  assert.equal(s.run('configureAthlosInteropProbe').status,'replayed');
  s.replace(3,first.sha256);
  assert.equal(s.run('probeAthlosInteropRevision').status,'revision_out_of_order');
  s.replace(2,'a'.repeat(64));
  assert.equal(s.run('probeAthlosInteropRevision').status,'previous_checksum_mismatch');
  s.replace(2,first.sha256);
  const second=s.run('probeAthlosInteropRevision');
  assert.equal(second.id,first.id);
  assert.equal(second.status,'accepted');
  assert.equal(s.run('probeAthlosInteropRevision').status,'replayed');
  s.replace(2,first.sha256,' ');
  assert.equal(s.run('probeAthlosInteropRevision').status,'revision_conflict');
  s.replace(3,second.sha256);
  const third=s.run('probeAthlosInteropRevision');
  assert.equal(third.status,'accepted');
  assert.equal(s.files.size,4);
  for(const result of [first,second,third]){
    assert.equal(sha(s.files.get(result.snapshotId).blob.getBytes()),result.sha256);
  }
});

test('permanent file refuses a concurrent overwrite and all enabled automation modes',()=>{
  const s=sandbox(),first=s.run('configureAthlosInteropProbe');
  s.replace(2,first.sha256);
  s.onRead(()=>s.replace(3,'a'.repeat(64)));
  assert.equal(s.run('probeAthlosInteropRevision').status,'concurrent_change');
  assert.equal(s.files.size,2);
  assert.equal(s.run('probeAthlosInteropRevision').status,'revision_out_of_order');
  for(const flag of flags){
    s.props[flag]='true';
    assert.throws(()=>s.run('probeAthlosInteropRevision'),/INTEROP_PROBE_REQUIRES_DISABLED_AUTOMATION/);
    s.props[flag]='false';
  }
});
