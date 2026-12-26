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
test('pause automatically resumes at its deadline without recording or changing sessions', () => {
  const { db, send } = simulate();
  const session = db.active;
  send('pause', 12000);
  assert.equal(send('tick', 191999), undefined);
  assert.deepEqual(send('tick', 192000), { action: 'start', autoResumed: true });
  assert.equal(db.active, session);
  assert.equal(session.runningSince, session.startedAt + 192000);
  assert.equal(session.updatedAt, session.runningSince);
  assert.equal(session.pauseDeadline, undefined);
  assert.equal(db.nextBreak, null);
  assert.equal(send('tick', 300000), undefined);
  assert.equal(Planner.collect(db).length, 0);
  assert.equal(send('stop', 300000).recorded, 120);
  const t = session.startedAt;
  assert.deepEqual(Planner.collect(db)[0].segments, [[t, t + 12000], [t + 192000, t + 300000]]);
});
test('late wake-up caps resumed focus at its natural end and completes only once', () => {
  const { db, send } = simulate();
  const start = db.active.startedAt;
  send('pause', 3000);
  const result = send('tick', 3600000);
  assert.equal(result.natural, true);
  assert.equal(result.recorded, 2700);
  assert.equal(Planner.collect(db)[0].endedAt, start + 2880000);
  assert.equal(send('tick', 3600001), undefined);
  assert.equal(db.pomodoros[db.tasks[0].id], 1);
  assert.equal(db.nextBreak.phase, 'shortBreak');
  send('start', 3600100);
  send('pause', 3610100);
  assert.equal(send('tick', 3810100).autoResumed, true);
  assert.equal(send('tick', 4080100).recorded, 0);
  assert.equal(Planner.seconds(Planner.collect(db)), 2700);
});
test('count-up accepts delayed notification actions and excludes each pause exactly once', () => {
  const { db, send } = simulate();
  send('reset', 1);
  db.tasks[0].timerMode = 'countup';
  db.pauseMinutes = 1;
  send('start', 1000);
  send('pause', 2000);
  assert.equal(send('start', 72000).autoResumed, true);
  assert.equal(send('pause', 73000).action, 'pause');
  assert.equal(send('stop', 136000).recorded, 15);
  assert.equal(Planner.collect(db)[0].segments.length, 3);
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
test('hourly distribution uses saved focus segments instead of filling pause gaps', () => {
  const base = new Date(2026, 11, 24, 19, 50).getTime();
  assert.deepEqual(
    Planner.hourly([{duration: 120, startTime: '19:50', segments: [
      [base, base + 10 * 60000],
      [base + 60 * 60000, base + 80 * 60000],
    ]}]).map(Math.round).slice(19, 22),
    [600, 600, 600],
  );
  assert.deepEqual(
    Planner.hourly([{duration: 600, startTime: '23:55', segments: [
      [new Date(2026, 11, 24, 23, 55).getTime(), new Date(2026, 11, 25, 0, 5).getTime()],
    ]}]).map(Math.round).slice(23).concat(Planner.hourly([{duration: 600, startTime: '23:55', segments: [
      [new Date(2026, 11, 24, 23, 55).getTime(), new Date(2026, 11, 25, 0, 5).getTime()],
    ]}]).map(Math.round).slice(0, 1)),
    [300, 300],
  );
});
test('plot helpers format durations and normalize overnight check-ins', () => {
  assert.equal(Planner.plotDuration(59), '59分钟');
  assert.equal(Planner.plotDuration(60), '1小时');
  assert.equal(Planner.plotDuration(65), '1小时5分钟');
  assert.equal(Planner.plotDuration(213), '3小时33分钟');
  assert.equal(Planner.checkMinutes(0.001, true), 1440);
  assert.equal(Planner.checkMinutes(19 * 60 + 11, true), 1151);
  assert.equal(Planner.checkMinutes(19, true), 1440 + 19);
  assert.equal(Planner.clockLabel((23 * 60 + 45)), '23:45');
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

test('monthly check-in averages skip missing days and keep midnight', () => {
  const missing = [null, null, null];
  assert.equal(Planner.meanCheckTime(missing), null);
  const wake = [...missing, Planner.checkMinutes(0.001, false), null, 420];
  assert.equal(Planner.meanCheckTime(wake), '03:30');
  assert.equal(Planner.plotStart(wake, false, true), 1);
  assert.equal(Planner.plotScale([null, 0, 7], true).min, 0);
  assert.equal(Planner.meanCheckTime([1430, null, Planner.checkMinutes(10, true)]), '00:00');
  assert.equal(Planner.meanCheckTime([null, 1395, 1425, null, 1410, 1385]), '23:24');
});

test('hourly chart starts at the first hour with focus time', () => {
  const evening = Planner.hourly([{ startTime: '19:50', duration: 1800 }]);
  assert.equal(Planner.plotStart(evening, true, false), 19);
  assert.equal(Planner.plotStart([0, 0, 0, 0, 5], false, false), 2);
  assert.equal(Planner.plotStart([], true, false), 0);
  assert.equal(Planner.plotStart([1, 0, 0, 0, 5], true, false), 0);
});
