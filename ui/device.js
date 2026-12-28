function lockPage() {
  return `<div class="lockFeed">
 ${btn('breathe', icon('leaf') + '<span>小憩<small>放松身心的深呼吸，感受禅修般的宁静</small></span>', 'green')}
 ${btn('quickLock', icon('lock') + '<span>立刻开始快速锁机<small>选择锁机时长，并立即开始锁机</small></span>' + icon('calendar') + icon('lock'), 'coral')}
 ${btn('schedule', icon('plus') + '<span>添加自定义锁机时间段<small>在指定时间范围内锁住手机，不做熬夜手机党</small></span>', 'sky')}
 ${btn('lockSettings', icon('settings') + ' 提升强制性选项 | 锁机设置', 'configure')}
 ${data.schedules.length ? data.schedules.map((s) => btn('schedule:' + s.id, s.start + ' – ' + s.end + '　每天 · ' + (s.enabled ? '已开启' : '已暂停'), 'wide')).join('') : '<div class="empty">' + icon('empty') + '当前没有设置定时锁机' + btn('lockSettings', '锁机是比学霸模式更严格的自控功能') + '</div>'}</div>`;
}
const locked = $('#locked');
let pinPending = false,
  pinCheck = 0;
function lockScreen() {
  if (!data.lock || data.lock.end <= Date.now()) {
    locked.hidden = true;
    return;
  }
  locked.hidden = false;
  const rest = data.lock.rest;
  locked.innerHTML =
    '<h2>' +
    (rest ? '小憩' : '专注锁机') +
    '</h2><small>' +
    esc(data.quote) +
    '</small><div class="breath"><b id="lockTime"></b></div><p id="pinStatus"></p>' +
    (!rest && NATIVE ? btn('pin', '请求系统屏幕固定', 'pinAction') : '') +
    btn('unlock', rest ? '结束小憩' : '提前结束', 'leave');
}
async function pinState() {
  try {
    return !!(await NATIVE?.pinState())?.pinned;
  } catch {
    return false;
  }
}
async function lockTick() {
  if (pinPending) return;
  const now = Date.now();
  if (!data.lock) {
    if (document.hidden || modal.open) return;
    const active = data.schedules.find((s) => Planner.scheduleEnd(s, now) > now && (s.skipUntil || 0) < now);
    if (!active) return;
    return startLock(Planner.scheduleEnd(active, now), false, active.id);
  }
  if (data.lock.end <= now) return unlock(true);
  if (locked.hidden) lockScreen();
  const remain = Math.ceil((data.lock.end - now) / 1000);
  $('#lockTime').textContent = timeText(remain);
  if (data.lock.rest) {
    $('#pinStatus').textContent = remain % 8 >= 4 ? '慢慢吸气' : '缓缓呼气';
    return;
  }
  if (now > pinCheck) {
    pinCheck = now + 1500;
    const pinned = await pinState();
    if (!$('#pinStatus')) return;
    $('#pinStatus').textContent = pinned ? '系统屏幕已固定' : '仅在 DayStudy 内锁定';
    if ($('.pinAction')) $('.pinAction').hidden = pinned;
  }
}
async function startLock(end, rest, scheduleId) {
  if (pinPending) return;
  pinPending = true;
  const ok = await change((d) => {
    if (d.lock) return;
    d.lock = { rest, end, scheduleId };
    return true;
  });
  pinPending = false;
  if (!ok) return;
  closeModal();
  lockScreen();
  guardState();
  lockTick();
  if (!rest && NATIVE && data.pin && !scheduleId) actions.pin();
}
async function unlock(natural = false) {
  if (pinPending || !data.lock) return;
  if (!natural && !data.lock.rest && !confirm('提前结束此次锁机？')) return;
  pinPending = true;
  try {
    if (data.lock.requested && (await pinState()))
      await NATIVE.unpin().catch(() => toast('请按系统提示手动解除屏幕固定'));
    await change((d) => {
      if (!d.lock) return;
      const s = d.schedules.find((s) => s.id === d.lock.scheduleId);
      if (s) s.skipUntil = d.lock.end;
      d.lock = null;
      return true;
    });
    lockScreen();
    guardState();
    render();
  } finally {
    pinPending = false;
  }
}
function schedule(id) {
  const s = data.schedules.find((v) => v.id === id);
  popup(
    '自定义锁机时间段',
    row('开始时间', '<input type="time" required id="startAt" value="' + (s?.start || '22:30') + '">') +
      row('结束时间', '<input type="time" required id="endAt" value="' + (s?.end || '23:30') + '">') +
      row(
        '每天启用',
        '<input type="checkbox" id="enabled" ' + (s?.enabled !== false ? 'checked' : '') + '>',
      ) +
      '<p>在本应用打开时生效。回到应用后会补上剩余时间，系统屏幕固定需要手动确认。</p>' +
      (s ? btn('removeSchedule:' + id, '删除时间段', 'danger') : ''),
    () => {
      const start = $('#startAt').value,
        end = $('#endAt').value,
        enabled = $('#enabled').checked;
      if (start === end) return toast('请选择不同的起止时间');
      save((d) => {
        const item = { start, end, enabled, id: id || uid() };
        if (s) d.schedules = d.schedules.map((v) => (v.id === id ? item : v));
        else d.schedules.push(item);
      });
    },
  );
}
function usageDay(day, icons = true) {
  return NATIVE.usage({
    start: +new Date(day + 'T00:00:00'),
    end: +new Date(shift(day, 1) + 'T00:00:00'),
    icons,
  });
}
const usageColors = ['#a7d6ec','#66bfeb','#dfdbd2','#e9e7fc','#9786ef','#fbdcae','#89b5bb','#d3f7f6','#93d3d4','#fa8fa1'];
function usageRanking(rows) {
  const top = rows.filter((r) => r.ms > 0).sort((a, b) => b.ms - a.ms).slice(0, 10);
  if (!top.length) return '<div class="placeholder">当天暂无前台运行记录</div>';
  const max = top[0].ms / 60000;
  const base = 10 ** Math.floor(Math.log10(Math.max(1, max / 3)));
  const step = [1, 2, 5, 10].map((v) => v * base).find((v) => max / v <= 4.5);
  let axis = '';
  for (let i = 0; i <= Math.floor(max / step); i++)
    axis += `<span style="left:${100 * i * step / max}%">${+((i * step).toPrecision(3))}</span>`;
  const bars = top.map((r, i) => {
    const icon = r.icon ? `<img src="${esc(r.icon)}" alt="">` : `<b>${esc(Array.from(r.label || r.pkg)[0])}</b>`;
    const time = r.ms < 1000 ? '不足1秒' : duration(Math.floor(r.ms / 1000));
    return btn('usageWeek:' + r.pkg,
      `<i style="width:${100 * r.ms / top[0].ms}%;background:${usageColors[i]}"></i>${icon}${time}`,
      'usageRow', `${r.label}，${time}，查看一周趋势`);
  }).join('');
  return `<div class="usageBars${max >= 60 ? ' longUsage' : ''}"><div class="usageAxis">${axis}</div>${bars}</div>` +
    `<div class="usageHint${top[top.length - 1].ms / top[0].ms < .35 ? ' inlineHint' : ''}">点击单个App可查看一周趋势图</div>` +
    '<div class="sum">*根据手机系统日志推算，非精确数据仅供参考</div>';
}
let usageRequest = 0;
async function loadUsage() {
  const box = $('#chart-usage .usageBody');
  if (!box) return;
  const request = ++usageRequest;
  try {
    const result = NATIVE && data.usageStatsEnabled ? await usageDay(chartDate('usage')) : null;
    if (!box.isConnected || request !== usageRequest) return;
    box.innerHTML = result?.granted ? usageRanking(result.rows) : btn('usage', '点击配置权限来查看App使用情况', 'placeholder');
  } catch {
    if (request === usageRequest) box.innerHTML = btn('retryUsage', '读取失败，点击重试', 'placeholder');
  }
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) loadUsage();
});
async function usageWeek(pkg) {
  const end = chartDate('usage');
  const days = Array.from({ length: 7 }, (_, i) => shift(end, i - 6));
  popup('一周前台运行时间', '<div class="usageTrend">正在读取…</div>');
  const box = $('.usageTrend');
  try {
    const minutes = [];
    let name = pkg;
    for (const day of days) {
      if (!box.isConnected || !modal.open) return;
      const result = await usageDay(day, false);
      if (!box.isConnected || !modal.open) return;
      if (!result.granted) return usage();
      const record = result.rows.find((r) => r.pkg === pkg);
      if (record) name = record.label;
      minutes.push((record?.ms || 0) / 60000);
    }
    box.innerHTML = `<b>${esc(name)}</b><p>${days[0]} 至 ${end}</p>` +
      graph(minutes, days.map((d) => d.slice(5)), true) +
      `<div class="sum">合计 ${duration(Math.floor(minutes.reduce((a, b) => a + b, 0) * 60))}</div>` +
      '<p>单位：分钟。无系统记录的日期按 0 显示。</p>';
  } catch {
    box.textContent = '读取失败，请稍后重试';
  }
}
async function usage() {
  if (!NATIVE) return info('App 前台运行时间', '此功能需要 Android 的使用情况访问权限。');
  const { granted } = await NATIVE.usageAccess();
  popup('使用情况访问权限', '启用后，打开统计页时会在本机读取各应用前台时长，点击应用可查看七日趋势。不保存、不上传。' +
    btn('enableUsageStats', granted ? '启用并查看' : '启用并前往系统设置', 'primary'));
}
Object.assign(actions, {
  schedule,
  removeSchedule: (id) => save((d) => (d.schedules = d.schedules.filter((s) => s.id !== id))),
  quickLock: () =>
    popup(
      '立刻开始快速锁机',
      field('lockMinutes', '锁机时长（分钟）', 25, 1, 720) +
        '<p>本机倒计时，可提前退出。' +
        (NATIVE ? '系统屏幕固定需要在手机设置中启用并确认。' : '网页仅支持应用内锁定。') +
        '</p>',
      () => startLock(Date.now() + $('#lockMinutes').valueAsNumber * 60000, false),
    ),
  lockSettings: () =>
    popup(
      '锁机设置',
      row(
        '快速锁机时请求系统屏幕固定',
        '<input id="autoPin" type="checkbox" ' +
          (data.pin ? 'checked' : '') +
          (NATIVE ? '' : ' disabled') +
          '>',
      ) +
        '<p>屏幕固定由 Android 管理，需要在系统设置里开启。请按手机提示解除固定。定时锁机只在 DayStudy 内生效。</p>',
      () => save((d) => (d.pin = $('#autoPin').checked)),
    ),
  breathe: () => startLock(Date.now() + 180000, true),
  unlock: () => unlock(),
  pin: async () => {
    if (!NATIVE || !data.lock || (await pinState())) return;
    if (
      await change((d) => {
        if (!d.lock) return;
        d.lock.requested = true;
        return true;
      })
    ) {
      await NATIVE.pin({ until: data.lock.end }).catch(() => toast('请先在系统设置中开启屏幕固定'));
      pinCheck = 0;
    }
  },
  usage,
  usageWeek,
  retryUsage: loadUsage,
  authorizeUsage: () => {
    closeModal();
    return NATIVE.openUsage();
  },
  enableUsageStats: async () => {
    const saved = await change((d) => (d.usageStatsEnabled = true));
    if (!saved) return;
    closeModal();
    if ((await NATIVE.usageAccess()).granted) await loadUsage();
    else await NATIVE.openUsage();
  },
  permission: (parent) => {
    popup(
      '必开权限',
      '<p>通知权限用于在后台显示倒计时与暂停、继续、停止操作。</p>' +
        btn('notifications', '通知设置', 'primary') +
        btn('lockSettings', '屏幕固定设置', 'wide'),
      null,
      'permissionPanel',
    );
    if (parent) modal.back = parent;
    const back = modal.back;
    if (back) modal.childBack = () => () => actions.permission(back);
  },
  notifications: () =>
    NATIVE ? NATIVE.openNotificationSettings() : toast('请在 Android 应用中设置通知权限'),
});
