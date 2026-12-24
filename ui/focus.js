const focusView = $('#focus');
let owner,
  player,
  audio,
  settling = false,
  mode = 'off',
  volume = 30;
function stopAudio() {
  player?.stop();
  owner = null;
}
function playAudio() {
  const a = data.active;
  if (mode === 'off' || !a || a.runningSince == null || Study.isBreak(a.phase)) return stopAudio();
  try {
    audio ||= new AudioContext();
    player ||= AmbienceSounds.create(audio);
    audio.resume().catch(stopAudio);
    player.setVolume(volume);
    owner = a.id + ':' + a.runningSince;
    player
      .play(mode, a.durationMs ? Math.max(0, a.durationMs - Study.elapsed(a, Date.now())) : null)
      .catch(() => toast('录音加载失败'));
  } catch {
    toast('当前设备无法播放音频');
  }
}
async function notifyTimer(request) {
  if (!NATIVE) return;
  const a = data.active;
  if (!a) return;
  try {
    if (request && !(await NATIVE.requestPermission()).granted) return toast('未授权通知，计时仍在运行');
    if (data.active?.id !== a.id || data.active?.runningSince !== a.runningSince) return;
    const elapsedMs = Study.elapsed(a, Date.now()),
      remainingMs = Math.max(0, a.durationMs - elapsedMs),
      paused = a.runningSince === null;
    await NATIVE[paused ? 'update' : 'startForeground']({
      title: a.task.name,
      sessionId: a.id,
      revision: a.updatedAt ?? a.startedAt,
      mode: a.task.timerMode,
      phase: a.phase,
      lang: 'zh',
      stateLabel: Study.isBreak(a.phase) ? '休息中' : '进行中',
      strict: !!data.noPause && !Study.isBreak(a.phase),
      pauseLabel: '暂停',
      resumeLabel: '继续',
      stopLabel: '停止',
      overlay: overlayId === a.id,
      pauseDeadline: a.pauseDeadline || 0,
      running: !paused,
      paused,
      remainingMs,
      elapsedMs,
      soundMode: a.task.settings.soundMode,
      pausedText: paused ? '已暂停 · ' + timeText((a.durationMs ? remainingMs : elapsedMs) / 1000) : '',
    });
  } catch {
    toast('无法更新计时通知');
  }
}
async function begin(id, queue = [], rest = false) {
  const t = taskById(id);
  if (!t) return;
  if (data.active) {
    if (id === data.active.task.id) return showFocus();
    return toast('请先结束正在进行的专注');
  }
  if (t.untimed)
    return save((d) => {
      const checks = (d.checks[id] ??= {});
      if (checks[today()]) delete checks[today()];
      else checks[today()] = true;
    });
  const point = $('[data-act="begin:' + id + '"]')?.getBoundingClientRect();
  focusView.style.setProperty(
    '--origin',
    point ? point.left + point.width / 2 + 'px ' + (point.top + point.height / 2) + 'px' : '75% 25%',
  );
  const result = await change((d) => {
    if (d.active) return;
    if (!rest) d.nextBreak = null;
    const out = Study.transition(d, 'start', { expectedId: null, taskId: id, now: Date.now(), id: uid() });
    if (out) {
      d.active.queue = queue;
      const quotes = [d.quote || '红专并进，理实交融', ...(d.quotes || [])];
      const index = d.randomQuote ? Math.floor(Math.random() * quotes.length) : d.quoteIndex || 0;
      d.active.quote = quotes[(rest ? Math.max(0, index - 1) : index) % quotes.length];
      if (!rest) d.quoteIndex = index + 1;
      if (rest) d.active.focusId = lastSession;
    }
    return out;
  });
  if (result) {
    closeModal();
    if (!rest) {
      mode = data.defaultSound || 'off';
      volume = data.soundLevel ?? 30;
    }
    showFocus(true);
    if (data.autoRotate && !landscape) rotateScreen(true);
    const sessionId = data.active.id;
    if (data.defaultAwake && !awake) keepAwake(true);
    render();
    playAudio();
    await notifyTimer(true);
    if (data.active?.id === sessionId) startProtection();
  }
}
function showFocus(animate = false) {
  const a = data.active;
  if (!a) return;
  const paused = a.runningSince === null;
  if (focusView.dataset.session !== a.id) {
    focusView.className = animate ? 'enter' : '';
    focusView.dataset.session = a.id;
    focusView.innerHTML = `<div class="wall" data-photo="focus-${esc(a.task.id)}"></div>
   <div class="shade"></div><div class="tools">${ib('float', 'expand', '悬浮计时') + ib('rotate', 'phone', '切换横竖屏') + ib('extras', 'layout', '专注工具') + ib('checkPoster', 'share', '打卡保存') + ib('poster', 'download', '保存专注海报')}</div>
   <div class="quote"><span>“</span>${esc(data.active?.quote || data.quote || '红专并进，理实交融')}</div>
   <div class="dial"><svg viewBox="0 0 202 202"><circle class="track" cx="101" cy="101" r="98"/><circle class="progress" pathLength="100" cx="101" cy="101" r="98"/></svg>
   <button id="clock" data-act="looks"></button><button id="insight" data-act="insight">点击此处填写心得</button><div class="caption">${esc(a.task.name)}<small id="status"></small></div></div>
   <div class="controls">${ib('light', 'sun', '屏幕常亮') + ib('sound', 'music', '背景音') + '<button class="icon" data-act="pause" id="pause"></button>' + ib('reset', 'reset', '重新计时') + ib('stop', 'stop', '结束专注')}</div>`;
    paintPhotos(focusView);
  }
  focusView.hidden = false;
  focusView.classList.toggle('resting', Study.isBreak(a.phase));
  applyClockStyle();
  if (paused && a.pauseDeadline && !modal.open) pausePanel();
  $('#pause').disabled = !!data.noPause && !paused && !Study.isBreak(a.phase);
  $('#pause').innerHTML = icon(paused ? 'play' : 'pause');
  $('#pause').ariaLabel = paused ? '继续' : '暂停';
  $('#status').textContent = paused ? '已暂停' : Study.isBreak(a.phase) ? '休息中' : '进行中';
  clockTick();
}
function clockTick() {
  const a = data.active;
  if (!a) return;
  if (a.pauseDeadline) {
    const remaining = a.pauseDeadline - Date.now();
    if (remaining <= 0) {
      if (!settling) timer('tick');
      return;
    }
    const limit = $('#limit'),
      left = timeText(Math.ceil(remaining / 1000));
    if (limit && limit.textContent !== left) limit.textContent = left;
  }
  const ms = Study.elapsed(a, Date.now()),
    timed = a.durationMs > 0;
  if (data.immersive && !modal.open && Date.now() - lastTouch > 3000) focusView.classList.add('immersive');
  if (!focusView.hidden && $('#clock')) {
    const clock = $('#clock'),
      value = timed ? Math.ceil((a.durationMs - ms) / 1000) : Math.floor(ms / 1000);
    paintClock(
      clock,
      ms < 1400 && a.runningSince !== null && focusView.classList.contains('enter')
        ? Study.isBreak(a.phase)
          ? '休息中'
          : '开始'
        : timeText(Math.max(0, value)),
    );
    $('.progress').style.strokeDashoffset = timed
      ? Math.min(100, 0.6 + (99.4 * ms) / a.durationMs)
      : 100 - ((ms / 60000) % 1) * 100;
  }
  if (!settling && timed && ms >= a.durationMs) timer('tick');
}
async function timer(action) {
  const a = data.active;
  if (!a || settling) return;
  settling = true;
  try {
    const result = await change((d) =>
      Study.transition(d, action, { expectedId: a.id, taskId: a.task.id, now: Date.now(), id: uid() }),
    );
    if (!result) return;
    if (result.action === 'start' || result.action === 'pause') {
      closeModal();
      if (result.action === 'pause') stopAudio();
      else playAudio();
      if (!focusView.hidden) showFocus();
      notifyTimer(false);
      guardState();
      return;
    }
    stopAudio();
    overlayId = null;
    await stopProtection();
    if (NATIVE) {
      if (!result.natural) await NATIVE.cancelDone().catch(() => {});
      await NATIVE.stop().catch(() => {});
    }
    closeModal();
    if (result.natural && a.task.settings.soundMode !== 'silent' && !NATIVE) navigator.vibrate?.(300);
    if (result.natural && a.queue?.length) {
      const ids = a.queue.filter((id) => taskById(id) && !taskById(id).untimed);
      if (ids.length) {
        await begin(ids[0], ids.slice(1));
        return;
      }
    }
    if (result.natural && data.nextBreak && result.recorded) {
      lastSession = a.id;
      await begin(a.task.id, [], true);
      return;
    }
    if (result.action === 'finish' && Study.isBreak(a.phase) && !focusView.hidden) {
      paintClock($('#clock'), '已完成');
      $('.progress').style.strokeDashoffset = 100;
      focusView.classList.add('done');
      await new Promise((resolve) => setTimeout(resolve, 1250));
    }
    if (landscape) rotateScreen(false);
    const wasVisible = !focusView.hidden;
    focusView.hidden = true;
    if (awake) keepAwake(false);
    focusView.dataset.session = '';
    render();
    if (wasVisible && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      $('#app').animate([{ transform: 'translateX(100%)' }, { transform: 'none' }], {
        duration: 220,
        easing: 'ease-out',
      });
    if (action === 'reset' && result.action === 'reset') return;
    if (Study.isBreak(a.phase) && data.returnHome === false)
      return popup(
        '休息结束',
        btn('begin:' + a.task.id, '再来一次', 'primary') + btn('close', '返回主页', 'wide'),
      );
    if (
      result.natural &&
      data.nightPrompt !== false &&
      new Date().getHours() >= 21 &&
      (result.recorded || Study.isBreak(a.phase))
    )
      return popup(
        '今日专注已完成',
        btn('checkPoster', '打卡 | 保存', 'primary') + btn('close', '稍后再说', 'wide'),
      );
    if (result.timeout)
      toast('暂停已超时，' + (result.recorded ? '已保存 ' + duration(result.recorded) : '不足 5 秒，未记录'));
    else
      toast(
        Study.isBreak(a.phase)
          ? '休息结束'
          : result.recorded
            ? '已记录 ' + duration(result.recorded)
            : '不记录 5 秒钟以下的专注记录',
      );
  } finally {
    settling = false;
  }
}
function reasonDialog() {
  popup(
    '本次打断原因',
    ['手机消息', '临时有事', '注意力分散', '其他']
      .map((reason) => btn('reason:' + reason, reason, 'wide'))
      .join('') + btn('end', '直接结束', 'primary'),
  );
}
Object.assign(actions, {
  pause: () =>
    data.noPause && data.active?.runningSince != null && !Study.isBreak(data.active.phase)
      ? toast('严格模式下不可暂停，可结束计时')
      : timer(data.active?.runningSince === null ? 'start' : 'pause'),
  stop: stopPanel,
  complete: () => timer('complete'),
  discard: () => timer('reset'),
  end: () => timer('stop'),
  reason: async (reason) => {
    await change((d) => {
      d.interruptions.push({ date: today(), reason, id: uid() });
      return true;
    });
    await timer('stop');
  },
  reset: async () => {
    const a = data.active;
    if (a && data.noPause && !Study.isBreak(a.phase)) return strictStop();
    if (!a || !confirm('放弃本次进度并重新计时？')) return;
    const rest = Study.isBreak(a.phase);
    await timer('reset');
    if (rest)
      await change((d) => {
        d.nextBreak = { taskId: a.task.id, phase: a.phase };
        return true;
      });
    await begin(a.task.id, a.queue, rest);
  },
  rest: (id) => begin(id, [], true),
  skip: () => save((d) => (d.nextBreak = null)),
  looks: clockSettings,
  light: async () => {
    const enabled = !awake;
    await keepAwake(enabled);
    if (awake === enabled) toast(awake ? '开启屏幕常亮' : '关闭屏幕常亮');
  },
  shareTimer: () =>
    share(
      data.active.task.name +
        ' · 已专注 ' +
        duration(Math.floor(Study.elapsed(data.active, Date.now()) / 1000)),
    ),
  sound: () => {
    popup(
      '背景音',
      choices('audio', { off: '无声', clock: '钟表滴答', rain: '雨声' }, mode) +
        row('音量', '<input id="volume" type="range" value="' + volume + '">'),
      null,
      'soundPicker',
    );
    $('#modal form').oninput = () => {
      mode = selected('audio');
      volume = +$('#volume').value;
      playAudio();
    };
  },
});
if (NATIVE)
  NATIVE.addListener('timerAction', (d) => {
    const a = data.active;
    if (!a || a.id !== d.sessionId || d.revision !== (a.updatedAt ?? a.startedAt)) return;
    if (d.action === 'timeout') timer('tick');
    if (d.action === 'resume' && a.runningSince == null) timer('start');
    if (['pause', 'stop'].includes(d.action) && (!data.noPause || Study.isBreak(a.phase))) timer(d.action);
  });
let lastSession,
  overlayId = null,
  landscape = false,
  lastTouch = Date.now();
function pausePanel() {
  popup(
    '',
    '<strong id="limit"></strong><p>以上是暂停的限制时间。超时将自动结束并保存已专注的时间。</p><p>若需要自定义暂停时长，可在计时结束后前往 我的 · 专注计时核心设置 · 暂停上限。</p>' +
      btn('pause', '继续计时', 'capsule'),
    null,
    'paused',
  );
}
function stopPanel() {
  const a = data.active;
  if (!a) return;
  const rest = Study.isBreak(a.phase);
  if (!rest && data.noPause) return strictStop();

  popup(
    '请选择您的操作',
    (rest
      ? btn('end', '跳过当前休息计时')
      : btn('abandon', '放弃当前计时') +
        btn('complete', '提前完成计时') +
        (data.askReason ? btn('reasonDialog', '记录打断原因') : '')) + btn('close', '取消'),
    null,
    'stopPanel',
  );
}
function applyClockStyle() {
  focusView.dataset.size = data.clockSize || 'normal';
  focusView.dataset.font = data.clockFont || 'plain';
  if (!data.immersive) focusView.classList.remove('immersive');
}
function clockSettings() {
  popup(
    '计时器外观',
    row(
      '计时文字大小',
      '<select id="size"><option value="normal">普通</option><option value="big">大号</option><option value="small">小号</option></select>',
    ) +
      row(
        '计时文字显示风格',
        '<select id="font"><option value="plain">普通</option><option value="digital">电子时钟</option><option value="flip">翻页时钟</option></select>',
      ) +
      '<div class="examples">普通风格示例　　　22:18<br>电子时钟风格示例　<code>22:18</code><br>翻页时钟风格示例　<kbd>24</kbd> <kbd>31</kbd></div>' +
      row(
        '屏幕自动沉浸',
        '<input id="immersive" type="checkbox" ' + (data.immersive ? 'checked' : '') + '>',
      ) +
      '<p>3 秒无操作后隐藏工具栏，轻触屏幕恢复。</p>',
    null,
    'clockSettings',
  );
  $('#size').value = data.clockSize || 'normal';
  $('#font').value = data.clockFont || 'plain';
  $('#modal form').onchange = async () => {
    const opts = {
      clockSize: $('#size').value,
      clockFont: $('#font').value,
      immersive: $('#immersive').checked,
    };
    await change((d) => Object.assign(d, opts));
    applyClockStyle();
    clockTick();
  };
}
function rotateScreen(turn) {
  landscape = turn;
  if (NATIVE) return NATIVE.rotate({ landscape: turn });
  focusView.classList.toggle('rotated', turn);
}
document.addEventListener('pointerdown', () => {
  lastTouch = Date.now();
  focusView.classList.remove('immersive');
});
function floatPrompt() {
  if (!NATIVE) return info('悬浮计时', '跨应用悬浮窗需要在 Android 版开启。');
  if (overlayId === data.active.id) {
    overlayId = null;
    notifyTimer(false);
    return toast('悬浮计时已关闭');
  }
  popup(
    '',
    '<b>悬浮窗权限 提示</b><p>此权限用于专注悬浮窗。授权后，在其他应用上方显示本次专注计时。再次点击悬浮窗按钮可关闭。</p><div class="answers">' +
      btn('close', '取消') +
      btn('allowFloat', '现在去授予') +
      '</div>',
    null,
    'info',
  );
}
let pendingFloat;
async function allowFloat() {
  closeModal();
  const a = data.active;
  if (!a || !NATIVE) return;
  const access = await NATIVE.overlayAccess();
  if (!access.granted) {
    pendingFloat = a.id;
    await NATIVE.openOverlay();
    return;
  }
  if (data.active?.id !== a.id) return;
  overlayId = a.id;
  await notifyTimer(true);
}
document.addEventListener('visibilitychange', async () => {
  if (!document.hidden && pendingFloat) {
    const id = pendingFloat;
    pendingFloat = null;
    if (data.active?.id === id && (await NATIVE.overlayAccess()).granted) allowFloat();
  }
});
function calculate() {
  let result = null,
    op = null,
    typed = '';
  const keys = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '=', '+'];
  popup(
    '计算器',
    '<output id="answer">0</output><div class="keys">' +
      keys.map((k) => btn('key:' + k, k)).join('') +
      '</div>' +
      btn('key:C', '清除', 'wide'),
  );
  const output = $('#answer');
  actions.key = (key) => {
    if (!output.isConnected) return;
    if (key === 'C') {
      result = null;
      op = null;
      typed = '';
      output.value = '0';
      return;
    }
    if (/[0-9.]/.test(key)) {
      if (typed.length < 12 && !(key === '.' && typed.includes('.'))) typed += key;
      output.value = typed;
      return;
    }
    if (typed) {
      const n = +typed;
      result = op ? { '+': result + n, '−': result - n, '×': result * n, '÷': result / n }[op] : n;
      if (!Number.isFinite(result)) {
        actions.key('C');
        output.value = '无法计算';
        return;
      }
      output.value = +result.toPrecision(12);
      typed = '';
    }
    op = key === '=' ? null : key;
  };
}
let posterDate = today(),
  timeline = false,
  bright = false;
