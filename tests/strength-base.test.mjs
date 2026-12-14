import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHypertroBases,routineForWeek} from '../src/domain/strength-base.ts';

const baseId='3c658542-7b0b-4c34-81a3-dceb28845a51';
const prescribed={name:'Ficha sintética',exercises:[{name:'Exercício sintético',sets:3,reps_min:null,reps_max:12,rest_seconds:0}]};

test('base import preserves prescription gaps and assigned weekdays and rejects history exports',()=>{
  const document={schema_version:1,source:'hypertro_workouts',workouts:[{id:baseId,weekdays:[1,3],prescription:prescribed}]};
  const [row]=parseHypertroBases(document);
  assert.deepEqual(row.prescription.source_weekdays,[1,3]);
  assert.equal(row.prescription.exercises[0].reps_min,null);
  assert.equal(row.prescription.exercises[0].weight_kg,null);
  assert.equal(row.prescription.exercises[0].rest_seconds,0);
  assert.throws(()=>parseHypertroBases({schema_version:'1.0',source:'hypertro',status:'completed',exercises:[]}));
  assert.throws(()=>parseHypertroBases({...document,workouts:[{...document.workouts[0],prescription:{...prescribed,status:'completed'}}]}));
});

test('the routine applies only to SisRUN strength slots and keeps earlier base versions for earlier days',()=>{
  const base=revision=>({id:'v'+revision,base_id:baseId,revision,document:prescribed,effective_on:revision===1?'2026-12-01':'2026-12-16'});
  const days=[{date:'2026-12-14',kind:'strength_placeholder'},{date:'2026-12-15',kind:'coach'},
    {date:'2026-12-16',kind:'strength_placeholder'},{date:'2026-12-18',kind:'strength_placeholder'}];
  const routine=[{weekday:1,base_id:baseId,effective_on:'2026-12-01'},{weekday:3,base_id:baseId,effective_on:'2026-12-01'}];
  const rows=routineForWeek(days,routine,[base(2),base(1)],'2026-12-16');
  assert.deepEqual(rows.map(row=>[row.index,row.base?.revision]),[[0,1],[2,2],[3,undefined]]);
});
