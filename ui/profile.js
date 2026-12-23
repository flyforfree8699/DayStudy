// Store user-selected pictures separately from small, frequently updated timer records.
let database;
function photos() {
  if (!database)
    database = new Promise((resolve, reject) => {
      const open = indexedDB.open('daystudy-media', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('photos');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
  return database;
}
async function photoStore(key, value) {
  const db = await photos();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', value === undefined ? 'readonly' : 'readwrite'),
      store = tx.objectStore('photos');
    const req =
      value === undefined ? store.get(key) : value === null ? store.delete(key) : store.put(value, key);
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
  });
}
async function paintPhotos(root = document) {
  for (const el of root.querySelectorAll('[data-photo]')) {
    try {
      const key = el.dataset.photo;
      const image =
        (await photoStore(key)) ||
        (key === 'poster' && data.active ? await photoStore('focus-' + data.active.task.id) : null) ||
        (key.startsWith('focus-') || key === 'poster' ? await photoStore('focus') : null);
      if (el.isConnected && el.dataset.photo === key) {
        el.style.backgroundImage = image ? 'linear-gradient(#0001,#0003),url("' + image + '")' : 'none';
        if (el.classList.contains('avatar')) el.classList.toggle('hasPhoto', !!image);
      }
    } catch {
      break;
    }
  }
}
function photoControls(id, title) {
  return (
    '<div class="row">' +
    title +
    '<span>' +
    btn('photo:' + id, '上传', 'link') +
    btn('clearPhoto:' + id, '重置', 'link') +
    '</span></div>'
  );
}
function photo(key) {
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = 'image/*';
  picker.onchange = async () => {
    const file = picker.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 20 * 1024 * 1024)
      return toast('请选择 20 MB 以内的图片');
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, (key === 'avatar' ? 360 : 1800) / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      await photoStore(key, canvas.toDataURL('image/jpeg', 0.88));
      paintPhotos();
      toast('图片已保存在本机');
    } catch {
      toast('无法读取图片或本机空间不足');
    }
  };
  picker.click();
}
function shortcuts(quick = false) {
  return (
    '<div class="shortcuts">' +
    btn('dates', icon('target') + '未来倒计时') +
    btn('history', icon('list') + (quick ? '专注记录' : '专注历史记录')) +
    btn('room', icon('bars') + (quick ? '自习室' : '自习室 | 许愿墙')) +
    '</div>'
  );
}
function profile() {
  const streak = Planner.streak(data, today());
  const item = (act, i, title, sub = '', tail = '') =>
    btn(
      act,
      icon(i) + '<span>' + title + (sub ? '<small>' + sub + '</small>' : '') + '</span>' + tail,
      'setting',
    );
  return `<div class="profile" data-photo="profile">
 <div class="tools">${ib('help', 'help', '帮助') + ib('settings', 'settings', '设置') + ib('menu', 'more', '更多')}</div>
 ${btn('user', '<span class="avatar" data-photo="avatar">' + esc(Array.from(data.nickname || '我')[0]) + '</span><b>' + esc(data.nickname || '本地用户') + '</b><small>点击头像编辑个人资料</small>', 'identity')}
 <div class="badges"><span>共专注${streak.days}天</span><span>连续专注${streak.count}天</span></div></div>
 <div class="blocks">${shortcuts()}
 <div>${item('backup', 'cloud', '备份 | 恢复', '本机学习数据')}</div>
 <div>${item('settings', 'clock', '专注计时核心设置', '专注时长 | 专注格言 | 休息时长') + item('appearance', 'shirt', '海报背景和外观', '待办和专注背景') + item('navigation', 'layout', '自定义底栏模块', '选择要在主界面展示的功能') + item('theme', 'stats', '主题颜色搭配', '主题色 | 专注分布图配色', '<i></i>') + item('calendar', 'calendar', '打卡日历', '回顾学习记录') + item('classic', 'book', '经典版与每日目标', '保留原版界面和语言设置')}</div></div>`;
}
function quickMenu() {
  popup(
    '快捷菜单',
    shortcuts(true) +
      btn('sort', icon('sort') + '编辑排序', 'wide') +
      btn('help', icon('book') + '快速使用帮助', 'wide'),
    null,
    'quick',
  );
  $('.quick .bar .icon').outerHTML =
    ib('appearance', 'shirt', '外观') + ib('settings', 'settings', '计时设置');
}
function eventDays(event) {
  const n = Math.round((Date.parse(event.date) - Date.parse(today())) / 86400000);
  return n === 0 ? '就是今天' : (n < 0 ? '已过 ' : '还剩 ') + Math.abs(n) + ' 天';
}
function future() {
  popup(
    '未来倒计时',
    data.events
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((v) =>
        btn(
          'eventView:' + v.id,
          '<b>' +
            esc(v.name) +
            '</b><span>' +
            eventDays(v) +
            '</span><small>' +
            esc(v.note || '定好时间') +
            '</small><small>' +
            esc(v.date) +
            '</small>',
          'eventTile',
        ),
      )
      .join('') + btn('editDate', '＋ 添加未来倒计时', 'capsule'),
    null,
    'history',
  );
}
function editDate(id) {
  const old = data.events.find((e) => e.id === id);
  popup(
    old ? '编辑未来倒计时' : '添加未来倒计时',
    '<input id="event" placeholder="事件名称" maxlength="50" required value="' +
      esc(old?.name) +
      '"><input id="eventNote" maxlength="80" placeholder="备注" value="' +
      esc(old?.note) +
      '">' +
      row('目标日期', '<input type="date" id="date" value="' + (old?.date || today()) + '" required>'),
    async () => {
      const event = {
        id: id || uid(),
        name: $('#event').value.trim(),
        date: $('#date').value,
        note: $('#eventNote').value,
      };
      if (!event.name) return toast('请填写名称');
      if (
        await save((d) => {
          if (old)
            Object.assign(
              d.events.find((v) => v.id === id),
              event,
            );
          else d.events.push(event);
        })
      )
        future();
    },
  );
}
function eventView(id) {
  const v = data.events.find((e) => e.id === id);
  popup(
    '',
    btn('dates', '返回', 'pill') +
      ib('editDate:' + id, 'book', '编辑') +
      ib('photo:event-' + id, 'shirt', '设置背景') +
      ib('removeDate:' + id, 'close', '删除') +
      ib('shareDate:' + id, 'share', '分享') +
      '<section class="eventTile"><b>' +
      esc(v.name) +
      '</b><span>' +
      eventDays(v) +
      '</span><small>' +
      esc(v.note) +
      '</small><small>' +
      v.date +
      '</small></section><h1>' +
      esc(v.name) +
      '</h1><p>' +
      esc(v.note || '定好时间') +
      '</p>' +
      btn('clearPhoto:event-' + id, '恢复纯色', 'pill'),
    null,
    'eventView',
  );
  modal.querySelector('form').dataset.photo = 'event-' + id;
  paintPhotos(modal);
}
function checkin() {
  const n = new Date(),
    time = pad(n.getHours()) + ':' + pad(n.getMinutes());
  popup(
    '每日打卡',
    row('记录时间', '<input id="stamp" type="time" required value="' + time + '">') +
      btn('stamp:wake', '起床打卡', 'wide') +
      btn('stamp:sleep', '睡眠打卡', 'wide') +
      btn('calendar', '打卡日历', 'wide'),
  );
}
async function share(text) {
  if (NATIVE) return NATIVE.shareText({ text });
  if (navigator.share) return navigator.share({ text }).catch(() => {});
  try {
    await navigator.clipboard.writeText(text);
    toast('已复制到剪贴板');
  } catch {
    info('分享', esc(text));
  }
}
async function poster(day) {
  const a = data.active;
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1600;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = data.theme || '#055ea8';
  ctx.fillRect(0, 0, 900, 1600);
  const photo =
    (day && (await photoStore('poster'))) ||
    (a && (await photoStore('focus-' + a.task.id))) ||
    (await photoStore('focus'));
  if (photo) {
    const img = new Image();
    img.src = photo;
    await img.decode();
    const scale = Math.max(900 / img.width, 1600 / img.height),
      w = img.width * scale,
      h = img.height * scale;
    ctx.drawImage(img, (900 - w) / 2, (1600 - h) / 2, w, h);
    ctx.fillStyle = '#0004';
    ctx.fillRect(0, 0, 900, 1600);
  }
  ctx.fillStyle = ctx.strokeStyle = 'white';
  ctx.textAlign = 'center';
  ctx.font = '42px sans-serif';
  ctx.fillText(a?.quote || data.quote || '红专并进，理实交融', 450, 200, 800);
  if (day) {
    const span = timeline ? [day, day] : posterRange(),
      rows = collect(data, ...span),
      stats = Study.taskSlices(rows, describe);
    ctx.fillText(
      [...new Set(span)].join(' 至 ') + ' · ' + rows.length + ' 次 · ' + duration(stats.total),
      450,
      330,
      800,
    );
    if (!timeline)
      for (const slice of stats.slices) {
        ctx.beginPath();
        ctx.moveTo(450, 710);
        ctx.arc(450, 710, 263, Math.PI * (slice.from / 50 - 0.5), Math.PI * (slice.to / 50 - 0.5));
        ctx.fillStyle = slice.color;
        ctx.fill();
      }
    ctx.fillStyle = 'white';
    ctx.font = '32px sans-serif';
    const lines = timeline
      ? rows.map((r) => r.startTime + ' ' + describe(r).name + ' · ' + duration(r.duration))
      : stats.slices.map((s) => s.name + ' · ' + duration(s.duration));
    lines
      .slice(0, timeline ? 18 : 6)
      .forEach((line, i) => ctx.fillText(line, 450, (timeline ? 440 : 1070) + i * 53, 800));
    ctx.fillText('DayStudy', 450, 1450);
  } else {
    ctx.beginPath();
    ctx.arc(450, 780, 260, 0, 2 * Math.PI);
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.fillText(a.task.name, 450, 1140, 800);
    ctx.fillText('DayStudy · ' + today(), 450, 1450);
    ctx.font = 'bold 76px sans-serif';
    ctx.fillText(timeText(Study.elapsed(a, Date.now()) / 1000), 450, 804, 460);
  }
  const png = canvas.toDataURL();
  if (NATIVE) return NATIVE.savePoster({ png: png.split(',')[1] });
  const link = document.createElement('a');
  link.download = 'DayStudy.png';
  link.href = png;
  link.click();
}
async function exportData() {
  const { tasks, sessions, goals, deletedTasks, groups, checks, events, interruptions, schedules, notes } =
    read();
  const json = JSON.stringify({
    schemaVersion: 1,
    tasks,
    sessions,
    goals,
    deletedTasks,
    groups,
    checks,
    events,
    interruptions,
    schedules,
    notes,
  });
  const name = 'DayStudy_' + today() + '.json';
  if (NATIVE) return NATIVE.saveBackup({ name, json });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function importData() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    try {
      if (f.size > 16 * 1024 * 1024) throw Error();
      const incoming = Study.backup(JSON.parse(await f.text()));
      if (
        !confirm(
          '合并 ' +
            incoming.tasks.length +
            ' 项待办、' +
            collect(incoming).length +
            ' 条专注记录？同编号保留本机记录。',
        )
      )
        return;
      if (await save((d) => Study.merge(d, incoming))) toast('已合并备份');
    } catch {
      toast('文件格式无效，未导入');
    }
  };
  input.click();
}
Object.assign(actions, {
  photo,
  poster,
  checkin,
  dates: future,
  editDate,
  eventView,
  shareDate: (id) => {
    const v = data.events.find((e) => e.id === id);
    return share(v.name + ' · ' + v.date + ' · ' + eventDays(v));
  },
  clearPhoto: async (key) => {
    await photoStore(key, null);
    paintPhotos();
    toast('已恢复默认背景');
  },
  removeDate: async (id) => {
    if (
      confirm('确定删除倒计时？') &&
      (await save((d) => (d.events = d.events.filter((v) => v.id !== id))))
    ) {
      await photoStore('event-' + id, null);
      future();
    }
  },
  stamp: async (kind) => {
    const [h, m] = $('#stamp').value.split(':').map(Number);
    if (!Number.isFinite(m)) return;
    if (
      await save((d) => {
        (d.checks[kind] ??= {})[today()] = Math.max(0.001, h * 60 + m);
      })
    )
      toast('已打卡');
  },
  help: () =>
    info(
      '快速使用帮助',
      '点击右上角 + 添加待办，点击卡片左侧编辑，右侧开始。<br><br>待办集可以连续执行多个待办。计时低于 5 秒不保存，暂停时间和休息时间不计入统计。<br><br>学习数据与图片均保存在本机，建议定期备份。',
    ),
  strict: () =>
    popup(
      '学霸模式选项',
      row('学霸模式', toggle('strict', data.strict)) +
        '<p>专注时离开应用会在本机记录一次打断。</p>' +
        row('严格模式', toggle('noPause', data.noPause)) +
        '<p>关闭专注页暂停操作，仍可结束计时。</p>' +
        btn('lockSettings', '提升强制性选项', 'wide'),
      () =>
        save((d) => {
          d.strict = $('#strict').checked;
          d.noPause = $('#noPause').checked;
        }),
    ),
  settings: () =>
    popup(
      '专注计时核心设置',
      row('默认开启屏幕常亮', toggle('defaultAwake', data.defaultAwake)) +
        row('记住待办集的展开状态', toggle('remember', data.remember)) +
        row('待办较多时可下拉搜索', toggle('searchable', data.searchable !== false)) +
        field('defaultTime', '新待办默认时长', data.minutes || 25) +
        field('defaultRest', '默认休息时长', data.rest || 5, 1, 60) +
        field('pauseMinutes', '暂停上限（分钟）', data.pauseMinutes, 1, 60) +
        row(
          '结束时询问打断原因',
          '<input id="ask" type="checkbox" ' + (data.askReason ? 'checked' : '') + '>',
        ) +
        '<h4>自定义番茄格言</h4><input id="quote" maxlength="60" placeholder="专注格言" value="' +
        esc(data.quote || '红专并进，理实交融') +
        '"><textarea id="quotes" maxlength="1500" placeholder="添加更多格言，每行一条，新专注时轮换">' +
        esc((data.quotes || []).join('\n')) +
        '</textarea>',
      () =>
        save((d) => {
          d.pauseMinutes = +$('#pauseMinutes').value;
          d.defaultAwake = $('#defaultAwake').checked;
          d.remember = $('#remember').checked;
          d.expanded = d.remember ? [...expanded] : [];
          d.searchable = $('#searchable').checked;
          d.minutes = +$('#defaultTime').value;
          d.rest = +$('#defaultRest').value;
          d.askReason = $('#ask').checked;
          d.quote = $('#quote').value.trim();
          d.quotes = $('#quotes')
            .value.split('\n')
            .map((v) => v.trim().slice(0, 60))
            .filter(Boolean);
          d.quoteIndex = 0;
        }),
    ),
  appearance: () =>
    popup(
      '海报背景和外观',
      btn('looks', '计时器外观', 'wide') +
        photoControls('profile', '我的页头') +
        photoControls('home', '主界面背景') +
        photoControls('poster', '打卡海报') +
        photoControls('focus', '默认专注背景') +
        data.tasks
          .map(
            (t) =>
              photoControls('card-' + t.id, esc(t.name) + ' · 卡片') +
              photoControls('focus-' + t.id, esc(t.name) + ' · 专注'),
          )
          .join(''),
    ),
  theme: () =>
    popup(
      '主题颜色搭配',
      row('主题色', '<input type="color" id="theme" value="' + Study.color(data.theme || '#055ea8') + '">') +
        data.tasks
          .map((t) =>
            row(
              esc(t.name),
              '<input class="taskColor" type="color" data-id="' +
                esc(t.id) +
                '" value="' +
                Study.color(t.color) +
                '">',
            ),
          )
          .join(''),
      () =>
        save((d) => {
          d.theme = $('#theme').value;
          $$('.taskColor').forEach((el) => (d.tasks.find((t) => t.id === el.dataset.id).color = el.value));
        }),
    ),
  user: () =>
    popup(
      '个人资料',
      photoControls('avatar', '头像') +
        '<input id="nickname" maxlength="24" placeholder="你的名字" value="' +
        esc(data.nickname) +
        '">',
      () => save((d) => (d.nickname = $('#nickname').value.trim())),
    ),
  navigation: () =>
    popup(
      '自定义底栏模块',
      ['groups', 'lock', 'stats', ...Object.keys(extraTabs)]
        .map((k) =>
          row(
            names[k] || extraTabs[k][0],
            '<input type="checkbox" class="navOption" value="' +
              k +
              '" ' +
              ((names[k] ? !data.hiddenTabs?.includes(k) : data.extraTabs?.includes(k)) ? 'checked' : '') +
              '>',
          ),
        )
        .join(''),
      () =>
        save((d) => {
          d.hiddenTabs = $$('.navOption:not(:checked)').map((el) => el.value);
          d.extraTabs = $$('.navOption:checked')
            .map((el) => el.value)
            .filter((k) => extraTabs[k]);
        }),
    ),
  backup: () =>
    popup(
      '备份 | 恢复',
      '<p>包含学习记录、目标、待办集、打卡和定时设置。图片、个人资料和进行中的计时留在本机。导入的定时锁机默认暂停。</p>' +
        btn('export', '导出 JSON', 'primary') +
        btn('import', '合并备份', 'wide'),
    ),
  export: exportData,
  import: importData,
  classic: () => (location.href = 'classic.html'),
});