let posterPeriod = 'day',
  posterCustom = null;
function posterRange() {
  return posterPeriod === 'custom' ? posterCustom : bounds(posterDate, posterPeriod);
}
function checkPoster() {
  const rows = collect(data, posterDate, posterDate);
  const slices = collect(data, ...posterRange());
  const streak = Planner.streak(data, today());
  popup(
    '打卡 | 保存',
    '<div class="dateLine">' +
      posterDate.replace('-', '年').replace('-', '月') +
      '日</div><small>共专注' +
      streak.days +
      '天　连续专注' +
      streak.count +
      '天</small>' +
      '<section><div class="chartTitle"><b>当日专注</b>' +
      ib('posterDay:-1', 'left', '前一天') +
      ib('posterDay:1', 'right', '后一天') +
      '</div>' +
      metrics(rows, false) +
      '</section>' +
      '<div class="tabs">' +
      btn('posterView:pie', '分布图', timeline ? '' : 'chosen') +
      btn('posterView:list', '时间轴', timeline ? 'chosen' : '') +
      '</div>' +
      '<section>专注时长分布　' +
      (timeline
        ? posterDate
        : posterRange()
            .filter((d, i, arr) => !i || d !== arr[0])
            .join(' 至 ')) +
      (timeline
        ? rows
            .map((r) => row(esc(r.startTime) + ' ' + esc(describe(r).name), duration(r.duration)))
            .join('') || '<p>暂无专注记录</p>'
        : pieChart(slices, posterPeriod, true)) +
      '</section><small>' +
      esc(data.active?.quote || data.quote || '红专并进，理实交融') +
      '　　 DayStudy</small>',
    null,
    'posterCard' + (bright ? ' bright' : ''),
  );
  if (!bright) {
    modal.querySelector('form').dataset.photo = 'poster';
    paintPhotos(modal);
  }
  sweep(modal);
  $('.posterCard .bar .icon').insertAdjacentHTML(
    'beforebegin',
    ib('brightness', 'sun', '切换明暗') +
      ib('saveCard', 'download', '保存打卡') +
      ib('posterReset', 'reset', '回到今天') +
      ib('shareCard', 'share', '分享打卡'),
  );
}
Object.assign(actions, {
  float: floatPrompt,
  allowFloat,
  rotate: () => rotateScreen(!landscape),
  checkPoster: () => {
    posterDate = today();
    posterPeriod = 'day';
    timeline = false;
    checkPoster();
  },
  posterUnit: (u) => {
    if (u !== 'custom') {
      posterPeriod = u;
      return checkPoster();
    }
    popup(
      '自定义日期',
      row('起始日期', '<input type="date" id="from" required value="' + posterDate + '">') +
        row('结束日期', '<input type="date" id="to" required value="' + posterDate + '">'),
      () => {
        if ($('#from').value > $('#to').value) return toast('起始日期不能晚于结束日期');
        posterCustom = [$('#from').value, $('#to').value];
        posterPeriod = u;
        checkPoster();
      },
    );
  },
  reasonDialog,
  abandon: () => {
    if (confirm('放弃当前计时？本次专注将不记录。')) timer('reset');
  },
  extras: () =>
    darkMenu(
      [
        ['motion', '动态氛围背景'],
        ['calculator', '计算器'],
      ],
      $('[data-act="extras"]'),
    ),
  calculator: calculate,
  motion: () =>
    popup(
      '动态氛围背景',
      btn('animate:none', '纯色或上传背景', 'wide') +
        btn('animate:snow', '飘雪', 'wide') +
        btn('animate:stars', '星光', 'wide'),
    ),
  animate: (type) => {
    $('.particles')?.remove();
    if (type !== 'none') {
      focusView.insertAdjacentHTML(
        'afterbegin',
        '<div class="particles ' +
          type +
          '">' +
          Array.from(
            { length: 60 },
            () =>
              '<i style="left:' +
              Math.random() * 100 +
              '%;top:' +
              Math.random() * 100 +
              '%;animation-delay:-' +
              Math.random() * 13 +
              's;animation-duration:' +
              (4 + Math.random() * 10) +
              's"></i>',
          ).join('') +
          '</div>',
      );
    }
    closeModal();
  },
  insight: () =>
    popup(
      '休息心得',
      '<textarea id="note" maxlength="800" placeholder="记录这次专注的收获">' +
        esc(data.notes?.[data.active.focusId || data.active.id]) +
        '</textarea>',
      () =>
        save((d) => {
          (d.notes ??= {})[d.active.focusId || d.active.id] = $('#note').value;
        }),
    ),
  posterDay: (by) => {
    posterDate = shift(posterDate, +by);
    checkPoster();
  },
  posterReset: () => {
    posterDate = today();
    checkPoster();
  },
  posterView: (type) => {
    timeline = type === 'list';
    checkPoster();
  },
  brightness: () => {
    bright = !bright;
    checkPoster();
  },
  shareCard: () => {
    const span = timeline ? [posterDate, posterDate] : posterRange();
    const rows = collect(data, ...span);
    return share(
      [...new Set(span)].join(' 至 ') + ' · 专注 ' + rows.length + ' 次，共 ' + duration(seconds(rows)),
    );
  },
  saveCard: () => poster(posterDate),
});

