import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';

const scripts=['capture.gs','weekly-queue.gs'].map(name=>
  readFileSync(new URL('../integrations/sisrun/'+name,import.meta.url),'utf8')).join('\n');

test('both folder configurations use metadata-only Drive create and preserve existing folders',()=>{
  const properties=new Map();
  const created=[];
  let locks=0;
  const context=createContext({
    PropertiesService:{getScriptProperties:()=>({
      getProperty:key=>properties.get(key),
      setProperty:(key,val)=>properties.set(key,val),
    })},
    LockService:{getScriptLock:()=>({waitLock:()=>{locks++;},releaseLock:()=>{locks--;}})},
    Drive:{Files:{create(...args){
      assert.equal(args.length,1,'folder creation must omit media and optional parameters');
      const [metadata]=args;
      assert.equal(metadata.mimeType,'application/vnd.google-apps.folder');
      const id='syntheticFolder'+(created.length+1);
      created.push({id,metadata});
      return {id};
    }}},
  });
  runInContext(scripts,context);
  runInContext('configureSisrunFolders();configureAthlosWeeklyQueue()',context);
  assert.equal(created.length,11);
  for(const [prefix,children] of [['SISRUN',created.slice(1,6)],['WEEKLY',created.slice(7)]]){
    const root=properties.get(prefix+'_ROOT');
    for(const child of children) assert.equal(child.metadata.parents[0],root);
  }
  const original=new Map(properties);
  runInContext('configureSisrunFolders();configureAthlosWeeklyQueue()',context);
  assert.deepEqual(properties,original);
  assert.equal(created.length,11);
  assert.equal(locks,0);
});
