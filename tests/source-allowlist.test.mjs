import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceAllows,previewAllows} from '../src/integrations/server.ts';

test('authorizing production history for a source retains pilot restrictions for other routes and all Preview routes',()=>{
  const fixture='a'.repeat(64);
  const historical='b'.repeat(64);
  const production={VERCEL:'1',VERCEL_ENV:'production',ATHLOS_REAL_IMPORTS_ENABLED:'false',
    ATHLOS_PREVIEW_APPROVED_SHA256:fixture,ATHLOS_HEALTH_PRODUCTION_ENABLED:'true'};
  assert.ok(sourceAllows(historical,'HEALTH',production));
  assert.ok(sourceAllows(fixture,'HYPERTRO',production));
  assert.ok(!sourceAllows(historical,'HYPERTRO',production));
  assert.ok(!sourceAllows(historical,'REPORTS',production));
  assert.ok(!previewAllows(historical,production));
  assert.ok(!sourceAllows(historical,'HEALTH',{...production,VERCEL_ENV:'preview'}));
});
