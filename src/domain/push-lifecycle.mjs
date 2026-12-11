export async function saveDeviceSubscription(manager, publicKey, save) {
  const existing = await manager.getSubscription();
  const subscription = existing ?? await manager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey});
  try {
    const {p256dh,auth} = subscription.toJSON().keys ?? {};
    if (!p256dh || !auth || !await save({endpoint:subscription.endpoint,p256dh,auth})) throw new Error('Subscription not saved');
    return subscription.endpoint;
  } catch (error) {
    if (!existing) await subscription.unsubscribe().catch(()=>false);
    throw error;
  }
}

export async function cancelDeviceSubscription(subscription, remove) {
  if (!await remove(subscription.endpoint)) throw new Error('Subscription not removed on server');
  return subscription.unsubscribe().catch(()=>false);
}
