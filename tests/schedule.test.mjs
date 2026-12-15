import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptationStatus,monday,newestWeeks,scheduleWeek,sessionTitle,weekDays} from '../src/domain/schedule.ts';
import {painFromDiary,recoveryNote} from '../src/domain/recovery-note.mjs';

const day='2026-12-14';
const run={date:day,kind:'coach',title:'Corrida',original:'Corrida',blocks:[],metrics:{},observations:[],reasons:[]};
const week={id:'week',starts_on:day,ends_on:'2026-12-20',revision:2,sessions:[run,{...run,kind:'strength_placeholder',title:'Força'},{...run,kind:'rest',title:'Descanso'}]};
const workout={source:'health_export_kit',kind:'workout',external_id:'1',local_date:day,data:{type:'running',distanceKm:4}};
const base={id:'base-v1',base_id:'base',effective_on:day,revision:1,document:{name:'Ficha habitual'}};
const routine=[{weekday:1,base_id:'base',effective_on:day}];
const empty={weeks:[week],updates:[],messages:[],workouts:[workout],reviews:[],baseVersions:[base],routine,adaptationRequests:[]};
const request={id:'request',week_id:'week',session_index:1,session_date:day,base_version_id:base.id,reason:'Pouco tempo'};
const proposal={id:'proposal',week_id:'week',document:{kind:'weekly_plan',revision:1,sessions:[{id:'adaptation',adaptation_request_id:request.id,objective:'Força reduzida'}]}};
const approval={plan_id:proposal.id,session_id:'adaptation',decision:'approved'};
test('latest SisRUN revision supplies the agenda and preserves the week and each of its days',()=>{
  const previous={...week,id:'previous',revision:1};
  assert.deepEqual(newestWeeks([week,previous]),[week]);
  assert.equal(monday('2026-12-20'),day);
  assert.equal(weekDays(day).at(-1),week.ends_on);
  assert.equal(scheduleWeek(previous,{...empty,weeks:[week,previous]},day)[0].superseded,true);
});
test('a same-day observation stays unassociated until the athlete links it and tracking remains per session',()=>{
  const rows=scheduleWeek(week,empty,day);
  assert.equal(rows[0].state,'awaiting_link');
  assert.equal(rows[0].actual,undefined);
  assert.equal(sessionTitle(rows[1]),'Ficha habitual');
  assert.equal(rows[2].active,false);
  const data={...empty,updates:[
    {id:1,week_id:week.id,session_index:0,state:'postponed'},
    {id:9,week_id:week.id,session_index:0,state:'partial',workout_id:workout.external_id,workout_source:workout.source},
    {id:10,week_id:week.id,session_index:1,state:'cancelled'},
  ]};
  const tracked=scheduleWeek(week,data,day);
  assert.equal(tracked[0].state,'partial');
  assert.equal(tracked[0].actual,workout);
  assert.equal(tracked[1].active,false);
});
test('each adaptation needs its own approval and its precise transport receipt',()=>{
  const get=(messages=[],reviews=[])=>scheduleWeek(week,{...empty,messages,reviews,adaptationRequests:[request]},day)[1];
  assert.match(adaptationStatus(get().adaptation),/aguardando elaboração/);
  assert.equal(sessionTitle(get([proposal])),'Ficha habitual');
  assert.equal(sessionTitle(get([proposal],[approval])),'Força reduzida');
  const receipt={week_id:week.id,document:{kind:'distribution_receipt',athlos_receipt:proposal.id,session_id:'other',hypertro_receipt:'confirmed'}};
  assert.equal(get([proposal,receipt],[approval]).adaptation.received,false);
  assert.equal(get([proposal,{...receipt,document:{...receipt.document,session_id:'adaptation'}}],[approval]).adaptation.received,true);
});
test('subjective sleep and disposition are preserved without triggering a pain recommendation',()=>{
  assert.equal(painFromDiary(recoveryNote('',{'Sono percebido':'Bom',Disposição:'Regular'})),'');
  assert.equal(painFromDiary(recoveryNote('Desconforto no joelho',{'Local da dor':'Joelho'})),'Desconforto no joelho');
  assert.equal(painFromDiary('Nota anterior'),'Nota anterior');
});
