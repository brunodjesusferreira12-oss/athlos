import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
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

test('Health reserves capacity for recent exports and the historical backlog',()=>{
  const entries=[1,9,8,5,7,6,4,3,2];
  const files=entries.map(day=>({getId:()=>String(day),getLastUpdated:()=>new Date(0),
    getName:()=>`health-export-json-2020-01-01-0000_to_2020-01-${String(day).padStart(2,'0')}-0800.json`}));
  let cursor=0;
  const iterator={hasNext:()=>cursor<files.length,next:()=>files[cursor++]};
  const props={getProperty:key=>({'athlos:HEALTH:9:retry':'2','athlos:HEALTH:2':'0:received'})[key]??null};
  const scope={};
  runInNewContext(source,scope);
  const selected=scope.athlosHealthHistoryFiles_(iterator,props,'health-export-json-',1);
  const ids=[];
  while(selected.files.hasNext()) ids.push(selected.files.next().getId());
  assert.deepEqual(ids,['8','7','6','1','3']);
  assert.equal(selected.deferred,1);
  assert.equal(selected.waiting,2);
});

test('an approved adaptation is queued once and its Drive receipt is sent only after Hypertro archives it',()=>{
  const sha='ab'.repeat(32);
  const id='fed00000-0000-4000-8000-000000000001';
  const state=new Map([['ATHLOS_WEEKLY_TOKEN','synthetic'.repeat(5)],['ATHLOS_HYPERTRO_ADAPTATIONS_ENABLED','true']]);
  const queues={pending:new Map(),received:new Map()},actions=[];
  const iter=values=>{let i=0;return {hasNext:()=>i<values.length,next:()=>values[i++]};};
  const createFolder=side=>({
    getName:()=>side==='pending'?'Pendentes':'Recebidas',getSharingAccess:()=>0,getEditors:()=>[],getViewers:()=>[],
    getParents:()=>iter([{getId:()=> '1jJHqerfQ9gVYwXxV6ipw5at7Cs-BTj2P'}]),
    getFilesByName:name=>iter(queues[side].has(name)?[queues[side].get(name)]:[]),
    createFile:blob=>{actions.push('queued');queues[side].set(blob.name,{getId:()=>id,getBlob:()=>blob});},
  });
  const scope={
    PropertiesService:{getScriptProperties:()=>({getProperty:key=>state.get(key)??null,setProperty:(key,value)=>state.set(key,value)})},
    DriveApp:{Access:{PRIVATE:0},getFolderById:key=>key==='1rSyDP6E5molHKatcHWwVGv8frfMAo5JG'?createFolder('pending'):
      key==='1VMTXV4DUJsW9fYgrcvqJgSa6FxJKqZhn'?createFolder('received'):
        {getSharingAccess:()=>0,getEditors:()=>[],getViewers:()=>[]}},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
    Utilities:{DigestAlgorithm:{SHA_256:0},computeDigest:()=>Array(32).fill(0xab),
      newBlob:(raw,_mime,name)=>({name,getBytes:()=>Buffer.from(raw),getDataAsString:()=>raw})},
    UrlFetchApp:{fetch:(url,opts)=>{
      if(url.endsWith('/hypertro-adaptations')) return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({items:[{
        week_id:id,athlos_receipt:id,session_id:id,prescription:{source:'chatgpt_prescription',schema_version:'1.0',prescription_id:id,revision:1},
      }]})};
      assert.ok(url.endsWith('/weekly-planning'));
      assert.equal(JSON.parse(opts.payload).hypertro_receipt,'drive_'+id);
      actions.push('receipt');
      return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({receipt_id:id,sha256:sha})};
    }},
  };
  runInNewContext(source,scope);
  scope.syncAthlosHypertroAdaptations();
  scope.syncAthlosHypertroAdaptations();
  assert.deepEqual(actions,['queued']);
  const [[name,archived]]=queues.pending;
  queues.pending.clear();
  queues.received.set(name,archived);
  scope.syncAthlosHypertroAdaptations();
  scope.syncAthlosHypertroAdaptations();
  assert.deepEqual(actions,['queued','receipt']);
});

