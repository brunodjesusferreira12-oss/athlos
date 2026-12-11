import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';

const code=readFileSync(new URL('../integrations/sisrun/weekly-queue.gs',import.meta.url),'utf8');

test('weekly queue requires persisted receipt, backs off and isolates conflicting revisions',()=>{
  const props={WEEKLY_DELIVERY_ENABLED:'true',WEEKLY_RECEIVER:'https://athlos-test.vercel.app/api/integrations/weekly-planning',
    WEEKLY_TOKEN:'synthetic-'.repeat(4),WEEKLY_PENDING:'pendingFolder123',WEEKLY_RECEIVED:'receivedFolder123',WEEKLY_FAILURES:'failuresFolder123'};
  const file={id:'sampleFile123',name:'athlos-weekly-test.json',size:'2',appProperties:{}};
  const digest='a'.repeat(64);
  let status=200,checksum='wrong',moves=[],sendCount=0;
  const context=createContext({
    PropertiesService:{getScriptProperties:()=>({getProperties:()=>props})},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
    ScriptApp:{getOAuthToken:()=>'synthetic-oauth'},sisrunHash:()=>digest,
    Drive:{Files:{list:()=>({files:[file]}),update:(patch,id,media,move)=>{file.appProperties=patch.appProperties;if(move.addParents)moves.push(move.addParents);}}},
    UrlFetchApp:{fetch:url=>{
      if(url.startsWith('https://www.googleapis.com')) return {getBlob:()=>({getBytes:()=>[123,125]})};
      sendCount++;
      return {getResponseCode:()=>status,getContentText:()=>JSON.stringify({sha256:checksum,receipt_id:'95abfe3d-1d1b-485d-91c8-10d36270fb81'})};
    }},
  });
  runInContext(code,context);
  runInContext('deliverAthlosWeeklyQueue()',context);
  assert.equal(moves.length,0);
  assert.equal(file.appProperties.athlosStatus,'unconfirmed_receipt');
  runInContext('deliverAthlosWeeklyQueue()',context);
  assert.equal(sendCount,1);
  file.appProperties.athlosRetryAt=null;
  status=409;
  runInContext('deliverAthlosWeeklyQueue()',context);
  assert.deepEqual(moves,[props.WEEKLY_FAILURES]);
  file.appProperties={};
  status=200;checksum=digest;
  runInContext('deliverAthlosWeeklyQueue()',context);
  assert.deepEqual(moves,[props.WEEKLY_FAILURES,props.WEEKLY_RECEIVED]);
  assert.equal(file.appProperties.athlosSha256,digest);
});
