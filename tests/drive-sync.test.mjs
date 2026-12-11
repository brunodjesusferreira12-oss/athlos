import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../integrations/drive-sync.gs',import.meta.url),'utf8');
function scenario(status,valid,firstMoveFails=false) {
  const sha = 'ab'.repeat(32);
  const fixtureReceipt = 'fed00000-0000-4000-8000-000000000001';
  const state = new Map(Object.entries({
    ATHLOS_REPORTS_ROOT:'root',ATHLOS_REPORTS_FOLDER:'pending',ATHLOS_REPORTS_RECEIVED:'received',
    ATHLOS_REPORTS_FAILURES:'failures',ATHLOS_REPORTS_RECEIVER:'https://example.com/api/integrations/reports',
    ATHLOS_REPORTS_TOKEN:'fixture'.repeat(8),
  }));
  const journal = [];
  const iter = items=>{let i = 0;return {hasNext:()=>i<items.length,next:()=>items[i++]};};
  const file = {
    getName:()=> 'athlos-report-fixture.json',getMimeType:()=> 'application/json',getId:()=> 'file',getLastUpdated:()=>new Date(0),
    getSize:()=>12,getBlob:()=>({getBytes:()=>[1]}),
    moveTo:folder=>{
      assert.equal(folder.getId(),'received');
      assert.equal(state.get('athlos:REPORTS:file'),'0:'+fixtureReceipt);
      journal.push('move');
      if (firstMoveFails && journal.filter(item=>item==='move').length===1) throw new Error('fixture');
    },
  };
  const scope = {
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
    PropertiesService:{getScriptProperties:()=>({
      getProperty:key=>state.get(key)??null,setProperty:(key,value)=>{state.set(key,value);return scope;},
      deleteProperty:key=>state.delete(key),
    })},
    DriveApp:{Access:{PRIVATE:0},getFolderById:id=>({
      getId:()=>id,getEditors:()=>[],getViewers:()=>[],getSharingAccess:()=>0,
      getParents:()=>iter([{getId:()=> 'root'}]),getFiles:()=>iter([file]),
      createFile:(_name,body)=>journal.push(JSON.parse(body).code),
    })},
    Utilities:{DigestAlgorithm:{SHA_256:0},computeDigest:()=>Array(32).fill(0xab)},
    MimeType:{PLAIN_TEXT:'text/plain'},
    UrlFetchApp:{fetch:()=>{
      journal.push('post');
      assert.equal(state.has('athlos:REPORTS:file'),false);
      return {getResponseCode:()=>status,getContentText:()=>JSON.stringify({sha256:valid?sha:'wrong',receipt_id:fixtureReceipt})};
    }},
  };
  runInNewContext(source,scope);
  return {run:()=>scope.syncAthlosReports(),journal,state};
}

test('Drive keeps an unconfirmed report pending without saving a receipt',()=>{
  for (const [status,valid,code] of [[503,false,'http_503'],[200,false,'invalid_receipt']]) {
    const {run,journal,state} = scenario(status,valid);
    assert.throws(run,/pendentes/);
    assert.deepEqual(journal,['post',code]);
    assert.equal(state.has('athlos:REPORTS:file'),false);
  }
});

test('Drive archives after persisting the verified receipt and retries move without reposting',()=>{
  const {run,journal}=scenario(200,true,true);
  assert.throws(run,/pendentes/);
  run();
  assert.deepEqual(journal,['post','move','archive_error','move']);
});
