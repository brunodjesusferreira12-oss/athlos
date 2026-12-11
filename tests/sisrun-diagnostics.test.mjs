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
