let roomState = null,
  roomBusy = false,
  roomError = '';
function room() {
  const head = '<div class="tabs">' + btn('room', '自习室', 'chosen') + btn('wish', '许愿墙') + '</div>';
  popup(
    '',
    head +
      (roomState
        ? '<div id="people"></div>'
        : btn('newRoom', icon('plus') + '创建自习室', 'roomTile') +
          btn('joinRoom', icon('groups') + '加入自习室', 'roomTile join') +
          '<p>仅限 Android 安装版。请连接同一个可信 Wi-Fi，确保设备之间可以互访。房主需保持应用运行。</p>'),
    null,
    'roomPage',
  );
  refreshPeople();
}
function refreshPeople() {
  const panel = $('#people');
  if (!panel || !roomState) return;
  const { name, intro, invite, owner, people, limit } = roomState;
  const list = [...people].sort((a, b) => b.seconds - a.seconds);
  panel.innerHTML =
    '<section><b>' +
    esc(name) +
    '</b><p>' +
    esc(intro) +
    '</p>' +
    (owner ? btn('invite', '邀请码 ' + esc(invite) + ' · 复制', 'capsule') : '') +
    row(
      '正在专注 ' + list.filter((p) => p.active).length + ' 人',
      list.length + ' / ' + Number(limit) + ' 人',
    ) +
    '</section>' +
    (roomError ? '<p role="alert">' + esc(roomError) + '</p>' : '') +
    list
      .map((p, i) =>
        row(
          '<span>' +
            (i + 1) +
            '　' +
            esc(p.nickname) +
            (p.host ? ' · 房主' : '') +
            '<small>' +
            (p.active ? '正在专注' : '休息中') +
            '</small></span>',
          duration(Number(p.seconds)),
        ),
      )
      .join('') +
    btn('leaveRoom', owner ? '解散自习室' : '退出自习室', 'wide');
}
async function syncRoom(op, opts = {}) {
  if (roomBusy) return;
  roomBusy = true;
  const a = data.active,
    focus = a && !Study.isBreak(a.phase);
  try {
    const result = await NATIVE.studyRoom({
      op,
      ...opts,
      nickname: data.nickname || '本地用户',
      seconds:
        seconds(collect(data, today(), today())) +
        (focus ? Math.floor(Study.elapsed(a, Date.now()) / 1000) : 0),
      active: !!focus && a.runningSince != null,
    });
    if (op !== 'leave') {
      if (!Array.isArray(result.people)) throw Error('自习室数据异常');
      roomState = result;
      roomError = '';
      if (op === 'poll') refreshPeople();
      else if (modal.open && modal.classList.contains('roomForm')) room();
    }
  } catch (e) {
    roomError = /[一-龥]/.test(e.message) ? e.message : '连接失败，请检查同一 Wi-Fi 下房主是否在线';
    if (op === 'poll') refreshPeople();
    else if (op !== 'leave') toast(roomError);
  } finally {
    if (op === 'leave') {
      roomState = null;
      room();
    }
    roomBusy = false;
  }
}
function roomForm(create) {
  if (!NATIVE) return toast('请在 Android 安装版使用局域网自习室');
  popup(
    create ? '新建自习室' : '加入自习室',
    (create
      ? '<input id="roomName" required maxlength="32" placeholder="自习室名称"><input id="intro" maxlength="80" placeholder="自习室简介">' +
        field('limitPeople', '人数上限', 20, 2, 50)
      : '<input id="invite" placeholder="输入房主提供的完整邀请码" required maxlength="32">') +
      '<input type="password" maxlength="32" autocomplete="off" id="roomPassword" placeholder="房间密码（可选）">' +
      '<p>仅在可信局域网使用。昵称、今日时长和状态在房间内明文传输，勿使用常用密码。离开后停止同步。</p>',
    () =>
      syncRoom(create ? 'create' : 'join', {
        name: $('#roomName')?.value.trim(),
        intro: $('#intro')?.value,
        limit: +$('#limitPeople')?.value || 20,
        invite: $('#invite')?.value,
        password: $('#roomPassword').value,
      }),
    'roomForm',
  );
}
Object.assign(actions, {
  room,
  newRoom: () => roomForm(true),
  joinRoom: () => roomForm(false),
  invite: async () => {
    await navigator.clipboard.writeText(roomState.invite);
    toast('邀请码已复制');
  },
  leaveRoom: () => {
    if (confirm(roomState.owner ? '解散自习室？' : '退出自习室？')) syncRoom('leave');
  },
  wish: () =>
    popup(
      '许愿墙',
      '<p>心愿仅自己可见</p><textarea id="wish" maxlength="500" placeholder="写下自己的心愿">' +
        esc(data.wish) +
        '</textarea>' +
        btn('room', '返回自习室', 'wide'),
      () => save((d) => (d.wish = $('#wish').value)),
      'wishPage',
    ),
});
setInterval(() => {
  if (roomState && !document.hidden) syncRoom('poll');
}, 8000);
document.addEventListener('visibilitychange', () => {
  if (roomState && !document.hidden) syncRoom('poll');
});
