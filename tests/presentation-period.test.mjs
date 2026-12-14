import assert from 'node:assert/strict';
import test from 'node:test';
import {chartBuckets,resolvePeriod,rowsInWindow} from '../src/domain/presentation-period.mjs';

test('calendar month stops on the reference day and compares an adjacent equal window',()=>{
  const period=resolvePeriod('2026-12-11','month','','');
  assert.deepEqual(period,{start:'2026-12-01',end:'2026-12-11',days:11,valid:true,previousEnd:'2026-11-30',previousStart:'2026-11-20'});
});
test('custom time windows require valid explicit dates and support spans over one year',()=>{
  const valid=(from,to)=>resolvePeriod('2026-12-11','custom',from,to).valid;
  assert.equal(valid('2026-12-10','2026-12-02'),false);
  assert.equal(valid('2026-02-30','2026-12-02'),false);
  assert.equal(valid('2026-12-01','2026-12-12'),false);
  assert.equal(valid('1899-12-01','2026-12-10'),false);
  assert.equal(valid('2024-12-01','2026-12-10'),true);
  assert.equal(valid('2026-12-01','2026-12-10'),true);
});
test('long periods aggregate only observed values, using metric-specific semantics',()=>{
  const input=[{date:'2026-02-02',value:0},{date:'2026-02-05',value:10},{date:'2026-04-03',value:8}];
  assert.equal(resolvePeriod('2026-12-14','28','','').start,'2026-11-17');
  assert.equal(resolvePeriod('2026-12-14','all','','').previousStart,null);
  assert.deepEqual(chartBuckets(input,365,'sum'),{group:'mês',points:[{date:'2026-02-02',value:10},{date:'2026-04-03',value:8}]});
  assert.deepEqual(chartBuckets(input,365,'avg').points.map(x=>x.value),[5,8]);
  assert.equal(chartBuckets(input,365,'latest').points[0].date,'2026-02-05');
  assert.deepEqual(chartBuckets(input,null,'sum'),{group:null,points:input});
});
test('period projections retain gaps and do not introduce placeholder observations',()=>{
  const rows=[{local_date:'2026-12-03'},{local_date:'2026-12-11'}];
  assert.deepEqual(rowsInWindow(rows,'2026-12-01','2026-12-10'),[rows[0]]);
});
