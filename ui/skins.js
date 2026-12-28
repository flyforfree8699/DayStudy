// The parent form keeps its fields and decides when to save the edited photo.
async function skinEditFile(file, key, done) {
  if (!file) return;
  if (!file.type.startsWith('image/') || file.size > 20 * 1024 * 1024)
    return toast('请选择 20 MB 以内的图片');
  const host = modal.querySelector('form');
  if (!host || modal.querySelector('.editLayer')) return;
  const kind = key.split('-')[0];
  const [title, w, h] = {
    card: ['待办卡片背景', 1200, 462], profile: ['我的页头', 1200, 462],
    poster: ['打卡海报背景', 949, 1536], focus: ['专注背景', 900, 1600],
    home: ['主界面背景', 900, 1600], avatar: ['头像', 360, 360],
  }[kind] || ['背景', 900, 1600];
  let image;
  try {
    image = await createImageBitmap(file);
  } catch {
    return toast('无法读取图片，请尝试其他照片');
  }
  if (!host.isConnected || modal.querySelector('.editLayer')) return image.close();
  const layer = document.createElement('section');
  layer.className = 'editLayer';
  layer.innerHTML = `<div class="editTop"><button type="button" data-edit="cancel">取消</button>
    <strong>编辑${title}</strong><button type="button" data-edit="apply">应用</button></div>
    <div class="editViewport"><div class="cropFrame" style="--ratio:${w / h}">
      <canvas width="${w}" height="${h}" aria-label="拖动照片调整位置"></canvas><div class="cropGrid"></div>
    </div></div><div class="editControls">
    <label>缩放<input type="range" min="0.5" max="3" step="0.01" value="1"><output></output></label>
    <label>旋转<input type="range" min="-180" max="180" value="0"><output></output></label>
    <div class="editActions">${[['left','左转 90°'],['reset','重置位置'],['right','右转 90°'],
      ['center','居中'],['fit','适应画面'],['apply','应用']].map(([id,label]) =>
        `<button type="button" data-edit="${id}">${label}</button>`).join('')}</div></div>`;
  const back = modal.back, focus = document.activeElement;
  const [zoom, rotate] = layer.querySelectorAll('input');
  const [scaleOut, angleOut] = layer.querySelectorAll('output');
  const canvas = layer.querySelector('canvas'), ctx = canvas.getContext('2d');
  if (!ctx) { image.close(); return toast('无法打开图片编辑器'); }
  let x = 0, y = 0, drag = null, busy = false;
  function draw() {
    const angle = Number(rotate.value) * Math.PI / 180;
    const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
    const scale = Math.max((w*c + h*s) / image.width, (w*s + h*c) / image.height) * Number(zoom.value);
    ctx.fillStyle = '#111';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2 + x, h / 2 + y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.drawImage(image, -image.width / 2, -image.height / 2);
    ctx.restore();
    scaleOut.value = Math.round(zoom.value * 100) + '%';
    angleOut.value = rotate.value + '°';
  }
  function close() {
    image.close();
    if (!layer.isConnected) return;
    layer.remove();
    modal.back = back;
    host.inert = false;
    focus?.focus({preventScroll:true});
  }
  canvas.onpointerdown = e => {
    if (drag || busy) return;
    canvas.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId, x:e.clientX, y:e.clientY};
  };
  canvas.onpointermove = e => {
    if (drag?.id !== e.pointerId || busy) return;
    const r = canvas.getBoundingClientRect();
    x += (e.clientX - drag.x) * w / r.width;
    y += (e.clientY - drag.y) * h / r.height;
    drag.x = e.clientX; drag.y = e.clientY;
    draw();
  };
  canvas.onlostpointercapture = () => { drag = null; };
  layer.oninput = e => { e.stopPropagation(); draw(); };
  layer.onclick = async e => {
    const action = e.target.dataset.edit;
    if (!action || busy) return;
    if (action === 'cancel') return close();
    if (action === 'apply') {
      busy = true;
      try {
        const result = canvas.toDataURL('image/jpeg', .9);
        if (!result.startsWith('data:image/jpeg')) throw Error('编码失败');
        await done(result);
        close();
      } catch {
        busy = false;
        toast('无法应用图片，请检查本机空间');
      }
      return;
    }
    if (action === 'reset') rotate.value = 0;
    if (action === 'left' || action === 'right')
      rotate.value = (Number(rotate.value) + (action === 'left' ? 450 : 630)) % 360 - 180;
    if (action !== 'center') zoom.value = 1;
    x = y = 0;
    draw();
  };
  draw();
  host.inert = true;
  modal.back = () => { if (!busy) close(); };
  modal.append(layer);
  layer.querySelector('button').focus({preventScroll:true});
}

