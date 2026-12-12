// Manual entry points for the permanent weekly transport. Requires capture.gs.
const WEEKLY_PERMANENT_LANES={
  CONTEXT:{writer:'apps_script',kind:'weekly_context'},
  PLAN:{writer:'chatgpt',kind:'weekly_plan'},
  EXCEPTION:{writer:'chatgpt',kind:'exception'},
  DISTRIBUTION:{writer:'chatgpt',kind:'distribution_receipt'},
};
const WEEKLY_PERMANENT_MAX_PAYLOAD=256*1024;
const WEEKLY_PERMANENT_FILE_FIELDS='id,name,mimeType,shared,trashed,parents,version,size,sha256Checksum';
const WEEKLY_PERMANENT_SHA=/^[a-f0-9]{64}$/;
const WEEKLY_PERMANENT_UUID=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const WEEKLY_PERMANENT_ZERO={schema_version:1,revision:0};

function weeklyPermanentName(lane,type) {
  return 'athlos-'+lane.toLowerCase()+'-'+type+'.json';
}

function weeklyPermanentPrivateFolder(id) {
  if(!/^[\w-]{10,120}$/.test(id||'')) throw Error('PERMANENT_FOLDER_REQUIRED');
  const info=Drive.Files.get(id,{fields:'mimeType,shared,trashed'});
  if(info.shared!==false||info.trashed||info.mimeType!==SISRUN_FOLDER_MIME) throw Error('PERMANENT_PRIVATE_FOLDER_REQUIRED');
}

function weeklyPermanentFind(folder,name) {
  const files=Drive.Files.list({q:"trashed=false and '"+folder+"' in parents and name='"+name+"'",
    fields:'files('+WEEKLY_PERMANENT_FILE_FIELDS+')',pageSize:2}).files||[];
  if(files.length>1) throw Error('PERMANENT_DUPLICATE_FILE');
  return files[0];
}

function weeklyPermanentCreate(folder,name,text) {
  return Drive.Files.create({name,mimeType:'application/json',parents:[folder]},
    Utilities.newBlob(text,'application/json',name),{fields:WEEKLY_PERMANENT_FILE_FIELDS});
}

function configureAthlosWeeklyPermanent() {
  const store=PropertiesService.getScriptProperties();
  const lock=LockService.getScriptLock();
  lock.waitLock(1000);
  try {
    const props=store.getProperties();
    if(['SISRUN_CAPTURE_ENABLED','SISRUN_DELIVERY_ENABLED','WEEKLY_DELIVERY_ENABLED','ATHLOS_PERMANENT_ENABLED']
      .some(key=>props[key]==='true')) throw Error('PERMANENT_SETUP_REQUIRES_DISABLED_FLAGS');
    weeklyPermanentPrivateFolder(props.WEEKLY_ROOT);
    let folder=props.ATHLOS_PERMANENT_FOLDER;
    if(!folder){
      folder=Drive.Files.create({name:'Intercâmbio permanente ATHLOS',mimeType:SISRUN_FOLDER_MIME,parents:[props.WEEKLY_ROOT]}).id;
      store.setProperty('ATHLOS_PERMANENT_FOLDER',folder);
    }
    weeklyPermanentPrivateFolder(folder);
    const channels={};
    for(const lane of Object.keys(WEEKLY_PERMANENT_LANES)){
      channels[lane]={};
      for(const type of ['message','ack']){
        const key='ATHLOS_PERMANENT_'+lane+'_'+type.toUpperCase();
        const name=weeklyPermanentName(lane,type);
        const configured=store.getProperty(key);
        const id=configured||(weeklyPermanentFind(folder,name)||weeklyPermanentCreate(folder,name,JSON.stringify(WEEKLY_PERMANENT_ZERO)+'\n')).id;
        if(!configured) store.setProperty(key,id);
        channels[lane][type]=id;
      }
    }
    const result={folder,channels};
    console.log(JSON.stringify(result));
    return result;
  } finally {lock.releaseLock();}
}

