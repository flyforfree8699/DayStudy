const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const uid = () => crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
const today = () => Study.localDate();
const pad = (n) => String(n).padStart(2, '0');
const timeText = (s) =>
  [...(s >= 3600 ? [Math.floor(s / 3600)] : []), Math.floor(s / 60) % 60, Math.floor(s) % 60]
    .map(pad)
    .join(':');
const duration = (s) =>
  s < 60 ? s + '秒' : (s >= 3600 ? Math.floor(s / 3600) + '小时' : '') + (Math.floor(s / 60) % 60) + '分钟';
const { shift, bounds, collect, seconds } = Planner;
const NATIVE = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins.TimerNotifier : null;
const colors = [
  '#7991c6',
  '#22a8df',
  '#ffa1bc',
  '#7cccc7',
  '#a08ac9',
  '#fa5246',
  '#c88e60',
  '#738290',
  '#ec708b',
  '#488dc4',
];
const names = { tasks: '待办', groups: '待办集', lock: '锁机', stats: '统计数据', mine: '我的' };
const icons = {
  tasks: 'M4 6h16M4 18h16',
  groups: 'M4 4h16M13 9h7M4 15h16M13 20h7',
  contrast: 'M12 2C2 13 3 21 12 22C21 21 22 13 12 2ZM12 4V21Q1 18 12 4Z',
  stats: 'M10 3A9 9 0 1 0 21 14H10Z M14 2V10H22A9 9 0 0 0 14 2Z',
  mine: 'M12 3a4 4 0 1 0 .01 0 M4 21v-3a8 6 0 0 1 16 0v3Z',
  plus: 'M3 12h18M12 3v18',
  more: 'M12 4h.01M12 12h.01M12 20h.01',
  pin: 'M20 10Q20 16 12 21Q4 16 4 10a8 8 0 0 1 16 0M12 6v5h3',
  medal: 'M6 7L4 3h16l-2 4M12 7a7 7 0 1 0 .01 0M12 11l3 3-3 3-3-3z',
  check: 'M3 12l6 6L21 6',
  close: 'M5 5l14 14M19 5L5 19',
  help: 'M12 2a10 10 0 1 0 .01 0M9 9a3 3 0 1 1 4 3q-1 0-1 2M12 17h.01',
  empty:
    'M2 11h7q3 6 6 0h7v10H2ZM2 11l5-5h10l5 5M7 9h10M8 16l1 1m0-1-1 1m7-1 1 1m0-1-1 1M11 19q1-1.5 2 0M12 3V1M7 3L5.5 1.5M17 3l1.5-1.5',
  bell: 'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zm6 3q2 3 4 0',
  palette: 'M12 2a10 10 0 1 0 0 20c4 0-1-7 4-7s6-1 6-5q-1-7-10-8M6 11h.1M9 7h.1M14 6h.1M18 10h.1',
  blocked: 'M3 3l18 18M6 6v12a2 2 0 0 0 2 2h7M10 3h6q2 0 2 2v10M11 17h2',
  photo: 'M3 3h18v18H3ZM3 17l6-6 4 4 3-3 5 5M15 7h.1',
  alarm: 'M4 14a8 8 0 1 1 16 0 8 8 0 1 1-16 0M2 6l4-4m16 4-4-4m-6 8v5l3 1',
  moon: 'M19 16A9 9 0 0 1 8 4a9 9 0 1 0 11 12M17 3v6m-3-3h6',
  search: 'M3 10a7 7 0 1 1 14 0 7 7 0 1 1-14 0m12 5 6 6',
  arrow: 'M21 12H3m7-7-7 7 7 7',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  settings:
    'M10 2h4l1 3 3-1 3 4-2 3v2l2 3-3 4-3-1-1 3h-4l-1-3-3 1-3-4 2-3v-2L3 8l3-4 3 1ZM12 9a3 3 0 1 0 .01 0',
  shirt: 'M8 3q4 6 8 0l6 4-3 5-2-1v10H7V11l-2 1-3-5Z',
  sort: 'M3 10l5-6v16m13-6-5 6V4',
  book: 'M5 3h14v18H5q-3-2 0-5h14M9 8h6M9 11h6',
  target: 'M20 12a8 8 0 1 1-8-8M16 12a4 4 0 1 1-4-4M12 12l9-9M17 3v4h4',
  list: 'M4 3v18M2 6h4M2 12h4M2 18h4M10 5h11M10 12h8M10 19h6',
  bars: 'M5 20V9M12 20V4M19 20v-7',
  leaf: 'M4 19Q1 8 19 4Q21 17 4 19L15 9',
  pause: 'M7 4v16M17 4v16',
  play: 'M6 3v18l14-9Z',
  stop: 'M3 3H21V21H3Z',
  reset: 'M12 1L9 5l4 3M10 5a8 8 0 1 1-6 6',
  sun: 'M12 7a5 5 0 1 0 .01 0M12 1v2M12 21v2M1 12h2M21 12h2M4 4l2 2M18 18l2 2M18 6l2-2M4 20l2-2',
  music: 'M10 17V5l9-2v12M10 17a3 3 0 1 1-3-3h3M19 15a3 3 0 1 1-3-3h3',
  expand: 'M3 10V3h7M14 3h7v7M21 14v7h-7M3 14v7h7M9 15l-6 6M15 9l6-6',
  layout: 'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
  share: 'M13 4H4v17h16v-8M10 14L21 3h-6M21 3v6',
  download: 'M12 2v13l5-5M12 15l-5-5M3 16v5h18v-5',
  calendar: 'M3 5h18v16H3ZM3 10h18M8 3v4M16 3v4M9 15h6M12 12v6',
  cloud: 'M6 19a5 5 0 0 1-1-10 7 7 0 0 1 14 1 4.5 4.5 0 0 1 0 9Z',
  clock: 'M12 2a10 10 0 1 0 .01 0M12 6v6l4 3',
  phone: 'M10 3H21V21H10ZM6 6H3v5M3 15v4h3',
};
function icon(id) {
  if (id === 'lock')
    return '<svg aria-hidden="true" class="ic lock" viewBox="0 0 24 24"><path stroke="none" fill="currentColor" fill-rule="evenodd" d="M5 9V7a7 7 0 0 1 14 0v2q3 0 3 3v9q0 3-3 3H5q-3 0-3-3v-9q0-3 3-3ZM8 9h8V7a4 4 0 1 0-8 0ZM10.7 16.8v2.5a1.3 1.3 0 0 0 2.6 0v-2.5a2.85 2.85 0 1 0-2.6 0Z"/></svg>';

  return `<svg aria-hidden="true" class="ic ${id}" viewBox="0 0 24 24"><path d="${icons[id]}"/></svg>`;
}
function btn(action, label, cls = '', aria = '') {
  return `<button type="button" class="${cls}" data-act="${esc(action)}" ${aria ? 'aria-label="' + esc(aria) + '"' : ''}>${label}</button>`;
}
const ib = (act, i, title) => btn(act, icon(i), 'icon', title);
const row = (label, html) => `<label class="row">${label}${html}</label>`;
const field = (id, label, value, min = 1, max = 180) =>
  row(label, `<input id="${id}" type="number" min="${min}" max="${max}" value="${value}" required>`);
