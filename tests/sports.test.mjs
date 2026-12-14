import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseHealthExport} from '../src/domain/health-import.mjs';
import {parseHypertro} from '../src/domain/sports-import.mjs';
import {distinctWorkouts,inPeriod,workoutSummary} from '../src/domain/sports-summary.mjs';
import {parseChatGPTReport} from '../src/domain/report-import.mjs';

const document = () => ({
  meta:{app:'Health Export Kit',schemaVersion:2,timeZone:'America/Fortaleza',
    rangeStart:'2025-12-31T03:00:00Z',rangeEnd:'2026-01-02T03:00:00Z',exportedAt:'2026-01-02T12:00:00Z'},
  activity:{daily:[{date:'2026-01-01',steps:123}],workouts:[
    {type:'Running',start:'12-31 23:50:00',end:'01-01 00:10:00',durationSec:1200,distanceKm:3,
      averageHeartRateBpm:130,perMinute:[{minute:1,avgHeartRateBpm:125}]},
  ]},
  additional:{heart:{units:{hrvAll:'ms',restingHR:'bpm'},daily:[{date:'2026-01-01',values:{hrvAll:43}}],
    readings:{restingHR:[{time:'2026-01-01T12:00:00Z',value:55}]}}},
  sleep:{sessions:[{start:'12-31 21:00:00',end:'01-01 05:00:00',asleepSec:27000,stages:[
    {stage:'asleepDeep',start:'12-31 22:00:00',end:'12-31 23:00:00',durationSec:3600},
  ]}]},
});

test('normalizes compact timestamps across New Year and retains measured coverage gaps',()=>{
  const result = parseHealthExport(document());
  const find = kind=>result.observations.find(row=>row.kind===kind);
  assert.equal(find('workout').started_at,'2026-01-01T02:50:00.000Z');
  assert.equal(find('workout').data.perMinute[0].avgHeartRateBpm,125);
  assert.equal(find('workout').data.averageSpeedKmh,null);
  assert.equal(find('sleep').data.stages[0].durationSec,3600);
  assert.equal(find('hrv').data.unit,'ms');
  assert.equal(find('resting_hr').data.value,55);
  assert.equal(find('movement').data.steps,123);
  assert.equal(result.energy.length,0);
});

test('supports hypertro sets with missing weight and keeps revisions and IDs',()=>{
  const doc = {source:'hypertro',schema_version:'1.0',status:'completed',revision:3,session_id:'session-fixture',
    date:'2026-01-01',timezone:'UTC',started_at:'2026-01-01T12:00:00Z',ended_at:'2026-01-01T12:30:00Z',
    updated_at:'2026-01-01T12:40:00Z',duration_seconds:1800,workout:{id:'w1',name:'Fixture'},
    exercises:[{exercise_id:'e1',occurrence_id:'occ1',name:'Flexão',sets:[{id:'s1',set_type:'work',weight_kg:null,reps:8}]}]};
  const row = parseHypertro(doc);
  assert.equal(row.revision,3);
  assert.equal(row.data.exercises[0].sets[0].weight_kg,null);
  assert.equal(row.data.exercises[0].sets[0].id,'s1');
  assert.equal(row.data.volumeKg,null);
  const unlinked=parseHypertro({...doc,workout:{id:null,name:null},
    exercises:[{...doc.exercises[0],occurrence_id:null}]});
  assert.equal(unlinked.external_id,'session-fixture');
  assert.equal(unlinked.data.workoutId,null);
  assert.equal(unlinked.data.name,null);
  assert.equal(unlinked.data.exercises[0].id,'e1');
  assert.equal(unlinked.data.exercises[0].occurrenceId,null);
  assert.equal(unlinked.data.exercises[0].sets[0].id,'s1');
  assert.throws(()=>parseHypertro({...doc,exercises:[{...doc.exercises[0],exercise_id:null}]}),/Invalid label/);
});

test('weights pace only by sessions with both duration and distance',()=>{
  const rows = [{data:{durationSec:1200,distanceKm:3}},{data:{durationSec:3600,distanceKm:9}},{data:{durationSec:480}}];
  assert.equal(workoutSummary(rows).pace,400);
  assert.equal(workoutSummary(rows).paceCount,2);
  assert.equal(workoutSummary([]).duration,null);
  assert.equal(inPeriod([{local_date:'2026-01-01'},{local_date:'2026-01-02'}],'2026-01-02',1).length,1);
});

test('prefers a uniquely overlapping Hypertro strength session in aggregates',()=>{
  const row = {kind:'workout',source:'health_export_kit',started_at:'2026-01-01T12:00:00Z',ended_at:'2026-01-01T13:00:00Z',data:{type:'Strength Training'}};
  assert.deepEqual(distinctWorkouts([row,{...row,source:'hypertro'}]).map(item=>item.source),['hypertro']);
});

test('the three Drive fixtures satisfy the report contract',()=>{
  for (const kind of ['daily','weekly','monthly']) {
    const fixture = JSON.parse(readFileSync(new URL('../integrations/fixtures/athlos-report-'+kind+'.json',import.meta.url)));
    assert.equal(parseChatGPTReport(fixture).kind,kind);
  }
});
