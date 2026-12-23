const mobileStudy = typeof module === 'object' ? require('../study.js') : Study;
// Local calendar arithmetic. Dates in backups are local calendar days.
const Planner = (() => {
  const date = mobileStudy.localDate;
  const noon = (d) => new Date(d + 'T12:00:00');
  function shift(d, by, unit = 'day') {
    const t = noon(d);
    if (unit === 'month') t.setMonth(t.getMonth() + by, 1);
    else if (unit === 'year') t.setFullYear(t.getFullYear() + by, 0, 1);
    else t.setDate(t.getDate() + by * (unit === 'week' ? 7 : 1));
    return date(t);
  }
  function bounds(d, unit) {
    if (unit === 'week') {
      const start = shift(d, -((noon(d).getDay() + 6) % 7));
      return [start, shift(start, 6)];
    }
    if (unit === 'month') {
      const start = d.slice(0, 7) + '-01';
      return [start, shift(shift(start, 1, 'month'), -1)];
    }
    if (unit === 'year') return [d.slice(0, 4) + '-01-01', d.slice(0, 4) + '-12-31'];
    return [d, d];
  }
  function collect(db, start = '', end = '9999-12-31') {
    return Object.keys(db.sessions)
      .sort()
      .filter((k) => k >= start && k <= end)
      .flatMap((k) => db.sessions[k].map((row) => ({ ...row, date: k })));
  }
  const seconds = (rows) => rows.reduce((n, row) => n + row.duration, 0);
  function hourly(rows) {
    const values = Array(24).fill(0);
    for (const r of rows) {
      const [h, m, s = 0] = r.startTime.split(':').map(Number);
      let offset = h * 3600 + m * 60 + s,
        left = Math.min(r.duration, 86400 - offset);
      while (left > 0) {
        const i = Math.floor(offset / 3600);
        const part = Math.min(left, 3600 - (offset % 3600));
        values[i] += part;
        left -= part;
        offset += part;
      }
    }
    return values;
  }
  function streak(db, day) {
    const days = Object.keys(db.sessions)
      .filter((k) => db.sessions[k].some((r) => r.duration > 0))
      .sort();
    const seen = new Set(days);
    let current = seen.has(day) ? day : shift(day, -1),
      count = 0;
    while (seen.has(current)) {
      count++;
      current = shift(current, -1);
    }
    return { count, days: days.length };
  }
  function scheduleEnd(item, now) {
    if (!item.enabled || item.start === item.end) return 0;
    const start = new Date(now),
      end = new Date(now);
    start.setHours(...item.start.split(':').map(Number), 0, 0);
    end.setHours(...item.end.split(':').map(Number), 0, 0);
    if (item.end < item.start) {
      if (now < start) start.setDate(start.getDate() - 1);
      else end.setDate(end.getDate() + 1);
    }
    return start <= now && end > now ? +end : 0;
  }
  function defaults() {
    const tasks = ['复变', '物理'].map((name, i) => ({
      name,
      id: 'daystudy-' + i,
      timerMode: 'pomodoro',
      cover: ['#369fa9', '#aa5879'][i],
      color: ['#ff8c9e', '#8acfc9'][i],
      settings: { focusDuration: 45, shortBreak: 5, soundMode: 'silent' },
      createdAt: new Date().toISOString(),
    }));
    return {
      pauseMinutes: 3,
      tasks,
      sessions: {},
      deletedTasks: {},
      goals: [],
      active: null,
      nextBreak: null,
      pomodoros: {},
      groups: [],
      checks: {},
      interruptions: [],
      schedules: [],
      events: [],
    };
  }
  return { bounds, shift, collect, seconds, hourly, streak, scheduleEnd, defaults };
})();
if (typeof module === 'object') module.exports = Planner;
