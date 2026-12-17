// Execute manualmente. Nenhum gatilho é instalado por este arquivo.
function setupAthlosReportQueue() {
  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty('ATHLOS_REPORTS_ROOT')) return;
    const root = DriveApp.createFolder('ATHLOS — Fila privada de relatórios');
    root.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    props.setProperties({
      ATHLOS_REPORTS_ROOT: root.getId(),
      ATHLOS_REPORTS_FOLDER: root.createFolder('Pendentes').getId(),
      ATHLOS_REPORTS_RECEIVED: root.createFolder('Recebidos').getId(),
      ATHLOS_REPORTS_FAILURES: root.createFolder('Falhas').getId(),
    });
  } finally { lock.releaseLock(); }
}

function syncAthlosHealth() { syncAthlosDrive_('HEALTH','health-export-json-'); }
function syncAthlosReports() { syncAthlosDrive_('REPORTS','athlos-report-'); }
function syncAthlosNutrition() { syncAthlosDrive_('NUTRITION','athlos-nutrition-'); }
function syncAthlosHypertro() { syncAthlosDrive_('HYPERTRO','hypertro-'); }

const ATHLOS_SYNC_VERSION = '2026-12-17.1';
const ATHLOS_SYNC_REASONS = new Set([
  'integration_disabled','unauthorized','invalid_export_id','invalid_content_type','invalid_body','payload_too_large',
  'checksum_mismatch','preview_fixture_required','unsupported_export','no_supported_data','source_conflict',
  'persistence_unavailable','invalid_report','invalid_proposal',
]);
const ATHLOS_PILOT_SOURCES = {
  HEALTH:{prefix:'health-export-json-',folder:'1D3s4g6flQoNQdawSLg6OVNJKY01O8zja',file:'1lPqL_MD_j-AuOUJEKuDBuC1Jy9Zkf34L',
    sha:'23dad54bccb1921d6216abc7981021bf7c69e4b6f60d6233f0dd5bb7a8b0c2ee'},
  HYPERTRO:{prefix:'hypertro-',folder:'1JidkNZ_k6YOJRQH0Rl3b-c1YBq2RpsEy',file:'1EN6279Yl-ppyyrepOp-RwYgHmbOYYZdj',
    sha:'4f0f0e3e4d836086d7bc0e7c5647ac12647db1c58c130809f099ce9567510618'},
};
const ATHLOS_HISTORY_FOLDERS = {
  HEALTH:'11dalSA4C-zxbJ_R1lnEVjWZRwfdJjVlw',
  HYPERTRO:'1nChFeNO9T8oonApsFZ06clAxVnf7wcAV',
};

function athlosProductionReceiver_(kind) {
  return 'https://athlos-lake.vercel.app/api/integrations/'+kind.toLowerCase();
}

function athlosSyncNote_(kind,stage,code,http=null,digest=null) {
  const note={version:ATHLOS_SYNC_VERSION,source:kind,stage,code,http};
  if (digest) note.sha256_prefix=digest.slice(0,12);
  console.log(JSON.stringify(note));
  return note;
}

function athlosResponseReason_(response,http) {
  try {
    const code=JSON.parse(response.getContentText())?.error;
    if (ATHLOS_SYNC_REASONS.has(code)) return code;
  } catch {}
  return http>=300&&http<400?'redirect_blocked':'http_'+http;
}

function athlosDigest_(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes)
    .map(value=>((value+256)%256).toString(16).padStart(2,'0')).join('');
}

function athlosHealthHistoryFiles_(files, props, prefix, now) {
  const ready=[];
  let eligible=0, deferred=0;
  while (files.hasNext()) {
    const file=files.next(), name=file.getName();
    if (!name.startsWith(prefix) || !name.endsWith('.json')) continue;
    eligible++;
    const modified=file.getLastUpdated().getTime();
    const key='athlos:HEALTH:'+file.getId();
    if (props.getProperty(key)?.startsWith(modified+':')) continue;
    if (Number(props.getProperty(key+':retry'))>now) { deferred++; continue; }
    const windowEnd=/_to_(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})\.json$/.exec(name);
    const freshness=windowEnd ? Date.parse(windowEnd[1]+'T'+windowEnd[2]+':'+windowEnd[3]+':00-03:00') : modified;
    ready.push({file,modified,freshness:Number.isFinite(freshness)?freshness:modified});
  }
  ready.sort((left,right)=>right.freshness-left.freshness || right.modified-left.modified);
  const recent=ready.slice(0,3);
  const historical=ready.slice(3).reverse().slice(0,2);
  const batch=[...recent,...historical];
  let index=0;
  return {eligible,deferred,waiting:ready.length-batch.length,files:{
    hasNext:()=>index<batch.length,next:()=>batch[index++].file,
  }};
}

