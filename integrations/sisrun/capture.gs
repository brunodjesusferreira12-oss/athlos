const SISRUN_SENDER='naoresponda@sisrun.com.br';
const SISRUN_PRODUCTION_RECEIVER='https://athlos-lake.vercel.app/api/integrations/sisrun';
const SISRUN_QUERY='from:'+SISRUN_SENDER+' subject:"Planilha de Treinos" has:attachment filename:pdf';
const SISRUN_FOLDER_NAMES={ORIGINALS:'Originais',PENDING:'Pendentes',PROCESSED:'Processados',REVIEW:'Revisão necessária',FAILURES:'Falhas'};
const SISRUN_FOLDER_MIME='application/vnd.google-apps.folder';

function configureSisrunFolders() {
  const properties=PropertiesService.getScriptProperties();
  const lock=LockService.getScriptLock();
  lock.waitLock(1000);
  try {
    const existing=properties.getProperty('SISRUN_ROOT');
    const root=existing||Drive.Files.create({name:'ATHLOS — SisRUN',mimeType:SISRUN_FOLDER_MIME}).id;
    properties.setProperty('SISRUN_ROOT',root);
    for(const [key,name] of Object.entries(SISRUN_FOLDER_NAMES)){
      const property='SISRUN_'+key;
      if(properties.getProperty(property)) continue;
      const folder=Drive.Files.create({name,mimeType:SISRUN_FOLDER_MIME,parents:[root]});
      properties.setProperty(property,folder.id);
    }
  } finally { lock.releaseLock(); }
}

function sisrunHash(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes)
    .map(value=>('0'+((value+256)%256).toString(16)).slice(-2)).join('');
}

function sisrunFind(digest,kind) {
  return (Drive.Files.list({
    q:"trashed = false and appProperties has { key='athlosHash' and value='"+digest+"' } and appProperties has { key='athlosKind' and value='"+kind+"' }",
    fields:'files(id,parents,appProperties,description)',pageSize:2,
  }).files||[])[0];
}

function sisrunPdfParts(part) {
  const matches=[];
  const mimeType=part.mimeType?.toLowerCase();
  if(part.filename?.toLowerCase()==='documento.pdf'&&
     (mimeType==='application/pdf'||mimeType==='application/octet-stream')&&part.body?.attachmentId){
    matches.push(part);
  }
  for(const child of part.parts||[]) matches.push(...sisrunPdfParts(child));
  return matches;
}

function sisrunAttachmentBytes(message,part) {
  const size=part.body.size;
  if(!Number.isInteger(size)||size<5||size>2*1024*1024) return null;
  const content=Gmail.Users.Messages.Attachments.get('me',message.id,part.body.attachmentId);
  if(content.size!=null&&content.size!==size) return null;
  let data=content.data;
  if(typeof data==='string'){
    if(data.length>4*Math.ceil(size/3)||!/^[A-Za-z0-9_+/-]+={0,2}$/.test(data)) return null;
    const raw=data.replace(/=+$/,'').replace(/\+/g,'-').replace(/\//g,'_');
    const padding=(4-raw.length%4)%4;
    if(padding===3||data.length-raw.length>padding) return null;
    try { data=Utilities.base64DecodeWebSafe(raw+'='.repeat(padding)); }
    catch { return null; }
  }
  if(!Array.isArray(data)||data.length!==size) return null;
  const bytes=[];
  for(const byte of data){
    if(!Number.isInteger(byte)||byte< -128||byte>255) return null;
    bytes.push(byte>127?byte-256:byte);
  }
  return String.fromCharCode(...bytes.slice(0,5))==='%PDF-'?bytes:null;
}

function sisrunSave(message,part,properties) {
  const bytes=sisrunAttachmentBytes(message,part);
  if(!bytes) return;
  sisrunArchive(bytes,{source:'gmail',messageId:message.id,attachmentId:part.body.attachmentId,
    receivedAt:new Date(Number(message.internalDate)).toISOString()},properties);
}

function sisrunArchive(bytes,tracking,properties) {
  const digest=sisrunHash(bytes);
  const original=sisrunFind(digest,'original')||Drive.Files.create({
    name:digest+'.pdf',parents:[properties.SISRUN_ORIGINALS],
    appProperties:{athlosHash:digest,athlosKind:'original'},description:JSON.stringify(tracking),
  },Utilities.newBlob(bytes,'application/pdf','documento.pdf'),{fields:'id'});
  if(!sisrunFind(digest,'queue')){
    const source=tracking.source==='gmail'?'gmail':'diagnostic';
    Drive.Files.create({name:digest+'.json',parents:[properties.SISRUN_PENDING],
      appProperties:{athlosHash:digest,athlosKind:'queue',athlosSource:source},
      description:JSON.stringify({...tracking,driveId:original.id,sha256:digest}),
    },Utilities.newBlob('{}','application/json'),{fields:'id'});
  }
}

function sisrunMailEvidence(message) {
  const raw=message.payload.headers||[];
  const headers=Object.fromEntries(raw.map(header=>[header.name.toLowerCase(),header.value.trim()]));
  const from=(headers.from?.match(/<([^<>]+)>$/)?.[1]||headers.from||'').toLowerCase();
  const authentication=raw.find(header=>header.name.toLowerCase()==='authentication-results'&&/^mx\.google\.com\s*;/i.test(header.value));
  return {senderMatches:from===SISRUN_SENDER,subjectMatches:headers.subject==='Planilha de Treinos',
    alignedDmarc:Boolean(authentication&&/\bdmarc=pass(?:\s+\([^)]*\))?\s+header\.from=sisrun\.com\.br\b/i.test(authentication.value))};
}

