const releaseApi = 'https://api.github.com/repos/flyforfree8699/DayStudy/releases/latest';
const changes = [
  '每天首次打开时检查更新，也可以在版本页手动检查。',
  '新增 9 张内置背景，支持裁剪和旋转本地照片。',
  '打卡分享可随机选用 10 张背景，预览和导出使用同一张图。',
  '从子页面返回设置时，保留原来的滚动位置。',
];

function parseRelease(raw, installed) {
  const tag = raw?.tag_name;
  if (raw?.draft !== false || raw.prerelease !== false || typeof tag !== 'string' ||
      !/^v?\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(tag)) throw Error('Invalid release');
  const version = tag.replace(/^v/, '');
  const [base, suffix] = installed.split('-');
  if (!/^\d+\.\d+\.\d+$/.test(base)) throw Error('Invalid installed version');
  const current = base.split('.').map(Number);
  const difference = version.split('.').map((v, i) => Number(v) - current[i]).find(Boolean);
  const file = 'DayStudy-' + version + '.apk';
  const apk = raw.assets?.some(a => a.name === file && a.state === 'uploaded' && a.size > 0) || false;
  const notes = String(raw.body || '').split(/\r?\n/)
    .map(line => line.trim()).filter(Boolean);
  const end = notes.findIndex(line => /^#+\s*(安装|下载|APK|校验|SHA-?256)/i.test(line));
  const lines = notes.slice(0, end < 0 ? notes.length : end)
    .filter(line => !/^#+\s*(DayStudy\b|更新内容\s*$)/i.test(line))
    .map(line => line.replace(/^(?:#+|[-*+] |\d+[.)] )\s*/, '').replace(/\*\*|\x60/g, ''))
    .filter(Boolean);
  return { tag, version, apk, newer: difference ? difference > 0 : !!suffix, lines };
}

function updateList(lines) {
  return '<ul class="releaseNotes">' + lines.map(line => '<li>' + esc(line) + '</li>').join('') + '</ul>';
}

let installedVersion = NATIVE ? '' : '2.2.4';
let pendingRelease, updateRequest, lastAttempt;
const versionReady = NATIVE ? NATIVE.appVersion().then(({ version }) => {
  installedVersion = version;
  for (const node of $$('.installedVersion')) node.textContent = version;
}).catch(() => toast('读取版本号失败，请重新打开应用')) : Promise.resolve();

function versionEntry() {
  return itemLine('version', 'download', '版本', '更新内容与检查更新',
    '<b class="installedVersion">' + esc(installedVersion) + '</b>' + icon('right'));
}
function versionPage() {
  page('版本',
    '<div class="versionBrand"><img src="icons/icon-192.png" alt=""><strong>DayStudy</strong>' +
    '<span class="installedVersion">' + esc(installedVersion) + '</span></div>' +
    '<h2>更新内容</h2>' + updateList(changes) + btn('checkUpdate', '检查更新', 'primary') +
    '<p role="status" id="updateStatus">' + (NATIVE ? '每天首次打开时自动检查 GitHub 正式版' : '检查 Android 正式版') + '</p>',
    'versionPage');
}

async function latestRelease() {
  await versionReady;
  if (!installedVersion) throw Error('Missing version');
  if (NATIVE) {
    const result = await window.Capacitor.Plugins.CapacitorHttp.get({
      url: releaseApi, headers: { 'User-Agent': 'DayStudy-Android', Accept: 'application/vnd.github+json' },
      connectTimeout: 6000, readTimeout: 8000, disableRedirects: true, responseType: 'json',
    });
    if (result.status !== 200) throw Error('GitHub ' + result.status);
    return parseRelease(result.data, installedVersion);
  }
  const response = await fetch(releaseApi, { signal: AbortSignal.timeout(10000), cache: 'no-store' });
  if (!response.ok) throw Error('GitHub ' + response.status);
  return parseRelease(await response.json(), installedVersion);
}
function requestRelease() {
  return updateRequest ??= latestRelease().finally(() => { updateRequest = null; });
}

const ignoredKey = 'daystudy.ignoredRelease';
const checkedKey = 'daystudy.lastUpdateCheck';
async function checkDailyUpdate() {
  if (!NATIVE || document.hidden) return;
  await versionReady;
  const key = installedVersion + '/' + today();
  if (!installedVersion || lastAttempt === key) return;
  lastAttempt = key;
  try {
    if (localStorage.getItem(checkedKey) === key) return;
    localStorage.setItem(checkedKey, key);
    const release = await requestRelease();
    if (release.newer && release.version !== localStorage.getItem(ignoredKey)) {
      pendingRelease = release;
      showPendingRelease();
    }
  } catch {
    // Automatic checks stay silent while offline. Manual checks remain available.
  }
}
function showPendingRelease() {
  if (document.hidden || modal.open || data.active || data.lock || !focusView.hidden || !locked.hidden ||
      $('.dsLaunch') ||
      sorting || document.activeElement?.matches('input,textarea,[contenteditable]')) return;
  showRelease(pendingRelease);
}
function showRelease(release) {
  pendingRelease = null;
  const notes = release.lines.length ? release.lines : ['请在 GitHub 发行页查看本次更新内容。'];
  popup('发现新版本', '<strong>DayStudy ' + esc(release.version) + '</strong>' +
    '<h3>更新内容</h3>' + updateList(notes) + '<div class="releaseActions">' +
    btn('ignoreRelease', '忽略此版本') + btn('close', '稍后提醒') +
    btn('downloadRelease', '立即更新', 'primary') + '</div>', null, 'releasePrompt');
  actions.ignoreRelease = () => {
    localStorage.setItem(ignoredKey, release.version);
    dismiss();
    toast('已忽略 ' + release.version + '，仍可手动检查');
  };
  actions.downloadRelease = async () => {
    const form = modal.firstChild;
    try {
      if (NATIVE) await NATIVE.openRelease({ tag: release.tag, apk: release.apk });
      else window.open('https://github.com/flyforfree8699/DayStudy/releases/tag/' + release.tag, '_blank', 'noopener');
      if (modal.firstChild === form) dismiss();
    } catch {
      toast('打开下载页失败，请检查默认浏览器');
    }
  };
}

actions.version = versionPage;
actions.checkUpdate = async () => {
  const status = $('#updateStatus'), button = $('[data-act="checkUpdate"]');
  if (button.disabled) return;
  button.disabled = true;
  status.textContent = '正在检查更新…';
  try {
    const release = await requestRelease();
    if (!status.isConnected) return;
    pendingRelease = null;
    if (release.newer) {
      const back = modal.back, scroll = modal.scrollTop;
      showRelease(release);
      modal.back = () => {
        versionPage();
        modal.back = back;
        modal.scrollTop = scroll;
      };
    } else {
      status.textContent = installedVersion === release.version ? '已是最新版本' :
        '最新正式版为 ' + release.version + '，暂无可用更新';
    }
  } catch {
    status.textContent = '检查失败，请确认能访问 GitHub 后重试';
  } finally {
    button.disabled = false;
  }
};