function syncAthlosDrive_(kind,prefix,pilot,history=false) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    athlosSyncNote_(kind,'lock','busy');
    return false;
  }
  let stage='configuration';
  let code='properties_unavailable';
  try {
    const props = PropertiesService.getScriptProperties();
    const setting = name=>props.getProperty('ATHLOS_'+kind+'_'+name);
    const folderId = history ? ATHLOS_HISTORY_FOLDERS[kind] : setting('FOLDER');
    const receiver = setting('RECEIVER');
    const token = setting('TOKEN');
    const bypass = props.getProperty('ATHLOS_VERCEL_AUTOMATION_BYPASS');
    if (!folderId || !receiver || !/^https:\/\/[^/]+\/api\/integrations\/(?:health|reports|hypertro|nutrition)$/.test(receiver) ||
        !receiver.endsWith('/'+kind.toLowerCase()) || !token || token.length<32 || token!==token.trim()) {
      code='invalid_receiver_or_token_configuration';
      throw new Error('Configuração da sincronização incompleta');
    }
    if (pilot && (folderId!==pilot.folder || receiver!==athlosProductionReceiver_(kind))) {
      code='pilot_destination_mismatch';
      throw new Error('Configuração fora do piloto ATHLOS');
    }
    if (history && receiver!==athlosProductionReceiver_(kind)) {
      code='history_destination_mismatch';
      throw new Error('Destino do histórico fora de Production');
    }

    let received = null, failures = null;
    if (kind==='REPORTS' || kind==='NUTRITION') {
      code='queue_unavailable';
      if (!setting('ROOT') || !setting('RECEIVED') || !setting('FAILURES')) throw new Error('Fila privada incompleta');
      const ids = [folderId,setting('RECEIVED'),setting('FAILURES')];
      if (new Set(ids).size!==3 || ids.includes(setting('ROOT')) ||
          !ids.every(id=>isAthlosQueueChild_(DriveApp.getFolderById(id),setting('ROOT')))) {
        throw new Error('A fila precisa de três subpastas distintas e privadas');
      }
      received = DriveApp.getFolderById(setting('RECEIVED'));
      failures = DriveApp.getFolderById(setting('FAILURES'));
    }

    stage='drive_list';
    code='folder_unavailable';
    const folder = DriveApp.getFolderById(folderId);
    if (history && (folder.getSharingAccess()!==DriveApp.Access.PRIVATE || folder.getEditors().length || folder.getViewers().length)) {
      code='history_folder_not_private';
      throw new Error('A pasta de origem precisa continuar privada');
    }
    const originalFiles = folder.getFiles();
    const priority = history && kind==='HEALTH' ? athlosHealthHistoryFiles_(originalFiles,props,prefix,Date.now()) : null;
    const files = priority?.files ?? originalFiles;
    let attempts = 0, eligible = 0, deferred = 0, delivered = 0;
    const rejected=[];
    stage='drive_metadata';
    code='file_metadata_unavailable';
    while (files.hasNext() && attempts<(history?5:15)) {
      const file = files.next();
      const nativeDocument = (kind==='REPORTS' || kind==='NUTRITION') && file.getMimeType()==='application/vnd.google-apps.document';
      if (!file.getName().startsWith(prefix) || (!nativeDocument && !file.getName().endsWith('.json'))) continue;
      const fileId = file.getId(), modified = String(file.getLastUpdated().getTime());
      if (pilot && fileId!==pilot.file) continue;
      eligible++;
      const key = 'athlos:'+kind+':'+fileId;
      const previous = props.getProperty(key);
      if (previous && previous.startsWith(modified+':')) {
        if (received) {
          attempts++;
          try { file.moveTo(received); }
          catch { rejected.push(athlosSyncNote_(kind,'archive','archive_error')); }
        }
        else if (!history) athlosSyncNote_(kind,'receipt','already_received');
        continue;
      }
      const retryKey = key+':retry';
      if (!pilot && Number(props.getProperty(retryKey))>Date.now()) { deferred++; continue; }
      attempts++;
      let fileStage='drive_read', reason='file_unreadable', http=null, sha=null;
      try {
        if (file.getSize()>2*1024*1024) { reason='payload_too_large'; throw new Error(); }
        const bytes = nativeDocument
          ? Utilities.newBlob(DocumentApp.openById(fileId).getBody().getText().trim(),'application/json').getBytes()
          : file.getBlob().getBytes();
        if (!bytes.length || bytes.length>2*1024*1024) { reason=bytes.length?'payload_too_large':'empty_file'; throw new Error(); }
        fileStage='checksum';
        reason='digest_unavailable';
        sha=athlosDigest_(bytes);
        if (pilot && sha!==pilot.sha) { reason='pilot_hash_mismatch'; throw new Error(); }
        const headers = {Authorization:'Bearer '+token,'X-Athlos-Export-Id':fileId+'_'+modified,'X-Athlos-Sha256':sha};
        if (bypass && receiver!==athlosProductionReceiver_(kind)) headers['x-vercel-protection-bypass']=bypass;
        fileStage='transport';
        reason='transport_error';
        const response = UrlFetchApp.fetch(receiver,{
          method:'post',contentType:'application/json',payload:bytes,followRedirects:false,headers,muteHttpExceptions:true,
        });
        http=response.getResponseCode();
        if (http!==200) {
          fileStage='receiver';
          reason=athlosResponseReason_(response,http);
          throw new Error();
        }
        fileStage='receipt_validation';
        reason='invalid_receipt';
        const receipt = JSON.parse(response.getContentText());
        if (receipt?.sha256!==sha || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(receipt.receipt_id ?? '')) throw new Error();
        fileStage='receipt_storage';
        reason='receipt_storage_error';
        props.setProperty(key,modified+':'+receipt.receipt_id);
        props.deleteProperty(retryKey);
        fileStage='archive';
        reason='archive_error';
        if (received) file.moveTo(received);
        delivered++;
      } catch {
        const note=athlosSyncNote_(kind,fileStage,reason,http,history&&kind==='HEALTH'?sha:null);
        rejected.push(note);
        try { props.setProperty(retryKey,String(Date.now()+3600000)); }
        catch { athlosSyncNote_(kind,'retry','retry_storage_error'); }
        if (failures) {
          try { failures.createFile('falha-'+fileId+'-'+Date.now()+'.json',
            JSON.stringify({timestamp:new Date().toISOString(),file_id:fileId,...note}),MimeType.PLAIN_TEXT); }
          catch { athlosSyncNote_(kind,'diagnostics','failure_record_error'); }
        }
        if (history && (http===401 || http===403 || http===429 || reason==='integration_disabled')) break;
      }
    }
    if (history) console.log(JSON.stringify({version:ATHLOS_SYNC_VERSION,source:kind,stage:'history_summary',
      eligible:priority?.eligible ?? eligible,attempts,delivered,deferred:priority?.deferred ?? deferred,
      remaining:priority?.waiting ?? null,rejected:rejected.length}));
    if (rejected.length) {
      stage='summary';
      const failure=rejected[0];
      throw new Error('ATHLOS '+kind+': pendentes '+rejected.length+' · '+failure.stage+' · '+failure.code+
        (failure.http===null?'':' · HTTP '+failure.http));
    }
    if (!eligible || deferred || delivered) {
      athlosSyncNote_(kind,'summary',!eligible?'no_eligible_files':deferred?'retry_deferred':'received');
    }
    return eligible>0 && deferred===0;
  } catch (error) {
    if (stage==='summary') throw error;
    athlosSyncNote_(kind,stage,code);
    throw new Error('ATHLOS '+kind+': '+stage+' · '+code);
  } finally { lock.releaseLock(); }
}

