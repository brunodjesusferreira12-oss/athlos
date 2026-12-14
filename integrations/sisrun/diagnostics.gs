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

// Bytes da fixture versionada integrations/fixtures/sisrun/semana-sintetica-v2.pdf.
const SISRUN_SYNTHETIC_SHA256='9ad027f445dd488b6637284d48e85a7dfbccb1a8f3f95a284a3e5558e7214f08';
const SISRUN_SYNTHETIC_PDF=[
  'JVBERi0xLjMKJZOMi54gUmVwb3J0TGFiIEdlbmVyYXRlZCBQREYgZG9jdW1lbnQgKG9wZW5zb3VyY2UpCjEgMCBvYmoKPDwK',
  'L0YxIDIgMCBSCj4+CmVuZG9iagoyIDAgb2JqCjw8Ci9CYXNlRm9udCAvSGVsdmV0aWNhIC9FbmNvZGluZyAvV2luQW5zaUVu',
  'Y29kaW5nIC9OYW1lIC9GMSAvU3VidHlwZSAvVHlwZTEgL1R5cGUgL0ZvbnQKPj4KZW5kb2JqCjMgMCBvYmoKPDwKL0NvbnRl',
  'bnRzIDcgMCBSIC9NZWRpYUJveCBbIDAgMCA1OTUuMjc1NiA4NDEuODg5OCBdIC9QYXJlbnQgNiAwIFIgL1Jlc291cmNlcyA8',
  'PAovRm9udCAxIDAgUiAvUHJvY1NldCBbIC9QREYgL1RleHQgL0ltYWdlQiAvSW1hZ2VDIC9JbWFnZUkgXQo+PiAvUm90YXRl',
  'IDAgL1RyYW5zIDw8Cgo+PiAKICAvVHlwZSAvUGFnZQo+PgplbmRvYmoKNCAwIG9iago8PAovUGFnZU1vZGUgL1VzZU5vbmUg',
  'L1BhZ2VzIDYgMCBSIC9UeXBlIC9DYXRhbG9nCj4+CmVuZG9iago1IDAgb2JqCjw8Ci9BdXRob3IgKGFub255bW91cykgL0Ny',
  'ZWF0aW9uRGF0ZSAoRDoyMDAwMDEwMTAwMDAwMCswMCcwMCcpIC9DcmVhdG9yIChhbm9ueW1vdXMpIC9LZXl3b3JkcyAoKSAv',
  'TW9kRGF0ZSAoRDoyMDAwMDEwMTAwMDAwMCswMCcwMCcpIC9Qcm9kdWNlciAoUmVwb3J0TGFiIFBERiBMaWJyYXJ5IC0gXChv',
  'cGVuc291cmNlXCkpIAogIC9TdWJqZWN0ICh1bnNwZWNpZmllZCkgL1RpdGxlIChGaXh0dXJlIHNpbnRcMzUxdGljYSBkZSBo',
  'b21vbG9nYVwzNDdcMzQzbyBBVEhMT1MpIC9UcmFwcGVkIC9GYWxzZQo+PgplbmRvYmoKNiAwIG9iago8PAovQ291bnQgMSAv',
  'S2lkcyBbIDMgMCBSIF0gL1R5cGUgL1BhZ2VzCj4+CmVuZG9iago3IDAgb2JqCjw8Ci9GaWx0ZXIgWyAvQVNDSUk4NURlY29k',
  'ZSAvRmxhdGVEZWNvZGUgXSAvTGVuZ3RoIDY0MQo+PgpzdHJlYW0KR2F0PShfL0BhViZBQGZnanA3cFBnNV9gIkhSZmUqJ1dR',
  'I1tUTyVpQzkrP2BrZlpAbVlZQGVKZGVPPFhwJnJJO15haDBSKDJmSG9rZERiOkhtSykwJVlsKVJuJFlWSDZqWyk8KiNzTDBe',
  'b1VSJ2onbmBNdWQuSGhtaFQjNj9jYGEmPCQtZXFRQEIsZDZtUSxIdUhVTU5WMXIzO1dAaWVSaSk6TUVIcDhCJ0E0aD8idGtC',
  'JDpnZCRYbzlFK2BZUCNrdW1aQiE8MltecDorQSJmPWRbNVZBQy4vLVFcNSs6Ll09UC9pbyhgWk8wcl9MIUFWRCVXWjNAPj5s',
  'M0IvVW1POVE0TSVuNSlbN1pwY1pnWVdcW1w6Z1MwPjg2Kk8xNSM5InUnI2JdTC1uO2U5Jixla2hQVHVWMydGSzBQYG8ybTNs',
  'RGN0aytvLVRMT1MtQEtXWm5rKCI/aE0nVz07ZyteMyQzN0hgaGpaN2JjZTBfLCZBNyRjWCVVQWRDU1BsL0EsUTFQZlNDW0Zu',
  'SEkhc21QSS1QS1IsISknSkBtTFozLixqaCprQWw1a3JMR1g+NFJVXm5ccic7LWwyMW9Sa04zNT4xU0VEPiRvJWY6XnB0dDJW',
  'LCs3b0NwR2h0IkQ2JFZdIThRU3A0biohWU49WEwxTTsvW2w6dFplcEhcPzVpXTtcKVNIaWZuYGFqbE5jRG9cZnNtUjtkW1x1',
  'OmZHSCRQKD9KaTEsYSMjdXV0byc0Ll1GXzU6Vzg9QkNCTlldRl1DP2xuS1smIV1uMyNyLWNiUV0lUlpxXmtwbSplVE5Hb1s3',
  'LjooNkJZbG5IWF4uUEwrZjw6XUskS284MVtdaklLfj5lbmRzdHJlYW0KZW5kb2JqCnhyZWYKMCA4CjAwMDAwMDAwMDAgNjU1',
  'MzUgZiAKMDAwMDAwMDA2MSAwMDAwMCBuIAowMDAwMDAwMDkyIDAwMDAwIG4gCjAwMDAwMDAxOTkgMDAwMDAgbiAKMDAwMDAw',
  'MDQwMiAwMDAwMCBuIAowMDAwMDAwNDcwIDAwMDAwIG4gCjAwMDAwMDA3NzEgMDAwMDAgbiAKMDAwMDAwMDgzMCAwMDAwMCBu',
  'IAp0cmFpbGVyCjw8Ci9JRCAKWzwxMDBmNWFhMzg1ZmNjMzhiMTM3YTc5YmJmNDg0ZTc1OT48MTAwZjVhYTM4NWZjYzM4YjEz',
  'N2E3OWJiZjQ4NGU3NTk+XQolIFJlcG9ydExhYiBnZW5lcmF0ZWQgUERGIGRvY3VtZW50IC0tIGRpZ2VzdCAob3BlbnNvdXJj',
  'ZSkKCi9JbmZvIDUgMCBSCi9Sb290IDQgMCBSCi9TaXplIDgKPj4KJSBBVEhMT1Mgc3ludGhldGljIGZpeHR1cmUgcmV2aXNp',
  'b24gMgpzdGFydHhyZWYKMTU2MQolJUVPRgo='
].join('');

