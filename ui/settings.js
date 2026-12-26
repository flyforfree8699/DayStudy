function itemLine(action, i, title, sub = '', tail = '') {
  const label = icon(i) + '<span>' + title + (sub ? '<small>' + sub + '</small>' : '') + '</span>' + tail;
  return action ? btn(action, label, 'pref') : '<label class="pref">' + label + '</label>';
}
function switchLine(key, i, title, sub = '', defaultOn = false) {
  return itemLine('', i, title, sub, toggle(key, data[key] ?? defaultOn));
}
function bindPrefs() {
  for (const el of $$('#modal input[type=checkbox]'))
    el.onchange = async () => {
      const key = el.id,
        enabled = el.checked;
      if (enabled && key === 'quiet') {
        if (!NATIVE) {
          el.checked = false;
          return toast('请在 Android 安装版开启勿扰');
        }
        const access = await NATIVE.quietAccess().catch(() => null);
        if (!access) {
          el.checked = false;
          return toast('请检查 Android 版本和系统勿扰设置');
        }
        if (!access.granted) {
          el.checked = false;
          return NATIVE.quietAccess({ open: true }).catch(() => toast('请在系统设置中允许勿扰权限'));
        }
      }
      if (enabled && key === 'strict' && !NATIVE) toast('网页版仅记录离开，屏幕固定需 Android 授权');
      if (
        await change((d) => {
          d[key] = enabled;
          if (key === 'remember') d.expanded = enabled ? [...expanded] : [];
          return true;
        })
      )
        render();
      else el.checked = !enabled;
    };
}
function page(title, html, cls = '') {
  popup(title, html, null, 'settingsPage ' + cls);
  const bar = $('.settingsPage .bar');
  bar.innerHTML = ib('close', 'arrow', '返回') + '<strong>' + title + '</strong>';
}
function strictPanel() {
  popup(
    '学霸模式选项',
    switchLine('strict', 'blocked', '学霸模式', '开始专注时请求 Android 屏幕固定') +
      switchLine('noPause', 'blocked', '严格模式', '计时开始后不可暂停或提前完成') +
      switchLine('quiet', 'bell', '拦截通知', '专注计时或锁机期间开启系统勿扰') +
      itemLine('stronger', 'arrow', '提升强制性选项', '防止强行结束专注') +
      itemLine('whiteGlobal', 'layout', '学霸模式全局白名单', '可放入学习类应用，避免误判打断'),
    null,
    'strictPanel',
  );
  $('.strictPanel .bar .icon').outerHTML = ib('strictHelp', 'help', '帮助');
  bindPrefs();
}
function whitelist(task) {
  const old = (task || data).allowedApps || [];
  popup(
    task ? '独立白名单' : '学霸模式全局白名单',
    '<p>屏幕固定期间无法切换应用。解除固定后，若只打开白名单里的应用，本次离开不计打断。需要授予使用情况访问权限。</p>' +
      (NATIVE ? btn('authorizeUsage', '使用情况访问设置', 'wide') : '') +
      '<div id="appsList"></div><textarea id="packages" placeholder="每行填写一个应用包名">' +
      esc(old.join('\n')) +
      '</textarea>',
    async () => {
      const allowed = [
        ...new Set(
          $('#packages')
            .value.split(/\s+/)
            .filter((v) => /^[a-zA-Z0-9_.]+$/.test(v)),
        ),
      ];
      if (
        await save((d) => {
          (task ? d.tasks.find((t) => t.id === task.id) : d).allowedApps = allowed;
        })
      )
        (task ? detail : strictPanel)();
    },
  );
  modal.back = task ? () => detail() : strictPanel;
  const box = $('#appsList');
  if (NATIVE)
    NATIVE.usage({ start: Date.now() - 86400000, end: Date.now(), icons: false })
      .then((res) => {
        if (!res.granted || !box.isConnected) return;
        box.innerHTML = res.rows
          .filter((r) => r.pkg)
          .map((r) =>
            row(
              esc(r.label),
              '<input type="checkbox" value="' +
                esc(r.pkg) +
                '" ' +
                (old.includes(r.pkg) ? 'checked' : '') +
                '>',
            ),
          )
          .join('');
        box.onchange = (e) => {
          const list = new Set($('#packages').value.split(/\s+/).filter(Boolean));
          e.target.checked ? list.add(e.target.value) : list.delete(e.target.value);
          $('#packages').value = [...list].join('\n');
        };
      })
      .catch(() => {});
}
let prefsScroll = 0;
function settings(lock = false, scroll = 0) {
  const base =
    itemLine('ringPrefs', 'bell', '铃声震动设置', '开启或关闭铃声震动') +
    itemLine('audioPrefs', 'music', '默认背景音乐 | 白噪音', '钟表滴答与雨声，离线播放') +
    itemLine('numberPref:rest', 'leaf', '默认休息时长', '', (data.rest || 5) + ' 分钟') +
    itemLine('quotePrefs', 'book', '自定义番茄格言', '格言将会展示在计时或锁机页面上方');
  const focus =
    switchLine('showLocked', 'lock', '锁屏番茄钟', '番茄钟开始后在锁屏界面显示') +
    itemLine('numberPref:pauseMinutes', 'pause', '自定义暂停上限时间', '到达上限后自动继续计时', data.pauseMinutes + ' 分钟') +
    itemLine(
      'numberPref:exitLimit',
      'arrow',
      '每月主动退出严格模式计时上限次数',
      '',
      (data.exitLimit ?? 2) + '次',
    ) +
    switchLine('midnight', 'moon', '午夜模式', '开启后，0–4点的新计时会被计入前一天') +
    switchLine('noStrike', 'check', '不在待办名称上划完成线', '开启后，已完成的待办不会画上黑色的横线') +
    switchLine('fixed', 'pin', '固定排序', '开启后，已完成的待办不移动到列表最下方') +
    switchLine('remember', 'list', '记住待办集的展开状态') +
    switchLine('searchable', 'search', '待办较多时可下拉搜索', '', true) +
    switchLine('defaultAwake', 'sun', '默认在待办计时中开启屏幕常亮') +
    switchLine('autoRotate', 'phone', '默认在待办计时开始后横屏', '开启后，在开始番茄钟计时时会自动横屏') +
    switchLine(
      'hideTomorrow',
      'check',
      '默认勾选 完成后第二天不显示',
      '针对新建的普通待办，习惯或目标类待办除外',
    ) +
    switchLine('returnHome', 'left', '休息计时结束后弹回软件主界面', '', true) +
    switchLine('nightPrompt', 'moon', '晚间专注完成后弹出打卡提示', '', true) +
    switchLine('remindNotify', 'bell', '开启定时提醒通知栏通知', '', true) +
    itemLine('numberPref:minutes', 'clock', '默认专注时长', '', (data.minutes || 25) + ' 分钟') +
    switchLine('askReason', 'list', '结束时询问打断原因') +
    itemLine('looks', 'clock', '计时器外观') +
    itemLine('permission', 'settings', '提升计时稳定性', '查看后台提醒和屏幕固定设置');
  page(
    '专注计时设置',
    '<h2>基础设置</h2>' +
      base +
      '<h2>高级设置-' +
      (lock ? '锁机' : '番茄钟') +
      '</h2><div class="prefTabs">' +
      btn('settingTab:focus', '番茄钟设置', lock ? '' : 'on') +
      btn('settingTab:lock', '锁机设置', lock ? 'on' : '') +
      '</div>' +
      (lock
        ? switchLine(
            'pin',
            'lock',
            '快速锁机时请求系统屏幕固定',
            '需要在 Android 中确认，可随时按系统提示解除',
          ) +
          switchLine('quiet', 'bell', '拦截通知', '开启系统勿扰') +
          itemLine('schedule', 'calendar', '自定义锁机时间段')
        : focus),
    'core',
  );
  modal.scrollTop = scroll;
  bindPrefs();
  $('.core form').addEventListener('click', () => (prefsScroll = modal.scrollTop), true);
}
function subPref(title, html, update) {
  popup(title, html, async () => {
    if (await save(update)) settings(false, prefsScroll);
  });
  modal.back = () => settings(false, prefsScroll);
}
const prefLimits = {
  rest: ['默认休息时长', 5, 1, 60],
  pauseMinutes: ['自定义暂停上限时间', 3, 1, 60],
  minutes: ['默认专注时长', 25, 1, 180],
  exitLimit: ['每月主动退出严格模式计时上限次数', 2, 0, 99],
};
Object.assign(actions, {
  strict: strictPanel,
  whiteTask: () => whitelist(taskById(detailId)),
  whiteGlobal: () => whitelist(),
  stronger: () => {
    popup(
      '提升强制性选项',
      switchLine('strict', 'lock', '专注时请求系统屏幕固定') +
        switchLine('noPause', 'blocked', '严格模式') +
        itemLine('numberPref:exitLimit', 'arrow', '每月主动退出上限', '', (data.exitLimit ?? 2) + '次') +
        '<p>系统退出方式始终可用。用完次数后仍可紧急结束，本次计时将放弃。</p>',
    );
    bindPrefs();
    modal.back = strictPanel;
  },
  strictHelp: () => {
    info(
      '学霸模式',
      '屏幕固定与勿扰需要由你在 Android 授权。白名单只用于判断打断，不会绕过屏幕固定。严格模式不允许暂停和提前完成，可通过退出选项结束。',
    );
    modal.back = strictPanel;
  },
  settings: () => settings(),
  settingTab: (k) => settings(k === 'lock', prefsScroll),
  numberPref: (key) => {
    const [title, fallback, min, max] = prefLimits[key];
    subPref(
      title,
      field('amount', key === 'exitLimit' ? '次数' : '分钟', data[key] ?? fallback, min, max),
      (d) => (d[key] = +$('#amount').value),
    );
  },
  ringPrefs: () =>
    subPref(
      '铃声震动设置',
      choices('tone', { silent: '静音', vibrate: '震动', ring: '铃声' }, data.alertMode || 'silent') +
        row('同步到已有待办', toggle('applyAll', false)),
      (d) => {
        d.alertMode = selected('tone');
        if ($('#applyAll').checked)
          d.tasks.forEach((t) => (t.settings = { ...t.settings, soundMode: d.alertMode }));
      },
    ),
  audioPrefs: () =>
    subPref(
      '默认背景音乐 | 白噪音',
      choices('soundDefault', { off: '无声', clock: '钟表滴答', rain: '雨声' }, data.defaultSound || 'off') +
        row('音量', '<input id="level" type="range" value="' + (data.soundLevel ?? 30) + '">'),
      (d) => {
        d.defaultSound = selected('soundDefault');
        d.soundLevel = +$('#level').value;
      },
    ),
  quotePrefs: () => {
    const lines = [data.quote || '红专并进，理实交融', ...(data.quotes || [])];
    subPref(
      '自定义番茄格言',
      row(
        '格言随机方式',
        choices('order', { cycle: '轮换', random: '随机' }, data.randomQuote ? 'random' : 'cycle'),
      ) +
        '<div id="lines"></div>' +
        btn('newQuote', '＋ 添加本地格言', 'wide'),
      (d) => {
        const values = $$('#lines input')
          .map((el) => el.value.trim())
          .filter(Boolean);
        d.quote = values.shift() || '';
        d.quotes = values;
        d.quoteIndex = 0;
        d.randomQuote = selected('order') === 'random';
      },
    );
    lines.forEach(addQuote);
  },
  newQuote: () => addQuote(''),
  delQuote: (index) => document.getElementById(index)?.remove(),
});
function addQuote(v) {
  const id = 'quote-' + uid();
  $('#lines').insertAdjacentHTML(
    'beforeend',
    '<div class="row" id="' +
      id +
      '"><input maxlength="60" value="' +
      esc(v) +
      '" placeholder="写下格言">' +
      ib('delQuote:' + id, 'close', '删除') +
      '</div>',
  );
}
const swatches = [
  '#af96c8',
  '#91a2cd',
  '#ed7296',
  '#ff7773',
  '#73ccdf',
  '#408cc9',
  '#ed94cc',
  '#ffa6b2',
  '#8164ea',
  '#73808d',
  '#00868a',
  '#646464',
  '#1cb3a5',
  '#4569dd',
  '#c59360',
  '#303952',
];
const palettes = [
  'ff90a4 8bd1ca fbc47c a8c5f6 a686d6',
  'ba98d5 6cbadf 8d9dc7 adb4de 5883b8',
  'f29db3 fa8899 f8a6c8 ffacad d987a1',
  'a5bdd4 8e8faf 5e6891 515a70 30344c',
  '459988 b6d66d f4cc68 ef965a e06c65',
  'ff7589 a78ad5 6294d5 6ebfa8 77b090',
  '96d2c8 90afeb 73ccb0 94d3e3 f2a8b3',
  '342b67 21538c 378eb4 90c5df dff1f5',
  'a49ace ebc0e7 91cecd 7eafce e3f7a8',
].map((p) => p.split(' ').map((c) => '#' + c));
function appearance(type = 'home') {
  const tabs = [
    ['focus', '专注计时背景图'],
    ['home', '主界面背景图'],
    ['card', '待办卡片背景'],
    ['clock', '计时器外观'],
  ];
  let body =
    '<div class="skinTabs">' +
    tabs.map(([k, v]) => btn('appearance:' + k, v, k === type ? 'on' : '')).join('') +
    '</div>';
  if (type === 'clock') {
    clockSettings();
    modal.back = () => appearance('home');
    return;
  }
  if (type === 'card')
    body +=
      data.tasks.map((t) => photoControls('card-' + t.id, esc(t.name))).join('') || '<p>请先创建待办</p>';
  else {
    body +=
      '<h3>简约　<small>本地</small></h3><div class="gallery">' +
      ['#d9c4d7', '#adc2d9', '#89b5a5'].map((c) => btn('solid:' + type + ':' + c, '', '', c)).join('') +
      btn('photo:' + type, '自定义', 'customTile') +
      btn('resetSkin:' + type, '恢复默认') +
      '</div>' +
      (type === 'home'
        ? photoControls('profile', '我的页头') + photoControls('poster', '打卡海报')
        : data.tasks.map((t) => photoControls('focus-' + t.id, esc(t.name))).join(''));
  }
  page('海报背景和外观', body, 'skinPage');
  $$('.gallery button[aria-label]').forEach((el) => (el.style.backgroundColor = el.ariaLabel));
}
function theme() {
  popup(
    '选择一个喜欢的主题颜色吧',
    '<div class="swatches">' +
      swatches.map((c) => btn('paint:' + c, '<i style="background:' + c + '"></i>', '', c)).join('') +
      '</div>' +
      btn('customTheme', icon('palette') + '自定义主题颜色', 'skinBtn') +
      btn('pieTheme', icon('stats') + '专注扇形图配色', 'skinBtn'),
    null,
    'colorPage',
  );
}
Object.assign(actions, {
  appearance,
  theme,
  skinMenu: () =>
    layer('skinMenu', [
      ['appearance:home', '主界面 | 专注背景图'],
      ['theme', '主题颜色'],
      ['widgets', '桌面小组件'],
    ]),
  paint: (c) => save((d) => (d.theme = Study.color(c))),
  solid: async (type, c) => {
    await photoStore(type, null);
    await save((d) => (d[type + 'Color'] = Study.color(c)));
  },
  resetSkin: async (type) => {
    await photoStore(type, null);
    await save((d) => delete d[type + 'Color']);
  },
  customTheme: () =>
    layer('customTheme', [
      ['hex', '输入十六进制颜色'],
      ['rgb', '调整三原色组合'],
    ]),
  hex: () => {
    popup(
      '输入十六进制颜色',
      '<input id="hex" required pattern="#?[A-Fa-f0-9]{6}" maxlength="7" value="' +
        Study.color(data.theme || '#055ea8') +
        '">',
      () => actions.paint('#' + $('#hex').value.replace('#', '')),
    );
    modal.back = theme;
  },
  rgb: () => {
    const c = data.theme || '#055ea8';
    popup(
      '调整三原色组合',
      '<div id="sample"></div>' +
        ['红', '绿', '蓝']
          .map((v, i) =>
            row(
              v,
              '<input class="slider" type="range" max="255" value="' +
                parseInt(c.slice(i * 2 + 1, i * 2 + 3), 16) +
                '">',
            ),
          )
          .join(''),
      () => actions.paint(color()),
    );
    const color = () =>
      '#' +
      $$('.slider')
        .map((e) => (+e.value).toString(16).padStart(2, '0'))
        .join('');
    modal.oninput = () => {
      if ($('#sample')) $('#sample').style.background = color();
    };
    modal.oninput();
    modal.back = theme;
  },
  pieTheme: () => {
    popup(
      '',
      '<div class="palettes">' +
        palettes
          .map((p, i) =>
            btn(
              'applyPie:' + i,
              p.map((c) => '<i style="background:' + c + '"></i>').join('') +
                (data.palette === i ? ' ✓' : ''),
            ),
          )
          .join('') +
        btn('customPie', icon('book'), '', '手动配色') +
        '</div>',
      null,
      'piePicker',
    );
    modal.back = theme;
  },
  applyPie: (i) =>
    save((d) => {
      d.palette = +i;
      d.tasks.forEach((t, j) => (t.color = palettes[i][j % 5]));
    }),
  customPie: () => {
    popup(
      '专注扇形图配色',
      data.tasks
        .map((t) =>
          row(esc(t.name), '<input class="pieColor" type="color" value="' + Study.color(t.color) + '">'),
        )
        .join('') || '<p>请先创建一个待办。</p>',
      () =>
        save((d) => {
          $$('.pieColor').forEach((v, i) => (d.tasks[i].color = v.value));
          delete d.palette;
        }),
    );
    modal.back = actions.pieTheme;
  },
});