// Os segredos existentes e os gatilhos são preservados.
function configureAthlosRealPilot() {
  const properties={};
  for (const [kind,pilot] of Object.entries(ATHLOS_PILOT_SOURCES)) {
    properties['ATHLOS_'+kind+'_FOLDER']=pilot.folder;
    properties['ATHLOS_'+kind+'_RECEIVER']=athlosProductionReceiver_(kind);
  }
  PropertiesService.getScriptProperties().setProperties(properties,false);
  console.log(JSON.stringify({version:ATHLOS_SYNC_VERSION,configuration:'real_pilot'}));
}

// O teste de transporte usa um checksum propositalmente inválido. Não envia arquivos nem grava recibos.
function checkAthlosRealPilot() {
  const props=PropertiesService.getScriptProperties();
  const results={};
  for (const [kind,pilot] of Object.entries(ATHLOS_PILOT_SOURCES)) {
    const setting=name=>props.getProperty('ATHLOS_'+kind+'_'+name);
    const receiver=athlosProductionReceiver_(kind);
    const token=setting('TOKEN');
    const configured=setting('FOLDER')===pilot.folder && setting('RECEIVER')===receiver;
    athlosSyncNote_(kind,'configuration',configured?'pilot_destination_verified':'pilot_destination_mismatch');

    let drive='file_unreadable';
    let stage='drive_read';
    try {
      const file=DriveApp.getFileById(pilot.file);
      const parents=file.getParents();
      if (!parents.hasNext() || parents.next().getId()!==pilot.folder || parents.hasNext()) drive='pilot_file_wrong_folder';
      else if (file.getSize()>2*1024*1024) drive='payload_too_large';
      else {
        const bytes=file.getBlob().getBytes();
        stage='checksum';
        drive='digest_unavailable';
        drive=athlosDigest_(bytes)===pilot.sha?'pilot_hash_verified':'pilot_hash_mismatch';
      }
    } catch {}
    athlosSyncNote_(kind,stage,drive);

    let authentication='token_missing_or_invalid', http=null;
    if (token && token.length>=32 && token===token.trim()) {
      try {
        const response=UrlFetchApp.fetch(receiver,{
          method:'post',contentType:'application/json',payload:'{}',followRedirects:false,muteHttpExceptions:true,
          headers:{Authorization:'Bearer '+token,'X-Athlos-Export-Id':'athlos-real-pilot-probe','X-Athlos-Sha256':'invalid-probe'},
        });
        http=response.getResponseCode();
        const reason=athlosResponseReason_(response,http);
        authentication=http===422 && reason==='checksum_mismatch'?'authenticated':reason;
      } catch { authentication='transport_error'; }
    }
    athlosSyncNote_(kind,http===null&&authentication==='transport_error'?'transport':'authentication',authentication,http);
    results[kind]={ready:configured&&drive==='pilot_hash_verified'&&authentication==='authenticated'};
  }
  return results;
}

