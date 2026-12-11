const WEEKLY_QUEUE_FOLDERS={CONTEXT:'Contexto revisado',PENDING:'Pendentes',RECEIVED:'Recebidos',FAILURES:'Falhas'};

function configureAthlosWeeklyQueue() {
  const props=PropertiesService.getScriptProperties();
  const lock=LockService.getScriptLock();
  lock.waitLock(1000);
  try {
    const root=props.getProperty('WEEKLY_ROOT')||Drive.Files.create({
      name:'ATHLOS — Planejamento semanal',mimeType:SISRUN_FOLDER_MIME,
    },{fields:'id'}).id;
    props.setProperty('WEEKLY_ROOT',root);
    for(const [key,name] of Object.entries(WEEKLY_QUEUE_FOLDERS)){
      const property='WEEKLY_'+key;
      if(props.getProperty(property)) continue;
      const created=Drive.Files.create({name,mimeType:SISRUN_FOLDER_MIME,parents:[root]},{fields:'id'});
      props.setProperty(property,created.id);
    }
  } finally { lock.releaseLock(); }
}

function weeklyQueueResult(file,patch,move) {
  const appProperties={...file.appProperties,...patch};
  Drive.Files.update({appProperties},file.id,null,move||{fields:'id'});
}

function weeklyQueueFailure(file,props,code,retry) {
  const delay=15*60*1000;
  const attempts=Math.min(8,Number(file.appProperties?.athlosAttempts||0)+1);
  weeklyQueueResult(file,{
    athlosStatus:code,athlosAttempts:String(attempts),
    athlosRetryAt:retry?String(Date.now()+delay*2**(attempts-1)):null,
  },retry?null:{addParents:props.WEEKLY_FAILURES,removeParents:props.WEEKLY_PENDING,fields:'id,parents'});
}

function deliverAthlosWeeklyQueue() {
  const props=PropertiesService.getScriptProperties().getProperties();
  if(props.WEEKLY_DELIVERY_ENABLED!=='true') return;
  if(!/^https:\/\/[a-z0-9.-]+\.vercel\.app\/api\/integrations\/weekly-planning$/.test(props.WEEKLY_RECEIVER||'')||
     (props.WEEKLY_TOKEN||'').length<32||
     !['WEEKLY_PENDING','WEEKLY_RECEIVED','WEEKLY_FAILURES'].every(key=>/^[\w-]{10,120}$/.test(props[key]||''))) {
    throw Error('WEEKLY_CONFIGURATION_REQUIRED');
  }
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000)) return;
  try {
    const files=Drive.Files.list({q:"trashed=false and '"+props.WEEKLY_PENDING+"' in parents and mimeType='application/json'",
      fields:'files(id,name,size,appProperties)',pageSize:30,orderBy:'modifiedTime'}).files||[];
    for(const file of files){
      if(!/^athlos-weekly-[a-z0-9_-]+\.json$/i.test(file.name)) continue;
      if(Number(file.appProperties?.athlosRetryAt||0)>Date.now()) continue;
      if(!/^[\w-]{10,120}$/.test(file.id)||Number(file.size)<1||Number(file.size)>256*1024){
        weeklyQueueFailure(file,props,'invalid_file',false);
        continue;
      }
      let response,checksum;
      try {
        const download=UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(file.id)+'?alt=media',
          {headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},followRedirects:false});
        const bytes=download.getBlob().getBytes();
        if(!bytes.length||bytes.length>256*1024){weeklyQueueFailure(file,props,'invalid_file',false);continue;}
        checksum=sisrunHash(bytes);
        const headers={Authorization:'Bearer '+props.WEEKLY_TOKEN,'X-Athlos-Sha256':checksum};
        if(props.WEEKLY_VERCEL_BYPASS) headers['x-vercel-protection-bypass']=props.WEEKLY_VERCEL_BYPASS;
        response=UrlFetchApp.fetch(props.WEEKLY_RECEIVER,{method:'post',contentType:'application/json',payload:bytes,
          headers,followRedirects:false,muteHttpExceptions:true});
      } catch {
        weeklyQueueFailure(file,props,'transport_unavailable',true);
        continue;
      }
      const status=response.getResponseCode();
      let receipt=null;
      try {receipt=JSON.parse(response.getContentText());} catch {}
      if(status===200&&receipt?.sha256===checksum&&/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(receipt.receipt_id||'')){
        weeklyQueueResult(file,{athlosStatus:'received',athlosSha256:checksum,athlosReceipt:receipt.receipt_id,athlosRetryAt:null},
          {addParents:props.WEEKLY_RECEIVED,removeParents:props.WEEKLY_PENDING,fields:'id,parents'});
      } else {
        weeklyQueueFailure(file,props,status===200?'unconfirmed_receipt':'http_'+status,![409,413,415,422].includes(status));
      }
    }
  } finally {lock.releaseLock();}
}
