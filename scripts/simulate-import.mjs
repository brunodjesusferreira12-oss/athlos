import {readdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {simulateImport} from '../src/domain/import-simulation.mjs';

function* exportsIn(folder) {
  for (const entry of readdirSync(folder,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))) {
    if (!entry.isFile() || !/^(health-export-json-|hypertro-).+\.json$/i.test(entry.name)) continue;
    const file = join(folder,entry.name);
    yield statSync(file).size <= 2*1024*1024 ? readFileSync(file) : new Uint8Array();
  }
}

const folder = process.argv[2];
if (!folder) {
  console.error('Uso: npm run import:simulate -- <pasta local autorizada>');
  process.exitCode = 1;
} else {
  try { console.log(JSON.stringify(simulateImport(exportsIn(folder)),null,2)); }
  catch { console.error('Não foi possível ler a pasta local.');process.exitCode=1; }
}
