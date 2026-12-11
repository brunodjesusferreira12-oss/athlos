import test from 'node:test';
import assert from 'node:assert/strict';
import {parseWeeklyMessage} from '../src/domain/weekly-planning.ts';

const envelope={schema_version:1,week_id:'95abfe3d-1d1b-485d-91c8-10d36270fb81',id:'synthetic-week',revision:1};
const strength={...envelope,kind:'weekly_plan',notes:'Fixture sintética.',sessions:[{
  id:'s1',date:'2026-12-14',objective:'Exemplo de força',muscle_groups:['Tronco'],
  exercises:[{name:'Remada',sets:3,repetitions:'8 a 10',rest_seconds:90,rir:3,load_guidance:'Carga sintética.',notes:'Amostra.'}],
}]};

test('weekly planning preserves complete ordered prescriptions and rejects gaps',()=>{
  assert.deepEqual(parseWeeklyMessage(strength),strength);
  assert.throws(()=>parseWeeklyMessage({...strength,sessions:[strength.sessions[0],strength.sessions[0]]}));
  assert.throws(()=>parseWeeklyMessage({...strength,sessions:[{...strength.sessions[0],date:'2026-02-31'}]}));
  assert.throws(()=>parseWeeklyMessage({...strength,sessions:[{...strength.sessions[0],exercises:[]}]}));
});

test('exception and partial distribution receipts remain separate documents',()=>{
  const exception={...envelope,kind:'exception',session_id:'s1',reason:'Mudança simulada',evidence:'Dados sintéticos',
    proposal:'Rever a sessão',impact:'Replanejamento da sequência'};
  const receipt={...envelope,kind:'distribution_receipt',session_id:'s1',athlos_receipt:'synthetic-receipt',hypertro_receipt:null};
  assert.deepEqual(parseWeeklyMessage(exception),exception);
  assert.deepEqual(parseWeeklyMessage(receipt),receipt);
  assert.throws(()=>parseWeeklyMessage({...receipt,hypertro_receipt:''}));
});