function weeklyPermanentRead(folder,id,name){
  if(!/^[\w-]{10,120}$/.test(id||'')) throw Error('PERMANENT_FILE_REQUIRED');
  const before=Drive.Files.get(id,{fields:WEEKLY_PERMANENT_FILE_FIELDS});
  if(before.id!==id||before.name!==name||before.shared!==false||before.trashed||before.mimeType!=='application/json'||
    before.parents?.length!==1||before.parents[0]!==folder||!before.version||
    !WEEKLY_PERMANENT_SHA.test(before.sha256Checksum||'')||!Number.isInteger(Number(before.size))||
    Number(before.size)<2||Number(before.size)>2*1024*1024) throw Error('PERMANENT_INVALID_FILE');
  const blob=UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id)+'?alt=media',
    {headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},followRedirects:false}).getBlob();
  const after=Drive.Files.get(id,{fields:WEEKLY_PERMANENT_FILE_FIELDS});
  if(['id','name','mimeType','shared','trashed','version','size','sha256Checksum'].some(key=>before[key]!==after[key])||
     after.parents?.length!==1||after.parents[0]!==folder) throw Error('PERMANENT_CONCURRENT_CHANGE');
  const bytes=blob.getBytes();
  const digest=sisrunHash(bytes);
  if(bytes.length!==Number(before.size)||digest!==before.sha256Checksum) throw Error('PERMANENT_CHECKSUM_MISMATCH');
  const text=blob.getDataAsString('UTF-8');
  return {id,doc:JSON.parse(text),text,digest};
}

function weeklyPermanentRevision(doc) {
  if(!doc||doc.schema_version!==1||!Number.isSafeInteger(doc.revision)||doc.revision<0) throw Error('PERMANENT_INVALID_REVISION');
  return doc.revision;
}

function weeklyPermanentChannel(props,lane){
  const folder=props.ATHLOS_PERMANENT_FOLDER;
  const read=type=>weeklyPermanentRead(folder,props['ATHLOS_PERMANENT_'+lane+'_'+type.toUpperCase()],weeklyPermanentName(lane,type));
  const message=read('message'),ack=read('ack');
  const revision=weeklyPermanentRevision(message.doc),confirmed=weeklyPermanentRevision(ack.doc);
  if(confirmed&&(ack.doc.lane!==lane||!WEEKLY_PERMANENT_SHA.test(ack.doc.message_sha256||''))) throw Error('PERMANENT_INVALID_ACK');
  if(confirmed&&WEEKLY_PERMANENT_LANES[lane].writer==='chatgpt'&&
     (!WEEKLY_PERMANENT_UUID.test(ack.doc.receipt_id||'')||!WEEKLY_PERMANENT_SHA.test(ack.doc.payload_sha256||''))) {
    throw Error('PERMANENT_INVALID_RECEIPT');
  }
  if(revision&&(message.doc.lane!==lane||message.doc.writer!==WEEKLY_PERMANENT_LANES[lane].writer)) throw Error('PERMANENT_WRITER_MISMATCH');
  if(revision<confirmed||revision>confirmed+1) throw Error('PERMANENT_OUT_OF_ORDER');
  if(revision&&revision===confirmed&&ack.doc.message_sha256!==message.digest) throw Error('PERMANENT_REVISION_CONFLICT');
  return {folder,message,ack,revision,confirmed};
}

function weeklyPermanentSnapshot(folder,lane,revision,digest,text){
  const name='athlos-'+lane.toLowerCase()+'-r'+revision+'-'+digest+'.json';
  const record=weeklyPermanentFind(folder,name)||weeklyPermanentCreate(folder,name,text);
  if(record.sha256Checksum!==digest) throw Error('PERMANENT_SNAPSHOT_CHECKSUM_MISMATCH');
}

function weeklyPermanentWrite(id,name,text){
  const blob=Utilities.newBlob(text,'application/json',name);
  const expected=sisrunHash(blob.getBytes());
  const updated=Drive.Files.update({},id,blob,{fields:'id,sha256Checksum'});
  if(updated.id!==id||updated.sha256Checksum!==expected) throw Error('PERMANENT_WRITE_CHECKSUM_MISMATCH');
}

function weeklyPermanentPayload(text,kind) {
  if(typeof text!=='string') throw Error('PERMANENT_PAYLOAD_REQUIRED');
  const bytes=Utilities.newBlob(text,'application/json').getBytes();
  if(bytes.length<2||bytes.length>WEEKLY_PERMANENT_MAX_PAYLOAD) throw Error('PERMANENT_PAYLOAD_SIZE');
  const doc=JSON.parse(text);
  if(doc?.schema_version!==1||doc.kind!==kind) throw Error('PERMANENT_PAYLOAD_KIND');
  return {doc,sha256:sisrunHash(bytes)};
}

