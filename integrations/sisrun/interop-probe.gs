// Manual experiment. Uses the Google Drive service and helpers from capture.gs.
const ATHLOS_INTEROP_NAME='athlos-interop-probe.json';

function athlosInteropProperties() {
  const store=PropertiesService.getScriptProperties();
  const props=store.getProperties();
  if(['SISRUN_CAPTURE_ENABLED','SISRUN_DELIVERY_ENABLED','WEEKLY_DELIVERY_ENABLED'].some(key=>props[key]==='true')) {
    throw Error('INTEROP_PROBE_REQUIRES_DISABLED_AUTOMATION');
  }
  const folder=props.SISRUN_DRIVE_ONLY_PROBE_FOLDER_ID||'';
  if(!/^[\w-]{10,120}$/.test(folder)) throw Error('INTEROP_PROBE_REQUIRES_DEDICATED_FOLDER');
  const target=Drive.Files.get(folder,{fields:'name,mimeType,trashed,shared'});
  if(target.name!=='ATHLOS — Ensaio de escrita e visibilidade SisRUN'||target.mimeType!==SISRUN_FOLDER_MIME||
      target.trashed||target.shared!==false) throw Error('INTEROP_PROBE_REQUIRES_PRIVATE_FOLDER');
  return {store,folder,id:props.ATHLOS_INTEROP_PROBE_FILE_ID};
}

function configureAthlosInteropProbe() {
  const lock=LockService.getScriptLock();
  lock.waitLock(1000);
  try {
    const {store,folder,id}=athlosInteropProperties();
    if(id) return readAthlosInteropProbeRevision(store,folder,id);
    const body=JSON.stringify({schema_version:1,kind:'athlos_interop_probe',revision:1,previous_sha256:null,synthetic:true})+'\n';
    const created=Drive.Files.create({name:ATHLOS_INTEROP_NAME,mimeType:'application/json',parents:[folder]},
      Utilities.newBlob(body,'application/json',ATHLOS_INTEROP_NAME),{fields:'id'});
    store.setProperty('ATHLOS_INTEROP_PROBE_FILE_ID',created.id);
    return readAthlosInteropProbeRevision(store,folder,created.id);
  } finally {lock.releaseLock();}
}

function probeAthlosInteropRevision() {
  const lock=LockService.getScriptLock();
  lock.waitLock(1000);
  try {
    const {store,folder,id}=athlosInteropProperties();
    return readAthlosInteropProbeRevision(store,folder,id);
  } finally {lock.releaseLock();}
}

function readAthlosInteropProbeRevision(store,folder,id) {
  if(!/^[\w-]{10,120}$/.test(id||'')) throw Error('INTEROP_PROBE_FILE_REQUIRED');
  const result=(status,details={})=>{
    const value={id,status,...details};
    console.log(JSON.stringify(value));
    return value;
  };
  const fields='name,mimeType,parents,trashed,shared,version,size,sha256Checksum';
  const before=Drive.Files.get(id,{fields});
  if(before.name!==ATHLOS_INTEROP_NAME||before.mimeType!=='application/json'||before.trashed||before.shared!==false||
     before.parents?.length!==1||before.parents[0]!==folder||!before.version||!(/^[a-f0-9]{64}$/.test(before.sha256Checksum||''))||
     !Number.isInteger(Number(before.size))||Number(before.size)<2||Number(before.size)>4096) {
    return result('invalid_file_metadata');
  }
  const blob=UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id)+'?alt=media',
    {headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},followRedirects:false}).getBlob();
  const after=Drive.Files.get(id,{fields});
  const bytes=blob.getBytes();
  const sha256=sisrunHash(bytes);
  for(const key of ['version','name','mimeType','size','sha256Checksum','trashed','shared']){
    if(after[key]!==before[key]) return result('concurrent_change');
  }
  if(after.parents?.length!==1||after.parents[0]!==folder) return result('concurrent_change');
  if(bytes.length!==Number(before.size)||sha256!==before.sha256Checksum) return result('checksum_mismatch');
  let doc;
  try {doc=JSON.parse(blob.getDataAsString('UTF-8'));} catch {return result('invalid_json');}
  if(!doc||doc.schema_version!==1||doc.kind!=='athlos_interop_probe'||doc.synthetic!==true||
     !Number.isSafeInteger(doc.revision)||doc.revision<1||
     Object.keys(doc).sort().join(',')!=='kind,previous_sha256,revision,schema_version,synthetic') return result('invalid_document');
  const previous=JSON.parse(store.getProperty('ATHLOS_INTEROP_PROBE_LAST')||'null');
  if(previous?.id!==id&&previous) return result('file_identity_changed');
  const revision=doc.revision;
  if(previous?.revision===revision) return result(previous.sha256===sha256?'replayed':'revision_conflict',{revision,sha256});
  if(revision!==(previous?.revision??0)+1) return result('revision_out_of_order',{revision});
  if(doc.previous_sha256!==(previous?.sha256??null)) return result('previous_checksum_mismatch',{revision});
  const name='athlos-interop-snapshot-r'+revision+'-'+sha256+'.json';
  const snapshots=Drive.Files.list({
    q:"trashed=false and '"+folder+"' in parents and name='"+name+"'",
    fields:'files(id,sha256Checksum)',pageSize:2,
  }).files||[];
  if(snapshots.length>1) return result('snapshot_conflict',{revision});
  const snapshot=snapshots[0]||Drive.Files.create({name,mimeType:'application/json',parents:[folder]},
    Utilities.newBlob(bytes,'application/json',name),{fields:'id,sha256Checksum'});
  if(snapshot.sha256Checksum!==sha256) return result('snapshot_checksum_mismatch',{revision});
  store.setProperty('ATHLOS_INTEROP_PROBE_LAST',JSON.stringify({id,revision,sha256}));
  return result('accepted',{revision,sha256,snapshotId:snapshot.id});
}
