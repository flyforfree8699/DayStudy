const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const code = readFileSync(join(__dirname, '../ui/updates.js'), 'utf8');
const release = { tag_name: 'v2.2.4', draft: false, prerelease: false,
  assets: [{ name: 'DayStudy-2.2.4.apk', state: 'uploaded', size: 123 }] };
function setup() {
  const state = new Map(), requests = [];
  state.setItem = state.set.bind(state);
  state.getItem = state.get.bind(state);
  const context = {
    NATIVE: { appVersion: async () => ({ version: '2.2.4' }) },
    actions: {}, $$: () => [], localStorage: state, modal: { open: true },
    today: () => '2026-12-28', document: { hidden: false },
    window: { Capacitor: { Plugins: { CapacitorHttp: { get: async options => {
      requests.push(options.url);
      return { status: 200, data: release };
    } } } } },
  };
  const api = runInNewContext(code + '\n;({parseRelease, checkDailyUpdate, requestRelease, pending: () => pendingRelease})', context);
  return { ...api, context, state, requests };
}
test('stable release supersedes its own test build and compares numeric components', () => {
  const { parseRelease } = setup();
  assert.equal(parseRelease(release, '2.2.4').newer, false);
  assert.equal(parseRelease(release, '2.2.4').newer, false);
  assert.equal(parseRelease(release, '2.2.5-test.1').newer, false);
  assert.equal(parseRelease({ ...release, tag_name: 'v2.2.10' }, '2.2.9').newer, true);
  assert.equal(parseRelease({ ...release, tag_name: '3.0.0' }, '2.20.9').newer, true);
});
test('release source rejects drafts, prereleases and malformed tags, and selects a matching APK', () => {
  const { parseRelease } = setup();
  for (const patch of [{ draft: true }, { prerelease: true }, { tag_name: 'v2.3.0-beta' },
    { tag_name: 'v2.3.0/path' }, { tag_name: null }]) {
    assert.throws(() => parseRelease({ ...release, ...patch }, '2.2.3'));
  }
  assert.equal(parseRelease(release, '2.2.3').apk, true);
  assert.equal(parseRelease({ ...release, tag_name: 'v2.3.0' }, '2.2.3').apk, false);
  const r = parseRelease({ ...release, body: '## DayStudy 2.2.4\n### 更新内容\n- 更新提醒\n### 安装\n下载\n' }, '2.2.3');
  assert.equal(r.lines.join(), '更新提醒');
});
test('automatic checks coalesce, honor local calendar days and leave open dialogs intact', async () => {
  const s = setup();
  await Promise.all([s.checkDailyUpdate(), s.checkDailyUpdate()]);
  assert.equal(s.requests.length, 1);
  assert.equal(s.pending(), undefined);
  s.context.today = () => '2026-12-29';
  s.context.document.hidden = true;
  await s.checkDailyUpdate();
  assert.equal(s.requests.length, 1);
  s.context.document.hidden = false;
  await s.checkDailyUpdate();
  assert.equal(s.requests.length, 2);
});
test('ignore applies only to the chosen version and manual checks still find it', async () => {
  const s = setup();
  s.state.set('daystudy.ignoredRelease', '2.2.4');
  await s.checkDailyUpdate();
  assert.equal(s.pending(), undefined);
  assert.equal((await s.requestRelease()).newer, false);
  assert.equal(s.requests.length, 2);
  s.context.today = () => '2026-12-29';
  s.state.set('daystudy.ignoredRelease', '2.2.3');
  await s.checkDailyUpdate();
  assert.equal(s.pending(), undefined);
});
