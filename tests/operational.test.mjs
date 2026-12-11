import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {parseNutritionProposal} from '../src/domain/nutrition-import.mjs';
import {parseHealthExport} from '../src/domain/health-import.mjs';
import {simulateImport} from '../src/domain/import-simulation.mjs';

const fixture = JSON.parse(readFileSync(new URL('../integrations/fixtures/athlos-nutrition-synthetic.json',import.meta.url)));
test('nutrition proposals have a bounded period and exclude claimed approval',()=>{
  const proposal = parseNutritionProposal({...fixture,approved_at:'2026-01-01',user_id:'fake'});
  assert.equal(proposal.approved_at,undefined);
  assert.equal(proposal.user_id,undefined);
  assert.throws(()=>parseNutritionProposal({...fixture,starts_on:'2026-02-01'}));
  assert.throws(()=>parseNutritionProposal({...fixture,hydration:''}));
});

const health = {meta:{app:'Health Export Kit',schemaVersion:2,exportedAt:'2026-01-02T12:00:00Z',
  rangeStart:'2026-01-01T00:00:00Z',rangeEnd:'2026-01-02T12:00:00Z',timeZone:'UTC'},
  activity:{daily:[{date:'2026-01-01',activeEnergyKcal:300}]},
  additional:{heart:{streams:{hrvSDNN:{unit:'ms',tupleSchema:['time','value','sourceIdx'],
    sources:['fixture watch'],samples:[['01-01 03:00:00',35,0],['01-01 03:00:00',35,0]]}}}}};

test('compact HRV samples retain provenance and deduplicate repeated points',()=>{
  const observations = parseHealthExport(health).observations;
  assert.equal(observations.length,1);
  assert.equal(observations[0].kind,'hrv_sample');
  assert.equal(observations[0].data.deviceSource,'fixture watch');
  assert.equal(observations[0].started_at,'2026-01-01T03:00:00.000Z');
});

test('dry run reports duplicates, gaps and whole-file conflicts without persisting',()=>{
  const conflicting = structuredClone(health);
  conflicting.activity.daily[0].activeEnergyKcal=700;
  const encode = value=>Buffer.from(JSON.stringify(value));
  const report = simulateImport([encode(health),encode(health),encode(conflicting),Buffer.from('{')]);
  assert.equal(report.available_files,4);
  assert.equal(report.accepted_files,2);
  assert.equal(report.rejected_files,2);
  assert.equal(report.valid_records,2);
  assert.equal(report.duplicates,2);
  assert.equal(report.conflicts,1);
  assert.equal(report.incomplete_records,1);
  assert.deepEqual(report.metrics,['energy','hrv_sample']);
  assert.equal(report.temporal_coverage.hrv_sample,1);
});
