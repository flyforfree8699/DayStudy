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
      if (r.segments?.length) {
        for (const [start, end] of r.segments) {
          for (let cursor = start; cursor < end;) {
            const local = new Date(cursor);
            const offset = local.getTimezoneOffset();
            let next = Math.min(end, cursor + 3600000 -
              (local.getMinutes() * 60000 + local.getSeconds() * 1000 + local.getMilliseconds()));
            // A timezone offset may change before the next nominal hour (e.g. a half-hour DST shift).
            if (new Date(next - 1).getTimezoneOffset() !== offset) {
              let lo = cursor, hi = next - 1;
              while (hi - lo > 1) {
                const mid = lo + Math.floor((hi - lo) / 2);
                if (new Date(mid).getTimezoneOffset() === offset) lo = mid;
                else hi = mid;
              }
              next = hi;
            }
            values[local.getHours()] += (next - cursor) / 1000;
            cursor = next;
          }
        }
        continue;
      }
      // Legacy records have no pause boundaries. Keep the previous approximation.
      if (!/^([01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(r.startTime)) continue;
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
  function plotStart(points, bars, clock, annual) {
    if (annual) return 5;
    const first = points.findIndex(clock ? Number.isFinite : (n) => n > 0);
    return Math.max(0, first - (bars ? 0 : 2));
  }
  function meanCheckTime(minutes) {
    const real = minutes.filter(Number.isFinite);
    return real.length ? clockLabel(real.reduce((sum, n) => sum + n, 0) / real.length) : null;
  }
  function plotScale(points, clock = false, sleep = false) {
    const valid = points.filter(Number.isFinite);
    const min = clock && valid.length ? Math.max(0, Math.floor(Math.min(...valid)) - 2) : sleep ? 20 : 0;
    const peak = Math.max(min, ...valid);
    const roundTo = !clock && peak > 50 ? 10 : 1;
    // Keep six original tick positions, with a little room above the tallest value.
    const tick = Math.max(1, Math.ceil(((peak - min) * 1.05) / (5 * roundTo)) * roundTo);
    return { min, tick };
  }
  function plotDuration(minutes) {
    const total = Math.floor(minutes);
    if (total < 60) return total + '分钟';
    const remainder = total % 60;
    return Math.floor(total / 60) + '小时' + (remainder ? remainder + '分钟' : '');
  }
  function checkMinutes(value, sleep) {
    if (!Number.isFinite(value) || value <= 0 || value >= 1440) return null;
    const minute = Math.floor(value);
    return sleep && minute < 480 ? minute + 1440 : minute;
  }
  function clockLabel(minutes) {
    const n = Math.round(minutes) % 1440;
    return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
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
  // A sleep check-in after midnight belongs to the preceding evening.
  function stampDay(kind, time) {
    const day = date(time);
    return kind === 'sleep' && time.getHours() < 8 ? shift(day, -1) : day;
  }
  function sleepWindow(time) {
    return time.getHours() >= 18 || time.getHours() < 8;
  }
  function logStamp(d, kind, time) {
    if (!['wake', 'sleep'].includes(kind) || (kind === 'sleep' && !sleepWindow(time))) return false;
    const key = stampDay(kind, time);
    const checks = (d.checks[kind] ??= {});
    if (checks[key]) return false;
    // The backup format uses zero for an absent value.
    checks[key] = Math.max(0.001, time.getHours() * 60 + time.getMinutes());
    return true;
  }
  function defaults() {
    return {
      pauseMinutes: 3,
      tasks: [],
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
  return {
    bounds,
    shift,
    collect,
    seconds,
    hourly,
    plotStart,
    meanCheckTime,
    plotScale,
    plotDuration,
    checkMinutes,
    clockLabel,
    streak,
    scheduleEnd,
    stampDay,
    sleepWindow,
    logStamp,
    defaults,
  };
})();
if (typeof module === 'object') module.exports = Planner;
