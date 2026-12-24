const { test } = require('node:test');
const assert = require('node:assert/strict');
const Study = require('../study.js');
const Planner = require('../ui/model.js');
function fixture() {
  const d = Planner.defaults();
  d.tasks.push({
    id: 'daystudy-0',
    name: '试验',
    color: '#118899',
    timerMode: 'pomodoro',
    settings: { focusDuration: 45, shortBreak: 5 },
  });
  return d;
}
test('new installs and empty backups have no placeholder tasks', () => {
  const d = Planner.defaults();
  assert.deepEqual(d.tasks, []);
  assert.deepEqual(Study.backup(d).tasks, []);
});
function simulate() {
  const db = fixture(),
    t0 = new Date(2026, 11, 23, 22).getTime();
  function send(action, t) {
    return Study.transition(db, action, {
      expectedId: db.active?.id || null,
      taskId: db.tasks[0].id,
      id: 'session' + t,
      now: t0 + t,
    });
  }
  send('start', 0);
  return { db, send };
}
test('record threshold applies once before crossing midnight or saving', () => {
  const { db, send } = simulate();
  assert.equal(send('stop', 4999).recorded, 0);
  assert.equal(Planner.collect(db).length, 0);
  send('start', 10000);
  assert.equal(send('stop', 15000).recorded, 5);
});
test('late resume cannot add idle time after the pause deadline', () => {
  const { db, send } = simulate();
  send('pause', 12000);
  assert.equal(send('tick', 191999), undefined);
  const result = send('start', 192000);
  assert.equal(result.timeout, true);
  assert.equal(result.recorded, 12);
  assert.equal(db.active, null);
  assert.equal(db.nextBreak, null);
  assert.equal(send('tick', 300000), undefined);
  assert.equal(Planner.collect(db).length, 1);
});
test('resuming clears timeout and early completion gives one break', () => {
  const { db, send } = simulate();
  send('pause', 8100);
  send('start', 10100);
  assert.equal(db.active.pauseDeadline, undefined);
  assert.equal(send('complete', 202000).recorded, 200);
  assert.equal(db.nextBreak.phase, 'shortBreak');
  send('start', 202100);
  assert.equal(send('stop', 208100).recorded, 0);
  assert.equal(Planner.seconds(Planner.collect(db)), 200);
});
test('calendar, hourly distribution and overnight schedules use local time', () => {
  assert.deepEqual(Planner.bounds('2024-02-11', 'month'), ['2024-02-01', '2024-02-29']);
  assert.deepEqual(Planner.bounds('2026-01-01', 'week'), ['2025-12-29', '2026-01-04']);
  assert.deepEqual(Planner.hourly([{ startTime: '19:50', duration: 1800 }]).slice(19, 21), [600, 1200]);
  const item = { start: '22:00', end: '03:30', enabled: true };
  assert.equal(Planner.scheduleEnd(item, new Date(2026, 11, 23, 23)), +new Date(2026, 11, 24, 3, 30));
  assert.equal(Planner.scheduleEnd(item, new Date(2026, 11, 24, 3, 30)), 0);
});
test('backup merge preserves groups and keeps imported schedules disabled', () => {
  const source = fixture();
  source.groups.push({ id: 'math', name: '数学', color: '#0088dd', ids: ['daystudy-0'], chain: true });
  source.schedules.push({ id: 'bedtime', start: '23:00', end: '06:00', enabled: true });
  const target = Planner.defaults(),
    backup = Study.backup(source);
  Study.merge(target, backup);
  Study.merge(target, backup);
  assert.deepEqual(target.groups, source.groups);
  assert.equal(target.schedules[0].enabled, false);
  assert.equal(target.schedules.length, 1);
  source.schedules[0].end = 'not a time';
  assert.throws(() => Study.backup(source));
});
test('midnight mode splits records at 04:00 only when enabled', () => {
  for (const midnight of [true, false]) {
    const d = fixture();
    d.midnight = midnight;
    const start = new Date(2026, 11, 24, 3, 59, 50).getTime();
    Study.transition(d, 'start', { expectedId: null, taskId: d.tasks[0].id, id: 'late', now: start });
    Study.transition(d, 'stop', { expectedId: 'late', taskId: d.tasks[0].id, id: 'end', now: start + 30000 });
    assert.equal(Planner.seconds(d.sessions['2026-12-23'] || []), midnight ? 10 : 0);
    assert.equal(Planner.seconds(d.sessions['2026-12-24']), midnight ? 20 : 30);
  }
});
test('backup retains existing task names, reminder and event dates', () => {
  const d = fixture();
  Object.assign(d.tasks[0], { name: '复变', reminder: '12:20', hideAfter: true });
  d.tasks.push({ ...d.tasks[0], name: '物理', id: 'daystudy-1' });
  d.events.push({ id: 'date-1', date: '2027-01-01', name: '考试', created: '2026-12-23' });
  const clean = Study.backup(d);
  assert.deepEqual(
    clean.tasks.map((t) => t.name),
    ['复变', '物理'],
  );
  assert.equal(clean.tasks[0].reminder, '12:20');
  assert.equal(clean.tasks[0].hideAfter, true);
  assert.equal(clean.events[0].created, '2026-12-23');
});

test('sleep stamps use the evening date and cannot overwrite a night already recorded', () => {
  const db = Planner.defaults();
  const before = new Date(2026, 11, 24, 17, 59);
  const evening = new Date(2026, 11, 24, 18);
  const morning = new Date(2026, 11, 25, 7, 59);
  assert.equal(Planner.logStamp(db, 'sleep', before), false);
  assert.equal(Planner.logStamp(db, 'sleep', evening), true);
  assert.equal(Planner.stampDay('sleep', morning), '2026-12-24');
  assert.equal(Planner.logStamp(db, 'sleep', morning), false);
  assert.equal(db.checks.sleep['2026-12-24'], 1080);
  assert.equal(Planner.sleepWindow(new Date(2026, 11, 25, 8)), false);
  assert.equal(Planner.logStamp(db, 'wake', morning), true);
  assert.equal(db.checks.wake['2026-12-25'], 479);
});
test('a midnight stamp is preserved through backup', () => {
  const db = Planner.defaults();
  assert.equal(Planner.logStamp(db, 'sleep', new Date(2027, 0, 1, 0, 0)), true);
  assert.equal(Math.floor(Study.backup(db).checks.sleep['2026-12-31']), 0);
});
