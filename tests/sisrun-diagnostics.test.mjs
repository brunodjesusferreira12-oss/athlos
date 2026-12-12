import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createContext,runInContext} from 'node:vm';

const code=readFileSync(new URL('../integrations/sisrun/diagnostics.gs',import.meta.url),'utf8');

test('diagnostics verify folder access and receptor checks without enabling delivery or logging secrets',()=>{
  const token='synthetic-secret-'.repeat(3);
  const props={SISRUN_ROOT:'syntheticFolder',SISRUN_START_AT:'2026-12-11T00:00:00Z',
    SISRUN_RECEIVER:'https://isolated.vercel.app/api/integrations/sisrun',SISRUN_TOKEN:token,
    WEEKLY_RECEIVER:'https://isolated.vercel.app/api/integrations/weekly-planning',WEEKLY_TOKEN:token};
  const logged=[];
  const posted=[];
  const context=createContext({
    PropertiesService:{getScriptProperties:()=>({getProperties:()=>props})},
    Drive:{Files:{get:()=>({mimeType:'application/vnd.google-apps.folder',trashed:false})}},
    SISRUN_FOLDER_MIME:'application/vnd.google-apps.folder',
    console:{log:value=>logged.push(value)},
    UrlFetchApp:{fetch:(url,options)=>{
      posted.push(url);
      assert.equal(options.headers['X-Athlos-Sha256'],'intentional-invalid-digest');
      assert.equal(options.followRedirects,false);
      return {getResponseCode:()=>422,getContentText:()=>JSON.stringify({error:'checksum_mismatch'})};
    }},
  });
  runInContext(code,context);
  const config=runInContext('checkSisrunConfiguration()',context);
  assert.equal(config.folders.SISRUN_ROOT,'accessible');
  assert.equal(config.folders.WEEKLY_ROOT,'missing');
  assert.equal(config.captureEnabled,false);
  const results=runInContext('probeSisrunReceivers()',context);
  assert.equal(results.SISRUN.checksumProtected,true);
  assert.equal(results.WEEKLY.checksumProtected,true);
  assert.equal(posted.length,2);
  assert.ok(!logged.join('').includes(token));
  assert.ok(!logged.join('').includes(props.SISRUN_ROOT));
});

test('staging helper rejects bytes outside the versioned synthetic fixture',()=>{
  const fixture=readFileSync(new URL('../integrations/fixtures/sisrun/semana-sintetica.pdf',import.meta.url));
  const capture=readFileSync(new URL('../integrations/sisrun/capture.gs',import.meta.url),'utf8');
  const props={SISRUN_SYNTHETIC_FILE_ID:'syntheticFile123',SISRUN_ORIGINALS:'syntheticOriginals',SISRUN_PENDING:'syntheticPending'};
  const files=[];
  let modified=false;
  const context=createContext({
    PropertiesService:{getScriptProperties:()=>({getProperties:()=>props})},
    LockService:{getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})},
    ScriptApp:{getOAuthToken:()=>'synthetic-oauth'},
    UrlFetchApp:{fetch:()=>({getBlob:()=>({getBytes:()=>modified?[0,1,2]:Array.from(fixture)})})},
    Drive:{Files:{list:()=>({files:[]}),create:(data)=>{files.push(data);return {id:'syntheticOriginalId'};}}},
    Utilities:{DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(_algorithm,bytes)=>Array.from(createHash('sha256').update(Buffer.from(bytes)).digest()),
      newBlob:()=>({})},
  });
  runInContext(capture+code,context);
  assert.equal(runInContext('stageSisrunSyntheticFixture()',context).staged,true);
  assert.equal(files.length,2);
  modified=true;
  assert.throws(()=>runInContext('stageSisrunSyntheticFixture()',context),/SYNTHETIC_FIXTURE_REQUIRED/);
  assert.equal(files.length,2);
});