function publishAthlosPermanentContext() {
  const props=PropertiesService.getScriptProperties().getProperties();
  if(props.ATHLOS_PERMANENT_ENABLED!=='true') return;
  const lock=LockService.getScriptLock();
  lock.waitLock(1000);
  try {
    const lane='CONTEXT';
    const {folder,message,ack,revision,confirmed}=weeklyPermanentChannel(props,lane);
    if(revision!==confirmed) return {status:'awaiting_ack',revision};
    if(confirmed) weeklyPermanentSnapshot(folder,lane+'_ACK',confirmed,ack.digest,ack.text);
    weeklyPermanentPrivateFolder(props.WEEKLY_CONTEXT);
    const source=weeklyPermanentRead(props.WEEKLY_CONTEXT,props.ATHLOS_PERMANENT_REVIEWED_CONTEXT_ID,'athlos-contexto-semanal.json');
    if(source.digest!==props.ATHLOS_PERMANENT_REVIEWED_CONTEXT_SHA256) throw Error('PERMANENT_CONTEXT_NOT_APPROVED');
    weeklyPermanentPayload(source.text,'weekly_context');
    if(revision&&message.doc.payload===source.text) return {status:'replayed',revision};
    const next=revision+1;
    const text=JSON.stringify({schema_version:1,lane,writer:'apps_script',revision:next,
      previous_sha256:revision?message.digest:null,payload:source.text})+'\n';
    const digest=sisrunHash(Utilities.newBlob(text,'application/json').getBytes());
    weeklyPermanentSnapshot(folder,lane,next,digest,text);
    weeklyPermanentWrite(message.id,weeklyPermanentName(lane,'message'),text);
    return {status:'published',revision:next,sha256:digest};
  } finally {lock.releaseLock();}
}

function deliverAthlosPermanentWeekly() {
  const props=PropertiesService.getScriptProperties().getProperties();
  if(props.ATHLOS_PERMANENT_ENABLED!=='true'||props.WEEKLY_DELIVERY_ENABLED!=='true') return;
  if(!/^https:\/\/[a-z0-9-]+\.vercel\.app\/api\/integrations\/weekly-planning$/.test(props.WEEKLY_RECEIVER||'')||
    (props.WEEKLY_TOKEN||'').length<32) throw Error('PERMANENT_RECEIVER_REQUIRED');
  const lock=LockService.getScriptLock();
  lock.waitLock(1000);
  try {
    const outcomes={};
    for(const [lane,config] of Object.entries(WEEKLY_PERMANENT_LANES)){
      if(config.writer!=='chatgpt') continue;
      try {
        const {folder,message,ack,revision,confirmed}=weeklyPermanentChannel(props,lane);
        if(revision===confirmed){outcomes[lane]={status:'replayed',revision};continue;}
        if(message.doc.previous_sha256!==(confirmed?ack.doc.message_sha256:null)) throw Error('PERMANENT_PREVIOUS_HASH_MISMATCH');
        const payload=weeklyPermanentPayload(message.doc.payload,config.kind);
        const headers={Authorization:'Bearer '+props.WEEKLY_TOKEN,'X-Athlos-Sha256':payload.sha256};
        if(props.WEEKLY_VERCEL_BYPASS) headers['x-vercel-protection-bypass']=props.WEEKLY_VERCEL_BYPASS;
        const response=UrlFetchApp.fetch(props.WEEKLY_RECEIVER,{method:'post',contentType:'application/json',payload:message.doc.payload,
          headers,followRedirects:false,muteHttpExceptions:true});
        let receipt;
        try {receipt=JSON.parse(response.getContentText());} catch {}
        if(response.getResponseCode()!==200||receipt?.sha256!==payload.sha256||!WEEKLY_PERMANENT_UUID.test(receipt?.receipt_id||'')){
          outcomes[lane]={status:'awaiting_valid_receipt',http:response.getResponseCode(),revision};
          continue;
        }
        const current=weeklyPermanentChannel(props,lane);
        if(current.message.digest!==message.digest||current.ack.digest!==ack.digest) throw Error('PERMANENT_CHANGED_DURING_DELIVERY');
        weeklyPermanentSnapshot(folder,lane,revision,message.digest,message.text);
        const text=JSON.stringify({schema_version:1,lane,revision,message_sha256:message.digest,
          payload_sha256:payload.sha256,receipt_id:receipt.receipt_id})+'\n';
        weeklyPermanentSnapshot(folder,lane+'_ACK',revision,sisrunHash(Utilities.newBlob(text,'application/json').getBytes()),text);
        weeklyPermanentWrite(ack.id,weeklyPermanentName(lane,'ack'),text);
        outcomes[lane]={status:'acknowledged',revision};
      } catch {
        outcomes[lane]={status:'review_required'};
      }
    }
    console.log(JSON.stringify(outcomes));
    return outcomes;
  } finally {lock.releaseLock();}
}
