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

function syncAthlosDrive_(kind,prefix) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const props = PropertiesService.getScriptProperties();
    const setting = name=>props.getProperty('ATHLOS_'+kind+'_'+name);
    const folderId = setting('FOLDER');
    const receiver = setting('RECEIVER');
    const token = setting('TOKEN');
    const bypass = props.getProperty('ATHLOS_VERCEL_AUTOMATION_BYPASS');
    if (!folderId || !receiver || !/^https:\/\/[^/]+\/api\/integrations\/(?:health|reports|hypertro|nutrition)$/.test(receiver) ||
        !receiver.endsWith('/'+kind.toLowerCase()) || !token || token.length<32) {
      throw new Error('Configuração da sincronização incompleta');
    }

    let received = null, failures = null;
    if (kind==='REPORTS' || kind==='NUTRITION') {
      if (!setting('ROOT') || !setting('RECEIVED') || !setting('FAILURES')) throw new Error('Fila privada incompleta');
      const ids = [folderId,setting('RECEIVED'),setting('FAILURES')];
      if (new Set(ids).size!==3 || ids.includes(setting('ROOT')) ||
          !ids.every(id=>isAthlosQueueChild_(DriveApp.getFolderById(id),setting('ROOT')))) {
        throw new Error('A fila precisa de três subpastas distintas e privadas');
      }
      received = DriveApp.getFolderById(setting('RECEIVED'));
      failures = DriveApp.getFolderById(setting('FAILURES'));
    }

    const files = DriveApp.getFolderById(folderId).getFiles();
    let attempts = 0, rejected = 0;
    while (files.hasNext() && attempts<15) {
      const file = files.next();
      const nativeDocument = (kind==='REPORTS' || kind==='NUTRITION') && file.getMimeType()==='application/vnd.google-apps.document';
      if (!file.getName().startsWith(prefix) || (!nativeDocument && !file.getName().endsWith('.json'))) continue;
      const fileId = file.getId(), modified = String(file.getLastUpdated().getTime());
      const key = 'athlos:'+kind+':'+fileId;
      const previous = props.getProperty(key);
      if (previous && previous.startsWith(modified+':')) {
        if (received) {
          attempts++;
          try { file.moveTo(received); } catch { rejected++; }
        }
        continue;
      }
      const retryKey = key+':retry';
      if (Number(props.getProperty(retryKey))>Date.now()) continue;
      attempts++;
      let code = 'transport_error';
      try {
        if (file.getSize()>2*1024*1024) { code='payload_too_large'; throw new Error(); }
        const bytes = nativeDocument
          ? Utilities.newBlob(DocumentApp.openById(fileId).getBody().getText().trim(),'application/json').getBytes()
          : file.getBlob().getBytes();
        if (bytes.length>2*1024*1024) { code='payload_too_large'; throw new Error(); }
        const sha = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes)
          .map(value=>((value+256)%256).toString(16).padStart(2,'0')).join('');
        const headers = {Authorization:'Bearer '+token,'X-Athlos-Export-Id':fileId+'_'+modified,'X-Athlos-Sha256':sha};
        if (bypass) headers['x-vercel-protection-bypass']=bypass;
        const response = UrlFetchApp.fetch(receiver,{
          method:'post',contentType:'application/json',payload:bytes,followRedirects:false,headers,muteHttpExceptions:true,
        });
        if (response.getResponseCode()!==200) { code='http_'+response.getResponseCode(); throw new Error(); }
        code='invalid_receipt';
        const receipt = JSON.parse(response.getContentText());
        if (receipt.sha256!==sha || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(receipt.receipt_id ?? '')) throw new Error();
        code='receipt_storage_error';
        props.setProperty(key,modified+':'+receipt.receipt_id);
        props.deleteProperty(retryKey);
        code='archive_error';
        if (received) file.moveTo(received);
      } catch {
        props.setProperty(retryKey,String(Date.now()+3600000));
        if (failures) failures.createFile('falha-'+fileId+'-'+Date.now()+'.json',
          JSON.stringify({timestamp:new Date().toISOString(),file_id:fileId,code}),MimeType.PLAIN_TEXT);
        rejected++;
      }
    }
    if (rejected) throw new Error('ATHLOS: sincronizações ou arquivamentos pendentes: '+rejected);
  } finally { lock.releaseLock(); }
}

function isAthlosQueueChild_(folder,rootId) {
  const root = DriveApp.getFolderById(rootId);
  const parent = folder.getParents();
  return root.getSharingAccess()===DriveApp.Access.PRIVATE && !root.getEditors().length && !root.getViewers().length &&
    folder.getSharingAccess()===DriveApp.Access.PRIVATE && !folder.getEditors().length && !folder.getViewers().length &&
    parent.hasNext() && parent.next().getId()===rootId && !parent.hasNext();
}
