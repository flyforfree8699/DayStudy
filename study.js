/* Data and timer rules shared by the web page and its regression tests. */
const Study = (() => {
  const KEY = 'study_pomodoro_data';
  const MODES = new Set(['pomodoro', 'countdown', 'countup']);
  const ALERTS = new Set(['silent', 'vibrate', 'ring']);
  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const isId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value)
    && !['__proto__', 'constructor', 'prototype'].includes(value);
  const isName = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 200;
  const color = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : '#6366f1';
  const bounded = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  const pad = n => String(n).padStart(2, '0');

  function localDate(date = new Date()) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  function validDate(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      localDate(new Date(value + 'T12:00:00')) === value;
  }

  function taskSettings(task) {
    const options = task?.settings || {};
    const minutes = (value, max, fallback) => bounded(value, 1, max) ? value : fallback;
    return {
      focusDuration: minutes(options.focusDuration, 180, 45),
      shortBreak: minutes(options.shortBreak, 60, 10),
      longBreak: minutes(options.longBreak, 120, 15),
      sessionsBeforeLongBreak: minutes(options.sessionsBeforeLongBreak, 12, 4),
      duration: minutes(options.duration, 480, 30),
      soundMode: ALERTS.has(options.soundMode) ? options.soundMode : options.soundOn === false ? 'silent' : 'ring'
    };
  }

  function firstPhase(task) {
    return task?.timerMode === 'countup' ? 'countup'
      : task?.timerMode === 'countdown' ? 'countdown' : 'focus';
  }

  function phaseDuration(task, phase) {
    const settings = taskSettings(task);
    const setting = { focus: 'focusDuration', shortBreak: 'shortBreak', longBreak: 'longBreak', countdown: 'duration' };
    return (settings[setting[phase]] || 0) * 60000;
  }

  function begin(id, task, phase, now) {
    return {id, task: {...task, settings: taskSettings(task)}, phase, durationMs: phaseDuration(task, phase),
      startedAt: now, runningSince: now, elapsedMs: 0, intervals: []};
  }

  function elapsed(active, now) {
    const total = active.elapsedMs + (active.runningSince === null ? 0 : Math.max(0, now - active.runningSince));
    return active.durationMs ? Math.min(active.durationMs, total) : total;
  }

  function pause(active, now) {
    if (active.runningSince === null) return;
    const total = elapsed(active, now);
    const end = active.runningSince + (total - active.elapsedMs);
    if (end > active.runningSince && !isBreak(active.phase)) active.intervals.push([active.runningSince, end]);
    active.elapsedMs = total;
    active.runningSince = null;
  }

  function isBreak(phase) {
    return phase === 'shortBreak' || phase === 'longBreak';
  }

  function record(data, active, now) {
    pause(active, now);
    const days = new Map();
    for (const [start, end] of active.intervals) {
      for (let cursor = start; cursor < end;) {
        const date = new Date(cursor);
        const early=data.midnight && date.getHours()<4;
        const key = early? localDate(new Date(date.getFullYear(),date.getMonth(),date.getDate()-1)):localDate(date);
        const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + (early?0:1),data.midnight?4:0).getTime();
        const next = Math.min(end, midnight > cursor ? midnight : end);
        const day = days.get(key) || {ms: 0, first: cursor, last: next, segments: []};
        day.ms += next - cursor;
        day.last = next;
        day.segments.push([cursor, next]);
        days.set(key, day);
        cursor = next;
      }
    }
    let total = 0;
    let accumulatedMs = 0;
    for (const [date, day] of days) {
      accumulatedMs += day.ms;
      const rounded = Math.floor(accumulatedMs / 1000);
      const duration = rounded - total;
      total = rounded;
      if (duration === 0) continue;
      const start = new Date(day.first);
      const id = active.id + '-' + date;
      const sessions = data.sessions[date] ||= [];
      if (sessions.some(session => session.id === id)) continue;
      sessions.push({id, taskId: active.task.id, name: active.task.name, color: color(active.task.color),
        phase: active.phase, duration, startTime: pad(start.getHours()) + ':' + pad(start.getMinutes()),
        startedAt: day.first, endedAt: day.last, segments: day.segments});
    }
    return total;
  }

  function finishTimer(draft, active, now, natural){
    const recorded = elapsed(active, now) < 5000 ? 0 : record(draft, active, now);
    draft.active = null;
    draft.nextBreak = null;
    if(natural && active.phase === 'focus'){
      const count = (draft.pomodoros[active.task.id] || 0) + 1;
      draft.pomodoros[active.task.id] = count;
      draft.nextBreak = {taskId: active.task.id,
        phase: count % active.task.settings.sessionsBeforeLongBreak === 0 ? 'longBreak' : 'shortBreak'};
    }
    return {action: 'finish', active, natural, recorded};
  }

  function transition(draft, action, {expectedId, taskId, now, id}){
    const active = draft.active;
    if((active?.id || null) !== expectedId) return;
    const autoResumed = active?.runningSince === null && active.pauseDeadline && now >= active.pauseDeadline;
    if(autoResumed){
      // A suspended page may wake long after the deadline. Only the pause itself is excluded.
      active.runningSince = active.updatedAt = active.pauseDeadline;
      delete active.pauseDeadline;
    }
    if(active?.runningSince != null && active.durationMs && elapsed(active, now) >= active.durationMs){
      return finishTimer(draft, active, now, true);
    }
    if(autoResumed && (action === 'tick' || action === 'start')) return {action: 'start', autoResumed: true};
    if(action === 'tick') return;
    if(action === 'start'){
      if(active){
        if(active.runningSince !== null) return;
        delete active.pauseDeadline;
        active.runningSince = now;
        active.updatedAt = now;
      } else {
        const task = draft.tasks.find(task => task.id === taskId);
        if(!task) return;
        const phase = draft.nextBreak?.taskId === task.id ? draft.nextBreak.phase : firstPhase(task);
        draft.active = begin(id, task, phase, now);
      }
      return {action: 'start'};
    }
    if(action === 'pause' && active?.runningSince != null){
      active.updatedAt = now;
      pause(active, now);
      if(draft.pauseMinutes)active.pauseDeadline=now+draft.pauseMinutes*60000;
      return {action: 'pause'};
    }
    if(action === 'complete' && active) return finishTimer(draft,active,now,true);
    if(action === 'stop' && active) return finishTimer(draft, active, now, false);
    if(action === 'reset' && (active || draft.nextBreak?.taskId === taskId)){
      draft.active = null;
      draft.nextBreak = null;
      return {action: 'reset'};
    }
  }

  function requireValue(valid) {
    if (!valid) throw new TypeError('Invalid DayStudy backup');
  }

  function backup(value) {
    requireValue(isObject(value) && (value.schemaVersion === undefined || value.schemaVersion === 1));
    requireValue(Array.isArray(value.tasks) && isObject(value.sessions));
    requireValue(value.deletedTasks === undefined || isObject(value.deletedTasks));
    requireValue(value.goals === undefined || Array.isArray(value.goals));
    const taskIds = new Set();
    const sessionIds = new Set();
    const goalIds = new Set();
    const tasks = value.tasks.map(task => {
      requireValue(isObject(task) && isId(task.id) && !taskIds.has(task.id) && isName(task.name) &&
        MODES.has(task.timerMode) && isObject(task.settings));
      const bounds = task.timerMode === 'pomodoro'
        ? {focusDuration: 180, shortBreak: 60, longBreak: 120, sessionsBeforeLongBreak: 12}
        : task.timerMode === 'countdown' ? {duration: 480} : {};
      for (const [key, max] of Object.entries(bounds)) {
        requireValue(task.settings[key] === undefined || bounded(task.settings[key], 1, max));
      }
      requireValue(task.settings.soundMode === undefined || ALERTS.has(task.settings.soundMode));
      taskIds.add(task.id);
      return {id: task.id, name: task.name, color: color(task.color), timerMode: task.timerMode,
        ...(isId(task.groupId)?{groupId:task.groupId}:{}),kind:['goal','habit'].includes(task.kind)?task.kind:'normal',
        target:bounded(task.target,1,1440)?task.target:60, untimed:task.untimed===true,
        ...(task.groupCover ? {groupCover:color(task.groupCover)} : {}),
        ...(task.hideAfter===true?{hideAfter:true}:{}),
        ...(typeof task.reminder==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(task.reminder)?{reminder:task.reminder}:{}),
        ...(task.cover ? {cover:color(task.cover)} : {}),
        ...(Number.isInteger(task.skinId) && task.skinId >= 0 && task.skinId <= 9 ? {skinId:task.skinId} : {}),
        settings: taskSettings(task), createdAt: typeof task.createdAt === 'string' ? task.createdAt.slice(0, 32) : ''};
    });
    const deletedTasks = Object.fromEntries(Object.entries(value.deletedTasks || {}).map(([id, task]) => {
      requireValue(isId(id) && isObject(task) && isName(task.name));
      return [id, {name: task.name, color: color(task.color)}];
    }));
    const sessions = Object.fromEntries(Object.entries(value.sessions).map(([date, rows]) => {
      requireValue(validDate(date) && Array.isArray(rows));
      return [date, rows.map(row => {
        requireValue(isObject(row) && isId(row.id) && !sessionIds.has(row.id) && isId(row.taskId) &&
          Number.isSafeInteger(row.duration) && row.duration >= 0 && row.duration <= 48 * 3600 &&
          typeof row.startTime === 'string' && /^([01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(row.startTime));
        sessionIds.add(row.id);
        const startTime = row.startTime.split(':', 2).join(':').padStart(5, '0');
        const session = {id: row.id, taskId: row.taskId, duration: row.duration, startTime};
        if (isName(row.name)) session.name = row.name;
        if (row.color !== undefined) session.color = color(row.color);
        if (['focus', 'countdown', 'countup'].includes(row.phase)) session.phase = row.phase;
        if (Number.isSafeInteger(row.startedAt) && Number.isSafeInteger(row.endedAt) && row.endedAt >= row.startedAt) {
          session.startedAt = row.startedAt;
          session.endedAt = row.endedAt;
        }
        if (row.segments !== undefined) {
          requireValue(Array.isArray(row.segments) && row.segments.length > 0);
          let previous = -Infinity, ms = 0;
          session.segments = row.segments.map((pair) => {
            requireValue(Array.isArray(pair) && pair.length === 2 && pair.every((time) =>
              Number.isSafeInteger(time) && time >= Date.UTC(1900, 0) && time < Date.UTC(2101, 0)));
            const [start, end] = pair;
            requireValue(start >= previous && end > start && end - row.segments[0][0] <= 48 * 3600000);
            previous = end;
            ms += end - start;
            return [start, end];
          });
          requireValue(Math.abs(ms / 1000 - row.duration) < 1);
        }
        return session;
      })];
    }));
    const goals = (value.goals || []).map(goal => {
      requireValue(isObject(goal) && isId(goal.id) && !goalIds.has(goal.id) && isName(goal.name) &&
        validDate(goal.createdAt) && (goal.archivedAt === undefined || validDate(goal.archivedAt)) &&
        (goal.recurring === undefined || typeof goal.recurring === 'boolean') &&
        (goal.done === undefined || isObject(goal.done)));
      goalIds.add(goal.id);
      const done = Object.fromEntries(Object.entries(goal.done || {}).filter(([date, finished]) => {
        requireValue(validDate(date) && typeof finished === 'boolean');
        return finished;
      }));
      return {id: goal.id, name: goal.name, createdAt: goal.createdAt, recurring: !!goal.recurring, done,
        ...(goal.archivedAt ? {archivedAt: goal.archivedAt} : {})};
    });
    function items(key,parse){
      const ids=new Set();
      requireValue(value[key]===undefined||Array.isArray(value[key]));
      return (value[key]||[]).map(item=>{
        requireValue(isObject(item)&&isId(item.id)&&!ids.has(item.id));
        ids.add(item.id);
        return {id:item.id,...parse(item)};
      });
    }
    const groups=items('groups',g=>{
      requireValue(isName(g.name)&&Array.isArray(g.ids)&&g.ids.every(isId));
      return {name:g.name,color:color(g.color),chain:g.chain===true,ids:[...new Set(g.ids)].filter(id=>taskIds.has(id))};
    });
    const events=items('events',e=>{
      requireValue(isName(e.name)&&validDate(e.date));
      return {name:e.name,date:e.date,...(validDate(e.created)?{created:e.created}:{}),...(typeof e.note==='string'?{note:e.note.slice(0,80)}:{})};
    });
    const interruptions=items('interruptions',e=>{
      requireValue(['手机消息','临时有事','注意力分散','其他','离开应用'].includes(e.reason)&&validDate(e.date));
      return {reason:e.reason,date:e.date};
    });
    const schedules=items('schedules',s=>{
      const time=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
      requireValue(time(s.start)&&time(s.end)&&s.start!==s.end);
      return {start:s.start,end:s.end,enabled:false};
    });
    const checks={};
    requireValue(value.checks===undefined||isObject(value.checks));
    for(const [id,entries] of Object.entries(value.checks||{})){
      requireValue(isId(id)&&isObject(entries));
      checks[id]={};
      const taskCheck = id !== 'wake' && id !== 'sleep' &&
        (tasks.some(task => task.id === id && task.untimed) || Object.hasOwn(deletedTasks, id));
      for(const [day,result] of Object.entries(entries)){
        requireValue(validDate(day) && ((taskCheck && result === true) ||
          result === 0.001 || (Number.isInteger(result) && result > 0 && result < 1440)));
        checks[id][day]=result;
      }
    }
    const notes={};
    requireValue(value.notes===undefined||isObject(value.notes));
    for(const [id,note] of Object.entries(value.notes||{})){
      requireValue(isId(id)&&typeof note==='string'&&note.length<=800);
      notes[id]=note;
    }
    return {tasks,sessions,deletedTasks,goals,groups,events,checks,interruptions,schedules,notes};
  }

  function merge(data, incoming) {
    const tasks = new Set(data.tasks.map(task => task.id));
    const goals = new Set(data.goals.map(goal => goal.id));
    const ids = new Set(Object.values(data.sessions).flatMap(rows => rows.map(row => row.id)));
    for (const task of incoming.tasks) {
      if (!tasks.has(task.id) && !Object.hasOwn(data.deletedTasks, task.id)) {
        data.tasks.push(task);
      }
    }
    for (const [id, task] of Object.entries(incoming.deletedTasks)) {
      if (!Object.hasOwn(data.deletedTasks, id)) data.deletedTasks[id] = task;
    }
    let added = 0;
    for (const [date, rows] of Object.entries(incoming.sessions)) {
      for (const row of rows) {
        if (ids.has(row.id)) continue;
        (data.sessions[date] ||= []).push(row);
        ids.add(row.id);
        added++;
      }
    }
    for (const goal of incoming.goals) {
      if (!goals.has(goal.id)) data.goals.push(goal);
    }
    for(const key of ['events','groups','schedules','interruptions']){
      const current=data[key]??=[];
      const seen=new Set(current.map(v=>v.id));
      for(const item of incoming[key]||[])if(!seen.has(item.id))current.push(item);
    }
    data.notes={...incoming.notes,...data.notes};
    data.checks??={};
    for(const [id,entries] of Object.entries(incoming.checks||{})){
      data.checks[id]={...entries,...(Object.hasOwn(data.checks,id)?data.checks[id]:{})};
    }
    return added;
  }

  function taskSlices(sessions, describe) {
    const tasks = new Map();
    let total = 0;
    for (const session of sessions) {
      if (!Number.isFinite(session.duration) || session.duration <= 0) continue;
      const entry = tasks.get(session.taskId) || {...describe(session), duration: 0};
      entry.duration += session.duration;
      total += session.duration;
      tasks.set(session.taskId, entry);
    }
    const sorted = [...tasks.values()].sort((a, b) => b.duration - a.duration);
    const preferred = new Set(sorted.map(task => color(task.color).toLowerCase()));
    const used = new Set();
    const alternatives = ['#2b8968','#df8d50','#b75368','#4f86c6','#a477b6','#b08d29','#3d969b','#65599e'];
    let elapsed = 0;
    const slices = sorted.map(task => {
      const original = color(task.color).toLowerCase();
      const sliceColor = used.has(original)
        ? alternatives.find(candidate => !preferred.has(candidate) && !used.has(candidate)) || original
        : original;
      used.add(sliceColor);
      const from = elapsed / total * 100;
      elapsed += task.duration;
      return {...task, color:sliceColor, from, to:elapsed / total * 100};
    });
    return {total, slices};
  }

  return {KEY, localDate, color, bounded, taskSettings, firstPhase, phaseDuration, begin, elapsed, pause, isBreak, record, transition, backup, merge, taskSlices};
})();
if (typeof module === 'object') module.exports = Study;