// The top of the old card folds away, then the new bottom falls into place.
function paintClock(el, label) {
  const flip = data.clockFont === 'flip' && label.includes(':');
  const key = (flip ? 'flip' : 'plain') + label;
  if (el.dataset.value === key) return;
  el.dataset.value = key;
  el.setAttribute('aria-label', label);
  el.classList.toggle('long', label.length > 5);
  el.classList.toggle('split', flip);
  if (!flip) {
    el.textContent = label;
    return;
  }
  const parts = label.split(':');
  if (el.children.length !== parts.length)
    el.innerHTML = parts.map(() => '<span class="leaf" aria-hidden="true"></span>').join('');
  parts.forEach((num, i) => {
    const leaf = el.children[i],
      old = leaf.dataset.number;
    if (old === num) return;
    leaf.dataset.number = num;
    const turn = old && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    leaf.innerHTML =
      '<i>' +
      num +
      '</i><i class="bottom">' +
      (turn ? old : num) +
      '</i>' +
      (turn ? '<i class="fold">' + old + '</i><i class="bottom fall">' + num + '</i>' : '');
  });
}
let wakeLock,
  awake = false;
async function keepAwake(enable) {
  awake = enable;
  try {
    if (NATIVE) await NATIVE.keepAwake({ enable });
    else if (enable) {
      const lock = await navigator.wakeLock.request('screen');
      if (!awake) await lock.release();
      else wakeLock = lock;
    } else await wakeLock?.release();
  } catch {
    awake = false;
    toast('当前设备无法开启屏幕常亮');
  }
  $('[data-act="light"]')?.setAttribute('aria-pressed', String(awake));
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && awake && !NATIVE) keepAwake(true);
});
