import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHealthExport,recordedEnergy} from '../src/domain/health-import.mjs';
const fixture=()=>({meta:{app:'Health Export Kit',schemaVersion:2,exportedAt:'2025-01-02T12:00:00Z',timeZone:'America/Fortaleza'},additional:{body:{units:{bodyMass:'kg'},readings:{bodyMass:[{time:'2025-01-01T08:00:00-03:00',value:70}],bodyFat:[{value:99}],leanMass:[{value:1}]}}},activity:{daily:[{date:'2025-01-01',activeEnergyKcal:400,basalEnergyKcal:1600}],workouts:[{activeEnergyKcal:300}]}});
test('imports only weight, not scale composition',()=>{const r=parseHealthExport(fixture());assert.deepEqual(r.weights,[{measured_at:'2025-01-01T11:00:00.000Z',weight_kg:70,source:'health_export_kit'}]);});
test('energy avoids workout double count',()=>{assert.equal(recordedEnergy(parseHealthExport(fixture()).energy[0]),2000)});
test('missing energy remains null',()=>{const f=fixture();delete f.activity.daily[0].basalEnergyKcal;assert.equal(recordedEnergy(parseHealthExport(f).energy[0]),null)});
test('deduplicates equivalent timestamps',()=>{const f=fixture();f.additional.body.readings.bodyMass.push({time:'2025-01-01T11:00:00Z',value:70});assert.equal(parseHealthExport(f).weights.length,1)});
test('rejects conflicting readings',()=>{const f=fixture();f.additional.body.readings.bodyMass.push({time:'2025-01-01T11:00:00Z',value:71});assert.throws(()=>parseHealthExport(f),/Conflicting/)});
test('rejects incorrect units',()=>{const f=fixture();f.additional.body.units.bodyMass='lb';assert.throws(()=>parseHealthExport(f),/units/)});
test('rejects invalid day',()=>{const f=fixture();f.activity.daily[0].date='2025-02-30';assert.throws(()=>parseHealthExport(f),/date/)});
test('does not fabricate missing weights',()=>{const f=fixture();delete f.additional;assert.deepEqual(parseHealthExport(f).weights,[])});

test('imports completed sessions on a partial export day and retains the coverage of daily aggregates',()=>{
 const doc=fixture();
 Object.assign(doc.meta,{rangeStart:'2025-01-01T03:00:00Z',rangeEnd:'2025-01-02T11:00:00Z',exportedAt:'2025-01-02T11:00:14Z'});
 doc.activity.daily.push({date:'2025-01-02',steps:250,activeEnergyKcal:100});
 doc.activity.workouts=[
   {type:'Running',start:'01-02 05:43:00',end:'01-02 06:15:03',durationSec:1923,distanceKm:6.158},
   {type:'Running',start:'01-02 08:00:00',end:'01-02 08:15:00'},
 ];
 doc.sleep={sessions:[{start:'01-01 22:00:00',end:'01-02 04:30:00',asleepSec:22500}]};
 const result=parseHealthExport(doc);
 assert.deepEqual(result.energy.map(row=>row.coverage),['unknown','partial']);
 const workouts=result.observations.filter(row=>row.kind==='workout');
 assert.equal(workouts.length,1);
 assert.equal(workouts[0].local_date,'2025-01-02');
 assert.equal(workouts[0].data.distanceKm,6.158);
 assert.equal(result.observations.find(row=>row.kind==='sleep').local_date,'2025-01-02');
 assert.equal(result.observations.find(row=>row.kind==='movement').data.coverage,'partial');
});