// Reenvio explícito limitado aos arquivos do piloto. Outras fontes conservam o intervalo de retentativa.
function syncAthlosRealPilot() {
  const checked=checkAthlosRealPilot();
  const failed=[];
  for (const [kind,pilot] of Object.entries(ATHLOS_PILOT_SOURCES)) {
    if (!checked[kind].ready) { failed.push(kind); continue; }
    try {
      if (!syncAthlosDrive_(kind,pilot.prefix,pilot)) failed.push(kind);
    } catch { failed.push(kind); }
  }
  if (failed.length) throw new Error('ATHLOS piloto pendente em '+failed.join(', ')+'. Consulte os registros por etapa.');
}

function syncAthlosSportsHistory() {
  const props=PropertiesService.getScriptProperties();
  const failed=[];
  if (props.getProperty('ATHLOS_SPORTS_HISTORY_ENABLED')==='true') {
    for (const [kind,pilot] of Object.entries(ATHLOS_PILOT_SOURCES)) {
      try { syncAthlosDrive_(kind,pilot.prefix,null,true); }
      catch (error) { failed.push(error instanceof Error ? error.message : kind); }
    }
  }
  if (props.getProperty('ATHLOS_REPORTS_RECEIVER')===athlosProductionReceiver_('REPORTS')) {
    try { syncAthlosReports(); }
    catch { failed.push('REPORTS'); }
  }
  if (props.getProperty('ATHLOS_HYPERTRO_ADAPTATIONS_ENABLED')==='true') {
    try { syncAthlosHypertroAdaptations(); }
    catch { failed.push('HYPERTRO_ADAPTATIONS'); }
  }
  if (props.getProperty('ATHLOS_ANALYSIS_CONTEXT_ENABLED')==='true') {
    try { syncAthlosAnalysisContext(); }
    catch { console.error(JSON.stringify({version:ATHLOS_SYNC_VERSION,stage:'analysis_context',code:'sync_error'})); }
  }
  if (failed.length) throw new Error('ATHLOS sincronização pendente em '+failed.join(', ')+'. Consulte os registros por fonte.');
}

