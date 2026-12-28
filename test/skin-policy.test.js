const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const Study = require('../study.js');
function setup(tasks = [], keys = []) {
  const ctx = {Study, data:{tasks}, console, paintPhotos() {}, change: fn => fn(ctx.data),
    photos: async () => ({transaction() {
      const tx = {objectStore: () => ({getAllKeys: () => ({result:keys})})};
      queueMicrotask(() => tx.oncomplete());
      return tx;
    }}), photoStore: async () => null};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../ui/skin-policy.js'),'utf8'),ctx);
  return ctx;
}
test('旧待办迁移保留照片和用户纯色，重启不重抽',async () => {
  const tasks = Array.from({length:10},(_,i)=>({id:String(i),cover:'#aa5879'}));
  const c = setup(tasks,['card-2','focus-3']);
  await c.migrateTaskSkins();
  assert.equal(tasks[2].skinId,0);
  assert.equal(new Set(tasks.map(t=>t.skinId)).size,10);
  tasks[0].skinId=0;
  const saved = JSON.stringify(tasks);
  await c.migrateTaskSkins();
  assert.equal(JSON.stringify(tasks),saved);
});
test('九张不重、删除释放、同图仍被占用则不释放，超额均衡', () => {
  const c=setup(), tasks=[];
  for(let i=0;i<9;i++) tasks.push({skinId:c.nextTaskSkin(tasks)});
  assert.equal(new Set(tasks.map(t=>t.skinId)).size,9);
  const released=tasks.splice(3,1)[0];
  for(let i=0;i<20;i++) assert.equal(c.nextTaskSkin(tasks),released.skinId);
  tasks.push({...tasks[0]});
  assert.equal(c.nextTaskSkin(tasks),released.skinId);
  tasks.pop(); tasks.push(released);
  for(let i=9;i<90;i++) tasks.push({skinId:c.nextTaskSkin(tasks)});
  for(let i=1;i<=9;i++) assert.equal(tasks.filter(t=>t.skinId===i).length,10);
});
test('手选海报优先，自动模式每次打开抽一次，重绘复用',async () => {
  const c=setup(); let calls=0;
  c.Math={floor:Math.floor,random:()=>{calls++;return 0.98;}};
  for(const fixed of ['ui/skins/1.jpg','data:image/jpeg;base64,abc']) {
    c.photoStore=async key => key==='poster' ? fixed : null;
    assert.equal(await c.cardBackground(),fixed);
  }
  assert.equal(calls,0);
  c.photoStore=async()=>null;
  const opening=c.cardBackground();
  assert.equal(await opening,'ui/skins/r10.jpg');
  assert.equal(await opening,'ui/skins/r10.jpg');
  assert.equal(calls,1);
  await c.cardBackground(); assert.equal(calls,2);
});

test('照片库读取失败时保留旧待办，重试后识别原照片', async () => {
  const tasks = [{id: 'old', cover: '#123456'}, {id: 'other', skinId: 3}];
  const c = setup(tasks, ['card-old']);
  const open = c.photos;
  let warnings = 0;
  c.photos = async () => { throw Error('Photo storage offline'); };
  c.console = {warn() {}};
  c.toast = () => { warnings++; };
  await c.migrateTaskSkins();
  assert.equal(warnings, 1);
  assert.equal(tasks[0].skinId, undefined);
  c.photos = open;
  await c.migrateTaskSkins();
  assert.deepEqual(tasks, [{id: 'old', cover: '#123456', skinId: 0}, {id: 'other', skinId: 3}]);
});

test('待办重置和换图释放编号，保留普通卡片与待办集各自的底色', async () => {
  const task = {id: 'a', skinId: 1, cover: '#112233', groupCover: '#445566', color: '#887766'};
  const c = setup([task, ...Array.from({length: 8}, (_, i) => ({skinId: i + 2}))]);
  let photo;
  c.photoStore = async (key, value) => {
    assert.equal(key, 'card-a');
    if (value === undefined) return photo;
    photo = value;
  };
  await c.saveCardSkin('card-a', null);
  assert.equal(c.nextTaskSkin(c.data.tasks), 1);
  assert.deepEqual(task, {id: 'a', skinId: 0, cover: '#112233', groupCover: '#445566', color: '#887766'});
  await c.saveCardSkin('card-a', 'photo');
  assert.equal(photo, 'photo');
  await c.saveCardSkin('card-a', null, 7);
  assert.equal(photo, null);
  assert.equal(c.taskSkinUrl(task), 'ui/skins/7.jpg');
  await c.saveCardSkin('card-a', null, 0, '#bbccdd');
  assert.equal(task.cover, '#bbccdd');
  assert.equal(task.groupCover, task.cover);
  assert.equal(task.color, '#887766');
});

test('待办保存失败时回滚照片写入和删除', async () => {
  const c = setup([{id: 'a', skinId: 0}]);
  c.change = async () => undefined;
  for (const old of ['original', undefined]) {
    let photo = old;
    c.photoStore = async (_, value) => {
      if (value === undefined) return photo;
      photo = value ?? undefined;
    };
    assert.equal(await c.saveCardSkin('card-a', old ? null : 'new'), undefined);
    assert.equal(photo, old);
  }
});

test('备份保留有效背景编号，旧记录和超出范围的编号交给迁移处理', () => {
  const ids = [0, 1, 9, -1, 10, 1.5, '3', null, undefined];
  const tasks = ids.map((skinId, i) => ({id: String(i), name: '复习', timerMode: 'countup', settings: {}, skinId}));
  const result = Study.backup({tasks, sessions: {}});
  assert.deepEqual(result.tasks.map(t => t.skinId), [0, 1, 9, ...Array(6).fill(undefined)]);
});

test('离线缓存包含换肤脚本、样式和两组共 19 张照片', async () => {
  const root = path.join(__dirname, '..');
  const listeners = {};
  let shell;
  vm.runInNewContext(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), {
    URL,
    self: {registration: {scope: 'https://localhost/'}, addEventListener: (k, fn) => { listeners[k] = fn; }},
    caches: {open: async () => ({addAll: files => { shell = new Set(files); }})},
  });
  let installed;
  listeners.install({waitUntil(promise) { installed = promise; }});
  await installed;
  const files = ['skin-policy.js', 'skins.js', 'skins.css'];
  for (let i = 1; i <= 9; i++) files.push('skins/' + i + '.jpg');
  for (let i = 1; i <= 10; i++) files.push('skins/r' + i + '.jpg');
  for (const file of files) {
    assert.ok(shell.has('./ui/' + file), file);
    assert.ok(fs.statSync(path.join(root, 'ui', file)).size > 0, file);
  }
});
