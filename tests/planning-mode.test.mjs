import test from 'node:test';
import assert from 'node:assert/strict';
import {planningIntake} from '../src/integrations/planning-mode.ts';

const fixture='a'.repeat(64);
const another='b'.repeat(64);
const now=Date.parse('2026-12-12T16:00:00Z');
const owner='00000000-0000-4000-8000-000000000001';
const realOwner='00000000-0000-4000-8000-000000000002';
const baseline={
  ATHLOS_SISRUN_ENABLED:'true',
  ATHLOS_WEEKLY_PLAN_ENABLED:'true',
  ATHLOS_SUPABASE_SERVER_KEY:'placeholder',
  NEXT_PUBLIC_SUPABASE_URL:'http://localhost:54321',
  ATHLOS_PLANNING_INGEST_MODE:'synthetic',
  ATHLOS_SISRUN_SYNTHETIC_OWNER_ID:owner,
  ATHLOS_SISRUN_SYNTHETIC_TOKEN:'a'.repeat(32),
  ATHLOS_SISRUN_SYNTHETIC_ATHLETE_NAME:'Pessoa sintetica',
  ATHLOS_SISRUN_SYNTHETIC_SHA256:fixture,
  ATHLOS_WEEKLY_PLAN_SYNTHETIC_OWNER_ID:owner,
  ATHLOS_WEEKLY_PLAN_SYNTHETIC_TOKEN:'b'.repeat(32),
  ATHLOS_WEEKLY_PLAN_SYNTHETIC_SHA256:another,
};
const run=(patch={},receiver='SISRUN')=>planningIntake(receiver,{...baseline,...patch},now);

test('planning intake fails closed and synthetic hashes and credentials are separated by route',()=>{
  assert.equal(run({ATHLOS_PLANNING_INGEST_MODE:''}),null);
  assert.equal(run({ATHLOS_SISRUN_ENABLED:'false'}),null);
  assert.equal(run({ATHLOS_SISRUN_SYNTHETIC_SHA256:'bad-hash'}),null);
  assert.equal(run({ATHLOS_WEEKLY_PLAN_SYNTHETIC_TOKEN:baseline.ATHLOS_SISRUN_SYNTHETIC_TOKEN}),null);
  assert.equal(run({ATHLOS_SISRUN_OWNER_ID:owner}),null);
  assert.equal(run({ATHLOS_WEEKLY_PLAN_TOKEN:baseline.ATHLOS_SISRUN_SYNTHETIC_TOKEN}),null);
  assert.equal(run({ATHLOS_REAL_IMPORTS_ENABLED:'true'}),null);
  assert.equal(run().owner,owner);
  assert.ok(run().allows(fixture));
  assert.ok(!run().allows(another));
  assert.ok(run({},'WEEKLY_PLAN').allows(another));
  assert.ok(!run({},'WEEKLY_PLAN').allows(fixture));
});

test('production synthetic mode requires a current bounded test window',()=>{
  const window=expiry=>run({VERCEL:'1',VERCEL_ENV:'production',ATHLOS_PLANNING_SYNTHETIC_UNTIL:expiry});
  assert.equal(window(''),null);
  assert.equal(window('2026-12-12T16:00:00Z'),null);
  assert.equal(window('2026-12-12T18:00:01Z'),null);
  assert.equal(window('2026-12-12T16:30:00-03:00'),null);
  assert.equal(window('2026-12-12T16:30:00Z').mode,'synthetic');
});

test('a configured synthetic Preview window closes while the same deployment is still live',()=>{
  const expiry='2026-12-12T16:30:00Z';
  const preview={...baseline,VERCEL_ENV:'preview',ATHLOS_PLANNING_SYNTHETIC_UNTIL:expiry};
  assert.equal(planningIntake('SISRUN',preview,now)?.mode,'synthetic');
  assert.equal(planningIntake('SISRUN',preview,Date.parse(expiry)),null);
  assert.equal(planningIntake('SISRUN',{...preview,ATHLOS_PLANNING_SYNTHETIC_UNTIL:''},now),null);
  assert.equal(planningIntake('SISRUN',{...preview,ATHLOS_PLANNING_SYNTHETIC_UNTIL:'2026-12-12T18:00:01Z'},now),null);
});

