const { test } = require('node:test');
const assert = require('node:assert/strict');
const Study = require('../study.js');
const Planner = require('../ui/model.js');
function simulate() {
  const db = Planner.defaults(),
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
  const source = Planner.defaults();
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
