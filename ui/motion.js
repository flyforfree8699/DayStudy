// A focus can span midnight. Match the last recorded day of the session that led to this break.
function isFifthFocus(sessions, rest) {
  if (!rest.focusId) return false;
  for (const day of Object.keys(sessions).sort().reverse()) {
    const rows = sessions[day];
    if (rows.some(r => r.id === rest.focusId + '-' + day && r.taskId === rest.task.id))
      return rows.filter(r => r.taskId === rest.task.id).length === 5;
  }
  return false;
}

function launchDayStudy(host = document.body) {
  const layer = document.createElement('div');
  layer.className = 'dsLaunch';
  layer.innerHTML = '<div><img src="icons/icon-192.png" alt=""><strong>DayStudy</strong><span>你的自我提升助手</span></div>';
  host.append(layer);
  const hold = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1637;
  setTimeout(() => layer.remove(), hold);
  return layer;
}

function celebrationMarkup() {
  return '<div class="dsCard"><img src="ui/applause.png" alt="">' +
    '<strong>加油</strong><div>你已经完成了5次这个待办<br>坚持下去会有意想不到的收获哦</div>' +
    '<button type="button" data-act="close">继续</button>' +
    '<canvas width="1030" height="956" aria-hidden="true"></canvas></div>';
}

function drawRibbons(canvas) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const bytes = Uint8Array.from(atob(ribbonFrames), c => c.charCodeAt(0));
  const frames = [];
  for (let i = 0; i < bytes.length; i += 1 + 4 * bytes[i]) frames.push(i);
  const ctx = canvas.getContext('2d');
  const colors = ['#abe5f4dc', '#00d7adf2', '#f17d98e0'];
  const start = performance.now();
  let last = -1;
  function paint(now) {
    if (!canvas.isConnected) return;
    const n = Math.max(0, Math.floor((now - start) * 0.03));
    if (n === last) return requestAnimationFrame(paint);
    last = n;
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // The clip ends while the last pieces are still falling.
    const tail = Math.max(0, n - frames.length + 1);
    if (tail > 50) return;
    let i = frames[Math.min(n, frames.length - 1)];
    for (let count = bytes[i++]; count; count--) {
      const x = bytes[i++] * 2, y = bytes[i++] * 2, angle = bytes[i++] * Math.PI / 128;
      ctx.setTransform(2, 0, 0, 2, x * 2, (y + tail * 6) * 2);
      ctx.rotate(angle + tail * 0.07);
      ctx.fillStyle = colors[bytes[i++]];
      ctx.fillRect(-7.5, -4.5, 15, 9);
    }
    requestAnimationFrame(paint);
  }
  requestAnimationFrame(paint);
}

function returnToTasks(home, focus) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  focus.hidden = false;
  const session = focus.dataset.session;
  const timing = { duration: 166.67, easing: 'linear' };
  const stops = [1, .77, .42, .23, .08, 0];
  home.animate(stops.map(x => ({transform: 'translateX(' + x * 100 + '%)', zIndex: 2})), timing);
  const exit = focus.animate(stops.map(x => ({transform: 'translateX(' + (x - 1) * 24 + '%)'})), timing);
  exit.oncancel = exit.onfinish = () => {
    if (focus.dataset.session === session) focus.hidden = true;
  };
}
