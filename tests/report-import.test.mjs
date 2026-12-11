import test from 'node:test';
import assert from 'node:assert/strict';
import {parseChatGPTReport} from '../src/domain/report-import.mjs';

const report = () => ({
  schema_version:1, report_id:'daily-2020-01-01', revision:1, kind:'daily',
  period_start:'2020-01-01', period_end:'2020-01-01',generated_at:'2020-01-02T12:00:00Z',
  title:'Relatório sintético', body:'<texto preservado para renderização escapada>',
  indicators:{resting_hr:{value:null,unit:'bpm'}}, gaps:['Dados insuficientes'],
  recommendations:[],provenance:[{source:'fixture',scope:'teste'}],
});
test('validates and projects versioned reports without changing missing values',()=>{
  const value = parseChatGPTReport({...report(),user_id:'untrusted'});
  assert.equal(value.indicators.resting_hr.value,null);
  assert.equal(value.body,report().body);
  assert.equal(value.user_id,undefined);
  assert.equal(value.generated_at,'2020-01-02T12:00:00.000Z');
});
test('rejects unsupported versions, bad dates, invalid indicator values and revisions',()=>{
  for (const changes of [
    {schema_version:2},{revision:0},{period_start:'2020-02-30'},
    {generated_at:'2020-01-02T12:00:00+03:00'},{indicators:{steps:{value:'900',unit:'steps'}}},
    {gaps:[{unknown:true}]},
  ]) assert.throws(()=>parseChatGPTReport({...report(),...changes}),/Invalid/);
});
