export function saveDeviceSubscription(manager:PushManager,publicKey:string,
  save:(input:{endpoint:string;p256dh:string;auth:string})=>Promise<boolean>):Promise<string>;
export function cancelDeviceSubscription(subscription:PushSubscription,
  remove:(endpoint:string)=>Promise<boolean>):Promise<boolean>;