test('real planning requires production, explicit enablement, and real credentials independent of allowlists',()=>{
  const real={ATHLOS_PLANNING_INGEST_MODE:'real',ATHLOS_REAL_IMPORTS_ENABLED:'true',
    ATHLOS_SISRUN_OWNER_ID:realOwner,ATHLOS_SISRUN_TOKEN:'c'.repeat(32),ATHLOS_SISRUN_ATHLETE_NAME:'Pessoa autorizada'};
  assert.equal(run(real),null);
  assert.equal(run({...real,VERCEL_ENV:'preview'}),null);
  assert.equal(run({...real,VERCEL_ENV:'production',ATHLOS_REAL_IMPORTS_ENABLED:'false',
    ATHLOS_PREVIEW_APPROVED_SHA256:fixture}),null);
  const selected=run({...real,VERCEL_ENV:'production',ATHLOS_PREVIEW_APPROVED_SHA256:fixture});
  assert.equal(selected.mode,'real');
  assert.equal(selected.owner,realOwner);
  assert.equal(selected.token,real.ATHLOS_SISRUN_TOKEN);
  assert.ok(selected.allows(another));
});

test('the assisted pilot accepts one authorized SisRUN file during a production window',()=>{
  const pilot={VERCEL_ENV:'production',ATHLOS_PLANNING_INGEST_MODE:'pilot',ATHLOS_REAL_IMPORTS_ENABLED:'false',
    ATHLOS_SISRUN_OWNER_ID:realOwner,ATHLOS_SISRUN_TOKEN:'c'.repeat(32),ATHLOS_SISRUN_ATHLETE_NAME:'Pessoa autorizada',
    ATHLOS_SISRUN_PILOT_SHA256:fixture,ATHLOS_PLANNING_PILOT_UNTIL:'2026-12-12T16:30:00Z'};
  const enabled=run(pilot);
  assert.equal(enabled.mode,'pilot');
  assert.equal(enabled.owner,realOwner);
  assert.ok(enabled.allows(fixture));
  assert.ok(!enabled.allows(another));
  assert.equal(run({...pilot,VERCEL_ENV:'preview'}),null);
  assert.equal(run({...pilot,ATHLOS_SISRUN_ENABLED:'false'}),null);
  assert.equal(run({...pilot,ATHLOS_PLANNING_PILOT_UNTIL:'2026-12-12T16:00:00Z'}),null);
  assert.equal(run({...pilot,ATHLOS_PLANNING_PILOT_UNTIL:'2026-12-12T18:00:01Z'}),null);
  assert.equal(run({...pilot,ATHLOS_SISRUN_PILOT_SHA256:`${fixture},${another}`}),null);
  assert.equal(run({...pilot,ATHLOS_SISRUN_OWNER_ID:owner}),null);
  assert.equal(run({...pilot,ATHLOS_SISRUN_TOKEN:baseline.ATHLOS_SISRUN_SYNTHETIC_TOKEN}),null);
  assert.equal(run({...pilot,ATHLOS_WEEKLY_PLAN_OWNER_ID:realOwner,ATHLOS_WEEKLY_PLAN_TOKEN:'d'.repeat(32)},'WEEKLY_PLAN'),null);
});

test('recurring SisRUN is isolated from weekly and legacy intake and rejects shared credentials',()=>{
  const recurring={VERCEL_ENV:'production',ATHLOS_PLANNING_INGEST_MODE:'sisrun_recurring',
    ATHLOS_REAL_IMPORTS_ENABLED:'false',ATHLOS_SISRUN_OWNER_ID:realOwner,ATHLOS_SISRUN_TOKEN:'c'.repeat(32),
    ATHLOS_SISRUN_ATHLETE_NAME:'Pessoa autorizada',ATHLOS_WEEKLY_PLAN_OWNER_ID:realOwner,ATHLOS_WEEKLY_PLAN_TOKEN:'d'.repeat(32)};
  assert.equal(run(recurring)?.mode,'sisrun_recurring');
  assert.ok(run(recurring)?.allows(another));
  assert.equal(run(recurring,'WEEKLY_PLAN'),null);
  assert.equal(run({...recurring,VERCEL_ENV:'preview'}),null);
  assert.equal(run({...recurring,ATHLOS_SISRUN_ENABLED:'false'}),null);
  assert.equal(run({...recurring,ATHLOS_SISRUN_OWNER_ID:owner}),null);
  assert.equal(run({...recurring,ATHLOS_HEALTH_TOKEN:recurring.ATHLOS_SISRUN_TOKEN}),null);
  const weekly={...recurring,ATHLOS_WEEKLY_PLAN_PRODUCTION_ENABLED:'true'};
  assert.equal(run(weekly,'WEEKLY_PLAN')?.mode,'weekly_production');
  assert.equal(run({...weekly,VERCEL_ENV:'preview'},'WEEKLY_PLAN'),null);
  assert.equal(run({...weekly,ATHLOS_WEEKLY_PLAN_TOKEN:weekly.ATHLOS_SISRUN_TOKEN},'WEEKLY_PLAN'),null);
});