test('Gmail probe checks DMARC and attachment metadata without downloading attachments or advancing capture',()=>{
  const capture=readFileSync(new URL('../integrations/sisrun/capture.gs',import.meta.url),'utf8');
  const observed=[];
  const now=Date.parse('2026-12-11T13:00:00Z');
  const context=createContext({
    PropertiesService:{getScriptProperties:()=>({getProperties:()=>({SISRUN_START_AT:'2026-12-11T00:00:00Z'})})},
    Gmail:{Users:{Messages:{list:()=>({messages:[{id:'one'},{id:'two'}]}),get:(_account,id)=>({internalDate:String(now),payload:{
      headers:[{name:'From',value:'SisRUN <naoresponda@sisrun.com.br>'},{name:'Subject',value:'Planilha de Treinos'},
        {name:'Authentication-Results',value:'mx.google.com; dmarc='+ (id==='one'?'pass':'fail')+' header.from=sisrun.com.br'}],
      parts:[{filename:'documento.pdf',mimeType:'application/pdf',body:{attachmentId:'syntheticAttachment'}}],
    }})}}},
    console:{log:value=>observed.push(JSON.parse(value))},
  });
  runInContext(capture+code,context);
  runInContext('probeSisrunGmailEnvelope()',context);
  assert.deepEqual(observed,[{checked:2,senderMatches:2,subjectMatches:2,alignedDmarc:1,eligiblePdfMessages:1}]);
});

test('drive-only preservation verifies the stored digest, deduplicates, and never calls a receiver',()=>{
  const capture=readFileSync(new URL('../integrations/sisrun/capture.gs',import.meta.url),'utf8');
  const bytes=Buffer.from('%PDF-1.7 synthetic');
  const digest=createHash('sha256').update(bytes).digest('hex');
  const props={SISRUN_START_AT:'2026-12-11T00:00:00Z',SISRUN_DRIVE_ONLY_PROBE_FOLDER_ID:'privateFolder1',
    WEEKLY_VISIBILITY_PROBE_FILE_ID:'probeFile1234'};
  const archived=[];
  const message={id:'syntheticMessage',internalDate:String(Date.parse('2026-12-11T01:00:00Z')),payload:{
    headers:[{name:'From',value:'SisRUN <naoresponda@sisrun.com.br>'},{name:'Subject',value:'Planilha de Treinos'},
      {name:'Authentication-Results',value:'mx.google.com; dmarc=pass header.from=sisrun.com.br'}],
    parts:[{filename:'documento.pdf',mimeType:'application/octet-stream',body:{attachmentId:'syntheticAttachment',size:bytes.length}}],
  }};
  const context=createContext({
    PropertiesService:{getScriptProperties:()=>({getProperties:()=>props,getProperty:key=>props[key]})},
    LockService:{getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})},
    Gmail:{Users:{Messages:{list:()=>({messages:[{id:message.id}]}),get:()=>message,Attachments:{get:()=>({data:bytes.toString('base64url')})}}}},
    Utilities:{DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(_algo,data)=>Array.from(createHash('sha256').update(Buffer.from(data)).digest()),
      base64DecodeWebSafe:value=>Array.from(Buffer.from(value,'base64url')),newBlob:value=>({bytes:value})},
    Drive:{Files:{
      get:id=>id===props.WEEKLY_VISIBILITY_PROBE_FILE_ID?{
        name:'athlos-drive-visibility-probe.json',mimeType:'application/json',
        sha256Checksum:'ab3a729b16ffe69c1c1ca9bda30ac21290f58b861b88a35be4346f5b2b4f5794',
      }:{name:'ATHLOS — Ensaio de escrita e visibilidade SisRUN',mimeType:'application/vnd.google-apps.folder',shared:false},
      list:()=>({files:archived}),
      create:(metadata,blob)=>{assert.deepEqual(Array.from(metadata.parents),[props.SISRUN_DRIVE_ONLY_PROBE_FOLDER_ID]);
        assert.deepEqual(Buffer.from(blob.bytes),bytes);
        const file={id:'archivedPdf',sha256Checksum:digest};archived.push(file);return file;},
    }},
    UrlFetchApp:{fetch:()=>{assert.fail('Drive-only probe must never fetch a receiver');}},
    console:{log:()=>{}},
  });
  runInContext(capture+code,context);
  assert.equal(runInContext('probeAthlosDriveFileVisibility()',context).approvedFixture,true);
  const first=runInContext('probeSisrunPreservePdf()',context);
  assert.equal(first.preserved,true);
  assert.equal(first.deliveryAttempted,false);
  const repeated=runInContext('probeSisrunPreservePdf()',context);
  assert.equal(repeated.reused,true);
  assert.equal(archived.length,1);
  props.SISRUN_DELIVERY_ENABLED='true';
  assert.throws(()=>runInContext('probeSisrunPreservePdf()',context),/DRIVE_PROBE_REQUIRES_DISABLED_AUTOMATION/);
});
