import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSisrun,semanticSisrun} from '../src/domain/sisrun.mjs';

const doc=[
  'Pessoa Fictícia',
  'Semana: 29/12/2025 até 04/01/2026',
  'Data Modalidade Tipo Intensidade Distância Percurso',
  'Seg Musculação', '29/12',
  'Corrida Ter', '30/12',
  'Intervalado 11.123456789 Plano',
  '1. Aquecer por 1.250m - Intensidade Z2 - Leve (Pace: 06:05 a',
  '06:23 min/km | Velocidade: 9,40 a 9,87 km/h)',
  '2. Repetir 3x',
  '- Correr por 750m - Intensidade Z4 - Forte (Pace: 04:50 a 05:04 min/km | Velocidade: 11,84 a 12,41 km/h)',
  '- Descansar por 1\'45\'\' - caminhada',
  '3. Repetir 2x',
  '- Correr por 3min - Intensidade Z3 - Moderado',
  '- Correr por 1min - Intensidade Z1 - Muito Leve - caminhada ou trote bem leve',
  '4. Desaquecer por 1km - Intensidade Z2 - Leve',
  'Descrição: Controle o esforço nos blocos.',
  'Esta é uma observação sintética em duas linhas.',
  'Tempo Mínimo: 55:12',
  '( | )',
  'Tempo Máximo: 1:02:40',
  'Corrida Ter','30/12','Treino adicionado automaticamente na sincronização.',
  'Data Modalidade Tipo Intensidade Distância Percurso',
  'Qui Natação','01/01 Treino adicionado automaticamente na sincronização.',
  'Qui','01/01','Treino adicionado automaticamente na sincronização.',
  'Corrida Sex','02/01','Rodagem 9.5 Km Plano','1. Correr por 9.5km - Intensidade Z2 - Leve',
  'Dom DAY OFF','04/01','Legendas','Rodapé sintético',
].join('\n');

test('SisRUN table preserves rollover, both layout orders, decimal precision and structured intervals',()=>{
  const parsed=parseSisrun(doc,'PESSOA FICTICIA');
  assert.deepEqual(parsed.reasons,[]);
  assert.equal(parsed.starts_on,'2025-12-29');
  assert.equal(parsed.ends_on,'2026-01-04');
  const workout=parsed.sessions[1];
  assert.deepEqual(workout.metrics.planned_distance,{decimal:'11.123456789',unit:null,original:'11.123456789'});
  assert.equal(workout.metrics.minimum_duration_seconds,3312);
  assert.equal(workout.metrics.maximum_duration_seconds,3760);
  assert.equal(workout.blocks[0].distance.decimal,'1250');
  assert.deepEqual(workout.blocks[0].pace,{from:'06:05',to:'06:23',unit:'min/km'});
  assert.deepEqual(workout.blocks[0].speed,{from:'9.40',to:'9.87',unit:'km/h'});
  assert.equal(workout.blocks[0].intensity,'Leve');
  assert.deepEqual(workout.blocks.filter(block=>block.kind==='repeat').map(block=>block.count),[3,2]);
  assert.equal(workout.blocks[1].steps[1].duration_seconds,105);
  assert.equal(workout.blocks[2].steps[1].role,'recovery');
  assert.equal(workout.observations.length,2);
  assert.equal(parsed.sessions[5].metrics.planned_distance.unit,'km');
  assert.equal(parsed.sessions[6].kind,'rest');
});

test('SisRUN table validates athlete, weekday, footer and ambiguous sync markers',()=>{
  assert.ok(parseSisrun(doc,'Outra pessoa').reasons.includes('athlete_mismatch'));
  assert.ok(parseSisrun(doc.replace('Qui Natação','Sex Natação'),'Pessoa Fictícia').reasons.includes('invalid_session_date'));
  assert.ok(parseSisrun(doc.replace('Legendas','Fim'),'Pessoa Fictícia').reasons.includes('missing_table_footer'));
  assert.ok(parseSisrun(doc.replace('Descrição:', 'Treino adicionado automaticamente na sincronização.\nDescrição:'),'Pessoa Fictícia').reasons.includes('ambiguous_sync_marker'));
});

test('explicit sync rows of known or omitted modalities never participate in the semantic prescription',()=>{
  const complete=parseSisrun(doc,'Pessoa Fictícia');
  const withoutSync=parseSisrun(doc.replace(/Corrida Ter\n30\/12\nTreino adicionado automaticamente na sincronização\.\n|Qui Natação\n01\/01 Treino adicionado automaticamente na sincronização\.\n|Qui\n01\/01\nTreino adicionado automaticamente na sincronização\.\n/g,''),'Pessoa Fictícia');
  assert.deepEqual(complete.sessions.filter(item=>item.kind==='synced').map(item=>item.metrics.modality),['corrida','natacao',null]);
  assert.deepEqual(semanticSisrun(complete),semanticSisrun(withoutSync));
});
