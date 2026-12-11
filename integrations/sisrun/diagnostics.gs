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
