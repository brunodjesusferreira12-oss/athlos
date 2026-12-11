import test from 'node:test';
import assert from 'node:assert/strict';
import {weeklyMonitoring} from '../src/domain/weekly-monitoring.ts';

test('daily monitoring retains explicit states and separates imported training from synced observations',()=>{
  const asOf='2026-12-11';
  const exercise={date:asOf,kind:'coach',title:'Corrida sintética'};
  const rows=[exercise,{...exercise,kind:'synced'},{...exercise,date:'2026-12-10'},{...exercise,date:'2026-12-12'}];
  const result=weeklyMonitoring(asOf,rows,[
    {session_index:0,state:'review',workout_id:null,workout_source:null},
    {session_index:0,state:'done',workout_id:'obsolete',workout_source:'hypertro'},
  ],[{status:'review',reasons:['invalid_week','invalid_week']}],[
    {kind:'sleep',local_date:'2026-12-10'},{kind:'sleep',local_date:'2026-12-10'},{kind:'sleep',local_date:'2026-12-12'},
    {kind:'workout',local_date:asOf},
  ]);
  assert.equal(result.today.length,1);
  assert.equal(result.today[0].state,'review');
  assert.equal(result.today[0].has_explicit_association,false);
  assert.equal(result.previous[0].state,'unconfirmed');
  assert.equal(result.upcoming.length,1);
  assert.deepEqual(result.exception_signals,{import_review_required:true,import_reasons:['invalid_week'],sessions_marked_for_review:[0]});
  assert.deepEqual(result.observed_coverage.sleep,{observed_days:1,latest_observed_on:'2026-12-10'});
  assert.equal(result.observed_coverage.hrv.latest_observed_on,null);
});
