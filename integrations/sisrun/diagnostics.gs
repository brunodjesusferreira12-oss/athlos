function checkSisrunConfiguration() {
  const props=PropertiesService.getScriptProperties().getProperties();
  const names=['SISRUN_ROOT','SISRUN_ORIGINALS','SISRUN_PENDING','SISRUN_PROCESSED','SISRUN_REVIEW','SISRUN_FAILURES',
    'WEEKLY_ROOT','WEEKLY_CONTEXT','WEEKLY_PENDING','WEEKLY_RECEIVED','WEEKLY_FAILURES'];
  const folders={};
  for(const name of names){
    const id=props[name];
    if(!id){folders[name]='missing';continue;}
    try {
      const folder=Drive.Files.get(id,{fields:'mimeType,trashed'});
      folders[name]=folder.mimeType===SISRUN_FOLDER_MIME&&!folder.trashed?'accessible':'invalid';
    } catch { folders[name]='inaccessible'; }
  }
  const capture=props.SISRUN_CAPTURE_ENABLED==='true';
  const delivery=props.SISRUN_DELIVERY_ENABLED==='true';
  const weekly=props.WEEKLY_DELIVERY_ENABLED==='true';
  const result={folders,captureEnabled:capture,deliveryEnabled:delivery,weeklyEnabled:weekly,
    cutoffConfigured:Number.isFinite(Date.parse(props.SISRUN_START_AT))};
  console.log(JSON.stringify(result));
  return result;
}

function probeSisrunReceivers() {
  const props=PropertiesService.getScriptProperties().getProperties();
  const targets=[
    {key:'SISRUN',path:'sisrun',mime:'application/pdf',body:'%PDF-1.7 probe',headers:{
      'X-Athlos-Drive-File':'syntheticProbeFile','X-Athlos-Gmail-Message':'syntheticProbeMessage','X-Athlos-Received-At':new Date().toISOString(),
    }},
    {key:'WEEKLY',path:'weekly-planning',mime:'application/json',body:'{}',headers:{}},
  ];
  const result={};
  for(const {key,path,mime,body,headers} of targets){
    const url=props[key+'_RECEIVER']||'',token=props[key+'_TOKEN']||'';
    const allowed=new RegExp('^https://[a-z0-9-]+\\.vercel\\.app/api/integrations/'+path+'$');
    if(!allowed.test(url)||token.length<32){result[key]='configuration_required';continue;}
    const requestHeaders={...headers,Authorization:'Bearer '+token,'X-Athlos-Sha256':'intentional-invalid-digest'};
    if(props[key+'_VERCEL_BYPASS']) requestHeaders['x-vercel-protection-bypass']=props[key+'_VERCEL_BYPASS'];
    try {
      const response=UrlFetchApp.fetch(url,{method:'post',contentType:mime,payload:body,headers:requestHeaders,
        followRedirects:false,muteHttpExceptions:true});
      const status=response.getResponseCode();
      let code;
      try { code=JSON.parse(response.getContentText())?.error; } catch {}
      result[key]={status,checksumProtected:status===422&&code==='checksum_mismatch'};
    } catch { result[key]='transport_unavailable'; }
  }
  console.log(JSON.stringify(result));
  return result;
}

function stageSisrunSyntheticFixture() {
  const props=PropertiesService.getScriptProperties().getProperties();
  const id=props.SISRUN_SYNTHETIC_FILE_ID||'';
  if(!/^[\w-]{10,120}$/.test(id)||!props.SISRUN_ORIGINALS||!props.SISRUN_PENDING) throw Error('SYNTHETIC_CONFIGURATION_REQUIRED');
  const lock=LockService.getScriptLock();
  lock.waitLock(1000);
  try {
    const response=UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id)+'?alt=media',
      {headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},followRedirects:false});
    const bytes=response.getBlob().getBytes();
    const expected='c9e9efd10238384a62e0e543146c0879b34982d79d7b309b2311e08de02777ea';
    if(bytes.length>2*1024*1024||sisrunHash(bytes)!==expected) throw Error('SYNTHETIC_FIXTURE_REQUIRED');
    sisrunArchive(bytes,{messageId:'syntheticSisrunFixture',attachmentId:'syntheticPdf',receivedAt:new Date().toISOString()},props);
    return {staged:true};
  } finally {lock.releaseLock();}
}

function probeSisrunGmailEnvelope() {
  const props=PropertiesService.getScriptProperties().getProperties();
  const cutoff=Date.parse(props.SISRUN_START_AT);
  if(!Number.isFinite(cutoff)) throw Error('SISRUN_CUTOFF_REQUIRED');
  const query=SISRUN_QUERY+' after:'+Math.floor(cutoff/1000);
  const messages=Gmail.Users.Messages.list('me',{q:query,maxResults:5}).messages||[];
  const result={checked:0,senderMatches:0,subjectMatches:0,alignedDmarc:0,eligiblePdfMessages:0};
  for(const item of messages){
    const message=Gmail.Users.Messages.get('me',item.id,{format:'full'});
    if(Number(message.internalDate)<cutoff) continue;
    result.checked++;
    const evidence=sisrunMailEvidence(message);
    for(const key of Object.keys(evidence)) if(evidence[key]) result[key]++;
    if(evidence.senderMatches&&evidence.subjectMatches&&evidence.alignedDmarc&&sisrunPdfParts(message.payload).length){
      result.eligiblePdfMessages++;
    }
  }
  console.log(JSON.stringify(result));
  return result;
}

