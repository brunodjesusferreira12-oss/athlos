import assert from 'node:assert/strict';
import test from 'node:test';
import {resolvePeriod,rowsInWindow} from '../src/domain/presentation-period.mjs';

test('calendar month stops on the reference day and compares an adjacent equal window',()=>{
  const period=resolvePeriod('2026-12-11','month','','');
  assert.deepEqual(period,{start:'2026-12-01',end:'2026-12-11',days:11,valid:true,previousEnd:'2026-11-30',previousStart:'2026-11-20'});
});
test('custom time windows reject reversed, invalid, future and unbounded dates',()=>{
  const valid=(from,to)=>resolvePeriod('2026-12-11','custom',from,to).valid;
  assert.equal(valid('2026-12-10','2026-12-02'),false);
  assert.equal(valid('2026-02-30','2026-12-02'),false);
  assert.equal(valid('2026-12-01','2026-12-12'),false);
  assert.equal(valid('2024-12-01','2026-12-10'),false);
  assert.equal(valid('2026-12-01','2026-12-10'),true);
});
test('period projections retain gaps and do not introduce placeholder observations',()=>{
  const rows=[{local_date:'2026-12-03'},{local_date:'2026-12-11'}];
  assert.deepEqual(rowsInWindow(rows,'2026-12-01','2026-12-10'),[rows[0]]);
});