function syncAthlosHypertroAdaptations() {
  const props=PropertiesService.getScriptProperties();
  if (props.getProperty('ATHLOS_HYPERTRO_ADAPTATIONS_ENABLED')!=='true') return;
  const token=props.getProperty('ATHLOS_WEEKLY_TOKEN');
  if (!token || token.length<32 || token!==token.trim()) throw new Error('ATHLOS adaptações: credencial semanal necessária.');
  const rootId='1jJHqerfQ9gVYwXxV6ipw5at7Cs-BTj2P';
  const pending=DriveApp.getFolderById('1rSyDP6E5molHKatcHWwVGv8frfMAo5JG');
  const received=DriveApp.getFolderById('1VMTXV4DUJsW9fYgrcvqJgSa6FxJKqZhn');
  if (pending.getName()!=='Pendentes'||received.getName()!=='Recebidas'||
      ![pending,received].every(folder=>isAthlosQueueChild_(folder,rootId))) throw new Error('ATHLOS adaptações: fila Hypertro indisponível.');
  const lock=LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const headers={Authorization:'Bearer '+token};
    const response=UrlFetchApp.fetch(athlosProductionReceiver_('HYPERTRO-ADAPTATIONS'),{headers,followRedirects:false,muteHttpExceptions:true});
    if (response.getResponseCode()!==200) throw new Error('ATHLOS adaptações: receptor HTTP '+response.getResponseCode());
    const {items}=JSON.parse(response.getContentText());
    if (!Array.isArray(items)) throw new Error('ATHLOS adaptações: fila inválida.');
    let attempts=0,failed=0;
    for (const item of items) {
      if (attempts>=5) break;
      const doc=item?.prescription;
      const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
      if (!uuid.test(doc?.prescription_id||'')||!Number.isInteger(doc?.revision)||doc.revision<1||
          ![item.session_id,item.week_id,item.athlos_receipt].every(id=>uuid.test(id||''))||
          doc.source!=='chatgpt_prescription'||doc.schema_version!=='1.0') {failed++;continue;}
      const name='prescription-'+doc.prescription_id+'-r'+doc.revision+'.json';
      const key='athlos:adaptation:'+name;
      if (props.getProperty(key)==='received') continue;
      attempts++;
      try {
        const raw=JSON.stringify(doc);
        const find=folder=>{
          const files=folder.getFilesByName(name);
          if (!files.hasNext()) return null;
          const file=files.next();
          if (files.hasNext()||file.getBlob().getDataAsString('UTF-8')!==raw) throw new Error('prescription_conflict');
          return file;
        };
        // Hypertro only moves a file into Recebidas after confirming its inbox receipt.
        const archived=find(received), waiting=find(pending);
        if (archived&&waiting) throw new Error('prescription_conflict');
        if (archived) {
          const payload=JSON.stringify({schema_version:1,kind:'distribution_receipt',week_id:item.week_id,
            id:'hypertro-'+doc.prescription_id,revision:doc.revision,session_id:item.session_id,
            athlos_receipt:item.athlos_receipt,hypertro_receipt:'drive_'+archived.getId()});
          const sha=athlosDigest_(Utilities.newBlob(payload,'application/json').getBytes());
          const receipt=UrlFetchApp.fetch(athlosProductionReceiver_('WEEKLY-PLANNING'),{method:'post',contentType:'application/json',
            headers:{...headers,'X-Athlos-Sha256':sha},payload,followRedirects:false,muteHttpExceptions:true});
          if(receipt.getResponseCode()!==200) throw new Error('distribution_receipt_pending');
          const ack=JSON.parse(receipt.getContentText());
          if(ack.sha256!==sha||!uuid.test(ack.receipt_id||'')) throw new Error('distribution_receipt_invalid');
          props.setProperty(key,'received');
        } else if (!waiting) {
          if (Utilities.newBlob(raw).getBytes().length>131072) throw new Error('prescription_too_large');
          pending.createFile(Utilities.newBlob(raw,'application/json',name));
        } else attempts--;
      } catch {failed++;}
    }
    if(failed) throw new Error('ATHLOS adaptações: '+failed+' pendências de entrega.');
  } finally {lock.releaseLock();}
}

function startAthlosSportsHistory() {
  const lock=LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const props=PropertiesService.getScriptProperties();
    for (const [kind,id] of Object.entries(ATHLOS_HISTORY_FOLDERS)) {
      const folder=DriveApp.getFolderById(id);
      if (folder.getSharingAccess()!==DriveApp.Access.PRIVATE || folder.getEditors().length || folder.getViewers().length ||
          (props.getProperty('ATHLOS_'+kind+'_TOKEN')||'').length<32 ||
          props.getProperty('ATHLOS_'+kind+'_RECEIVER')!==athlosProductionReceiver_(kind)) {
        throw new Error('ATHLOS histórico: confira a origem privada e o receptor Production de '+kind);
      }
    }
    props.setProperty('ATHLOS_SPORTS_HISTORY_ENABLED','true');
  } finally { lock.releaseLock(); }
  syncAthlosSportsHistory();
}