function sisrunCapturePage(props,start,end,token) {
  const query=SISRUN_QUERY+' after:'+(Math.floor(start/1000)-1)+' before:'+Math.ceil(end/1000);
  const result=Gmail.Users.Messages.list('me',{q:query,maxResults:15,pageToken:token||undefined});
  let eligible=0;
  for(const entry of result.messages||[]){
    const message=Gmail.Users.Messages.get('me',entry.id,{format:'full'});
    const {senderMatches,subjectMatches,alignedDmarc}=sisrunMailEvidence(message);
    const when=Number(message.internalDate);
    if(!senderMatches||!subjectMatches||!alignedDmarc||!Number.isFinite(when)||when<start||when>=end) continue;
    const parts=sisrunPdfParts(message.payload);
    if(parts.length) eligible++;
    for(const part of parts) sisrunSave(message,part,props);
  }
  return {token:result.nextPageToken??null,eligible};
}

function sisrunCaptureHistory(store,props,cutoff) {
  if(!props.SISRUN_HISTORY_START_AT) return;
  const start=Date.parse(props.SISRUN_HISTORY_START_AT);
  if(!Number.isFinite(start)||start>=cutoff) throw Error('SISRUN_HISTORY_START_INVALID');
  const saved=JSON.parse(store.getProperty('SISRUN_HISTORY_SCAN')||'null');
  const same=saved?.start===start&&saved.end===cutoff;
  if(same&&saved.done) return;
  const page=sisrunCapturePage(props,start,cutoff,same?saved.token:null);
  store.setProperty('SISRUN_HISTORY_SCAN',JSON.stringify({start,end:cutoff,token:page.token,done:!page.token}));
  console.log(JSON.stringify({source:'SISRUN',stage:'history_capture',eligible:page.eligible,complete:!page.token}));
}

function captureSisrun() {
  const store=PropertiesService.getScriptProperties();
  const props=store.getProperties();
  if(props.SISRUN_CAPTURE_ENABLED!=='true') return;
  const cutoff=Date.parse(props.SISRUN_START_AT);
  if(!Number.isFinite(cutoff)||!props.SISRUN_PENDING||!props.SISRUN_ORIGINALS) throw Error('SISRUN_CONFIGURATION_REQUIRED');
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000)) return;
  try {
    // Freeze the search interval during a multi-run scan and advance only after the last page.
    const prior=JSON.parse(store.getProperty('SISRUN_SCAN')||'null');
    const cursor=prior?.token?prior:{start:prior?.start??Math.floor(cutoff/1000),end:Math.floor(Date.now()/1000),token:null};
    const page=sisrunCapturePage(props,Math.max(cutoff,cursor.start*1000),(cursor.end+1)*1000,cursor.token);
    store.setProperty('SISRUN_SCAN',JSON.stringify(page.token?{...cursor,token:page.token}:
      {start:Math.max(Math.floor(cutoff/1000),cursor.end-60),token:null}));
    if(!page.token){
      try {sisrunCaptureHistory(store,props,cutoff);}
      catch {console.warn('SISRUN_HISTORY_CAPTURE_PENDING');}
    }
  } finally { lock.releaseLock(); }
}

