function layer(anchor, entries) {
  const el = modal.querySelector('[data-act="' + anchor + '"]');
  const overlay = document.createElement('div');
  overlay.className = 'tipLayer';
  overlay.innerHTML = '<div>' + entries.map(([a, v]) => btn(a, v)).join('') + '</div>';
  modal.append(overlay);
  const panel = overlay.firstChild,
    rect = el.getBoundingClientRect(),
    base = modal.getBoundingClientRect();
  const x = Math.min(
    base.width - panel.offsetWidth - 3,
    Math.max(3, rect.left - base.left + (rect.width - panel.offsetWidth) / 2),
  );
  panel.style.left = x + 'px';
  panel.style.setProperty('--tip', rect.left - base.left + rect.width / 2 - x + 'px');
  const above = rect.bottom - base.top + panel.offsetHeight > base.height;
  panel.classList.toggle('above', above);
  panel.style.top =
    modal.scrollTop +
    (above ? rect.top - base.top - panel.offsetHeight - 7 : rect.bottom - base.top + 6) +
    'px';
  overlay.onclick = (e) => {
    if (e.target === overlay) overlay.remove();
    else queueMicrotask(() => overlay.remove());
  };
}
function future() {
  popup(
    '未来倒计时',
    data.events.length
      ? data.events
          .slice()
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((v) => {
            const days = Math.round((Date.parse(v.date) - Date.parse(today())) / 86400000),
              total = Math.max(
                0,
                Math.round((Date.parse(v.date) - Date.parse(v.created || today())) / 86400000),
              );
            return btn(
              'eventView:' + v.id,
              '<b>' +
                esc(v.name) +
                '</b><span>' +
                (days === 0
                  ? '就是今天'
                  : (days < 0 ? '已过' : '还剩') + ' <em>' + Math.abs(days) + '</em> 天') +
                '</span><small>已过 ' +
                Math.max(0, total - days) +
                ' / ' +
                total +
                ' 天</small><small>' +
                v.date +
                '</small>',
              'eventTile' + (data.simpleEvents ? ' plain' : ''),
            );
          })
          .join('')
      : '<div class="empty">' +
          icon('empty') +
          '当前没有未来倒计时，点击右上角 + 号创建一个吧' +
          btn('eventHelp', '什么是未来倒计时？') +
          '</div>',
    null,
    'futurePage',
  );
  $('.futurePage .bar').innerHTML =
    ib('close', 'left', '返回') +
    '<b>未来倒计时</b>' +
    ib('editDate', 'plus', '添加倒计时') +
    ib('eventStyle', 'shirt', '更改样式');
  if (!data.simpleEvents) {
    for (const el of $$('.futurePage .eventTile')) el.dataset.photo = 'event-' + el.dataset.act.split(':')[1];
    paintPhotos(modal);
  }
}
function editDate(id) {
  const old = data.events.find((e) => e.id === id),
    init = (old?.date || shift(today(), 1)).split('-').map(Number);
  popup(
    old ? '编辑未来倒计时' : '添加未来倒计时',
    '<input id="event" maxlength="50" required placeholder="名称，如“考试”" value="' +
      esc(old?.name) +
      '"><input id="eventNote" maxlength="80" placeholder="备注，如“考上心仪的学校”" value="' +
      esc(old?.note) +
      '"><div class="wheels">' +
      ['年', '月', '日']
        .map((t) => '<div tabindex="0" role="listbox" aria-label="' + t + '"></div>')
        .join('') +
      ib('dateReset', 'close', '重设为明天') +
      '</div><div class="buttons">' +
      btn('close', '取消') +
      '<button>' +
      (old ? '确认修改' : '确认添加') +
      '</button></div>',
    async () => {
      const name = $('#event').value.trim();
      if (!name) return toast('请填写名称');
      const [y, m, d] = wheels.map(value);
      const event = {
        name,
        id: id || uid(),
        date: [y, pad(m), pad(Math.min(d, new Date(y, m, 0).getDate()))].join('-'),
        created: old?.created || today(),
        note: $('#eventNote').value.trim(),
      };
      if (
        await save((db) => {
          if (old)
            Object.assign(
              db.events.find((v) => v.id === id),
              event,
            );
          else db.events.push(event);
        })
      ) {
        future();
        toast(old ? '修改成功' : '添加成功');
      }
    },
    'dateForm',
  );
  modal.back = future;
  const wheels = $$('.wheels>div');
  function value(w) {
    return +w.children[
      Math.max(0, Math.min(w.children.length - 1, Math.round(w.scrollTop / (w.clientHeight / 3))))
    ].textContent;
  }
  function draw(w, min, max, v) {
    w.innerHTML = Array.from(
      { length: max - min + 1 },
      (_, i) => '<span role="option">' + (i + min) + '</span>',
    ).join('');
    w.scrollTop = ((Math.min(max, v) - min) * w.clientHeight) / 3;
    select(w);
  }
  function select(w) {
    const n = value(w);
    w.querySelector('.picked')?.classList.remove('picked');
    w.children[n - Number(w.firstChild.textContent)].classList.add('picked');
  }
  function days(d) {
    draw(wheels[2], 1, new Date(value(wheels[0]), value(wheels[1]), 0).getDate(), d);
  }
  function set([y, m, d]) {
    draw(wheels[0], Math.min(1900, y), Math.max(2200, y), y);
    draw(wheels[1], 1, 12, m);
    days(d);
  }
  set(init);
  actions.dateReset = () => set(shift(today(), 1).split('-').map(Number));
  wheels.forEach((w, i) => {
    w.onscroll = () => {
      select(w);
      if (i !== 2 && wheels[2].children.length !== new Date(value(wheels[0]), value(wheels[1]), 0).getDate())
        days(value(wheels[2]));
    };
    w.onclick = (e) => {
      if (e.target.matches('span'))
        w.scrollTo({
          top: ((+e.target.textContent - Number(w.firstChild.textContent)) * w.clientHeight) / 3,
          behavior: 'smooth',
        });
    };
    w.onkeydown = (e) => {
      if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        w.scrollBy(0, ((e.key === 'ArrowUp' ? -1 : 1) * w.clientHeight) / 3);
      }
    };
  });
}
let detailId,
  detailGroup,
  historyFilter = null;