function isAthlosQueueChild_(folder,rootId) {
  const root = DriveApp.getFolderById(rootId);
  const parent = folder.getParents();
  return root.getSharingAccess()===DriveApp.Access.PRIVATE && !root.getEditors().length && !root.getViewers().length &&
    folder.getSharingAccess()===DriveApp.Access.PRIVATE && !folder.getEditors().length && !folder.getViewers().length &&
    parent.hasNext() && parent.next().getId()===rootId && !parent.hasNext();
}

// Diagnóstico manual sem autenticação de aplicação. Nenhum arquivo é lido ou movido.
function checkAthlosReportReceiver() {
  const settings = athlosPreviewReportSettings_();
  const response = UrlFetchApp.fetch(settings.receiver,{
    method:'post',contentType:'application/json',payload:'{}',followRedirects:false,muteHttpExceptions:true,
    headers:{'x-vercel-protection-bypass':settings.bypass},
  });
  const status = response.getResponseCode();
  let error = null;
  try {
    const value = JSON.parse(response.getContentText()).error;
    if (['unauthorized','integration_disabled','persistence_unavailable'].includes(value)) error = value;
  } catch {}
  console.log(JSON.stringify({status,error}));
  return {status,error};
}

// Reenvia somente a fixture diária já recebida, sem mover arquivos ou alterar propriedades.
function replayAthlosDailyFixture() {
  const settings = athlosPreviewReportSettings_();
  const fixtureId = '1GiMVh9HBegJtc5_7oPvsbBSBZ4XlaJDY';
  const expectedHash = 'eb0cc4e68b7131fb6211fa25e868d6f0d5396a239f04f9a119dab3e282fb9f66';
  const saved = settings.props.getProperty('athlos:REPORTS:'+fixtureId) || '';
  const prior = /^\d+:([a-f0-9-]{36})$/i.exec(saved)?.[1];
  const received = settings.props.getProperty('ATHLOS_REPORTS_RECEIVED');
  const root = settings.props.getProperty('ATHLOS_REPORTS_ROOT');
  if (!prior || !received || !root || !isAthlosQueueChild_(DriveApp.getFolderById(received),root)) {
    throw new Error('Recebimento anterior da fixture não confirmado');
  }

  const file = DriveApp.getFileById(fixtureId);
  const parents = file.getParents();
  if (!parents.hasNext() || parents.next().getId()!==received || parents.hasNext() || file.getSize()>2048) {
    throw new Error('Fixture fora da pasta Recebidos ou tamanho inesperado');
  }
  const bytes = file.getBlob().getBytes();
  const actual = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes)
    .map(value=>((value+256)%256).toString(16).padStart(2,'0')).join('');
  if (actual!==expectedHash) throw new Error('A fixture foi alterada');

  const response = UrlFetchApp.fetch(settings.receiver,{
    method:'post',contentType:'application/json',payload:bytes,followRedirects:false,muteHttpExceptions:true,
    headers:{Authorization:'Bearer '+settings.token,'x-vercel-protection-bypass':settings.bypass,
      'X-Athlos-Sha256':actual},
  });
  if (response.getResponseCode()!==200) throw new Error('Reenvio rejeitado pelo ATHLOS');
  const receipt = JSON.parse(response.getContentText());
  if (receipt.receipt_id!==prior || receipt.sha256!==actual) throw new Error('O reenvio não retornou o recibo original');
  console.log(JSON.stringify({status:200,receipt_id:prior,idempotent:true}));
  return {status:200,receipt_id:prior,idempotent:true};
}

function athlosPreviewReportSettings_() {
  const props = PropertiesService.getScriptProperties();
  const receiver = props.getProperty('ATHLOS_REPORTS_RECEIVER');
  const token = props.getProperty('ATHLOS_REPORTS_TOKEN');
  const bypass = props.getProperty('ATHLOS_VERCEL_AUTOMATION_BYPASS');
  if (typeof receiver!=='string' ||
      !/^https:\/\/athlos-[a-z0-9-]+-brunodjesusferreira12-oss-projects\.vercel\.app\/api\/integrations\/reports$/.test(receiver) ||
      !token || token.length<32 || !bypass) {
    throw new Error('Propriedades incompletas ou URL fora do Preview ATHLOS');
  }
  return {props,receiver,token,bypass};
}