function probeAthlosDriveFileVisibility() {
  const id=PropertiesService.getScriptProperties().getProperty('WEEKLY_VISIBILITY_PROBE_FILE_ID')||'';
  if(!/^[\w-]{10,120}$/.test(id)) throw Error('DRIVE_PROBE_FILE_REQUIRED');
  const expected='ab3a729b16ffe69c1c1ca9bda30ac21290f58b861b88a35be4346f5b2b4f5794';
  let result;
  try {
    const file=Drive.Files.get(id,{fields:'name,mimeType,sha256Checksum,trashed'});
    const matches=file.name==='athlos-drive-visibility-probe.json'&&file.mimeType==='application/json'&&
      !file.trashed&&file.sha256Checksum===expected;
    result={accessible:true,approvedFixture:matches};
  } catch {
    result={accessible:false,approvedFixture:false};
  }
  console.log(JSON.stringify(result));
  return result;
}

function probeSisrunPreservePdf() {
  const props=PropertiesService.getScriptProperties().getProperties();
  const cutoff=Date.parse(props.SISRUN_START_AT);
  const folder=props.SISRUN_DRIVE_ONLY_PROBE_FOLDER_ID||'';
  if(['SISRUN_CAPTURE_ENABLED','SISRUN_DELIVERY_ENABLED','WEEKLY_DELIVERY_ENABLED'].some(key=>props[key]==='true')){
    throw Error('DRIVE_PROBE_REQUIRES_DISABLED_AUTOMATION');
  }
  if(!Number.isFinite(cutoff)||!/^[\w-]{10,120}$/.test(folder)||
     Object.keys(props).some(key=>/^(SISRUN|WEEKLY)_/.test(key)&&key!=='SISRUN_DRIVE_ONLY_PROBE_FOLDER_ID'&&props[key]===folder)){
    throw Error('DRIVE_PROBE_REQUIRES_DEDICATED_FOLDER');
  }
  const target=Drive.Files.get(folder,{fields:'name,mimeType,trashed,shared'});
  if(target.name!=='ATHLOS — Ensaio de escrita e visibilidade SisRUN'||target.mimeType!==SISRUN_FOLDER_MIME||
     target.trashed||target.shared!==false) throw Error('DRIVE_PROBE_REQUIRES_PRIVATE_FOLDER');
  const lock=LockService.getScriptLock();
  lock.waitLock(1000);
  try {
    const query=SISRUN_QUERY+' after:'+(Math.floor(cutoff/1000)-1);
    const messages=Gmail.Users.Messages.list('me',{q:query,maxResults:5}).messages||[];
    for(const item of messages){
      const message=Gmail.Users.Messages.get('me',item.id,{format:'full'});
      const evidence=sisrunMailEvidence(message);
      if(Number(message.internalDate)<cutoff||!evidence.senderMatches||!evidence.subjectMatches||!evidence.alignedDmarc) continue;
      for(const part of sisrunPdfParts(message.payload)){
        const bytes=sisrunAttachmentBytes(message,part);
        if(!bytes) continue;
        const digest=sisrunHash(bytes);
        const fileName='sisrun-preservation-probe-'+digest+'.pdf';
        const existing=(Drive.Files.list({q:"trashed=false and '"+folder+"' in parents and name='"+fileName+"'",
          fields:'files(id,sha256Checksum)',pageSize:2}).files||[])[0];
        const archived=existing||Drive.Files.create({name:fileName,parents:[folder],mimeType:'application/pdf'},
          Utilities.newBlob(bytes,'application/pdf','documento.pdf'),{fields:'id,sha256Checksum'});
        const result={preserved:archived.sha256Checksum===digest,reused:Boolean(existing),deliveryAttempted:false};
        console.log(JSON.stringify(result));
        return result;
      }
    }
    const result={preserved:false,reused:false,deliveryAttempted:false};
    console.log(JSON.stringify(result));
    return result;
  } finally {lock.releaseLock();}
}

function configureSisrunDriveOnlyProbeFolder() {
  const props=PropertiesService.getScriptProperties();
  const lock=LockService.getScriptLock();
  lock.waitLock(1000);
  try {
    if(props.getProperty('SISRUN_DRIVE_ONLY_PROBE_FOLDER_ID')) return {configured:true};
    const folder=Drive.Files.create({name:'ATHLOS — Ensaio de escrita e visibilidade SisRUN',mimeType:SISRUN_FOLDER_MIME});
    props.setProperty('SISRUN_DRIVE_ONLY_PROBE_FOLDER_ID',folder.id);
    return {configured:true};
  } finally {
    lock.releaseLock();
  }
}