const modal = $('#modal'),
  main = $('main');
let noticeTimer;
function toast(message) {
  const box = $('#notice');
  box.textContent = message;
  box.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (box.hidden = true), 2400);
  if (modal.open) modal.append(box);
}
function resetModal() {
  if (modal.matches('.dsReward')) modal.removeAttribute('aria-label');
  if (modal.matches('.stampMenu')) {
    modal.style.removeProperty('left');
    modal.style.removeProperty('top');
    modal.style.removeProperty('--point');
  }
  modal.oninput = null;
  modal.back = null;
  modal.childBack = null;
  modal.afterSave = null;
  modal.onsubmit = null;
  if (modal.contains($('#notice'))) document.body.append($('#notice'));
}
function closeModal() {
  resetModal();
  modal.close();
  modal.innerHTML = '';
  modal.style.removeProperty('animation');
  modal.inPrefs = false;
}
function popup(title, html, submit, cls = '') {
  // Keep the same top-layer dialog and backdrop throughout a settings visit.
  const enteringPrefs = /\b(settingsPage|strictPanel|colorPage|otherPrefs)\b/.test(cls);
  const reuse = modal.open && (enteringPrefs || modal.inPrefs);
  const back = reuse && cls !== modal.className && modal.childBack?.();
  if (reuse) {
    resetModal();
    modal.style.animation = 'none';
    if (back) {
      modal.back = back;
      if (submit) modal.afterSave = back;
    }
  } else closeModal();
  modal.className = cls;
  modal.inPrefs = enteringPrefs || (reuse && cls !== 'detailPanel');
  modal.innerHTML = `<form><div class="bar"><strong>${esc(title)}</strong>${submit ? '<button aria-label="保存" class="icon">' + icon('check') + '</button>' : ''}${ib('close', 'close', '关闭')}</div><div class="body">${html}</div></form>`;
  modal.onsubmit = (e) => {
    e.preventDefault();
    if (submit) submit();
  };
  if (!reuse) modal.showModal();
  else modal.focus({ preventScroll: true });
  modal.scrollTop = 0;
}
function info(title, html) {
  popup(
    '',
    `<b>${esc(title)}</b><div class="copy">${html}</div>${btn('close', '确定', 'okay')}`,
    null,
    'info',
  );
}
modal.oncancel = (e) => {
  e.preventDefault();
  dismiss();
};
modal.onclick = (e) => {
  if (e.target === modal) dismiss();
};
function read() {
  const raw = localStorage.getItem(Study.KEY);
  if (!raw) return Planner.defaults();
  const saved = JSON.parse(raw);
  if (!Array.isArray(saved?.tasks) || !saved.sessions || Array.isArray(saved.sessions))
    throw Error('数据异常');
  return { ...Planner.defaults(), ...saved, pauseMinutes: saved.pauseMinutes || 3 };
}
let data;
try {
  data = read();
} catch {
  data = Planner.defaults();
  toast('无法读取已有数据，已禁止覆盖');
}
const taskById = (id) => data.tasks.find((t) => t.id === id);
const describe = (r) =>
  taskById(r.taskId) ||
  data.deletedTasks[r.taskId] || { name: r.name || '已归档', color: Study.color(r.color) };
