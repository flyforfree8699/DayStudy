let sorting = false;
function hiddenTask(d, t) {
  if (!t.hideAfter || t.kind !== 'normal' || d.active?.task.id === t.id) return false;
  const now = today();
  return (
    Object.keys(d.sessions).some((day) => day < now && d.sessions[day].some((r) => r.taskId === t.id)) ||
    Object.keys(d.checks[t.id] || {}).some((day) => day < now && d.checks[t.id][day])
  );
}
const visibleTasks = (d) =>
  d.tasks.filter(
    (t) =>
      !hiddenTask(d, t) && (!t.groupId || !d.groups.some((g) => g.id === t.groupId && g.ids.includes(t.id))),
  );
const expanded = new Set(data.remember ? data.expanded : []);
function emptyState(groups) {
  return (
    '<div class="empty">' +
    icon('empty') +
    '当前没有' +
    (groups ? '待办集' : '待办') +
    '，点击右上角 + 号创建一个吧' +
    (groups ? btn('groupHelp', '什么是待办集？') : btn('taskHelp', '什么是待办？')) +
    '</div>'
  );
}
function taskMinutes(t) {
  const s = Study.taskSettings(t);
  return t.untimed
    ? '不计时'
    : t.timerMode === 'countup'
      ? '正计时'
      : (t.timerMode === 'countdown' ? s.duration : s.focusDuration) + ' 分钟';
}
function isDone(t) {
  if (t.untimed) return !!data.checks[t.id]?.[today()];
  const rows = (data.sessions[today()] || []).filter((r) => r.taskId === t.id);
  return t.kind === 'goal' ? seconds(rows) >= 60 * t.target : rows.length > 0;
}
function orderCards(tasks) {
  return data.fixed || sorting ? tasks : tasks.sort((a, b) => Number(isDone(a)) - Number(isDone(b)));
}
function cards(groups) {
  const rows = collect(data, today(), today());
  if (groups)
    return (
      data.groups
        .map((g, i) => {
          const open = expanded.has(g.id);
          const controls = sorting
            ? ib('move:' + i + ':-1', 'up', '上移') + ib('move:' + i + ':1', 'down', '下移')
            : ib('toggleGroup:' + g.id, open ? 'down' : 'right', '展开或折叠') +
              ib('groupMenu:' + g.id, 'stats', '待办集统计') +
              ib('group:' + g.id, 'settings', '待办集设置') +
              ib('child:' + g.id, 'plus', '添加子待办');
          return (
            '<section><div class="groupRow" style="border-color:' +
            Study.color(g.color) +
            '">' +
            btn('toggleGroup:' + g.id, esc(g.name), 'groupName') +
            controls +
            '</div>' +
            (open
              ? '<div class="children">' +
                g.ids
                  .map(taskById)
                  .filter((t) => t && !hiddenTask(data, t))
                  .map((t) => taskCard(t, rows, g))
                  .join('') +
                '</div>'
              : '') +
            '</section>'
          );
        })
        .join('') || emptyState(true)
    );
  return (
    (data.searchable !== false && visibleTasks(data).length > 5
      ? '<input type="search" placeholder="搜索待办" id="findTask">'
      : '') +
      orderCards(visibleTasks(data))
        .map((t) => taskCard(t, rows))
        .join('') || emptyState(false)
  );
}
const childShade = (i) => ['#faa2bb', '#f8786b', '#72c6b8', '#868fde', '#ecae55'][i % 5];
function taskCover(t, group) {
  return Study.color(
    group
      ? t.groupCover || childShade(group.ids.indexOf(t.id))
      : t.cover || ['#369fa9', '#aa5879', '#347cc0', '#60967d'][data.tasks.indexOf(t) % 4],
  );
}
function taskCard(t, rows, g) {
  const i = data.tasks.indexOf(t),
    done = data.checks[t.id]?.[today()],
    mine = rows.filter((r) => r.taskId === t.id);
  const detail =
    t.kind === 'habit' && !t.untimed
      ? mine.length
        ? '已打卡 · ' + mine.length + ' 次'
        : '今日未打卡'
      : t.untimed
        ? done
          ? '今日已完成'
          : '今日未完成'
        : t.kind === 'goal'
          ? duration(seconds(mine)) + ' / ' + t.target + '分钟'
          : mine.length
            ? '今日已专注 ' + mine.length + ' 次'
            : '';
  const active = data.active?.task.id === t.id ? '返回' : t.untimed ? (done ? '撤销' : '打卡') : '开始';
  const start = g ? 'groupStart:' + g.id + ':' + t.id : 'begin:' + t.id;
  return (
    '<article class="task' +
    (isDone(t) && !data.noStrike ? ' finished' : '') +
    '" style="background-color:' +
    taskCover(t, g) +
    '" data-photo="card-' + esc(t.id) + '">' +
    btn(
      'detail:' + t.id + (g ? ':' + g.id : ''),
      '<span>' + esc(t.name) + '</span><small>' + taskMinutes(t) + '</small>',
      'name',
    ) +
    (sorting && !g
      ? ib('move:' + i + ':-1', 'up', '上移') + ib('move:' + i + ':1', 'down', '下移')
      : btn(
          start,
          '<span>' + active + '</span>' +
            '<small class="taskDetail"' + (detail ? '' : ' aria-hidden="true"') + '>' +
            (detail ? esc(detail) : '&nbsp;') +
            '</small>',
          'begin',
        )) +
    '</article>'
  );
}
function palette(selected) {
  return (
    '<div class="palette">' +
    colors
      .map(
        (c) =>
          `<label style="--swatch:${c}"><input type="radio" name="color" value="${c}" ${c === selected ? 'checked' : ''}></label>`,
      )
      .join('') +
    '</div>'
  );
}
function nameBox(value, group) {
  return `<div class="namebox"><input id="name" maxlength="60" autofocus required placeholder="请输入待办${group ? '集' : ''}名称" value="${esc(value)}">${group ? '' : ib('taskHelp', 'help', '待办帮助')}</div>`;
}
function choices(id, options, value) {
  return (
    '<div class="choices">' +
    Object.entries(options)
      .map(
        ([key, label]) =>
          `<label><input type="radio" name="${id}" value="${key}" ${key === value ? 'checked' : ''}><span>${label}</span></label>`,
      )
      .join('') +
    '</div>'
  );
}
const selected = (name) => modal.querySelector('input[name="' + name + '"]:checked')?.value;
function taskForm(id, parent) {
  const task = taskById(id);
  const family = data.groups.find((g) => g.id === parent);
  if (id && data.active?.task.id === id) return toast('请先结束当前专注');
  const settings = Study.taskSettings(
    task || {
      settings: {
        focusDuration: data.minutes || 25,
        shortBreak: data.rest || 5,
        soundMode: data.alertMode || 'silent',
      },
    },
  );
  const minutes = task?.timerMode === 'countdown' ? settings.duration : settings.focusDuration;

  popup(
    task ? '编辑待办' : '添加待办',
    nameBox(task?.name || '') +
      choices('kind', { normal: '普通番茄钟', goal: '定目标', habit: '养习惯' }, task?.kind || 'normal') +
      '<div id="targetRow">' +
      field('target', '每日目标（分钟）', task?.target || 60, 1, 1440) +
      '</div>' +
      '<div class="compact">' +
      choices(
        'mode',
        { down: '倒计时', up: '正向计时', none: '不计时' },
        task?.untimed ? 'none' : task?.timerMode === 'countup' ? 'up' : 'down',
      ) +
      '<div id="timed">' +
      choices(
        'length',
        { 25: '25分钟', 35: '35分钟', custom: '自定义' },
        [25, 35].includes(minutes) ? String(minutes) : 'custom',
      ) +
      '<div id="customTime">' +
      field('minutes', '倒计时（分钟）', minutes, 1, 480) +
      '</div><small id="timeHint"></small></div></div>' +
      row('普通待办完成后第二天不显示', toggle('hideAfter', task?.hideAfter ?? data.hideTomorrow ?? false)) +
      '<details ' +
      (id ? 'open' : '') +
      '><summary>展开更多高级设置</summary><div id="restOptions">' +
      row(
        '番茄间休息',
        '<input id="pom" type="checkbox" ' + (task?.timerMode === 'countdown' ? '' : 'checked') + '>',
      ) +
      '<div id="breaks">' +
      field('rest', '短休息（分钟）', settings.shortBreak, 1, 60) +
      field('long', '长休息（分钟）', settings.longBreak, 1, 120) +
      field('cycle', '长休息间隔', settings.sessionsBeforeLongBreak, 1, 12) +
      '</div></div>' +
      row(
        '结束提醒',
        '<select id="alert"><option value="silent">静音</option><option value="vibrate">振动</option><option value="ring">铃声</option></select>',
      ) +
      row(
        '卡片底色',
        '<input id="cover" type="color" value="' +
          Study.color(
            family
              ? task?.groupCover || childShade(id ? family.ids.indexOf(id) : family.ids.length)
              : task?.cover ||
                  (id
                    ? ['#369fa9', '#aa5879', '#347cc0', '#60967d'][data.tasks.indexOf(task) % 4]
                    : parent
                      ? '#f59abb'
                      : '#4389b8'),
          ) +
          '">',
      ) +
      row(
        '统计颜色',
        '<input id="color" type="color" value="' +
          Study.color(
            task?.color || palettes[data.palette]?.[data.tasks.length % 5] || colors[data.tasks.length % 10],
          ) +
          '">',
      ) +
      (task
        ? photoControls('card-' + id, '待办卡片') +
          photoControls('focus-' + id, '专注背景') +
          btn('deleteTask:' + id, '删除待办', 'danger')
        : '保存后可为此待办单独上传背景') +
      '</details>',
    async () => {
      const name = $('#name').value.trim(),
        mode = selected('mode'),
        mins = selected('length') === 'custom' ? +$('#minutes').value : +selected('length');
      if (!name) return $('#name').focus();
      const timerMode = mode !== 'down' ? 'countup' : $('#pom').checked ? 'pomodoro' : 'countdown';
      if (timerMode === 'pomodoro' && mins > 180) return toast('番茄钟最长 180 分钟，请关闭番茄间休息后重试');
      const item = {
        id: id || uid(),
        name,
        kind: selected('kind'),
        hideAfter: selected('kind') === 'normal' && $('#hideAfter').checked,
        target: +$('#target').value,
        untimed: mode === 'none',
        timerMode,
        color: $('#color').value,
        [family ? 'groupCover' : 'cover']: $('#cover').value,
        createdAt: task?.createdAt || new Date().toISOString(),
        settings: {
          focusDuration: Math.min(180, mins),
          duration: mins,
          shortBreak: +$('#rest').value,
          longBreak: +$('#long').value,
          sessionsBeforeLongBreak: +$('#cycle').value,
          soundMode: $('#alert').value,
        },
      };
      await save((d) => {
        if (!id) item.skinId = nextTaskSkin(d.tasks);
        if (id) {
          if (d.active?.task.id === id) throw Error('Active');
          Object.assign(
            d.tasks.find((t) => t.id === id),
            item,
          );
          if (d.nextBreak?.taskId === id) d.nextBreak = null;
        } else if (parent) {
          const group = d.groups.find((g) => g.id === parent);
          group.ids.push(item.id);
          item.groupId = parent;
          d.tasks.push(item);
        } else d.tasks.unshift(item);
      });
    },
    'taskForm',
  );
  $('#alert').value = settings.soundMode;
  function update() {
    const timed = selected('mode') === 'down',
      custom = selected('length') === 'custom';
    $('#targetRow').hidden = selected('kind') !== 'goal';
    $('#timed').hidden = $('#restOptions').hidden = !timed;
    $('#breaks').hidden = !$('#pom').checked;
    $('#customTime').hidden = !custom;
    $('#timeHint').textContent =
      '*倒计时' + (custom ? $('#minutes').value : selected('length')) + '分钟即标准番茄钟时间';
    $$('#modal input[type=number]').forEach((el) => (el.disabled = !!el.closest('[hidden]')));
  }
  $('#modal form').oninput = update;
  update();
}
function groupForm(id) {
  const g = data.groups.find((g) => g.id === id);
  popup(
    g ? '编辑待办集' : '添加待办集',
    nameBox(g?.name || '', true) +
      palette(g?.color) +
      (g
        ? row('连续执行', '<input type="checkbox" id="chain" ' + (g.chain ? 'checked' : '') + '>') +
          '<p>选择待办，按勾选顺序执行</p>' +
          data.tasks
            .filter((t) => !t.untimed || g.ids.includes(t.id))
            .sort(
              (a, b) =>
                (g.ids.includes(a.id) ? g.ids.indexOf(a.id) : Infinity) -
                (g.ids.includes(b.id) ? g.ids.indexOf(b.id) : Infinity),
            )
            .map((t) =>
              row(
                esc(t.name),
                `<input type="checkbox" class="member" value="${esc(t.id)}" ${g.ids.includes(t.id) ? 'checked' : ''}>`,
              ),
            )
            .join('') +
          btn('deleteGroup:' + id, '删除待办集', 'danger')
        : ''),
    async () => {
      const name = $('#name').value.trim(),
        color = selected('color') || colors[0];
      if (!name) return $('#name').focus();
      const ids = order.filter((id) => taskById(id));
      const newId = id || uid();
      if (
        (await save((d) => {
          if (g)
            Object.assign(
              d.groups.find((a) => a.id === id),
              { name, color, ids, chain: $('#chain').checked },
            );
          else d.groups.push({ name, color, id: newId, ids: [] });
        })) &&
        !g
      ) {
        popup(
          '',
          '<b>是否默认开启连续执行？</b><p>开启后，待办集内部的待办可以依次执行。您也可以随时点击待办集卡片上的设置按钮来设置。</p><div class="answers">' +
            btn('close', '不开启') +
            btn('enableChain:' + newId, '开启连续执行') +
            '</div>',
          null,
          'info',
        );
      }
    },
    'groupForm',
  );
  let order = g ? [...g.ids] : [];
  $$('.member').forEach(
    (el) =>
      (el.onchange = () => {
        order = order.filter((i) => i !== el.value);
        if (el.checked) order.push(el.value);
      }),
  );
}
Object.assign(actions, {
  edit: (id, g) => {
    taskForm(id, g);
    if (modal.matches('.taskForm')) modal.back = () => detail(id, g);
  },
  group: groupForm,
  add: () => (tab === 'groups' ? groupForm() : taskForm()),
  groupHelp: () =>
    info(
      '什么是待办集？',
      '一系列待办的集合，能让你更方便地组织整理自己的待办事项。<br><br>例如 待办集“复习”可以包含 复习高数、复习英语 等子待办项。<br><br>一个待办集里的子待办是可以连续执行的。',
    ),
  taskHelp: () =>
    alert(
      '普通番茄钟可选择计时方式。定目标会对照每日目标显示进度，养习惯可以每日打卡。点击卡片左侧编辑，右侧开始。',
    ),
  deleteTask: async (id) => {
    if (data.active?.task.id === id) return toast('请先结束计时');
    if (!confirm('删除待办？已保存的专注记录会保留。')) return;
    if (
      await save((d) => {
        if (d.active?.task.id === id) throw Error('Task unavailable');
        const t = d.tasks.find((t) => t.id === id);
        d.deletedTasks[id] = { name: t.name, color: t.color };
        d.tasks = d.tasks.filter((t) => t.id !== id);
        d.groups.forEach((g) => (g.ids = g.ids.filter((k) => k !== id)));
        if (d.nextBreak?.taskId === id) d.nextBreak = null;
      })
    ) {
      await photoStore('card-' + id, null);
      await photoStore('focus-' + id, null);
    }
  },
  deleteGroup: (id) =>
    confirm('删除待办集？子待办会保留。') && save((d) => (d.groups = d.groups.filter((g) => g.id !== id))),
  sort: () => {
    sorting = !sorting;
    closeModal();
    render();
  },
  move: (i, dir) =>
    save((d) => {
      const list = tab === 'tasks' ? d.tasks : d.groups,
        shown = tab === 'tasks' ? visibleTasks(d) : list;
      const target = shown[shown.indexOf(list[i]) + +dir],
        j = list.indexOf(target);
      if (j >= 0) [list[i], list[j]] = [list[j], list[i]];
    }),
  enableChain: (id) => save((d) => (d.groups.find((g) => g.id === id).chain = true)),
  toggleGroup: (id) => {
    if (expanded.has(id)) expanded.delete(id);
    else expanded.add(id);
    if (data.remember) change((d) => (d.expanded = [...expanded]));
    render();
  },
  child: (id) => {
    expanded.add(id);
    if (data.remember) change((d) => (d.expanded = [...expanded]));
    taskForm(null, id);
  },
  groupStart: (id, taskId) => {
    const g = data.groups.find((g) => g.id === id);
    begin(
      taskId,
      g.chain
        ? g.ids.slice(g.ids.indexOf(taskId) + 1).filter((i) => taskById(i) && !taskById(i).untimed)
        : [],
    );
  },
  begin: (id) => begin(id),
});

main.addEventListener('input', (e) => {
  if (e.target.id === 'findTask')
    for (const el of $$('main .task'))
      el.hidden = !el
        .querySelector('.name span')
        .textContent.toLowerCase()
        .includes(e.target.value.trim().toLowerCase());
});
