// Google Apps Script destinado ao Drive já existente.
function syncAthlosHealth() {
  syncAthlosDrive_('HEALTH', 'health-export-json-');
}

function syncAthlosReports() {
  syncAthlosDrive_('REPORTS', 'athlos-report-');
}

function syncAthlosDrive_(kind, prefix) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const properties = PropertiesService.getScriptProperties();
    const folderId = properties.getProperty('ATHLOS_' + kind + '_FOLDER');
    const receiver = properties.getProperty('ATHLOS_' + kind + '_RECEIVER');
    const token = properties.getProperty('ATHLOS_' + kind + '_TOKEN');
    if (!folderId || !receiver || !/^https:\/\//.test(receiver) || !token || token.length < 32) {
      throw new Error('Configuração da sincronização incompleta');
    }
    const files = DriveApp.getFolderById(folderId).getFiles();
    let attempts = 0;
    let rejected = 0;
    while (files.hasNext() && attempts < 15) {
      const file = files.next();
      if (!file.getName().startsWith(prefix) || !file.getName().endsWith('.json')) continue;
      const modified = String(file.getLastUpdated().getTime());
      const receiptKey = 'athlos:' + kind + ':' + file.getId();
      const previous = properties.getProperty(receiptKey);
      if (previous && previous.startsWith(modified + ':')) continue;
      const retryKey = receiptKey + ':retry';
      if (Number(properties.getProperty(retryKey)) > Date.now()) continue;
      attempts++;
      if (file.getSize() > 2 * 1024 * 1024) {
        properties.setProperty(retryKey,String(Date.now() + 3600000));
        rejected++;
        continue;
      }
      try {
        const bytes = file.getBlob().getBytes();
        const sha = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)
          .map(value => ((value + 256) % 256).toString(16).padStart(2,'0')).join('');
        const response = UrlFetchApp.fetch(receiver,{
          method:'post',contentType:'application/json',payload:bytes,followRedirects:false,
          headers:{Authorization:'Bearer '+token,'X-Athlos-Export-Id':file.getId()+'_'+modified,'X-Athlos-Sha256':sha},
          muteHttpExceptions:true,
        });
        if (response.getResponseCode() !== 200) {
          properties.setProperty(retryKey,String(Date.now() + 3600000));
          rejected++;
          continue;
        }
        const receipt = JSON.parse(response.getContentText());
        if (receipt.sha256 !== sha || !/^[a-f0-9-]{36}$/.test(receipt.receipt_id ?? '')) {
          properties.setProperty(retryKey,String(Date.now() + 3600000));
          rejected++;
          continue;
        }
        properties.setProperty(receiptKey,modified+':'+receipt.receipt_id);
        properties.deleteProperty(retryKey);
      } catch {
        properties.setProperty(retryKey,String(Date.now() + 3600000));
        rejected++;
      }
    }
    if (rejected) throw new Error('ATHLOS: exportações pendentes após tentativa de sincronização: ' + rejected);
  } finally {
    lock.releaseLock();
  }
}
