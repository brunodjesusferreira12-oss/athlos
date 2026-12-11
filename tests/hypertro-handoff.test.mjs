import test from 'node:test';
import assert from 'node:assert/strict';
import {hypertroHandoff} from '../src/domain/hypertro-handoff.ts';

const session={id:'session-a',date:'2026-12-14',objective:'Sessão sintética',estimated_duration_minutes:40,
  exercises:[{name:'Remada',sets:3,repetitions:'8 a 10',rest_seconds:90,rir:2,load_guidance:'Carga informada pelo atleta.',notes:'Exemplo.'}]};

test('Hypertro handoff preserves stable IDs, keeps unknown weights null, and retains advisory RIR',()=>{
  const first=hypertroHandoff(session,'logical-week','weekly-plan',1).document;
  const second=hypertroHandoff(session,'logical-week','weekly-plan',2).document;
  assert.equal(first.prescription_id,second.prescription_id);
  assert.notEqual(first.prescription_id,hypertroHandoff(session,'another-week','weekly-plan',1).document.prescription_id);
  assert.equal(second.revision,2);
  assert.equal(first.workouts[0].days_of_week[0],1);
  assert.equal(first.workouts[0].exercises[0].weight_kg,null);
  assert.equal(first.workouts[0].exercises[0].reps_max,10);
  assert.match(first.workouts[0].exercises[0].notes,/RIR 2/);
});

test('Hypertro handoff refuses missing duration and incompatible repetition or rest formats',()=>{
  assert.equal(hypertroHandoff({...session,estimated_duration_minutes:undefined},'week','plan',1).issue,'duration_required');
  for(const patch of [{repetitions:'30 segundos'},{rest_seconds:0},{sets:13}]){
    const value={...session,exercises:[{...session.exercises[0],...patch}]};
    assert.equal(hypertroHandoff(value,'week','plan',1).issue,'exercise_outside_contract');
  }
});