async function change(fn) {
  function write() {
    const next = read(),
      result = fn(next);
    if (result !== undefined) localStorage.setItem(Study.KEY, JSON.stringify(next));
    data = next;
    return result;
  }
  try {
    return navigator.locks ? await navigator.locks.request(Study.KEY, write) : write();
  } catch (e) {
    console.warn(e);
    toast('无法保存，请检查本机存储');
  }
}
async function save(fn) {
  const form = modal.firstChild,
    afterSave = modal.afterSave;
  const ok = await change((d) => {
    if (afterSave && modal.firstChild !== form) return;
    fn(d);
    return true;
  });
  if (ok) {
    if (afterSave) {
      if (modal.firstChild === form) afterSave();
      if (tab !== 'mine') render();
      return ok;
    }
    closeModal();
    render();
  }
  return ok;
}
function dismiss() {
  if ($('.tipLayer')) return $('.tipLayer').remove();
  if (modal.back) return modal.back();

  if (!modal.matches('.paused,.stopPanel') || matchMedia('(prefers-reduced-motion: reduce)').matches)
    return closeModal();
  if (modal.classList.contains('leaving')) return;
  const form = modal.firstChild;
  modal.classList.add('leaving');
  setTimeout(() => {
    if (modal.firstChild === form) closeModal();
  }, 145);
}
const actions = { close: dismiss };
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const [act, ...args] = el.dataset.act.split(':');
  if (Object.hasOwn(actions, act))
    Promise.resolve(actions[act](...args)).catch((err) => {
      console.error(err);
      toast('操作失败，请检查设置');
    });
});

function toggle(id, value) {
  return '<input id="' + id + '" type="checkbox" ' + (value ? 'checked' : '') + '>';
}
