const assert = require('node:assert/strict');
const {test} = require('node:test');
const Study = require('../study.js');

const task = {id:'math', name:'Math', color:'#145c44', timerMode:'pomodoro',
  settings:{focusDuration:1,shortBreak:1,longBreak:3,sessionsBeforeLongBreak:4,soundMode:'silent'}};

test('countdown is capped at its deadline and does not include paused time', () => {
  const active = Study.begin('focus',task,'focus',100000);
  Study.pause(active,115000);
  assert.equal(Study.elapsed(active,160000),15000);
  active.runningSince = 175000;
  const data = {sessions:{}};
  assert.equal(Study.record(data,active,300000),60);
  assert.equal(Object.values(data.sessions).flat()[0].duration,60);
  Study.record(data,active,300000);
  assert.equal(Object.values(data.sessions).flat().length,1);
});

test('midnight splits actual study segments and an interrupted break saves no minutes', () => {
  const start = new Date(2026,0,1,23,59).getTime();
  const active = Study.begin('late',task,'countup',start);
  const data = {sessions:{}};
  assert.equal(Study.record(data,active,start+120000),120);
  assert.equal(data.sessions['2026-01-01'][0].startTime,'23:59');
  assert.equal(data.sessions['2026-01-01'][0].duration,60);
  assert.equal(data.sessions['2026-01-02'][0].startTime,'00:00');
  assert.equal(data.sessions['2026-01-02'][0].duration,60);
  const breakTimer = Study.begin('rest',task,'longBreak',start);
  assert.equal(Study.record(data,breakTimer,start+10000),0);
  assert.equal(Study.phaseDuration(task,'longBreak'),180000);
});

test('backup validates legacy records before merge and ignores live timer state', () => {
  const date = '2026-02-28';
  const saved = {tasks:[task], sessions:{[date]:[{id:'one',taskId:'math',duration:60,startTime:'08:41'}]}, active:{}};
  const valid = Study.backup(saved);
  assert.equal(valid.active,undefined);
  assert.equal(valid.sessions[date][0].duration,60);
  assert.throws(() => Study.backup({...saved,schemaVersion:100}));
  assert.throws(() => Study.backup({...saved,sessions:{'2026-02-29':saved.sessions[date]}}));
  assert.throws(() => Study.backup({...saved,sessions:{[date]:[...saved.sessions[date],...saved.sessions[date]]}}));
  assert.throws(() => Study.backup({...saved,sessions:{[date]:[{...saved.sessions[date][0],duration:-60}]}}));
  assert.throws(() => Study.backup({...saved,tasks:[{...task,settings:{focusDuration:-1}}]}));
});

test('backup validates clocks, stamp types and bounded session spans', () => {
  const date = '2026-12-25', t = Date.parse(date);
  const read = (row = {}, checks = {}) => Study.backup({tasks:[{...task, untimed:true}], checks,
    sessions:{[date]:[{id:'record', taskId:'math', startTime:'9:07:59', duration:60, ...row}]}});
  for (const startTime of ['24:00', '9:60', '23:59:60']) assert.throws(() => read({startTime}));
  for (const value of [true, '60', 1440, -1]) assert.throws(() => read({}, {sleep:{[date]:value}}));
  const valid = read({segments:[[t,t+60000]]}, {math:{[date]:true}, wake:{[date]:0.001}});
  assert.equal(valid.sessions[date][0].startTime, '09:07');
  assert.equal(valid.checks.math[date], true);
  assert.throws(() => read({segments:[[8e15,8e15+60000]]}));
  assert.throws(() => read({duration:604800, segments:[[t,t+604800000]]}));
  assert.throws(() => read({duration:Number.MAX_SAFE_INTEGER}));
});

test('backup merge retains existing tasks, archived tasks and records without duplicates', () => {
  const date = '2026-02-28';
  const base = Study.backup({tasks:[task],sessions:{},deletedTasks:{physics:{name:'Archived',color:'#123456'}}});
  const incoming = Study.backup({tasks:[{...task,name:'Other'},{...task,id:'physics'}],
    sessions:{[date]:[{id:'hello',taskId:'physics',duration:60,startTime:'08:41'}]}});
  assert.equal(Study.merge(base,incoming),1);
  assert.equal(Study.merge(base,incoming),0);
  assert.equal(base.tasks.length,1);
  assert.equal(base.tasks[0].name,'Math');
  assert.equal(base.deletedTasks.physics.name,'Archived');
});

test('a completed focus is recorded before rest and ignores duplicate events', () => {
  const draft = {tasks:[task], sessions:{}, active:null, nextBreak:null, pomodoros:{}};
  const now = new Date(2026,0,2,10).getTime();
  const command = (action, at, expectedId, id) => Study.transition(draft,action,{now:now+at,expectedId,id,taskId:task.id});
  assert.equal(command('start',0,null,'session1').action,'start');
  assert.equal(command('start',1000,null,'concurrent'),undefined);
  assert.equal(draft.active.id,'session1');
  assert.equal(command('tick',60000,'session1').recorded,60);
  assert.equal(draft.nextBreak.phase,'shortBreak');
  assert.equal(command('tick',60001,'session1'),undefined);
  assert.equal(command('start',61000,null,'break1').action,'start');
  assert.equal(command('tick',121000,'break1').recorded,0);
  assert.equal(Object.values(draft.sessions).flat().length,1);
});

test('the fourth focus offers a long break and skipping it keeps all records', () => {
  const draft = {tasks:[task],sessions:{},active:null,nextBreak:null,pomodoros:{math:3}};
  const start = new Date(2026,0,2,10).getTime();
  Study.transition(draft,'start',{expectedId:null,taskId:task.id,id:'four',now:start});
  Study.transition(draft,'tick',{expectedId:'four',taskId:task.id,now:start+60000});
  assert.equal(draft.nextBreak.phase,'longBreak');
  Study.transition(draft,'reset',{expectedId:null,taskId:task.id,now:start+60001});
  assert.equal(draft.nextBreak,null);
  assert.equal(Object.values(draft.sessions).flat()[0].duration,60);
});

test('pie slices combine sessions by task and fill exactly 100% of the circle', () => {
  const stats = Study.taskSlices([
    {taskId:'physics', duration:30},
    {taskId:'math', duration:20},
    {taskId:'math', duration:40},
    {taskId:'ignored', duration:0},
  ], row => ({name:row.taskId,color:'#223344'}));
  assert.equal(stats.total,90);
  assert.deepEqual(stats.slices.map(({name,duration}) => [name,duration]),[['math',60],['physics',30]]);
  assert.equal(stats.slices[0].from,0);
  assert.equal(stats.slices[0].to,stats.slices[1].from);
  assert.equal(stats.slices[1].to,100);
  assert.notEqual(stats.slices[0].color,stats.slices[1].color);
  assert.deepEqual(Study.taskSlices([],() => ({})),{total:0,slices:[]});
});