function proveSisrunSyntheticPreview() {
  const props=PropertiesService.getScriptProperties().getProperties();
  const receiver=props.SISRUN_SYNTHETIC_RECEIVER||'';
  const token=props.SISRUN_SYNTHETIC_TOKEN||'';
  const folders=[props.SISRUN_ORIGINALS,props.SISRUN_PENDING,props.SISRUN_PROCESSED];
  if(['SISRUN_CAPTURE_ENABLED','SISRUN_DELIVERY_ENABLED','WEEKLY_DELIVERY_ENABLED','ATHLOS_PERMANENT_ENABLED']
    .some(key=>props[key]==='true')) throw Error('SISRUN_PROOF_REQUIRES_DISABLED_AUTOMATION');
  if(!/^https:\/\/athlos-[a-z0-9]+-brunodjesusferreira12-oss-projects\.vercel\.app\/api\/integrations\/sisrun$/.test(receiver)||
    token.length<32||folders.some(id=>!/^[-\w]{10,120}$/.test(id||''))||new Set(folders).size!==folders.length) {
    throw Error('SISRUN_SYNTHETIC_CONFIGURATION_REQUIRED');
  }
  const lock=LockService.getScriptLock();
  lock.waitLock(1000);
  try {
    const fixture=Utilities.base64Decode(SISRUN_SYNTHETIC_PDF);
    const digest=SISRUN_SYNTHETIC_SHA256;
    if(sisrunHash(fixture)!==digest) throw Error('SYNTHETIC_FIXTURE_REQUIRED');
    sisrunArchive(fixture,{messageId:'syntheticSisrunFixture',attachmentId:'syntheticPdf',receivedAt:new Date().toISOString()},props);
    const queue=sisrunFind(digest,'queue');
    const record=queue?.description?JSON.parse(queue.description):null;
    const parent=queue?.parents?.length===1?queue.parents[0]:null;
    if((parent!==props.SISRUN_PENDING&&parent!==props.SISRUN_PROCESSED)||
      record?.sha256!==digest||record.messageId!=='syntheticSisrunFixture'||!/^[-\w]{10,120}$/.test(record.driveId||'')) {
      throw Error('SISRUN_INVALID_SYNTHETIC_QUEUE');
    }
    const original=Drive.Files.get(record.driveId,{fields:'parents,trashed,appProperties'});
    if(original.trashed||!original.parents?.includes(props.SISRUN_ORIGINALS)||
       original.appProperties?.athlosHash!==digest||original.appProperties?.athlosKind!=='original') {
      throw Error('SISRUN_INVALID_SYNTHETIC_ORIGINAL');
    }
    const pdf=UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(record.driveId)+'?alt=media',
      {headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},followRedirects:false}).getBlob().getBytes();
    if(sisrunHash(pdf)!==digest) throw Error('SISRUN_ARCHIVE_CHECKSUM_MISMATCH');
    const headers={Authorization:'Bearer '+token,'X-Athlos-Sha256':digest,'X-Athlos-Drive-File':record.driveId,
      'X-Athlos-Gmail-Message':record.messageId,'X-Athlos-Received-At':record.receivedAt};
    if(props.SISRUN_SYNTHETIC_VERCEL_BYPASS) headers['x-vercel-protection-bypass']=props.SISRUN_SYNTHETIC_VERCEL_BYPASS;
    const send=()=>{
      let response;
      try {response=UrlFetchApp.fetch(receiver,{method:'post',contentType:'application/pdf',payload:pdf,headers,
        followRedirects:false,muteHttpExceptions:true});} catch {throw Error('SISRUN_SYNTHETIC_TRANSPORT_UNAVAILABLE');}
      const status=response.getResponseCode();
      if(status!==200) throw Error('SISRUN_SYNTHETIC_HTTP_'+status);
      let receipt;
      try {receipt=JSON.parse(response.getContentText());} catch {throw Error('SISRUN_SYNTHETIC_INVALID_RECEIPT');}
      if(receipt?.sha256!==digest||!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(receipt.receipt_id||''))
        throw Error('SISRUN_SYNTHETIC_INVALID_RECEIPT');
      if(receipt.status==='review') throw Error('SISRUN_SYNTHETIC_REVIEW_REQUIRED');
      if(receipt.status!=='imported') throw Error('SISRUN_SYNTHETIC_INVALID_RECEIPT');
      return receipt;
    };
    const first=send();
    if(parent===props.SISRUN_PROCESSED&&(record.receipt?.receipt_id!==first.receipt_id||first.idempotent!==true))
      throw Error('SISRUN_SYNTHETIC_ARCHIVED_RECEIPT_MISMATCH');
    const replay=send();
    if(replay.receipt_id!==first.receipt_id||replay.idempotent!==true) throw Error('SISRUN_SYNTHETIC_REPLAY_MISMATCH');
    if(parent===props.SISRUN_PENDING) {
      Drive.Files.update({description:JSON.stringify({...record,receipt:first})},queue.id,null,
        {addParents:props.SISRUN_PROCESSED,removeParents:props.SISRUN_PENDING,fields:'id,parents'});
    }
    const saved=Drive.Files.get(queue.id,{fields:'parents,description'});
    if(saved.parents?.length!==1||saved.parents[0]!==props.SISRUN_PROCESSED||
      JSON.parse(saved.description).receipt?.receipt_id!==first.receipt_id) throw Error('SISRUN_SYNTHETIC_ARCHIVE_UNCONFIRMED');
    const result={sha256:digest,receiptId:first.receipt_id,idempotent:true,archived:true};
    console.log(JSON.stringify(result));
    return result;
  } finally {lock.releaseLock();}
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
    if(bytes.length>2*1024*1024||sisrunHash(bytes)!==SISRUN_SYNTHETIC_SHA256) throw Error('SYNTHETIC_FIXTURE_REQUIRED');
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