// Configuração manual da fila já existente. Mantém os segredos nas propriedades.
function configureAthlosReportPreview() {
  PropertiesService.getScriptProperties().setProperties({
    ATHLOS_REPORTS_ROOT:'1ZO7Wtv_0-1vos-r_9Pcwwc1BPBS-QmrS',
    ATHLOS_REPORTS_FOLDER:'1cuNjKls-ofjb7yDx6X4KvI3SagX271Eh',
    ATHLOS_REPORTS_RECEIVED:'1wHcbIaG3mNApNGqjrAzs4YrrF4C6IhqX',
    ATHLOS_REPORTS_FAILURES:'1SuNSDoTVm0k0rAKM0lbNqzVhfaZiYnyA',
    ATHLOS_REPORTS_RECEIVER:'https://athlos-46di72g7h-brunodjesusferreira12-oss-projects.vercel.app/api/integrations/reports',
  },false);
}

function configureAthlosReportsProduction() {
  const props=PropertiesService.getScriptProperties();
  const root=props.getProperty('ATHLOS_REPORTS_ROOT');
  const folders=['ATHLOS_REPORTS_FOLDER','ATHLOS_REPORTS_RECEIVED','ATHLOS_REPORTS_FAILURES']
    .map(key=>props.getProperty(key));
  if (!root || folders.some(id=>!id) || new Set(folders).size!==3 ||
      !folders.every(id=>isAthlosQueueChild_(DriveApp.getFolderById(id),root))) {
    throw new Error('ATHLOS relatórios: confira a fila privada antes de conectar Production');
  }
  props.setProperty('ATHLOS_REPORTS_RECEIVER',athlosProductionReceiver_('REPORTS'));
}

// Associe um gatilho a esta função somente após a liberação da produção.
// As rotinas manuais continuam disponíveis para homologar uma fonte por vez.
function syncAthlosScheduled() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('ATHLOS_AUTOMATIC_SYNC_ENABLED')!=='true') return;
  const failed = [];
  for (const [kind,sync] of [
    ['REPORTS',syncAthlosReports],['HEALTH',syncAthlosHealth],['HYPERTRO',syncAthlosHypertro],['NUTRITION',syncAthlosNutrition],
  ]) {
    if (props.getProperty('ATHLOS_'+kind+'_AUTO_ENABLED')!=='true') continue;
    try { sync(); } catch { failed.push(kind); }
  }
  if (failed.length) throw new Error('ATHLOS: sincronização pendente em '+failed.join(', '));
}

// Pastas privadas com fixtures. Use execução manual e tokens já protegidos.
function configureAthlosOtherIntegrationsPreview() {
  const base='https://athlos-46di72g7h-brunodjesusferreira12-oss-projects.vercel.app/api/integrations/';
  PropertiesService.getScriptProperties().setProperties({
    ATHLOS_HEALTH_FOLDER:'1K0JFL1cHMz2JBKcPsA3Q1wsa4r8U243_',
    ATHLOS_HEALTH_RECEIVER:base+'health',
    ATHLOS_HYPERTRO_FOLDER:'1z5BW1b1P-pzTCntjnArRp5Yo7JYJYhjU',
    ATHLOS_HYPERTRO_RECEIVER:base+'hypertro',
    ATHLOS_NUTRITION_ROOT:'1CjUvfS14XCoX2s6Hz0OycfjMjYcso5Wx',
    ATHLOS_NUTRITION_FOLDER:'1IdBUsY7xErYsE7laC0Ci2ys_1ZqEN2r4',
    ATHLOS_NUTRITION_RECEIVED:'12fQ34r4lWnXJdisxSAqG6p6vgJ4N5P8h',
    ATHLOS_NUTRITION_FAILURES:'1QyjfLt3c3dPHEUFpGsZF3niRsVEUVDM3',
    ATHLOS_NUTRITION_RECEIVER:base+'nutrition',
  },false);
}

/**
 * Adiciona espelhamento somente-leitura do contexto consolidado do ATHLOS no Google Drive.
 * Requer as Script Properties:
 *   - ATHLOS_ANALYSIS_CONTEXT_ENABLED   ("true")
 *   - ATHLOS_ANALYSIS_CONTEXT_ENDPOINT  ("https://athlos-lake.vercel.app/api/integrations/analysis-context?days=365")
 *   - ATHLOS_ANALYSIS_CONTEXT_TOKEN     (segredo dedicado, igual ao Vercel)
 *   - ATHLOS_ANALYSIS_CONTEXT_FOLDER_ID (ID da pasta privada dedicada ao espelho no Drive)
 * Preenchida automaticamente na 1a execucao:
 *   - ATHLOS_ANALYSIS_CONTEXT_FILE_ID
 */