function deliverSisrun() {
  const props=PropertiesService.getScriptProperties().getProperties();
  if(props.SISRUN_DELIVERY_ENABLED!=='true') return;
  const approved=props.SISRUN_PILOT_SHA256;
  const recurring=props.SISRUN_DELIVERY_MODE==='recurring';
  if(approved!==undefined&&!/^[a-f0-9]{64}$/.test(approved)) throw Error('SISRUN_INVALID_PILOT_SHA256');
  if(!/^https:\/\/[a-z0-9.-]+\/api\/integrations\/sisrun$/.test(props.SISRUN_RECEIVER||'')||
     (props.SISRUN_TOKEN||'').length<32||!props.SISRUN_PENDING||!props.SISRUN_PROCESSED||!props.SISRUN_REVIEW) throw Error('SISRUN_CONFIGURATION_REQUIRED');
  if(recurring&&(approved||props.SISRUN_RECEIVER!==SISRUN_PRODUCTION_RECEIVER)) throw Error('SISRUN_INVALID_RECURRING_CONFIGURATION');
  if(props.SISRUN_RECEIVER===SISRUN_PRODUCTION_RECEIVER&&!approved&&!recurring) throw Error('SISRUN_PRODUCTION_MODE_REQUIRED');
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000)) return;
  try {
    const pending="trashed=false and '"+props.SISRUN_PENDING+"' in parents";
    const filter=recurring?" and appProperties has { key='athlosSource' and value='gmail' }":
      approved?" and appProperties has { key='athlosHash' and value='"+approved+"' }":'';
    const files=Drive.Files.list({q:pending+filter,
      fields:'files(id,description,appProperties)',pageSize:10,orderBy:'createdTime'}).files||[];
    for(const file of files){
      if(file.appProperties?.athlosKind!=='queue') continue;
      if(approved&&file.appProperties.athlosHash!==approved) continue;
      if(recurring&&file.appProperties.athlosSource!=='gmail') continue;
      const record=JSON.parse(file.description);
      if(file.appProperties.athlosSource==='diagnostic'||record.messageId==='syntheticSisrunFixture'||
        record.attachmentId==='syntheticPdf'||(recurring&&(record.source!=='gmail'||!record.attachmentId))) continue;
      if(!/^[\w-]{10,120}$/.test(record.driveId)||!(/^[a-f0-9]{64}$/.test(record.sha256))) throw Error('SISRUN_INVALID_QUEUE_RECORD');
      if(approved&&record.sha256!==approved) throw Error('SISRUN_INVALID_PILOT_QUEUE_RECORD');
      const pdf=UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(record.driveId)+'?alt=media',
        {headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},followRedirects:false}).getBlob();
      const sha=sisrunHash(pdf.getBytes());
      if(sha!==record.sha256) throw Error('SISRUN_ARCHIVE_CHECKSUM_MISMATCH');
      const headers={Authorization:'Bearer '+props.SISRUN_TOKEN,'X-Athlos-Sha256':sha,
        'X-Athlos-Drive-File':record.driveId,'X-Athlos-Gmail-Message':record.messageId,'X-Athlos-Received-At':record.receivedAt};
      if(recurring) headers['X-Athlos-Sisrun-Source']='gmail';
      if(props.SISRUN_VERCEL_BYPASS) headers['x-vercel-protection-bypass']=props.SISRUN_VERCEL_BYPASS;
      const result=UrlFetchApp.fetch(props.SISRUN_RECEIVER,{method:'post',contentType:'application/pdf',payload:pdf.getBytes(),
        headers,followRedirects:false,muteHttpExceptions:true});
      let receipt=null;
      try {receipt=JSON.parse(result.getContentText());} catch {}
      if(result.getResponseCode()!==200||receipt?.sha256!==sha||!receipt?.receipt_id||
          !['imported','duplicate_prescription','review'].includes(receipt.status)) {
        const failure={name:file.id+'.json',parents:[props.SISRUN_FAILURES],
          appProperties:{athlosHash:sha,athlosKind:'failure'},description:'HTTP '+result.getResponseCode()};
        if(props.SISRUN_FAILURES&&!sisrunFind(sha,'failure')) Drive.Files.create(failure,Utilities.newBlob('{}','application/json'),{fields:'id'});
        continue;
      }
      const destination=receipt.status==='review'?props.SISRUN_REVIEW:props.SISRUN_PROCESSED;
      Drive.Files.update({description:JSON.stringify({...record,receipt})},file.id,null,
        {addParents:destination,removeParents:props.SISRUN_PENDING,fields:'id,parents'});
    }
  } finally { lock.releaseLock(); }
}

function syncSisrunRecurring() {
  const props=PropertiesService.getScriptProperties().getProperties();
  const failed=[];
  if(props.SISRUN_DELIVERY_MODE==='recurring'&&props.SISRUN_CAPTURE_ENABLED==='true'&&props.SISRUN_DELIVERY_ENABLED==='true') {
    try { captureSisrun(); deliverSisrun(); }
    catch(error) { failed.push(error); }
  }
  if(props.ATHLOS_PERMANENT_ENABLED==='true'&&props.WEEKLY_DELIVERY_ENABLED==='true') {
    try { deliverAthlosPermanentWeekly(); }
    catch(error) { failed.push(error); }
  }
  if(failed.length===1) throw failed[0];
  if(failed.length>1) throw Error('SISRUN_CAPTURE_AND_WEEKLY_DELIVERY_FAILED');
}

function startSisrunRecurring() {
  const store=PropertiesService.getScriptProperties();
  const lock=LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const props=store.getProperties();
    if(props.SISRUN_RECEIVER!==SISRUN_PRODUCTION_RECEIVER||(props.SISRUN_TOKEN||'').length<32||
      !Number.isFinite(Date.parse(props.SISRUN_START_AT))||!props.SISRUN_ORIGINALS||!props.SISRUN_PENDING||
      !props.SISRUN_PROCESSED||!props.SISRUN_REVIEW||!props.SISRUN_FAILURES) throw Error('SISRUN_CONFIGURATION_REQUIRED');
    store.deleteProperty('SISRUN_PILOT_SHA256');
    store.setProperties({SISRUN_DELIVERY_MODE:'recurring',SISRUN_CAPTURE_ENABLED:'true',SISRUN_DELIVERY_ENABLED:'true'},false);
  } finally {lock.releaseLock();}
  syncSisrunRecurring();
}
