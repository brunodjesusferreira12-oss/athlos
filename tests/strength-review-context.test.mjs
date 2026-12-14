import test from 'node:test';
import assert from 'node:assert/strict';
import {strengthReviewContext} from '../src/domain/strength-review-context.ts';

test('review context values are dated, preserve gaps, and avoid double-counting strength sessions',()=>{
  const today='2026-12-14';
  const strength={kind:'workout',local_date:'2026-12-12',started_at:'2026-12-12T12:00:00Z',ended_at:'2026-12-12T12:40:00Z',
    source:'hypertro',data:{type:'Strength Training',durationSec:2400,volumeKg:400}};
  const rows=[strength,{...strength,source:'health_export_kit',data:{type:'Strength Training',durationSec:2400}},
    {source:'health_export_kit',kind:'workout',local_date:'2026-12-01',data:{type:'Running',distanceKm:6}},
    {kind:'sleep',local_date:'2026-12-13',data:{asleepSec:24000}},
    {kind:'sleep',local_date:today,data:{asleepSec:null}},
    {kind:'sleep',local_date:'2026-12-15',data:{asleepSec:30000}}];
  const context=strengthReviewContext(today,rows,[{local_date:today,fatigue:3,exertion:null,discomfort:null}]);
  assert.deepEqual(context.recovery_last_observed_day,{sleep:'2026-12-13',hrv:null,resting_hr:null,diary:today});
  assert.deepEqual(context.training_load.map(row=>[row.days,row.observed_sessions,row.duration_minutes,row.duration_samples,
    row.run_distance_km,row.strength_volume_kg]),[[7,1,40,1,null,400],[28,2,40,1,6,400]]);
  assert.equal(strengthReviewContext(today,[],[]).training_load[0].duration_minutes,null);
});