function detail(id = detailId, group = detailGroup) {
  detailId = id;
  detailGroup = group;
  const task = taskById(id);
  if (!task) return closeModal();
  const rows = collect(data).filter((r) => r.taskId === id);
  const heat = Array.from({ length: 7 }, (_, i) => {
    const day = shift(today(), i - 6),
      total = seconds(rows.filter((r) => r.date === day));
    return '<i title="' + day + '" style="--density:' + Math.min(1, total / 3600) + '"></i>';
  }).join('');
  const tool = (act, i, title) => btn(act, icon(i) + title);
  popup(
    '',
    '<div class="detailWall" style="background-color:' +
      Study.color(task.cover || task.groupCover || '#4389b8') +
      '" ' +
      (group ? '' : 'data-photo="card-' + esc(id) + '"') +
      '></div><div class="detailHead"><b>' +
      esc(task.name) +
      '</b>' +
      tool('reminder', 'alarm', '定时功能') +
      tool('taskSkin', 'photo', '更换背景') +
      tool('whiteTask', 'phone', '独立白名单') +
      '</div><div class="detailBtns">' +
      btn('edit:' + id + (group ? ':' + group : ''), '编辑') +
      btn('organize', '排序 | 移动') +
      btn('deleteTask:' + id, '删除') +
      '</div><div class="detailLinks">' +
      tool('taskHistory', 'list', '专注历史记录') +
      tool('taskStats', 'stats', '数据统计') +
      '</div>' +
      btn('taskHistory', '周热力图<span>' + heat + '</span>', 'heatStrip') +
      '<section>累计专注' +
      metrics(rows, false) +
      btn(
        'reminder',
        '定时功能<small>' +
          (task.reminder ? '每天 ' + esc(task.reminder) + ' 提醒' : '没有设置定时提醒或定时学霸') +
          '</small>',
        'remindLine',
      ) +
      '</section>',
    null,
    'detailPanel',
  );
  paintPhotos(modal);
}
function taskStats() {
  const t = taskById(detailId);
  closeModal();
  scope = { name: t.name, ids: [t.id], taskId: t.id, origin: tab };
  tab = 'stats';
  render();
  main.scrollTop = 0;
}
function taskHistory() {
  historyFilter = detailId;
  viewed = today();
  historyPage();
}
function moveTask() {
  const t = taskById(detailId);
  popup(
    '移动到待办集',
    btn('place:home', '移回待办首页', 'wide') +
      data.groups.map((g) => btn('place:' + g.id, esc(g.name), 'wide')).join('') +
      btn('group', '＋ 添加待办集', 'wide'),
  );
  modal.back = () => detail(t.id, detailGroup);
}
function mergeTask() {
  const rows = data.tasks.filter((t) => t.id !== detailId);
  popup(
    '与其他待办合并',
    '<p>将本待办的记录并入所选待办。目标待办的设置不变。</p>' +
      (rows.map((t) => btn('combine:' + t.id, esc(t.name), 'wide')).join('') || '<p>还没有其他待办</p>'),
  );
  modal.back = () => detail();
}
Object.assign(actions, {
  dates: future,
  editDate,
  eventHelp: () => {
    info(
      '未来倒计时',
      '点击 + 添加纪念日、考试或计划。左右滑动日期滚轮以外的区域不会改变日期。点击事件可以设置背景、修改或分享。',
    );
    modal.back = future;
  },
  eventStyle: () =>
    layer('eventStyle', [['swapEvent', data.simpleEvents ? '显示背景图模式' : '简约无图模式']]),
  swapEvent: async () => {
    await change((d) => {
      d.simpleEvents = !d.simpleEvents;
      return true;
    });
    future();
  },
  detail: (id, g) => {
    detailGroup = g;
    detail(id, g);
  },
  taskHistory,
  taskStats,
  organize: () =>
    layer('organize', [
      ['sortDetail', '上下位置排序'],
      ['moveTask', '移动到待办集'],
      ['mergeTask', '与其他待办合并'],
    ]),
  sortDetail: () => {
    if (!detailGroup) return actions.sort();
    groupForm(detailGroup);
    toast('取消勾选后重新勾选，按选择顺序排列');
  },
  moveTask,
  mergeTask,
  place: (id) =>
    save((d) => {
      const t = d.tasks.find((t) => t.id === detailId);
      for (const g of d.groups) g.ids = g.ids.filter((k) => k !== t.id);
      delete t.groupId;
      if (id !== 'home') {
        const g = d.groups.find((g) => g.id === id);
        g.ids.push(t.id);
        t.groupId = id;
        expanded.add(id);
      }
    }),
  combine: (id) => {
    if ([id, detailId].includes(data.active?.task.id)) return toast('请先结束计时');
    if (
      !confirm(
        '将“' + taskById(detailId).name + '”并入“' + taskById(id).name + '”并移除原待办？合并后无法撤销。',
      )
    )
      return;
    return save((d) => {
      const dest = d.tasks.find((t) => t.id === id);
      for (const rows of Object.values(d.sessions))
        for (const r of rows)
          if (r.taskId === detailId) Object.assign(r, { taskId: id, name: dest.name, color: dest.color });
      d.checks[id] = { ...d.checks[detailId], ...d.checks[id] };
      delete d.checks[detailId];
      d.pomodoros[id] = (d.pomodoros[id] || 0) + (d.pomodoros[detailId] || 0);
      delete d.pomodoros[detailId];
      if (d.nextBreak?.taskId === detailId) d.nextBreak = null;
      d.tasks = d.tasks.filter((t) => t.id !== detailId);
      for (const g of d.groups) g.ids = g.ids.filter((k) => k !== detailId);
    });
  },
  taskSkin: () => {
    const t = taskById(detailId);
    popup(
      '更换背景',
      (detailGroup ? '' : photoControls('card-' + t.id, '待办卡片')) +
        photoControls('focus-' + t.id, '专注背景') +
        row(
          '卡片底色',
          '<input type="color" id="tileColor" value="' +
            Study.color((detailGroup ? t.groupCover : t.cover) || '#4389b8') +
            '">',
        ),
      async () => {
        if (
          await save((d) => {
            d.tasks.find((x) => x.id === t.id)[detailGroup ? 'groupCover' : 'cover'] = $('#tileColor').value;
          })
        )
          detail();
      },
    );
    modal.back = () => detail();
  },
  reminder: () => {
    const t = taskById(detailId);
    popup(
      '定时功能',
      row('每天提醒', '<input type="time" id="alarmTime" value="' + esc(t.reminder) + '">') +
        '<p>应用运行时，到点提示开始待办。清空时间可取消。</p>',
      async () => {
        if (await save((d) => (d.tasks.find((x) => x.id === t.id).reminder = $('#alarmTime').value)))
          detail();
      },
    );
    modal.back = () => detail();
  },
});
let checkedMinute = '';
function checkReminders() {
  const n = new Date(),
    stamp = pad(n.getHours()) + ':' + pad(n.getMinutes());
  if (checkedMinute === stamp || document.hidden) return;
  checkedMinute = stamp;
  const due = data.tasks.filter((t) => t.reminder === stamp).map((t) => t.name);
  if (due.length) {
    toast('待办提醒 · ' + due.join('、'));
    if (data.remindNotify !== false && NATIVE) NATIVE.remind({ text: due.join('、') }).catch(() => {});
  }
}