function skinPage(type = 'home', taskId = null) {
  const tabs = {focus:'专注计时背景图', home:'主界面背景图', card:'待办卡片背景', profile:'我的页头', poster:'打卡海报'};
  const labels = ['信号灯 · 蓝天','晚霞 · 电线','暮色 · 空街','粉蓝 · 晨光','静湖 · 远山','云层 · 日落','雾灰 · 城市','猫咪 · 午后','彩云 · 街道'];
  const pool = labels.map((name, i) => ({name, src:`ui/skins/${i+1}.jpg`}));
  const dusk = {name:'暮色', src:'ui/dusk.webp'};
  const colors = [{name:'烟粉',color:'#d9c4d7'}, {name:'雾蓝',color:'#adc2d9'}, {name:'青苔',color:'#89b5a5'}];
  // Keep generated gradients compatible with all existing image consumers, including canvas export.
  function gradient(name, start, end, diagonal = false) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d'), fill = ctx.createLinearGradient(0,0,diagonal ? 128 : 0,128);
    fill.addColorStop(0,start); fill.addColorStop(1,end);
    ctx.fillStyle = fill; ctx.fillRect(0,0,128,128);
    return {name,src:canvas.toDataURL()};
  }
  const presets = {
    home:[...colors,dusk],
    focus:[{name:'深蓝',color:'#303952'},dusk,gradient('海夜','#0c516a','#102a43',true),...colors],
    profile:[gradient('紫蓝','#4569dd','#8e8faf',true),dusk],
    poster:[gradient('经典蓝','#427fc0','#055ea8'),dusk,gradient('深夜','#243464','#101932')],
    card:[],
  };
  const cover = t => {
    const groupId = t.id === taskId && detailGroup ? detailGroup : t.groupId;
    return taskCover(t, data.groups.find(g => g.id === groupId && g.ids.includes(t.id)));
  };
  const bg = choice => choice.src ? `url("${choice.src}")` : choice.color;
  let cardId = taskId || data.tasks[0]?.id, focusId = taskId || '', saving = false;
  const leave = () => { if (!saving) taskId ? detail(taskId) : closeModal(); };
  page('海报背景和外观', `<div class="skinTabs">${Object.entries(tabs).map(([k,v]) =>
    `<button type="button" data-view="${k}">${v}</button>`).join('')}</div>
    <p>点选皮肤或上传本地照片，预览后点右上角保存。切换页面或待办将放弃未保存的预览。</p><div class="skinBody"></div>`, 'skinPage');
  modal.back = leave;
  const bar = modal.querySelector('.bar'), body = modal.querySelector('.skinBody');
  const saveButton = document.createElement('button');
  saveButton.type = 'button'; saveButton.className = 'skinSave'; saveButton.textContent = '保存';
  bar.append(saveButton);
  for (const button of modal.querySelectorAll('[data-view]')) button.onclick = () => {
    if (saving || button.dataset.view === type) return;
    type = button.dataset.view;
    show();
  };
  function show() {
    modal.scrollTop = 0;
    saveButton.disabled = true;
    modal.querySelectorAll('[data-view]').forEach(b => {
      b.classList.toggle('on', b.dataset.view === type);
      b.setAttribute('aria-pressed', b.dataset.view === type);
    });
    const card = type === 'card', focus = type === 'focus';
    const id = card ? cardId : focus ? focusId : null, task = taskById(id);
    const key = id ? type + '-' + id : type;
    if (card && !task) { body.innerHTML = '<p>请先创建待办，再设置卡片背景。</p>'; return; }
    body.innerHTML = (card || focus ? `<label class="row">应用到<select aria-label="应用到">${focus ? '<option value="">全局专注背景</option>' : ''}${data.tasks.map(t =>
      `<option value="${esc(t.id)}" ${t.id === id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>` : '') +
      `<section class="previewStage"><div class="previewTitle"><b>${tabs[type]}预览</b><span></span></div>${preview(task)}</section>
       ${card ? `<label class="row">卡片底色<input type="color" id="tileColor" value="${cover(task)}"></label>` : ''}
       ${focus ? '<button type="button" class="link skinClock">计时器外观 ›</button>' : ''}
       <h3>${card ? '待办卡片皮肤池' : tabs[type]}</h3><div class="gallery previewGallery"></div>`;
    const gallery = body.querySelector('.gallery'), target = body.querySelector('[data-skin-preview]');
    const select = body.querySelector('select');
    if (select) select.onchange = () => {
      if (card) cardId = select.value; else focusId = select.value;
      show();
    };
    if (focus) body.querySelector('.skinClock').onclick = () => {
      clockSettings(); modal.back = () => skinPage('focus',taskId);
    };
    paintPhotos(body);
    let loaded = false, choice, dirty = false;
    const reset = {name:card ? '恢复纯色' : type === 'poster' ? '恢复自动' : id ? '跟随全局' : '恢复默认',
      color:card ? cover(task) : type === 'home' ? '#fff' : type === 'poster' ? 'linear-gradient(#427fc0,#055ea8)' : 'var(--blue)'};
    const options = [reset, ...presets[type].filter(p => !id || !p.color), ...pool];
    function pick(item, changed = true) {
      choice = item;
      dirty = changed;
      target.style.background = (card && item.src ? 'linear-gradient(#0001,#0003),' : '') + bg(item) + ' center/cover';
      body.querySelector('.previewTitle span').textContent = item === reset && type === 'poster' ? '自动 · 随机背景示意' : item.name;
      for (const button of gallery.querySelectorAll('[data-index]')) {
        const active = options[button.dataset.index] === item;
        button.classList.toggle('selected', active);
        button.setAttribute('aria-pressed', active);
      }
      saveButton.disabled = !dirty || !loaded;
    }
    gallery.innerHTML = `<button type="button" class="skinTile customTile"><span>＋ 本地照片</span></button>
      <input hidden type="file" accept="image/*">` + options.map((p,i) =>
        `<button type="button" class="skinTile ${i ? '' : 'resetTile'}" data-index="${i}"><span>${card && i ? pad(i)+' ' : ''}${p.name}</span></button>`).join('');
    for (const button of gallery.querySelectorAll('[data-index]')) {
      const option = options[button.dataset.index];
      if (option !== reset) button.style.background = bg(option) + ' center/cover';
      button.onclick = () => {
        if (card) body.querySelector('#tileColor').value = cover(task);
        pick(option);
        body.querySelector('.previewStage').scrollIntoView({block:'nearest'});
      };
    }
    if (card) body.querySelector('#tileColor').oninput = e => pick({name:'自定义底色',color:e.target.value});
    const picker = gallery.querySelector('input');
    gallery.querySelector('.customTile').onclick = () => { picker.value = ''; picker.click(); };
    picker.onchange = () => skinEditFile(picker.files[0],key,src => {
      if (!gallery.isConnected) return;
      pick({name:'本地照片',src});
      body.querySelector('.previewStage').scrollIntoView({block:'nearest'});
    });
    async function load() {
      if (focus && id) {
        reset.src = await photoStore('focus');
        reset.color = data.focusColor || 'var(--blue)';
      }
      const stored = await photoStore(key);
      if (!gallery.isConnected) return;
      loaded = true;
      if (dirty) { pick(choice); return; }
      const src = (card && taskSkinUrl(task)) || stored;
      const color = !id && data[type+'Color'];
      if (src) pick(options.find(p => p !== reset && p.src === src) || {name:'本地照片',src}, false);
      else if (color) pick(options.find(p => p.color === color) || {name:'自定义底色',color},false);
      else pick(reset,false);
    }
    load().catch(() => { if (gallery.isConnected) toast('无法读取本机图片，请检查存储'); });
    saveButton.onclick = async () => {
      if (saving || !dirty || !loaded) return;
      saving = true;
      bar.parentElement.inert = true;
      try {
        const src = choice === reset ? null : choice.src || null;
        if (card) {
          const skinId = pool.indexOf(choice) + 1;
          const color = choice === reset ? undefined : choice.color;
          if (!(await saveCardSkin(key, skinId ? null : src, skinId, color)))
            return toast('保存失败，请检查待办和本机存储');
        } else {
          const ok = await saveSkin(key, src, d => {
            if (id && !d.tasks.some(t => t.id === id)) return false;
            if (!id && (focus || type === 'home')) {
              if (choice === reset) delete d[type+'Color'];
              else if (!src) d[type+'Color'] = Study.color(choice.color);
            }
            return true;
          });
          if (!ok) return toast('保存失败，请检查待办和本机存储');
        }
        if (!gallery.isConnected) return;
        saving = false;
        render(); leave(); toast('外观已保存');
      } catch {
        toast('无法保存图片，请检查本机空间');
      } finally {
        saving = false;
        if (bar.isConnected) bar.parentElement.inert = false;
      }
    };
  }
  function preview(task) {
    const quote = esc(data.quote || '红专并进，理实交融');
    const card = (t,i,selected=false) => `<div class="previewTask" ${selected ? 'data-skin-preview' : t ? `data-photo="card-${esc(t.id)}" style="background-color:${cover(t)}"` : ''}>
      <div><b>${esc(t?.name || ['背英语单词','高等数学'][i])}</b><small>${t ? esc(taskMinutes(t)) : '25 分钟'}</small></div><b>${t?.untimed ? '打卡' : '开始'}</b></div>`;
    if (type === 'home') return `<div class="phonePreview homePreview" data-skin-preview><div class="previewHeader"><div><b>待办</b><small>点击${data.strict?'关闭':'开启'}学霸模式</small></div><b>⋮</b></div>
      <div class="previewCards">${card(data.tasks[0],0)+card(data.tasks[1],1)}</div><div class="previewNav"><b>待办</b><span>待办集</span><span>锁机</span><span>统计</span><span>我的</span></div></div>`;
    if (type === 'card') return `<div class="phonePreview previewCards">${card(task,0,true)+card(data.tasks.find(t=>t.id!==task.id),1)}<p>只更改上方第一张卡片。新待办优先随机使用空闲图片，九张都在用时才会重复。</p></div>`;
    if (type === 'focus') return `<div class="phonePreview focusPreview" data-skin-preview><div class="focusUI"><div class="focusTools">□　↻　▦　↗</div><div class="focusQuote">${quote}</div>
      <div class="focusDial"><strong>24:36</strong><small>${esc(task?.name || data.tasks[0]?.name || '背英语单词')} · 进行中</small></div><div class="focusControls"><span>☀</span><span>♫</span><span>Ⅱ</span><span>↻</span><span>■</span></div></div></div>`;
    const streak = Planner.streak(data,today());
    const badges = `<span>共专注${streak.days}天</span><span>连续专注${streak.count}天</span>`;
    if (type === 'profile') return `<div class="phonePreview profilePreview"><div class="profileHero" data-skin-preview><div class="profileTools">?　⚙　⋮</div>
      <div class="skinIdentity"><div class="skinAvatar" data-photo="avatar">${esc(Array.from(data.nickname || '我')[0])}</div><div><b>${esc(data.nickname || '本地用户')}</b><small>点击头像编辑个人资料</small></div></div><div class="skinBadge">${badges}</div></div>
      <div class="profileBlock"><div>未来倒计时　专注记录　自习室</div><div>备份 | 恢复</div><div>专注计时核心设置</div></div></div>`;
    const rows = collect(data,today(),today());
    const {total,slices} = Study.taskSlices(rows,describe);
    const pie = slices.map(s => `${s.color} ${s.from}% ${s.to}%`).join(',');
    return `<div class="posterPreview" data-skin-preview><div class="posterContent"><div class="posterDate">${new Date().toLocaleDateString('zh-CN',{dateStyle:'long'})}</div>
      <div class="posterBadges">${badges}</div><div class="posterPanel"><b>当日专注</b><div class="posterStats"><span>次数<b>${rows.length}</b></span><span>时长<b>${Math.floor(total/60)}</b>分钟</span></div>
      <div class="posterPie" style="background:${pie ? `conic-gradient(${pie})` : '#ffffff24'}"></div></div><div class="posterFooter">DayStudy · ${quote}</div></div></div>`;
  }
  show();
}
