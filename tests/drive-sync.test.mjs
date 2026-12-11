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

test('Preview diagnostics preserve properties and exercise the bypass without transmitting the report token',()=>{
  const properties = {ATHLOS_REPORTS_TOKEN:'fixture'.repeat(8),ATHLOS_VERCEL_AUTOMATION_BYPASS:'fixture-bypass'};
  let request;
  const logs=[];
  const scope={
    PropertiesService:{getScriptProperties:()=>({
      getProperty:key=>properties[key],
      setProperties:(values,replace)=>{assert.equal(replace,false);Object.assign(properties,values);},
    })},
    UrlFetchApp:{fetch:(url,options)=>{
      request={url,options};
      return {getResponseCode:()=>503,getContentText:()=>JSON.stringify({error:'integration_disabled',extra:'filtered'})};
    }},
    console:{log:value=>logs.push(JSON.parse(value))},
  };
  runInNewContext(source,scope);
  scope.configureAthlosReportPreview();
  assert.equal(properties.ATHLOS_REPORTS_TOKEN,'fixture'.repeat(8));
  scope.checkAthlosReportReceiver();
  assert.match(request.url,/\.vercel\.app\/api\/integrations\/reports$/);
  assert.equal(request.options.headers.Authorization,undefined);
  assert.equal(request.options.headers['x-vercel-protection-bypass'],'fixture-bypass');
  assert.equal(request.options.payload,'{}');
  assert.deepEqual(logs,[{status:503,error:'integration_disabled'}]);
});

test('fixture replay requires prior archived receipt and keeps Drive and script state unchanged',()=>{
  const receiptId='fed00000-0000-4000-8000-000000000001';
  const digest='eb0cc4e68b7131fb6211fa25e868d6f0d5396a239f04f9a119dab3e282fb9f66';
  const fixture='1GiMVh9HBegJtc5_7oPvsbBSBZ4XlaJDY';
  const properties={ATHLOS_REPORTS_TOKEN:'fixture'.repeat(8),ATHLOS_VERCEL_AUTOMATION_BYPASS:'fixture-bypass'};
  let requests=0,matching=true;
  const parents=id=>{
    let next=true;
    return {hasNext:()=>next,next:()=>{next=false;return {getId:()=>id};}};
  };
  const scope={
    PropertiesService:{getScriptProperties:()=>({
      getProperty:key=>properties[key],
      setProperties:values=>Object.assign(properties,values),
    })},
    DriveApp:{
      Access:{PRIVATE:0},
      getFolderById:()=>({getEditors:()=>[],getViewers:()=>[],getSharingAccess:()=>0,
        getParents:()=>parents(properties.ATHLOS_REPORTS_ROOT)}),
      getFileById:id=>{
        assert.equal(id,fixture);
        return {getParents:()=>parents(properties.ATHLOS_REPORTS_RECEIVED),getSize:()=>606,getBlob:()=>({getBytes:()=>[1]})};
      },
    },
    Utilities:{DigestAlgorithm:{SHA_256:0},computeDigest:()=>[...Buffer.from(digest,'hex')]},
    UrlFetchApp:{fetch:(_url,options)=>{
      requests++;
      assert.equal(options.headers['X-Athlos-Sha256'],digest);
      return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({sha256:digest,receipt_id:matching?receiptId:'different'})};
    }},
    console:{log:()=>{}},
  };
  runInNewContext(source,scope);
  scope.configureAthlosReportPreview();
  assert.throws(()=>scope.replayAthlosDailyFixture(),/anterior/);
  assert.equal(requests,0);
  properties['athlos:REPORTS:'+fixture]='100:'+receiptId;
  assert.equal(scope.replayAthlosDailyFixture().receipt_id,receiptId);
  matching=false;
  assert.throws(()=>scope.replayAthlosDailyFixture(),/recibo original/);
  assert.equal(properties['athlos:REPORTS:'+fixture],'100:'+receiptId);
});

test('scheduled sync requires explicit global and per-source opt-in',()=>{
  const enabled=new Set(['ATHLOS_HEALTH_AUTO_ENABLED']);
  const calls=[];
  const scope={PropertiesService:{getScriptProperties:()=>({getProperty:key=>enabled.has(key)?'true':null})}};
  runInNewContext(source,scope);
  scope.syncAthlosHealth=()=>calls.push('health');
  scope.syncAthlosReports=()=>calls.push('reports');
  scope.syncAthlosScheduled();
  assert.deepEqual(calls,[]);
  enabled.add('ATHLOS_AUTOMATIC_SYNC_ENABLED');
  scope.syncAthlosScheduled();
  assert.deepEqual(calls,['health']);
});

test('scheduled sync continues independent sources and reports the failed source',()=>{
  const scope={PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'true'})}};
  const calls=[];
  runInNewContext(source,scope);
  scope.syncAthlosReports=()=>{throw new Error('private detail');};
  scope.syncAthlosHealth=()=>calls.push('health');
  scope.syncAthlosHypertro=()=>calls.push('hypertro');
  scope.syncAthlosNutrition=()=>calls.push('nutrition');
  assert.throws(()=>scope.syncAthlosScheduled(),/^Error: ATHLOS: sincronização pendente em REPORTS$/);
  assert.deepEqual(calls,['health','hypertro','nutrition']);
});
