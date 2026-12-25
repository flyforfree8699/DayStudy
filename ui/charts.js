let chartDates = {},
  unit = 'day',
  custom = null;
const chartNames = {
  total: '累计专注',
  day: '当日专注',
  pie: '专注时长分布',
  hours: '本月专注时段分布',
  month: '月度专注统计',
  wake: '起床打卡分布',
  usage: 'App前台运行时间',
  sleep: '睡眠打卡分布',
  reasons: '本月打断原因分布',
  year: '年度专注统计',
};
const chartUnit = (k) =>
  k === 'pie' ? unit : k === 'year' ? 'year' : ['day', 'usage'].includes(k) ? 'day' : 'month';
const chartDate = (k) => chartDates[k] || today();
const periodLabel = (d, u) =>
  u === 'month'
    ? d.slice(0, 4) + '年' + +d.slice(5, 7) + '月'
    : u === 'year'
      ? d.slice(0, 4) + '年'
      : u === 'week'
        ? bounds(d, 'week').join(' 至 ')
        : d;
function pieRange() {
  return unit === 'custom' ? custom : unit === 'all' ? ['', '9999-12-31'] : bounds(chartDate('pie'), unit);
}
function pieRows() {
  return chartRows(...pieRange());
}
function header(k) {
  const u = chartUnit(k),
    date = chartDate(k);
  const label =
    k === 'total' ? '' : u === 'custom' ? custom.join(' 至 ') : u === 'all' ? '累计' : periodLabel(date, u);
  return `<div class="chartTitle"><b>${chartNames[k]}  ${esc(label)}</b>${k === 'month' || k === 'total' ? ib('calendar', 'calendar', '打卡日历') : ''}${k === 'pie' || k === 'total' ? btn('shareStats:' + k, k === 'pie' ? '分享' : icon('share'), '', '分享统计') : ''}
 ${k !== 'total' && !['all', 'custom'].includes(u) ? ib('prev:' + k + ':-1', 'left', '上一期') + ib('prev:' + k + ':1', 'right', '下一期') : ''}</div>`;
}
function timeDigits(n) {
  if (n > 0 && n < 60) return Math.round(n) + '<small>秒</small>';
  return Math.floor(n / 3600) + '<small>小时</small>' + (Math.floor(n / 60) % 60) + '<small>分钟</small>';
}
function metrics(rows, all) {
  const n = seconds(rows),
    days = new Set(rows.map((r) => r.date)).size;
  const count =
    '<div class="roll">' +
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
      .map((i) => '<div>' + Math.round(((10 - i) * rows.length) / 10) + '</div>')
      .join('') +
    '</div>';
  return (
    '<div class="metrics"><div>次数<div class="num">' +
    count +
    '</div></div><div>时长<div class="num">' +
    timeDigits(n) +
    '</div></div>' +
    (all ? '<div>日均时长<div class="num">' + timeDigits(n / Math.max(1, days)) + '</div></div>' : '') +
    '</div>'
  );
}
function pieChart(rows = pieRows(), period = unit) {
  const { slices, total } = Study.taskSlices(rows, describe);
  const option = Object.entries({ day: '日', week: '周', month: '月', custom: '自定义' })
    .map(([k, v]) => btn('unit:' + k, v, k === period ? 'chosen' : ''))
    .join('');
  let segments = '',
    labels = '',
    legend = '';
  slices.forEach((s, i) => {
    const theta = slices.length === 1 ? Math.PI / 2 : ((s.from + s.to) * Math.PI) / 100,
      x = Math.sin(theta),
      y = -Math.cos(theta);
    const title = esc(s.name),
      text = esc(Array.from(s.name).slice(0, 5).join(''));
    segments +=
      '<circle cx="180" cy="85" r="31.5" stroke="' +
      s.color +
      '" stroke-width="63" pathLength="100" fill="none" transform="rotate(-90 180 85)" stroke-dasharray="' +
      (s.to - s.from) +
      ' 100" stroke-dashoffset="' +
      -s.from +
      '"/>';
    if (slices.length <= 5 && s.to - s.from >= 15) {
      const sign = x >= 0 ? 1 : -1,
        X = 180 + x * 57,
        Y = 85 + y * 57;
      labels += `<path d="M${X} ${Y}h${sign * 17}" stroke="#404040" stroke-width=".8"/><text x="${X + sign * 20}" y="${Y + 3}" text-anchor="${sign > 0 ? 'start' : 'end'}">${duration(s.duration)}</text><text x="${180 + (slices.length === 1 ? 0 : x * 35)}" y="${88 + y * 35}" text-anchor="middle">${text}</text>`;
    }
    legend += `<div><i style="background:${s.color}"></i><span>${title}<small>${duration(s.duration)}</small></span>${(s.to - s.from).toFixed(1)}%</div>`;
  });
  return `<div class="tabs">${option}</div>${total ? `<svg class="pie" viewBox="0 0 360 170" role="img" aria-label="各待办专注时长"><g class="sweep">${segments}</g>${labels}</svg>` : '<div class="noPie">暂无专注记录</div>'}
 <div class="sum">总计 ${duration(total)}</div>${btn('recordMenu', '查看专注记录', 'capsule')}<div class="legend">${legend}</div>`;
}
function graph(points, labels, bars = false, clock = false, sleep = false, annual = false) {
  const step = 270 / Math.max(1, points.length - (bars ? 0 : 1));
  const { min, tick } = Planner.plotScale(points, clock);
  let output = '',
    path = '',
    fills = '',
    peak = '',
    peakStart,
    clockPath = '',
    clockStart;
  for (let i = 0; i <= 5; i++) {
    const value = min + i * tick;
    output += `<text x="42" y="${151 - i * 26}" text-anchor="end">${sleep ? value % 24 : value} ${clock ? '点' : data.hours && !bars ? '小时' : '分钟'}</text>`;
  }
  const pts = points.map((n, i) => [
    55 + (i + (bars ? 0.5 : 0)) * step,
    n === null ? 148 : 148 - (130 * Math.max(0, n - min)) / (5 * tick),
  ]);
  pts.forEach(([x, y], i) => {
    const n = points[i];
    output += `<text x="${x}" y="164" text-anchor="middle">${labels[i]}</text>`;
    if (bars)
      output += `<rect x="${x - step * 0.33}" y="${y}" width="${step * 0.66}" height="${148 - y}" rx="5" fill="var(--blue)" opacity="${[1, 0.8, 0.55, 0.4][i % 4]}"/>`;
    else {
      if (clock && n === null) return;
      const [px, py] = pts[i - 1] || [x, y];
      const connected = i > 0 && (!clock || points[i - 1] !== null);
      const command = !connected
        ? `M${x} ${y}`
        : data.straight
          ? ` L${x} ${y}`
          : ` C${px + step / 2} ${py} ${x - step / 2} ${y} ${x} ${y}`;
      path += command;
      if (clock) {
        if (!connected) clockStart = x;
        clockPath += command;
        if (i === pts.length - 1 || points[i + 1] === null) {
          fills += `<path d="${clockPath} V148 H${clockStart}Z" fill="url(#area)"/>`;
          clockPath = '';
        }
      }
      // Each annual peak gets its own gradient bounds, even next to a much taller peak.
      if (annual && i && (py < 148 || y < 148)) {
        if (!peak) peakStart = px;
        peak = (peak || `M${px} ${py}`) + command;
        if (y === 148 || i === pts.length - 1) {
          fills += `<path d="${peak} V148 H${peakStart}Z" fill="url(#area)"/>`;
          peak = '';
        }
      }
      output += `<circle cx="${x}" cy="${y}" r="2.5" fill="var(--blue)"/>`;
    }
    if (clock ? n !== null : n)
      output += `<text class="value" x="${x}" y="${y - 5}" text-anchor="middle">${clock ? Planner.clockLabel(n * 60) : bars ? Math.round(n * 10) / 10 : Planner.plotDuration(n * (data.hours ? 60 : 1))}</text>`;
  });
  if (!annual && !bars && !clock) fills = `<path d="${path} V148 H55Z" fill="url(#area)"/>`;
  return `<svg class="plot" viewBox="0 0 350 175">${fills}${output}${bars ? '' : `<path d="${path}" fill="none" stroke="var(--blue)" stroke-width="1.6"/>`}</svg>`;
}
const plotPages = new Map();
function plots(k, points, labels, bars = false, clock = false) {
  let start = 0;
  if (bars) {
    const i = points.findIndex(Boolean);
    start = Math.min(Math.max(i, 0), points.length - 6);
  } else if (k === 'year') start = 5;
  else start = Math.min(Math.max(0, points.findIndex(Boolean) - 2), points.length - 7);
  const width = bars ? 6 : k === 'year' ? 7 : Math.min(data.rangeDays || 7, points.length);
  start = Math.min(start, points.length - width);
  plotPages.set(k, { width, points, labels, bars, clock });
  return '<div class="plots" data-offset="' + start + '" data-chart="' + k + '"></div>';
}
function chartBody(k) {
  const d = chartDate(k),
    [a, b] = bounds(d, chartUnit(k)),
    rows = chartRows(a, b);
  if (k === 'total') return metrics(chartRows(), true);
  if (k === 'day') return metrics(rows, false);
  if (k === 'pie') return pieChart();
  if (k === 'hours')
    return plots(
      k,
      Planner.hourly(rows).map((v) => v / 60),
      Array.from({ length: 24 }, (_, i) => i + ' 点'),
      true,
    );
  if (k === 'usage') return '<div class="usageBody"><div class="placeholder">正在读取前台时长…</div></div>';
  if (k === 'reasons') {
    const counts = {};
    data.interruptions
      .filter((v) => v.date >= a && v.date <= b)
      .forEach((v) => (counts[v.reason] = (counts[v.reason] || 0) + 1));
    return Object.keys(counts).length
      ? Object.entries(counts)
          .map(([r, n]) => row(esc(r), n + ' 次'))
          .join('')
      : btn(
          'reasonSetting',
          data.askReason ? '暂无数据，结束专注时可记录打断原因' : '暂无数据，点击开启打断原因记录',
          'placeholder',
        );
  }
  const days = [],
    pts = [],
    checks = ['wake', 'sleep'].includes(k);
  const values = checks ? data.checks[k] || {} : {};
  const checkValues = Object.entries(values)
    .filter(([day]) => day >= a && day <= b)
    .map(([, value]) => Planner.checkMinutes(value, k === 'sleep'))
    .filter((value) => value !== null);
  if (checks && !checkValues.length)
    return btn(
      'checkin',
      '点击主界面右上角打卡按钮可进行' + (k === 'wake' ? '起床' : '睡眠') + '时间记录',
      'placeholder',
    );
  for (let key = a; key <= b; key = shift(key, 1, k === 'year' ? 'month' : 'day')) {
    const month = key.slice(0, 7),
      label = k === 'year' ? month.slice(2) : key.slice(5);
    days.push(label);
    pts.push(
      checks
        ? Planner.checkMinutes(values[key], k === 'sleep')
        : seconds(
            k === 'year' ? rows.filter((r) => r.date.startsWith(month)) : rows.filter((r) => r.date === key),
          ) / 60,
    );
  }
  return (
    plots(k, checks || data.hours ? pts.map((n) => n === null ? null : n / 60) : pts, days, false, checks) +
    (checks
      ? '<div class="sum">平均' +
        (k === 'wake' ? '起床' : '入睡') +
        '时间 ' +
        Planner.clockLabel(checkValues.reduce((s, n) => s + n, 0) / checkValues.length) +
        '</div>'
      : '')
  );
}
function stats() {
  return (
    '<svg height="0" width="0" style="position:absolute"><defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="var(--blue)" stop-opacity=".7"/><stop offset="1" stop-color="var(--blue)" stop-opacity="0"/></linearGradient></defs></svg>' +
    Object.keys(chartNames)
      .filter(
        (k) =>
          (!scope || ['total', 'day', 'pie', 'hours', 'month', 'year'].includes(k)) &&
          !data.hiddenCharts?.includes(k),
      )
      .map((k) => `<article class="chart ${k}" id="chart-${k}">${header(k) + chartBody(k)}</article>`)
      .join('') +
    btn('chartSettings', '统计图表设置', 'capsule')
  );
}
function initPlots(selector = '.plots') {
  $$(selector).forEach((el) => {
    const { width, points, labels, bars, clock } = plotPages.get(el.dataset.chart);
    const offset = +el.dataset.offset;
    function show(i) {
      const kind = el.dataset.chart;
      el.innerHTML = graph(points.slice(i, i + width), labels.slice(i, i + width), bars, clock, kind === 'sleep', kind === 'year');
      el.dataset.offset = i;
    }
    show(offset);
    let start;
    el.onpointerdown = (e) => {
      start = e.clientX;
      el.setPointerCapture(e.pointerId);
    };
    el.onpointerup = (e) => {
      const delta = start - e.clientX;
      if (Math.abs(delta) > 20)
        show(
          Math.min(
            points.length - width,
            Math.max(0, +el.dataset.offset + (Math.round(delta / 55) || Math.sign(delta))),
          ),
        );
    };
  });
}
function updateChart(k) {
  const el = $('#chart-' + k);
  el.innerHTML = header(k) + chartBody(k);
  initPlots('#chart-' + k + ' .plots');
  if (k === 'usage') loadUsage();
  if (k === 'pie') sweep();
}
function showRecords(rows) {
  popup(
    '专注记录',
    rows
      .slice()
      .reverse()
      .map((r) =>
        row(
          '<span>' +
            esc(describe(r).name) +
            '<small>' +
            esc(r.date) +
            ' ' +
            esc(r.startTime) +
            '</small>' +
            esc(data.notes?.[r.id.slice(0, -11)]) +
            '</span>',
          duration(r.duration),
        ),
      )
      .join('') || '暂无专注记录',
  );
}
Object.assign(actions, {
  prev: (k, by) => {
    chartDates[k] = shift(chartDate(k), +by, chartUnit(k));
    updateChart(k);
  },
  unit: (u) => {
    if (u === 'custom') {
      popup(
        '自定义日期',
        row('起始日期', '<input id="from" type="date" required value="' + (custom?.[0] || today()) + '">') +
          row('结束日期', '<input id="to" type="date" required value="' + (custom?.[1] || today()) + '">') +
          btn('all', '全部记录', 'wide'),
        () => {
          if ($('#from').value > $('#to').value) return toast('起始日期不能晚于结束日期');
          custom = [$('#from').value, $('#to').value];
          unit = u;
          closeModal();
          updateChart('pie');
        },
      );
    } else {
      unit = u;
      updateChart('pie');
    }
  },
  all: () => {
    unit = 'all';
    closeModal();
    updateChart('pie');
  },
  records: (range) => showRecords(range === 'range' ? pieRows() : chartRows()),
  chartSettings: () =>
    popup(
      '统计图表设置',
      Object.entries(chartNames)
        .map(([k, v]) =>
          row(
            v,
            '<input type="checkbox" class="chartOption" value="' +
              k +
              '" ' +
              (!data.hiddenCharts?.includes(k) ? 'checked' : '') +
              '>',
          ),
        )
        .join('') +
        row(
          '趋势图样式',
          choices('lineStyle', { curve: '曲线', straight: '折线' }, data.straight ? 'straight' : 'curve'),
        ) +
        row(
          '统计图表时长单位',
          choices('axis', { minutes: '分钟', hours: '小时' }, data.hours ? 'hours' : 'minutes'),
        ) +
        row(
          '月度数据显示范围',
          choices('days', { 7: '7天', 14: '14天', 31: '整月' }, String(data.rangeDays || 7)),
        ),
      () =>
        save((d) => {
          d.hiddenCharts = $$('.chartOption:not(:checked)').map((x) => x.value);
          d.straight = selected('lineStyle') === 'straight';
          d.hours = selected('axis') === 'hours';
          d.rangeDays = +selected('days');
        }),
    ),
  reasonSetting: () => save((d) => (d.askReason = true)),
  calendar: () => {
    actions.history();
  },
});
let scope = null;
function chartRows(...range) {
  const rows = collect(data, ...range);
  if (!scope) return rows;
  return rows.filter((r) => scope.ids.includes(r.taskId));
}
function sweep(root = document) {
  const pie = root.querySelector('.sweep');
  if (!pie || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const arcs = [...pie.children].map((c) => ({
    c,
    len: parseFloat(c.getAttribute('stroke-dasharray')),
    start: +c.getAttribute('stroke-dashoffset'),
  }));
  const start = performance.now();
  function frame(now) {
    if (!pie.isConnected) return;
    const f = Math.min(1, Math.max(0, (now - start) / 890)),
      q = f * f * (3 - 2 * f);
    for (const { c, len, start } of arcs) {
      c.setAttribute('stroke-dasharray', len * q + ' 100');
      c.setAttribute('stroke-dashoffset', start * q);
    }
    if (f < 1) requestAnimationFrame(frame);
  }
  frame(start);
}
function darkMenu(items, el) {
  popup('', items.map(([act, text]) => btn(act, text)).join(''), null, 'context');
  const r = el.getBoundingClientRect();
  modal.style.setProperty(
    '--x',
    Math.min(innerWidth - modal.offsetWidth - 10, Math.max(10, r.x + (r.width - modal.offsetWidth) / 2)) +
      'px',
  );
  modal.style.setProperty(
    '--y',
    (r.top > innerHeight * 0.48 ? r.top - modal.offsetHeight - 9 : r.bottom + 9) + 'px',
  );
}
let heatDate = today(),
  annual = false,
  hiddenTime = false,
  skin = 0;
function heat() {
  const [from, to] = bounds(heatDate, annual ? 'year' : 'month');
  const daily = new Map();
  for (const r of chartRows(from, to)) daily.set(r.date, (daily.get(r.date) || 0) + r.duration);
  const shade = ['var(--blue)', '#0ca87d', '#e55e83', '#7d62cf'][skin];
  let grid = '',
    n = 0;
  for (let d = from; d <= to; d = shift(d, 1)) {
    const value = daily.get(d) || 0;
    const style = value
      ? 'background:color-mix(in srgb,' +
        shade +
        ' ' +
        Math.min(100, 35 + value / 240) +
        '%,white);color:white'
      : '';
    const day = +d.slice(-2);
    grid +=
      '<button data-act="heatDay:' +
      d +
      '" aria-label="' +
      d +
      '" style="' +
      style +
      (n === 0 ? 'grid-column-start:' + (new Date(d + 'T12:00:00').getDay() + 1) : '') +
      '">' +
      (value && !hiddenTime
        ? value < 60
          ? value + 's'
          : value < 360
            ? Math.floor(value / 60) + 'm'
            : (value / 3600).toFixed(1) + 'h'
        : '') +
      '<small>' +
      day +
      '</small></button>';
    n++;
  }
  const ratio = Math.round((daily.size / n) * 100);
  popup(
    '',
    '<div class="heatTitle">' +
      ib('heatMove:-1', 'left', '上一期') +
      '<strong>热力图<small>' +
      from.slice(0, annual ? 4 : 7) +
      '</small></strong>' +
      ib('heatMove:1', 'right', '下一期') +
      '</div>' +
      btn('annual', annual ? '查看月度' : '查看年度', 'pill') +
      btn('heatTime', hiddenTime ? '显示时长' : '隐藏时长', 'pill') +
      '<div class="heatGrid ' +
      (annual ? 'annual' : '') +
      '">' +
      grid +
      '</div>' +
      btn('skin', '选择皮肤 ' + icon('shirt'), 'pill') +
      '<div class="cheer"><b>' +
      ratio +
      '%</b>努力就会有收获～</div>',
    null,
    'heat',
  );
}
Object.assign(actions, {
  groupMenu: (id) =>
    darkMenu(
      [
        ['scope:' + id, '查看此待办集的统计数据'],
        ['scope:all', '查看按待办集名称分类的全部数据'],
      ],
      $('[data-act="groupMenu:' + id + '"]'),
    ),
  scope: (id) => {
    closeModal();
    if (id === 'all') {
      const sums = data.groups
        .map((g) =>
          row(esc(g.name), duration(seconds(collect(data).filter((r) => g.ids.includes(r.taskId))))),
        )
        .join('');
      return popup('按待办集统计', sums);
    }
    scope = data.groups.find((g) => g.id === id);
    tab = 'stats';
    render();
    main.scrollTop = 0;
    $('#app').animate([{ transform: 'translateX(100%)' }, { transform: 'none' }], {
      duration: 240,
      easing: 'ease-out',
    });
  },
  backGroup: () => {
    const old = scope;
    scope = null;
    actions.tab(old?.origin || 'groups');
    if (old?.taskId) detail();
  },
  recordMenu: () =>
    darkMenu(
      [
        ['records:range', '查看历史记录'],
        ['heat', '查看热力图'],
        ['weekly', '查看一周总结'],
      ],
      $('[data-act="recordMenu"]'),
    ),
  heat: () => {
    heatDate = chartDate('pie');
    annual = false;
    heat();
  },
  heatTime: () => {
    hiddenTime = !hiddenTime;
    heat();
  },
  annual: () => {
    annual = !annual;
    heat();
  },
  skin: () => {
    skin = (skin + 1) % 4;
    heat();
  },
  heatMove: (dir) => {
    heatDate = shift(heatDate, +dir, annual ? 'year' : 'month');
    heat();
  },
  heatDay: (d) => showRecords(chartRows(d, d)),
});