test('historical sync sends bounded batches from the original private folders and resumes after confirmed receipts',()=>{
  const sha='ab'.repeat(32),receipt='fed00000-0000-4000-8000-000000000001';
  const state=new Map();
  const sources=[
    ['HEALTH','health-export-json-','11dalSA4C-zxbJ_R1lnEVjWZRwfdJjVlw'],
    ['HYPERTRO','hypertro-','1nChFeNO9T8oonApsFZ06clAxVnf7wcAV'],
  ];
  const folders=new Map();
  const requests=[];
  const logs=[];
  for (const [source,prefix,id] of sources) {
    state.set('ATHLOS_'+source+'_TOKEN',source.repeat(10));
    state.set('ATHLOS_'+source+'_RECEIVER','https://athlos-lake.vercel.app/api/integrations/'+source.toLowerCase());
    state.set('ATHLOS_'+source+'_FOLDER','pilot-folder');
    folders.set(id,{
      getSharingAccess:()=>0,getEditors:()=>[],getViewers:()=>[],getFiles:()=>{
        let i=0;
        return {hasNext:()=>i<7,next:()=>{
          const index=++i;
          return {getName:()=>prefix+index+'.json',getId:()=>source+index,getLastUpdated:()=>new Date(0),
            getSize:()=>12,getBlob:()=>({getBytes:()=>[1]})};
        }};
      },
    });
  }
  const scope={
    LockService:{getScriptLock:()=>({tryLock:()=>true,waitLock:()=>{},releaseLock:()=>{}})},
    PropertiesService:{getScriptProperties:()=>({
      getProperty:key=>state.get(key)??null,setProperty:(key,value)=>state.set(key,value),deleteProperty:key=>state.delete(key),
    })},
    DriveApp:{Access:{PRIVATE:0},getFolderById:id=>folders.get(id)},
    Utilities:{DigestAlgorithm:{SHA_256:0},computeDigest:()=>Array(32).fill(0xab)},
    UrlFetchApp:{fetch:(_url,opts)=>{
      const id=opts.headers['X-Athlos-Export-Id'];
      assert.ok(!requests.includes(id));
      requests.push(id);
      return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({sha256:sha,receipt_id:receipt})};
    }},
    console:{log:entry=>logs.push(JSON.parse(entry))},
  };
  runInNewContext(source,scope);
  scope.syncAthlosSportsHistory();
  assert.equal(requests.length,0);
  scope.startAthlosSportsHistory();
  assert.equal(requests.length,10);
  scope.syncAthlosSportsHistory();
  assert.equal(requests.length,14);
  scope.syncAthlosSportsHistory();
  assert.equal(requests.length,14);
  assert.equal(state.get('ATHLOS_HEALTH_FOLDER'),'pilot-folder');
  assert.deepEqual(logs.filter(log=>log.stage==='history_summary').map(log=>log.delivered),[5,5,2,2,0,0]);

  let reports=0;
  scope.syncAthlosReports=()=>{reports++; throw new Error('fixture');};
  state.set('ATHLOS_REPORTS_RECEIVER','https://preview.example/api/integrations/reports');
  scope.syncAthlosSportsHistory();
  assert.equal(reports,0);
  state.set('ATHLOS_REPORTS_RECEIVER','https://athlos-lake.vercel.app/api/integrations/reports');
  assert.throws(()=>scope.syncAthlosSportsHistory(),/REPORTS/);
  assert.equal(reports,1);
  assert.equal(requests.length,14);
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

function pilotScenario() {
  const now=Date.now();
  const state=new Map([['ATHLOS_HEALTH_TOKEN','health-secret-fixture-'.repeat(2)],
    ['ATHLOS_HYPERTRO_TOKEN','hypertro-secret-fixture-'.repeat(2)],
    ['ATHLOS_VERCEL_AUTOMATION_BYPASS','preview-secret-fixture']]);
  const logs=[],requests=[],sources={};
  const iter=items=>{let i=0;return {hasNext:()=>i<items.length,next:()=>items[i++]};};
  const options={invalidHealthToken:false,unreadableHypertro:false,alteredHealth:false,rejectHealth:null};
  const scope={
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
    PropertiesService:{getScriptProperties:()=>({
      getProperty:key=>state.get(key)??null,
      setProperty:(key,value)=>state.set(key,value),
      deleteProperty:key=>state.delete(key),
      setProperties:(values,removeAll)=>{assert.equal(removeAll,false);Object.entries(values).forEach(([k,v])=>state.set(k,v));},
    })},
    DriveApp:{
      getFolderById:id=>({getFiles:()=>iter([...Object.values(sources).filter(x=>x.folder===id).map(x=>x.file),
        {getName:()=> 'health-export-json-outro.json',getMimeType:()=> 'application/json',getId:()=> 'unrelated',
          getLastUpdated:()=>new Date(now),getBlob:()=>{throw new Error('Must not read unrelated file');}}])}),
      getFileById:id=>Object.values(sources).find(x=>x.id===id)?.file,
    },
    Utilities:{DigestAlgorithm:{SHA_256:0},computeDigest:(_algorithm,bytes)=>[...Buffer.from(
      bytes[0]===1&&!options.alteredHealth?sources.HEALTH.sha:bytes[0]===2?sources.HYPERTRO.sha:'09'.repeat(32),'hex')]},
    UrlFetchApp:{fetch:(url,config)=>{
      const kind=url.endsWith('/health')?'HEALTH':'HYPERTRO';
      const isProbe=config.headers['X-Athlos-Export-Id']==='athlos-real-pilot-probe';
      requests.push({kind,isProbe,config,url});
      assert.equal(config.headers['x-vercel-protection-bypass'],undefined);
      assert.equal(config.followRedirects,false);
      if (isProbe) {
        assert.equal(config.payload,'{}');
        assert.equal(config.headers['X-Athlos-Sha256'],'invalid-probe');
      } else {
        assert.equal(config.headers['X-Athlos-Sha256'],sources[kind].sha);
        assert.equal(config.headers['X-Athlos-Export-Id'],sources[kind].id+'_'+now);
      }
      const failure=kind==='HEALTH'&&options.invalidHealthToken?[401,'unauthorized']:
        isProbe?[422,'checksum_mismatch']:kind==='HEALTH'?options.rejectHealth:null;
      return {getResponseCode:()=>failure?.[0]??200,getContentText:()=>JSON.stringify(failure?
        {error:failure[1],details:'Never expose athlete data or bearer secret'}:
        {sha256:sources[kind].sha,receipt_id:'fed00000-0000-4000-8000-000000000001'})};
    }},
    console:{log:value=>logs.push(JSON.parse(value))},
  };
  runInNewContext(source,scope);
  const configured=runInNewContext('ATHLOS_PILOT_SOURCES',scope);
  for (const [kind,data] of Object.entries(configured)) {
    const file={getName:()=>data.prefix+'piloto.json',getMimeType:()=> 'text/plain',getId:()=>data.file,
      getLastUpdated:()=>new Date(now),getSize:()=>10,
      getParents:()=>iter([{getId:()=>data.folder}]),getBlob:()=>{
        if (kind==='HYPERTRO'&&options.unreadableHypertro) throw new Error('Private Drive error');
        return {getBytes:()=>[kind==='HEALTH'?1:2]};
      },
      moveTo:()=>assert.fail('Pilot files must stay in their folders'),
    };
    sources[kind]={id:data.file,folder:data.folder,file,sha:data.sha,prop:'athlos:'+kind+':'+data.file};
  }
  return {scope,state,options,logs,requests,sources};
}

test('real pilot probe checks both private files and diagnoses authentication without persisting or sending data',()=>{
  const {scope,state,options,logs,requests,sources}=pilotScenario();
  scope.configureAthlosRealPilot();
  assert.equal(state.get('ATHLOS_HEALTH_TOKEN'),'health-secret-fixture-'.repeat(2));
  assert.equal(state.has('ATHLOS_AUTOMATIC_SYNC_ENABLED'),false);
  options.invalidHealthToken=true;
  options.unreadableHypertro=true;
  const checked=scope.checkAthlosRealPilot();
  assert.equal(checked.HEALTH.ready,false);
  assert.equal(checked.HYPERTRO.ready,false);
  assert.equal(requests.length,2);
  assert(requests.every(q=>q.isProbe));
  assert(logs.some(x=>x.source==='HEALTH'&&x.stage==='authentication'&&x.http===401&&x.code==='unauthorized'));
  assert(logs.some(x=>x.source==='HYPERTRO'&&x.stage==='drive_read'&&x.code==='file_unreadable'));
  assert(logs.some(x=>x.source==='HYPERTRO'&&x.stage==='authentication'&&x.http===422&&x.code==='authenticated'));
  assert(!JSON.stringify(logs).includes('secret'));
  assert(!JSON.stringify(logs).includes(sources.HEALTH.id));
  assert.equal(state.has(sources.HEALTH.prop),false);
});

test('explicit pilot retry ignores old backoff only for the two approved files and records a safe HTTP rejection',()=>{
  const {scope,state,options,logs,requests,sources}=pilotScenario();
  scope.configureAthlosRealPilot();
  const tomorrow=String(Date.now()+86400000);
  state.set(sources.HEALTH.prop+':retry',tomorrow);
  state.set(sources.HYPERTRO.prop+':retry',tomorrow);
  state.set('athlos:HEALTH:unrelated:retry',tomorrow);
  scope.syncAthlosHealth();
  assert.equal(requests.length,0);
  options.rejectHealth=[403,'preview_fixture_required'];
  assert.throws(()=>scope.syncAthlosRealPilot(),/piloto pendente em HEALTH/);
  assert.equal(requests.filter(q=>!q.isProbe).length,2);
  assert(logs.some(x=>x.source==='HEALTH'&&x.stage==='receiver'&&x.http===403&&x.code==='preview_fixture_required'));
  assert.equal(state.has(sources.HEALTH.prop),false);
  assert.equal(state.has(sources.HYPERTRO.prop),true);
  assert.equal(state.has(sources.HYPERTRO.prop+':retry'),false);
  assert.equal(state.get('athlos:HEALTH:unrelated:retry'),tomorrow);
  assert(!JSON.stringify(logs).includes('Never expose'));
});

test('pilot keeps changed bytes out of production and continues the other source',()=>{
  const {scope,options,logs,requests}=pilotScenario();
  scope.configureAthlosRealPilot();
  options.alteredHealth=true;
  assert.throws(()=>scope.syncAthlosRealPilot(),/piloto pendente em HEALTH/);
  assert.deepEqual(requests.filter(r=>!r.isProbe).map(r=>r.kind),['HYPERTRO']);
  assert(logs.some(x=>x.source==='HEALTH'&&x.stage==='checksum'&&x.code==='pilot_hash_mismatch'));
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

function analysisContextMirrorScenario(overrides={}) {
  const payload=overrides.body ?? JSON.stringify({schema_version:'analysis-context-v1',report_day:'2026-12-17',gaps:['sleep_missing']});
  const sha=createHash('sha256').update(payload,'utf8').digest('hex');
  const state=new Map(Object.entries({
    ATHLOS_ANALYSIS_CONTEXT_ENABLED:'true',
    ATHLOS_ANALYSIS_CONTEXT_ENDPOINT:'https://athlos-lake.vercel.app/api/integrations/analysis-context?days=365',
    ATHLOS_ANALYSIS_CONTEXT_TOKEN:'analysis-secret-fixture-'.repeat(2),
    ATHLOS_ANALYSIS_CONTEXT_FOLDER_ID:'mirror-folder',
    ATHLOS_VERCEL_AUTOMATION_BYPASS:'preview-bypass',
    ...overrides.props,
  }));
  const filesById=new Map();
  const folderFiles=[];
  const logs=[], requests=[];
  let createdCount=0, setContentCount=0;
  const iter=items=>{let i=0;return {hasNext:()=>i<items.length,next:()=>items[i++]};};
  const makeFile=(id,name,initial)=>{
    const file={
      _content:initial,
      _trashed:false,
      getId:()=>id,
      getName:()=>name,
      isTrashed:()=>file._trashed,
      setContent:next=>{setContentCount++;file._content=next;},
    };
    filesById.set(id,file);
    return file;
  };
  if (overrides.existingFile) {
    const f=makeFile('existing-id','athlos-analysis-context.json','{}');
    folderFiles.push(f);
  }
  const scope={
    LockService:{getScriptLock:()=>({tryLock:()=>overrides.lockBusy?false:true,releaseLock:()=>{}})},
    PropertiesService:{getScriptProperties:()=>({
      getProperty:key=>state.get(key)??null,
      setProperty:(key,value)=>state.set(key,value),
    })},
    DriveApp:{
      Access:{PRIVATE:0,ANYONE:1},
      getFolderById:id=>{
        assert.equal(id,'mirror-folder');
        return {
          getSharingAccess:()=>overrides.nonPrivate?1:0,
          getEditors:()=>overrides.hasEditors?['other@example.com']:[],
          getViewers:()=>[],
          getFilesByName:name=>iter(folderFiles.filter(f=>f.getName()===name)),
          createFile:(name,content)=>{
            createdCount++;
            const f=makeFile('created-id-'+createdCount,name,content);
            folderFiles.push(f);
            return f;
          },
        };
      },
      getFileById:id=>{
        if (!filesById.has(id)) throw new Error('missing');
        return filesById.get(id);
      },
    },
    Utilities:{
      DigestAlgorithm:{SHA_256:0},
      newBlob:str=>({getBytes:()=>Buffer.from(str,'utf8')}),
      computeDigest:(_alg,bytes)=>[...createHash('sha256').update(Buffer.from(bytes)).digest()],
    },
    MimeType:{PLAIN_TEXT:'text/plain'},
    UrlFetchApp:{fetch:(url,opts)=>{
      requests.push({url,opts});
      return {
        getResponseCode:()=>overrides.httpStatus ?? 200,
        getContentText:()=>payload,
        getAllHeaders:()=>overrides.headers ?? {'X-Athlos-Sha256':sha},
      };
    }},
    console:{log:entry=>logs.push(JSON.parse(entry)),error:entry=>logs.push(JSON.parse(entry))},
  };
  runInNewContext(source,scope);
  return {scope,state,logs,requests,folderFiles,getCounts:()=>({createdCount,setContentCount}),sha};
}

test('analysis-context mirror skips when disabled and creates then updates a single Drive file when enabled',()=>{
  const disabled=analysisContextMirrorScenario({props:{ATHLOS_ANALYSIS_CONTEXT_ENABLED:'false'}});
  disabled.scope.syncAthlosAnalysisContext();
  assert.equal(disabled.requests.length,0);
  assert.deepEqual(disabled.logs,[{version:'2026-12-17.1',stage:'analysis_context',skipped:'disabled'}]);

  const active=analysisContextMirrorScenario();
  active.scope.syncAthlosAnalysisContext();
  assert.equal(active.requests.length,1);
  assert.equal(active.requests[0].opts.headers['x-vercel-protection-bypass'],undefined);
  assert.deepEqual(active.getCounts(),{createdCount:1,setContentCount:0});
  assert.equal(active.state.get('ATHLOS_ANALYSIS_CONTEXT_FILE_ID'),'created-id-1');
  assert.equal(active.state.get('ATHLOS_ANALYSIS_CONTEXT_LAST_SHA256'),active.sha);

  active.scope.syncAthlosAnalysisContext();
  assert.deepEqual(active.getCounts(),{createdCount:1,setContentCount:1});
  assert.equal(active.folderFiles.length,1);
});

test('analysis-context mirror validates SHA-256, HTTP status, payload, privacy, and preview bypass',()=>{
  assert.throws(()=>analysisContextMirrorScenario({headers:{'X-Athlos-Sha256':'0'.repeat(64)}}).scope.syncAthlosAnalysisContext(),/SHA-256/);
  assert.throws(()=>analysisContextMirrorScenario({headers:{}}).scope.syncAthlosAnalysisContext(),/SHA-256/);
  assert.throws(()=>analysisContextMirrorScenario({httpStatus:503}).scope.syncAthlosAnalysisContext(),/HTTP 503/);
  assert.throws(()=>analysisContextMirrorScenario({body:JSON.stringify({schema_version:'wrong'})}).scope.syncAthlosAnalysisContext(),/Payload/);
  assert.throws(()=>analysisContextMirrorScenario({nonPrivate:true}).scope.syncAthlosAnalysisContext(),/privada/);
  assert.throws(()=>analysisContextMirrorScenario({hasEditors:true}).scope.syncAthlosAnalysisContext(),/privada/);

  const preview=analysisContextMirrorScenario({
    props:{ATHLOS_ANALYSIS_CONTEXT_ENDPOINT:'https://athlos-preview.vercel.app/api/integrations/analysis-context?days=365'},
  });
  preview.scope.syncAthlosAnalysisContext();
  assert.equal(preview.requests[0].opts.headers['x-vercel-protection-bypass'],'preview-bypass');
});

test('syncAthlosSportsHistory isolates analysis-context mirror errors without failing sports ingestion',()=>{
  const logs=[];
  const scope={
    PropertiesService:{getScriptProperties:()=>({getProperty:key=>key==='ATHLOS_ANALYSIS_CONTEXT_ENABLED'?'true':null})},
    console:{error:entry=>logs.push(JSON.parse(entry))},
  };
  runInNewContext(source,scope);
  scope.syncAthlosAnalysisContext=()=>{throw new Error('mirror_failure');};
  scope.syncAthlosSportsHistory();
  assert.deepEqual(logs,[{version:'2026-12-17.1',stage:'analysis_context',code:'sync_error'}]);
});
