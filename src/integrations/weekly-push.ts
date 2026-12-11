import {after} from 'next/server';
import {deliverPush} from './push';
import type {integrationDatabase} from './server';

export function scheduleWeeklyPush(
  database:ReturnType<typeof integrationDatabase>,owner:string,receipt:string,source:'sisrun'|'weekly_planning',
) {
  if(process.env.ATHLOS_WEEKLY_PUSH_ENABLED!=='true') return;
  after(async()=>{
    try {
      const devices=await database.from('push_subscriptions').select('endpoint,p256dh,auth').eq('user_id',owner).limit(20);
      if(devices.error||!devices.data.length) return;
      const claim=await database.from('weekly_push_events').insert({user_id:owner,receipt_id:receipt,source});
      if(claim.error) return;
      await Promise.allSettled(devices.data.map(async device=>{
        if(await deliverPush(device)==='expired'){
          await database.from('push_subscriptions').delete().eq('user_id',owner).eq('endpoint',device.endpoint)
            .eq('p256dh',device.p256dh).eq('auth',device.auth);
        }
      }));
    } catch {
      // Notification delivery never changes a confirmed receipt.
    }
  });
}