function syncAthlosAnalysisContext() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('ATHLOS_ANALYSIS_CONTEXT_ENABLED') !== 'true') {
    console.log(JSON.stringify({version:ATHLOS_SYNC_VERSION,stage:'analysis_context',skipped:'disabled'}));
    return;
  }

  const endpoint = props.getProperty('ATHLOS_ANALYSIS_CONTEXT_ENDPOINT') || '';
  const token = props.getProperty('ATHLOS_ANALYSIS_CONTEXT_TOKEN') || '';
  const folderId = props.getProperty('ATHLOS_ANALYSIS_CONTEXT_FOLDER_ID') || '';
  if (!/^https:\/\/[^/]+\/api\/integrations\/analysis-context(?:\?.*)?$/.test(endpoint) ||
      !token || token.length < 32 || token !== token.trim() || !folderId) {
    throw new Error('Configuracao de ATHLOS_ANALYSIS_CONTEXT invalida ou incompleta.');
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    console.log(JSON.stringify({version:ATHLOS_SYNC_VERSION,stage:'analysis_context',skipped:'lock_busy'}));
    return;
  }

  try {
    const folder = DriveApp.getFolderById(folderId);
    if (folder.getSharingAccess() !== DriveApp.Access.PRIVATE || folder.getEditors().length || folder.getViewers().length) {
      throw new Error('A pasta do espelho analysis-context precisa continuar privada.');
    }

    const headers = {Authorization:'Bearer '+token};
    const bypass = props.getProperty('ATHLOS_VERCEL_AUTOMATION_BYPASS');
    if (bypass && !endpoint.startsWith(athlosProductionReceiver_('ANALYSIS-CONTEXT'))) {
      headers['x-vercel-protection-bypass'] = bypass;
    }

    const res = UrlFetchApp.fetch(endpoint,{
      method:'get',
      headers,
      followRedirects:false,
      muteHttpExceptions:true,
    });

    const code = res.getResponseCode();
    if (code !== 200) {
      throw new Error('analysis-context HTTP '+code);
    }

    const body = res.getContentText('UTF-8');
    const bytes = Utilities.newBlob(body,'application/json').getBytes();
    const actualSha = athlosDigest_(bytes);
    const responseHeaders = res.getAllHeaders ? res.getAllHeaders() : {};
    let expectedSha = '';
    for (const hk in responseHeaders) {
      if (Object.prototype.hasOwnProperty.call(responseHeaders,hk) && hk.toLowerCase() === 'x-athlos-sha256') {
        expectedSha = String(responseHeaders[hk] || '').trim().toLowerCase();
        break;
      }
    }
    if (!expectedSha || expectedSha !== actualSha) {
      throw new Error('SHA-256 ausente ou divergente no espelho analysis-context.');
    }

    const parsed = JSON.parse(body);
    if (!parsed || parsed.schema_version !== 'analysis-context-v1' || !parsed.report_day) {
      throw new Error('Payload invalido em analysis-context.');
    }

    const fileName = 'athlos-analysis-context.json';
    const savedFileId = props.getProperty('ATHLOS_ANALYSIS_CONTEXT_FILE_ID') || '';
    let file = null;

    if (savedFileId) {
      try {
        const candidate = DriveApp.getFileById(savedFileId);
        if (!candidate.isTrashed()) file = candidate;
      } catch {}
    }

    if (!file) {
      const existing = folder.getFilesByName(fileName);
      if (existing.hasNext()) {
        file = existing.next();
      }
    }

    if (file) {
      file.setContent(body);
    } else {
      file = folder.createFile(fileName,body,MimeType.PLAIN_TEXT);
    }

    props.setProperty('ATHLOS_ANALYSIS_CONTEXT_FILE_ID',file.getId());
    props.setProperty('ATHLOS_ANALYSIS_CONTEXT_LAST_SHA256',actualSha);

    console.log(JSON.stringify({
      version:ATHLOS_SYNC_VERSION,
      stage:'analysis_context',
      status:'updated',
      http:code,
      bytes:bytes.length,
      report_day:parsed.report_day,
      gaps:Array.isArray(parsed.gaps) ? parsed.gaps.length : 0,
      sha256_short:actualSha.slice(0,12),
    }));
  } finally {
    lock.releaseLock();
  }
}
