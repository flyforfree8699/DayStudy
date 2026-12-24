let viewed = today(),
  reverseHistory = true,
  summary = false;
const filteredHistory = (...range) =>
  chartRows(...range).filter((r) => !historyFilter || r.taskId === historyFilter);
const historyRows = () =>
  filteredHistory(viewed, viewed).sort(
    (a, b) => a.startTime.localeCompare(b.startTime) * (reverseHistory ? -1 : 1),
  );
function historyPage() {
  const [a, b] = bounds(viewed, 'month');
  let grid = '一二三四五六日'
    .split('')
    .map((v) => '<small>' + v + '</small>')
    .join('');
  for (let day = bounds(a, 'week')[0]; day <= bounds(b, 'week')[1]; day = shift(day, 1)) {
    grid += btn(
      'viewDay:' + day,
      +day.slice(-2),
      [
        day === viewed ? 'current' : '',
        day === today() ? 'now' : '',
        day < a || day > b ? 'dim' : '',
        filteredHistory(day, day).length ? 'hasRows' : '',
      ].join(' '),
    );
  }
  const rows = historyRows();
  popup(
    periodLabel(viewed, 'month'),
    '<div class="monthGrid">' +
      grid +
      '</div><div class="historyTools">' +
      ib('historyMove:-1', 'left', '上月') +
      ib('weekly', 'calendar', '一周总览') +
      ib('heat', 'stats', '热力图') +
      ib('manual', 'plus', '补录') +
      ib('shareDay', 'share', '分享') +
      ib('reverse', 'sort', '排序') +
      ib('historyMove:1', 'right', '下月') +
      '</div>' +
      rows
        .map((r, i) => {
          const task = describe(r),
            [h, m] = r.startTime.split(':').map(Number),
            end = (h * 60 + m + Math.floor(r.duration / 60)) % 1440;
          const goal =
            task.timerMode === 'countdown'
              ? task.settings?.duration
              : task.timerMode === 'pomodoro'
                ? task.settings?.focusDuration
                : null;
          return btn(
            'historyDetail:' + i,
            '<small>' +
              pad(Math.floor(end / 60)) +
              ':' +
              pad(end % 60) +
              '<br>⁝<br>' +
              esc(r.startTime) +
              '</small><span><b>' +
              esc(task.name) +
              '</b><small>' +
              esc(data.notes?.[noteKey(r)] || '点击填写心得') +
              '</small>' +
              duration(r.duration) +
              '</span><span>' +
              (goal ? Math.min(100, Math.round(r.duration / goal / 0.6)) + '%' : '已记录') +
              '</span>',
            'historyRow',
          );
        })
        .join('') +
      (rows.length ? '' : '<p>今天还没有专注记录</p>'),
    null,
    'history',
  );
  if (historyFilter && !scope)
    modal.back = () => {
      historyFilter = null;
      detail();
    };
}
function noteKey(r) {
  return r.id.endsWith('-' + r.date) ? r.id.slice(0, -11) : r.id;
}
function weekly() {
  const [from, to] = bounds(viewed, 'week'),
    rows = filteredHistory(from, to);
  const days = Array.from({ length: 7 }, (_, i) => shift(from, i));
  const start = (r) => +r.startTime.slice(0, 2) + +r.startTime.slice(3, 5) / 60;
  const first = Math.min(17, ...rows.map((r) => Math.floor(start(r))));
  let html =
    '<div class="tabs">' +
    btn('weekView:0', '一周纵览', summary ? '' : 'chosen') +
    btn('weekView:1', '一周总结', summary ? 'chosen' : '') +
    '</div><div class="historyTools">' +
    ib('weekMove:-1', 'left', '上周') +
    from +
    ' ～ ' +
    to +
    ib('weekMove:1', 'right', '下周') +
    '</div>';
  const title = (i) => '周' + '一二三四五六日'[i] + ' ' + days[i].slice(-2);
  if (summary)
    html +=
      '<h2>' +
      duration(seconds(rows)) +
      '</h2><div class="weekSummary">' +
      days
        .map((day, i) => {
          const list = rows.filter((r) => r.date === day);
          return btn(
            'viewDay:' + day,
            title(i) +
              '　' +
              (list.length ? duration(seconds(list)) : '') +
              Study.taskSlices(list, describe)
                .slices.map(
                  (s) =>
                    '<span style="background:' +
                    s.color +
                    '40">' +
                    esc(s.name) +
                    ' · ' +
                    duration(s.duration) +
                    '</span>',
                )
                .join(''),
          );
        })
        .join('') +
      '</div>';
  else
    html +=
      '<div class="weekGrid"><div>　' +
      Array.from({ length: 24 - first }, (_, i) => '<span>' + (i + first) + '</span>').join('') +
      '</div>' +
      days
        .map(
          (day, i) =>
            '<div>' +
            btn('viewDay:' + day, title(i)) +
            rows
              .filter((r) => r.date === day)
              .map(
                (r) =>
                  '<button type="button" data-act="viewDay:' +
                  day +
                  '" style="top:' +
                  (1.5 + (start(r) - first) * 4) +
                  'rem;height:' +
                  Math.max(0.4, r.duration / 900) +
                  'rem;background:' +
                  Study.color(describe(r).color) +
                  '90">' +
                  esc(describe(r).name) +
                  '</button>',
              )
              .join('') +
            '</div>',
        )
        .join('') +
      '</div>';
  popup('一周回顾', html + btn('shareWeek', '分享本周总结', 'wide'), null, 'weekPage');
}
Object.assign(actions, {
  history: () => {
    historyFilter = null;
    viewed = today();
    historyPage();
  },
  historyMove: (n) => {
    viewed = shift(viewed, +n, 'month');
    historyPage();
  },
  viewDay: (d) => {
    viewed = d;
    historyPage();
  },
  reverse: () => {
    reverseHistory = !reverseHistory;
    historyPage();
  },
  weekly,
  weekView: (n) => {
    summary = !!+n;
    weekly();
  },
  weekMove: (n) => {
    viewed = shift(viewed, +n, 'week');
    weekly();
  },
  shareDay: () => share(viewed + '　专注 ' + duration(seconds(historyRows()))),
  shareWeek: () => {
    const range = bounds(viewed, 'week');
    return share(range.join(' ～ ') + '　专注 ' + duration(seconds(filteredHistory(...range))));
  },
  historyDetail: (i) => {
    const r = historyRows()[i];
    popup(
      describe(r).name,
      row('开始时间', esc(r.date + ' ' + r.startTime)) +
        row('专注时长', duration(r.duration)) +
        '<textarea id="memo" maxlength="800" placeholder="点击填写心得">' +
        esc(data.notes?.[noteKey(r)]) +
        '</textarea>' +
        btn('deleteRecord:' + i, '删除记录', 'wide'),
      async () => {
        if (
          await save((d) => {
            (d.notes ??= {})[noteKey(r)] = $('#memo').value;
          })
        )
          historyPage();
      },
    );
  },
  deleteRecord: async (i) => {
    const r = historyRows()[i];
    if (
      confirm('删除这条专注记录？') &&
      (await save((d) => {
        d.sessions[viewed] = d.sessions[viewed].filter((x) => x.id !== r.id);
      }))
    )
      historyPage();
  },
  manual: () =>
    !data.tasks.length
      ? toast('请先创建待办')
      : popup(
          '补录专注',
          row(
            '待办',
            '<select id="manualTask">' +
              data.tasks
                .filter((t) => !historyFilter || historyFilter === t.id)
                .map((t) => '<option value="' + esc(t.id) + '">' + esc(t.name) + '</option>')
                .join('') +
              '</select>',
          ) +
            row('开始时间', '<input required type="time" id="manualTime" value="08:00">') +
            field('manualMinutes', '时长（分钟）', 25, 1, 1440),
          async () => {
            const t = taskById($('#manualTask').value),
              time = $('#manualTime').value,
              mins = +$('#manualMinutes').value;
            const start = Date.parse(viewed + 'T' + time),
              end = start + mins * 60000;
            if (end > Date.now() || end > Date.parse(shift(viewed, 1) + 'T00:00'))
              return toast('仅支持补录当天已结束的专注');
            if (
              await save((d) => {
                (d.sessions[viewed] ??= []).push({
                  id: uid() + '-' + viewed,
                  taskId: t.id,
                  name: t.name,
                  color: t.color,
                  startTime: time,
                  duration: mins * 60,
                  startedAt: start,
                  endedAt: end,
                  phase: 'countup',
                });
              })
            )
              historyPage();
          },
        ),
});
