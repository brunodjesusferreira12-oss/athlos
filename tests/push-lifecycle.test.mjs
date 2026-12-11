import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {cancelDeviceSubscription,saveDeviceSubscription} from '../src/domain/push-lifecycle.mjs';

function device() {
  let active;
  let next=0;
  return {
    getSubscription:async()=>active,
    subscribe:async()=>{
      active={
        endpoint:'https://web.push.apple.com/test-'+(++next),
        toJSON:()=>({keys:{p256dh:'fixture',auth:'fixture'}}),
        unsubscribe:async()=>{active=undefined;return true;},
      };
      return active;
    },
  };
}

test('subscription can be cancelled and created again, preserving the new endpoint only',async()=>{
  const manager=device(), stored=new Set();
  const save=async({endpoint})=>{stored.add(endpoint);return true;};
  const first=await saveDeviceSubscription(manager,'key',save);
  assert.equal(await cancelDeviceSubscription(await manager.getSubscription(),async endpoint=>stored.delete(endpoint)),true);
  assert.equal((await manager.getSubscription()),undefined);
  assert.equal(stored.size,0);
  const second=await saveDeviceSubscription(manager,'key',save);
  assert.notEqual(first,second);
  assert.deepEqual([...stored],[second]);
});

test('a server cancellation failure leaves the browser endpoint available for retry',async()=>{
  const manager=device(), subscription=await manager.subscribe();
  await assert.rejects(cancelDeviceSubscription(subscription,async()=>false),/server/);
  assert.equal(await manager.getSubscription(),subscription);
});

test('a failed save cleans up a newly created local subscription',async()=>{
  const manager=device();
  await assert.rejects(saveDeviceSubscription(manager,'key',async()=>{throw new Error('offline');}),/offline/);
  assert.equal(await manager.getSubscription(),undefined);
});

test('push preserves generic notification content even if an event contains private data',async()=>{
  const handlers={};
  const calls=[];
  const self={addEventListener:(event,handler)=>{handlers[event]=handler;},registration:{showNotification:(...args)=>calls.push(args)}};
  runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{self});
  handlers.push({data:{text:()=> 'private'},waitUntil:()=>{}});
  assert.equal(calls[0][0],'ATHLOS');
  assert.equal(calls[0][1].icon,'/athlos-home.png');
  assert.doesNotMatch(calls[0][1].body,/private/);
});
