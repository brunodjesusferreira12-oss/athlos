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
