// All geometry uses the exported PNG coordinate system. The preview is the export canvas.
(() => {
  const width = 949,
    stamps = { wake: '起床打卡', sleep: '睡眠打卡', focus: '打卡 | 保存' };
  let state;
  const minutes = (n) => (n < 60 ? Math.floor(n) + '秒' : Math.floor(n / 60) + '分钟');
  const stampTime = (n) => pad(Math.floor(n / 60)) + ':' + pad(Math.floor(n % 60));
  const { sleepWindow: validSleep, stampDay: dayKey } = Planner;
  function menu() {
    const anchor = $('header [data-act=checkin]') || $('[data-act=checkin]');
    const r = anchor?.getBoundingClientRect();
    popup(
      '',
      btn('openCard:wake', '早起打卡') +
        btn('openCard:focus', '今日专注时长打卡') +
        btn('openCard:sleep', '睡眠打卡'),
      null,
      'stampMenu',
    );
    const x = r ? r.left + r.width / 2 : innerWidth / 2,
      left = Math.max(6, Math.min(innerWidth - modal.offsetWidth - 6, x - modal.offsetWidth / 2));
    modal.style.left = left + 'px';
    modal.style.top = (r?.bottom || 60) + 5 + 'px';
    modal.style.setProperty('--point', x - left + 'px');
  }
  function openCard(kind = 'focus', stats = false) {
    const date = stats && stats !== 'total' ? chartDate('pie') : today();
    state = {
      kind,
      date,
      ids: stats && scope ? [...scope.ids] : null,
      period: stats === 'total' ? 'all' : stats ? unit : 'day',
      custom: stats ? custom : null,
      list: false,
      light: false,
      skin: kind === 'focus' ? 'dusk' : 'blue',
    };
    show();
    const current = state;
    photoStore('poster')
      .then((photo) => {
        if (photo && state === current && !current.changed && modal.open && modal.matches('.shareSheet')) {
          current.skin = 'photo';
          renderCard();
        }
      })
      .catch(() => {});
    if (kind === 'sleep' && !validSleep(new Date())) tooEarly();
  }
  function tooEarly() {
    if ($('.sleepPrompt')) return;
    modal.querySelector('form').inert = true;
    modal.insertAdjacentHTML(
      'beforeend',
      '<div class="sleepPrompt" role="alertdialog" aria-label="提示"><section><strong>提示</strong><p>现在太早啦，请在18点至8点睡眠打卡</p>' +
        btn('close', '确定') +
        '</section></div>',
    );
    $('.sleepPrompt button').focus();
    modal.back = () => {
      $('.sleepPrompt')?.remove();
      modal.querySelector('form').inert = false;
      modal.back = null;
    };
  }
  function show() {
    const s = state,
      focus = s.kind === 'focus',
      day = dayKey(s.kind, new Date());
    const saved = data.checks[s.kind]?.[day];
    popup(
      stamps[s.kind],
      '<div class="printFrame"><div class="printSheet"></div></div>' +
        (focus
          ? ''
          : btn('stampNow', saved ? '今日已打卡' : s.kind === 'wake' ? '早起打卡' : '睡眠打卡', 'stampNow')),
      null,
      'shareSheet' + (focus ? '' : ' stampSheet'),
    );
    $('.shareSheet .bar .icon').insertAdjacentHTML(
      'beforebegin',
      (focus ? ib('tone', 'contrast', '切换明暗') : '') +
        ib('saveMenu', 'download', '保存打卡') +
        ib('swapSkin', 'reset', '更换背景') +
        ib('shareCard', 'share', '分享图片'),
    );
    if (!focus) $('.stampNow').disabled = !!saved;
    renderCard();
  }
  async function load(src) {
    if (!src) return null;
    const img = new Image();
    img.src = src;
    try {
      await img.decode();
      return img;
    } catch {
      return null;
    }
  }
  function cover(ctx, img, x, y, w, h) {
    const k = Math.max(w / img.width, h / img.height);
    ctx.drawImage(
      img,
      x + (w - img.width * k) / 2,
      y + (h - img.height * k) / 2,
      img.width * k,
      img.height * k,
    );
  }
  let revision = 0;
  function renderCard() {
    const s = state,
      n = ++revision;
    const root = $('.printSheet');
    if (!root) return;
    root.parentElement.scrollTop = 0;
    const focus = s.kind === 'focus',
      now = new Date(),
      day = dayKey(s.kind, now);
    const span = s.list
      ? [s.date, s.date]
      : s.period === 'custom'
        ? s.custom
        : s.period === 'all'
          ? ['', '9999-12-31']
          : bounds(s.date, s.period);
    const filter = (rows) => (s.ids ? rows.filter((r) => s.ids.includes(r.taskId)) : rows);
    const daily = filter(collect(data, s.date, s.date)),
      rows = filter(collect(data, ...span));
    const { slices, total } = Study.taskSlices(rows, describe);
    const extra = s.list
      ? Math.max(0, rows.length - 7) * 94
      : Math.max(0, Math.ceil(slices.length / 2) - 1) * 99;
    const h = focus ? 1536 + extra : 1270;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 12000 / h);
    canvas.width = Math.floor(width * scale);
    canvas.height = Math.floor(h * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    const ink = s.light ? '#1c2a44' : '#fff',
      panel = s.light ? '#ffffffae' : '#0708254d',
      muted = s.light ? '#425374aa' : '#ffffff92';
    const ui = [];
    function hit(action, label, x, y, w, b) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.act = action;
      button.ariaLabel = label;
      Object.assign(button.style, {
        left: (x / width) * 100 + '%',
        top: (y / h) * 100 + '%',
        width: (w / width) * 100 + '%',
        height: (b / h) * 100 + '%',
      });
      ui.push(button);
    }
    function text(v, x, y, size, bold = false, color = ink, align = 'left', limit = 880) {
      ctx.font = (bold ? 'bold ' : '') + size + 'px sans-serif';
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillText(v, x, y, limit);
    }
    function box(x, y, w, b, r, c, stroke = false) {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, b, r);
      else {
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + b, r);
        ctx.arcTo(x + w, y + b, x, y + b, r);
        ctx.arcTo(x, y + b, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
      }
      ctx.fillStyle = c;
      ctx.fill();
      if (stroke) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = muted;
        ctx.stroke();
      }
    }
    function badge(label, x, y, alt = false) {
      ctx.font = '29px sans-serif';
      const w = ctx.measureText(label).width + 34;
      box(x, y, w, 46, 18, alt ? '#e8eaff' : '#ffeadf');
      text(label, x + 17, y + 24, 29, false, alt ? '#343466' : '#b64214');
      return x + w + 14;
    }
    function tabs(x, y, w, items, selected) {
      const part = w / items.length;
      ctx.save();
      box(x, y, w, 64, 32, 'transparent', true);
      ctx.clip();
      items.forEach(([value, label], i) => {
        const a = x + i * part,
          on = value === selected;
        if (on) {
          ctx.fillStyle = s.light ? '#35395429' : '#ffffff42';
          ctx.fillRect(a, y, part, 64);
        }
        if (i) {
          ctx.fillStyle = muted;
          ctx.fillRect(a, y, 2, 64);
        }
        text(label, a + part / 2, y + 34, 33, on, on ? ink : muted, 'center');
        hit(value, label, a, y - 10, part, 84);
      });
      ctx.restore();
    }
    function summary() {
      text(s.date.replace('-', '年').replace('-', '月') + '日', 31, 81, 67);
      const streak = Planner.streak(data, today());
      badge('连续专注' + streak.count + '天', badge('共专注' + streak.days + '天', 45, 122), 122);
      box(30, 191, 889, 282, 23, panel);
      text('当日专注', 60, 249, 34, true);
      for (const by of [-1, 1]) {
        const x = 795 + by * 58;
        ctx.beginPath();
        ctx.moveTo(x - 9 * by, 233);
        ctx.lineTo(x + 9 * by, 248);
        ctx.lineTo(x - 9 * by, 263);
        ctx.lineWidth = 6;
        ctx.strokeStyle = ink;
        ctx.lineCap = 'round';
        ctx.stroke();
        hit('cardDay:' + by, by === 1 ? '后一天' : '前一天', x - 55, 195, 110, 110);
      }
      text('次数', 178, 326, 30, true, muted, 'center');
      text(daily.length, 178, 399, 74, true, ink, 'center', 236);
      const secs = seconds(daily),
        short = secs > 0 && secs < 60;
      text('时长', 734, 326, 30, true, muted, 'center');
      text(short ? secs : Math.floor(secs / 60), 720, 399, 74, true, ink, 'center', 184);
      text(
        short ? '秒' : '分钟',
        Math.min(826, 730 + ctx.measureText(String(short ? secs : Math.floor(secs / 60))).width / 2),
        416,
        19,
      );
      tabs(
        268,
        504,
        412,
        [
          ['cardView:pie', '分布图'],
          ['cardView:list', '时间轴'],
        ],
        s.list ? 'cardView:list' : 'cardView:pie',
      );
    }
    function details() {
      box(30, 593, 889, 790 + extra, 24, panel);
      if (s.list) {
        text('番茄时间轴', 60, 637, 33, true);
        [...rows]
          .sort((a, b) => a.startTime.localeCompare(b.startTime))
          .forEach((r, i) => {
            const y = 721 + i * 94,
              t = describe(r);
            text(r.startTime, 52, y, 25, true);
            box(148, y - 48, 4, 96, 2, muted);
            box(141, y - 9, 18, 18, 9, Study.color(t.color));
            box(188, y - 39, 701, 78, 12, Study.color(t.color) + '55');
            text(t.name, 216, y, 32, true, ink, 'left', 410);
            text(minutes(r.duration), 857, y, 30, true, ink, 'right', 185);
          });
      } else {
        const label = s.period === 'all' ? '累计' : span[0] === span[1] ? s.date : span.join(' 至 ');
        text('专注时长分布  ' + label, 60, 638, 34, true, ink, 'left', 835);
        tabs(
          145,
          676,
          658,
          [
            ['cardUnit:day', '日'],
            ['cardUnit:week', '周'],
            ['cardUnit:month', '月'],
            ['cardUnit:custom', '自定义'],
          ],
          'cardUnit:' + s.period,
        );
        slices.forEach((slice, i) => {
          const x = 90 + (i % 2) * 420,
            y = 1317 + Math.floor(i / 2) * 99;
          box(x, y - 12, 24, 24, 12, slice.color);
          text(slice.name, x + 54, y - 16, 30, true, ink, 'left', 181);
          text(minutes(slice.duration), x + 54, y + 20, 25, true, muted, 'left', 180);
          text((slice.to - slice.from).toFixed(1) + '%', x + 370, y, 30, true, muted, 'right');
        });
        text('总计 ' + minutes(total), 475, 1236, 30, true, ink, 'center');
      }
      if (!rows.length) text('暂无专注记录', 475, 970, 33, false, ink, 'center');
    }
    function pie(progress) {
      for (const a of slices) {
        const end = Math.min(a.to, progress * 100);
        if (end <= a.from) break;
        ctx.beginPath();
        ctx.moveTo(474, 972);
        ctx.arc(474, 972, 185, (a.from / 50 - 0.5) * Math.PI, (end / 50 - 0.5) * Math.PI);
        ctx.fillStyle = a.color;
        ctx.fill();
      }
      if (progress !== 1) return;
      for (const a of slices) {
        if (a.to - a.from < 12) continue;
        const angle = ((a.from + a.to) / 100 - 0.5) * Math.PI,
          dx = Math.cos(angle),
          dy = Math.sin(angle),
          dir = dx > 0.02 ? 1 : -1;
        const x = 474 + dx * 197,
          y = 972 + dy * 179;
        ctx.beginPath();
        ctx.moveTo(474 + dx * 159, 972 + dy * 159);
        ctx.lineTo(x, y);
        ctx.lineTo(x + dir * 58, y);
        ctx.lineWidth = 3;
        ctx.strokeStyle = ink;
        ctx.stroke();
        text(minutes(a.duration), x + dir * 72, y + 5, 29, false, ink, dir === 1 ? 'left' : 'right', 168);
        const c = parseInt(a.color.slice(1), 16),
          white = (c >> 16) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11 < 125;
        text(
          a.name,
          474 + dx * 125,
          972 + dy * 125,
          28,
          false,
          white ? '#fff' : '#252525',
          'center',
          Math.min(143, (a.to - a.from) * 6),
        );
      }
    }
    function stamp(avatar) {
      const saved = data.checks[s.kind]?.[day],
        m = saved || now.getHours() * 60 + now.getMinutes();
      ctx.save();
      ctx.beginPath();
      ctx.arc(134, 177, 75, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = 'white';
      ctx.fillRect(59, 102, 150, 150);
      if (avatar) cover(ctx, avatar, 59, 102, 150, 150);
      else text(Array.from(data.nickname || '我')[0], 134, 177, 75, true, '#294674', 'center');
      ctx.restore();
      text(stampTime(m), 270, 130, 78);
      text(saved && s.kind === 'sleep' && m < 480 ? shift(day, 1) : day, 503, 145, 34);
      let chain = 0,
        cursor = saved ? day : shift(day, -1);
      while (data.checks[s.kind]?.[cursor]) {
        chain++;
        cursor = shift(cursor, -1);
      }
      const wake = s.kind === 'wake',
        streak = Planner.streak(data, today());
      badge(
        '连续' + (wake ? '早起' : '睡眠') + chain + '天',
        badge(wake ? (m < 480 ? '早起' : '晚起') : m >= 1080 && m < 1380 ? '早睡' : '晚睡', 270, 185),
        185,
        true,
      );
      badge('共专注' + streak.days + '天', badge('连续专注' + streak.count + '天', 270, 245), 245);
    }
    async function draw() {
      const src = s.skin === 'photo' ? await photoStore('poster') : s.skin === 'dusk' ? 'ui/dusk.webp' : null;
      const [bg, avatar, logo] = await Promise.all([
        load(src),
        focus
          ? null
          : photoStore('avatar')
              .then(load)
              .catch(() => null),
        load('icons/icon-192.png'),
      ]);
      if (n !== revision || !root.isConnected) return;
      const gradient = ctx.createLinearGradient(0, 0, 0, h);
      gradient.addColorStop(0, s.kind === 'sleep' ? '#243464' : '#427fc0');
      gradient.addColorStop(1, s.kind === 'sleep' ? '#101932' : data.theme || '#055ea8');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, h);
      if (bg) {
        cover(ctx, bg, 0, 0, width, h);
        ctx.fillStyle = '#10132a21';
        ctx.fillRect(0, 0, width, h);
      }
      if (s.light) {
        ctx.fillStyle = '#ffffff9c';
        ctx.fillRect(0, 0, width, h);
      }
      if (focus) {
        summary();
        details();
      } else stamp(avatar);
      text(
        data.active?.quote || data.quote || '红专并进，理实交融',
        focus ? 31 : 474,
        focus ? h - 106 : 748,
        32,
        false,
        ink,
        focus ? 'left' : 'center',
        850,
      );
      text('习惯养成 · DayStudy', 830, h - 46, 24, false, ink, 'right');
      if (logo) ctx.drawImage(logo, 880, h - 69, 39, 39);
      canvas.ariaLabel = focus
        ? s.date + ' 专注' + daily.length + '次 ' + duration(seconds(daily))
        : stamps[s.kind];
      root.replaceChildren(canvas, ...ui);
      const animate =
        scale === 1 &&
        focus &&
        !s.list &&
        slices.length &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches;
      const under = animate ? ctx.getImageData(285, 783, 380, 380) : null;
      const finish = () => {
        if (under) ctx.putImageData(under, 285, 783);
        if (focus && !s.list) pie(1);
      };
      s.finish = finish;
      if (animate) {
        const start = performance.now();
        let done = false;
        s.finish = () => {
          if (!done) finish();
          done = true;
        };
        function frame(t) {
          if (done || n !== revision || !canvas.isConnected) return;
          const p = Math.min(1, Math.max(0, (t - start) / 440));
          if (p === 1) return s.finish();
          ctx.putImageData(under, 285, 783);
          pie(p);
          requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      } else finish();
    }
    s.ready = draw().catch(() => toast('无法载入海报，请切换背景'));
  }
  async function output(mode) {
    const s = state;
    await s.ready;
    if (s !== state) return;
    s.finish?.();
    let canvas = $('.printSheet canvas');
    if (!canvas) return;
    if (mode === 'screen') {
      const frame = $('.printFrame'),
        scale = canvas.width / frame.clientWidth;
      const crop = document.createElement('canvas');
      crop.width = canvas.width;
      crop.height = Math.min(canvas.height, Math.round(frame.clientHeight * scale));
      crop
        .getContext('2d')
        .drawImage(canvas, 0, -Math.min(canvas.height - crop.height, Math.round(frame.scrollTop * scale)));
      canvas = crop;
    }
    const png = canvas.toDataURL('image/png');
    if (NATIVE) {
      try {
        const r = await NATIVE[mode === 'share' ? 'sharePoster' : 'savePoster']({ png: png.split(',')[1] });
        if (r?.album) toast('已保存到系统相册');
        return;
      } catch {
        return toast('图片操作失败，请检查系统分享或存储设置');
      }
    }
    if (mode === 'share' && navigator.share) {
      const file = new File([await new Promise((resolve) => canvas.toBlob(resolve))], 'DayStudy.png', {
        type: 'image/png',
      });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
          return;
        } catch (e) {
          if (e.name === 'AbortError') return;
        }
      }
    }
    const a = document.createElement('a');
    a.href = png;
    a.download = 'DayStudy.png';
    a.click();
  }
  Object.assign(actions, {
    checkin: menu,
    openCard: (kind) => openCard(kind),
    checkPoster: () => openCard(),
    shareStats: (k) => openCard('focus', k),
    cardDay: (by) => {
      state.date = shift(state.date, +by);
      renderCard();
    },
    cardView: (v) => {
      state.list = v === 'list';
      renderCard();
    },
    cardUnit: (u) => {
      if (u !== 'custom') {
        state.period = u;
        return renderCard();
      }
      popup(
        '自定义日期',
        row(
          '起始日期',
          '<input type="date" id="from" required value="' + (state.custom?.[0] || state.date) + '">',
        ) +
          row(
            '结束日期',
            '<input type="date" id="to" required value="' + (state.custom?.[1] || state.date) + '">',
          ),
        () => {
          const a = $('#from').value,
            b = $('#to').value;
          if (a > b) return toast('起始日期不能晚于结束日期');
          state.period = 'custom';
          state.custom = [a, b];
          show();
        },
      );
      modal.back = show;
    },
    tone: () => {
      state.light = !state.light;
      renderCard();
    },
    swapSkin: async () => {
      const s = state;
      s.changed = true;
      const list = ['blue', 'dusk'];
      if (await photoStore('poster').catch(() => null)) list.push('photo');
      if (state !== s) return;
      s.skin = list[(list.indexOf(s.skin) + 1) % list.length];
      renderCard();
    },
    saveMenu: () =>
      layer('saveMenu', [
        ['printCard:all', '保存这张海报'],
        ['printCard:screen', '保存打卡截图'],
      ]),
    printCard: output,
    shareCard: () => output('share'),
    stampNow: async () => {
      const s = state,
        now = new Date();
      if (s.kind === 'sleep' && !validSleep(now)) return tooEarly();
      const ok = await change((d) => Planner.logStamp(d, s.kind, now));
      if (ok !== undefined && s === state && modal.open && modal.matches('.stampSheet')) {
        render();
        show();
        toast('今日已打卡');
      }
    },
  });
})();
