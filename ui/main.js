const extraTabs = {
  history: ['历史时间轴', 'calendar'],
  weekSummary: ['一周总结', 'stats'],
  dates: ['未来倒计时', 'clock'],
  room: ['自习室', 'bars'],
};
actions.weekSummary = () => {
  summary = true;
  viewed = today();
  weekly();
};
let tab = 'tasks',
  lastDate = today();
const app = $('#app');
function render() {
  document.documentElement.style.setProperty('--blue', Study.color(data.theme || '#055ea8'));
  app.className = tab;
  const taskPage = tab === 'tasks' || tab === 'groups';
  $('header').hidden = tab === 'mine';
  $('header').innerHTML =
    '<div class="title"><strong>' +
    names[tab] +
    '</strong>' +
    (taskPage ? btn('strict', data.strict ? '点击关闭学霸模式' : '点击开启学霸模式') : '') +
    '</div>' +
    (tab === 'stats' ? '' : btn('permission', '必开<br>权限', 'permission')) +
    ib('checkin', 'pin', '每日打卡') +
    (taskPage
      ? ib(sorting ? 'sort' : 'add', sorting ? 'check' : 'plus', sorting ? '完成排序' : '添加')
      : tab === 'stats'
        ? ib('calendar', 'medal', '打卡日历')
        : '') +
    ib('menu', 'more', '更多');
  $('nav').hidden = !!scope;
  if (scope)
    $('header').innerHTML = ib('backGroup', 'left', '返回待办集') + '<b>统计数据-' + esc(scope.name) + '</b>';
  main.innerHTML = taskPage
    ? cards(tab === 'groups')
    : tab === 'stats'
      ? stats()
      : tab === 'lock'
        ? lockPage()
        : profile();
  $('nav').innerHTML =
    Object.entries(names)
      .filter(([k]) => !data.hiddenTabs?.includes(k))
      .map(([key, name]) => btn('tab:' + key, icon(key) + name, key === tab ? 'active' : ''))
      .join('') +
    Object.entries(extraTabs)
      .filter(([k]) => data.extraTabs?.includes(k))
      .map(([k, [title, i]]) => btn(k, icon(i) + title))
      .join('');
  if (tab === 'stats') {
    initPlots();
    sweep();
  }
  if (taskPage) main.insertAdjacentHTML('afterbegin', '<div class="homeWall" data-photo="home"></div>');
  paintPhotos(main);
}
Object.assign(actions, {
  tab: (key) => {
    if (key === tab) {
      main.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    tab = key;
    sorting = false;
    render();
    main.scrollTop = 0;
  },
  menu: () =>
    ['tasks', 'groups'].includes(tab)
      ? quickMenu()
      : tab === 'stats'
        ? actions.chartSettings()
        : tab === 'lock'
          ? actions.lockSettings()
          : actions.backup(),
});
window.addEventListener('storage', (e) => {
  if (e.key !== Study.KEY) return;
  try {
    data = read();
  } catch {
    return toast('无法读取最新数据');
  }
  if (!data.active || owner !== data.active.id + ':' + data.active.runningSince) stopAudio();
  if (!data.active) {
    focusView.hidden = true;
    if (awake) keepAwake(false);
  } else if (!focusView.hidden) showFocus();
  lockScreen();
  render();
});
document.addEventListener('visibilitychange', () => {
  if (
    document.hidden &&
    data.strict &&
    data.active?.runningSince != null &&
    !Study.isBreak(data.active.phase)
  ) {
    change((d) => {
      d.interruptions.push({ date: today(), id: uid(), reason: '离开应用' });
      return true;
    });
  }
  if (!document.hidden) {
    clockTick();
    lockTick();
  }
});
function tick() {
  if (lastDate !== today()) {
    lastDate = today();
    render();
  }
  clockTick();
  lockTick();
}
render();
if (data.active) showFocus();
tick();
setInterval(tick, 300);
if (!NATIVE && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn);

window.dayStudyBack = () => {
  if (modal.open) {
    dismiss();
    return true;
  }
  if (!locked.hidden) {
    actions.unlock();
    return true;
  }
  if (!focusView.hidden) {
    if (landscape) rotateScreen(false);
    else if (data.active) stopPanel();
    return true;
  }
  if (scope) {
    actions.backGroup();
    return true;
  }
  if (sorting) {
    actions.sort();
    return true;
  }
  if (tab !== 'tasks') {
    actions.tab('tasks');
    return true;
  }
  return false;
};
