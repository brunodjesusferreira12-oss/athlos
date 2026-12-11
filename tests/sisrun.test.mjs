import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseSisrun,semanticSisrun} from '../src/domain/sisrun.mjs';

const fixture=readFileSync(new URL('../integrations/fixtures/sisrun/semana-sintetica.txt',import.meta.url),'utf8');
const athlete='Pessoa Sintetica';

test('SisRUN preserves repeat structure, exact decimals, and origins',()=>{
  const week=parseSisrun(fixture,athlete);
  assert.deepEqual(week.reasons,[]);
  assert.equal(week.starts_on,'2026-12-14');
  const [running,,,synced]=week.sessions;
  assert.deepEqual(week.sessions.map(item=>item.kind),['coach','strength_placeholder','rest','synced']);
  assert.equal(running.metrics.planned_distance.decimal,'6.123456');
  assert.equal(synced.metrics.executed_distance.decimal,'4.87654');
  assert.equal(running.metrics.minimum_duration_seconds,2100);
  assert.equal(running.metrics.maximum_duration_seconds,2880);
  assert.deepEqual(running.blocks.map(block=>block.kind),['aquecimento','repeat','desaquecimento']);
  assert.equal(running.blocks[0].distance.decimal,'1000');
  assert.equal(running.blocks[1].count,2);
  assert.equal(running.blocks[1].steps[0].zone,'Z4');
  assert.equal(running.blocks[1].steps[1].duration_seconds,140);
  assert.ok(running.original.includes('Desaquecimento'));
});

test('SisRUN flags unidentified owners and ambiguous or malformed prescriptions',()=>{
  assert.ok(parseSisrun(fixture,'Outra pessoa').reasons.includes('athlete_mismatch'));
  assert.ok(parseSisrun(fixture.replace('20/12/2026','32/12/2026'),athlete).reasons.includes('invalid_week'));
  assert.ok(parseSisrun(fixture.replace('16/12/2026 - Descanso','14/12/2026 - Descanso'),athlete).reasons.includes('conflicting_sessions'));
  assert.ok(parseSisrun(fixture.replace('Descanso','Atividade desconhecida'),athlete).reasons.includes('unknown_session'));
  assert.ok(parseSisrun(fixture.replace('Repetir 2 vezes:','Repetir duas vezes talvez'),athlete).reasons.includes('unrecognized_coach_lines'));
});

test('SisRUN ignores synced-only changes when determining prescription revisions',()=>{
  const baseline=semanticSisrun(parseSisrun(fixture,athlete));
  assert.deepEqual(baseline,semanticSisrun(parseSisrun(fixture.replace('4,87654','5,321'),athlete)));
  assert.notDeepEqual(baseline,semanticSisrun(parseSisrun(fixture.replace('6,123456','6,123457'),athlete)));
});

test('holds stated pace, speed, zone and observations without substituting derived metrics',()=>{
  const sample=fixture.replace('Percurso: Pista',[
    'Percurso: Pista','Pace: 4:45–5:10 min/km','Velocidade: 11,6–12,6 km/h','Zona: Z4',
  ].join('\n'));
  const {sessions,reasons}=parseSisrun(sample,athlete);
  assert.deepEqual(reasons,[]);
  assert.equal(sessions[0].metrics.pace,'4:45–5:10 min/km');
  assert.equal(sessions[0].metrics.velocidade,'11,6–12,6 km/h');
  assert.equal(sessions[0].metrics.zona,'Z4');
  assert.match(sessions[0].observations[0],/esforço dentro da faixa prevista/);
  assert.equal(sessions[3].kind,'synced');
  assert.equal(sessions[3].metrics.planned_distance,undefined);
});