let focusPinned = false,
  departed = null;
async function focusPinState(sessionId = data.active?.id) {
  if (!NATIVE || !sessionId) return { pinned: false, owned: false };
  try {
    return await NATIVE.pinState({ sessionId });
  } catch {
    return { pinned: false, owned: false };
  }
}
function guardState() {
  if (!NATIVE) return;
  const a = data.active,
    studying = a && !Study.isBreak(a.phase);
  let until = 0;
  if (data.quiet) {
    if (studying)
      until =
        (a.pauseDeadline || Date.now()) +
        (a.durationMs ? Math.max(0, a.durationMs - Study.elapsed(a, Date.now())) : 43200000);
    if (data.lock && !data.lock.rest) until = Math.max(until, data.lock.end);
  }
  NATIVE.guard({ show: !!(studying && data.showLocked), until }).catch(() => toast('请检查系统勿扰权限'));
}
async function startProtection() {
  guardState();
  const a = data.active;
  if (!NATIVE || !data.strict || !a || Study.isBreak(a.phase) || data.lock) return;
  const state = await focusPinState(a.id);
  if (data.active?.id !== a.id) return;
  if (state.owned) {
    focusPinned = true;
    return;
  }
  if (state.pinned) return;
  try {
    await NATIVE.pin({ sessionId: a.id, until: Date.now() + Math.min(43200000, a.durationMs || 43200000) });
    focusPinned = true;
  } catch {
    toast('请在 Android 设置中启用屏幕固定');
  }
}
async function stopProtection(sessionId = data.active?.id) {
  guardState();
  if (NATIVE && !data.lock && sessionId) {
    const state = await focusPinState(sessionId);
    if (state.owned) await NATIVE.unpin({ sessionId }).catch(() => toast('请按系统提示解除固定'));
  }
  focusPinned = false;
}
async function trackDeparture() {
  const a = data.active;
  if (document.hidden) {
    if (data.strict && a?.runningSince != null && !Study.isBreak(a.phase))
      departed = { start: Date.now(), task: a.task.id };
    return;
  }
  const visit = departed;
  departed = null;
  if (!visit) return;
  const allowed = new Set([...(data.allowedApps || []), ...(taskById(visit.task)?.allowedApps || [])]);
  if (allowed.size && NATIVE) {
    const apps = (await NATIVE.leftApps({ start: visit.start }).catch(() => null))?.packages;
    if (apps?.length && apps.every((pkg) => allowed.has(pkg))) return;
  }
  await change((d) => {
    d.interruptions.push({ date: Study.localDate(new Date(visit.start)), id: uid(), reason: '离开应用' });
    return true;
  });
}
function strictStop() {
  const key = today().slice(0, 7),
    remaining = Math.max(0, (data.exitLimit ?? 2) - (data.earlyExits?.[key] || 0));
  popup(
    '严格模式',
    '<p>严格模式下不能暂停或提前完成。' +
      (remaining
        ? '本月还可主动退出 ' + remaining + ' 次。退出后按实际时长记录。'
        : '本月主动退出次数已用完，紧急退出会放弃本次记录。') +
      '</p>' +
      btn('close', '继续专注', 'primary') +
      btn('exitStrict', remaining ? '主动退出' : '紧急退出', 'wide'),
  );
}
actions.exitStrict = async () => {
  const key = today().slice(0, 7);
  if (!confirm('确认退出本次严格计时？')) return;
  const keep = await change((d) => {
    if (!d.active) return;
    const events = (d.earlyExits ??= {});
    if ((events[key] || 0) >= (d.exitLimit ?? 2)) return false;
    events[key] = (events[key] || 0) + 1;
    return true;
  });
  if (keep !== undefined) await timer(keep ? 'stop' : 'reset');
};
actions.otherPrefs = () => {
  const list = data.tasks.filter((t) => hiddenTask(data, t));
  popup(
    '其他设置',
    itemLine('backup', 'cloud', '备份 | 恢复') +
      '<h3>已归档待办</h3>' +
      (list.map((t) => itemLine('restoreTask:' + t.id, 'check', esc(t.name), '点击恢复显示')).join('') ||
        '<p>暂无已归档待办</p>'),
  );
};
actions.restoreTask = async (id) => {
  if (
    await save((d) => {
      d.tasks.find((t) => t.id === id).hideAfter = false;
    })
  )
    actions.otherPrefs();
};
function updateWidget(pin = false) {
  if (!NATIVE) return;
  const day = today(),
    rows = data.sessions[day] || [];
  NATIVE.widget({ day, seconds: Planner.seconds(rows), count: rows.length, pin })
    .then((r) => {
      if (pin && !r.requested) toast('请在桌面长按空白处添加 DayStudy 小组件');
    })
    .catch(() => {
      if (pin) toast('请在系统桌面添加小组件');
    });
}
actions.widgets = () =>
  popup(
    '桌面小组件',
    '<p>显示今日专注时长与记录数，点击小组件打开 DayStudy。</p>' +
      (NATIVE ? btn('pinWidget', '添加到桌面', 'primary') : '请在 Android 版中添加。'),
  );
actions.pinWidget = () => updateWidget(true);
