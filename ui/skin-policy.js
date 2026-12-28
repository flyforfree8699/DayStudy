// 编号 1 到 9 对应内置背景，0 代表纯色或本地照片。旧待办缺少编号时执行迁移。
function taskSkinUrl(task) {
  const id = task?.skinId;
  return Number.isInteger(id) && id >= 1 && id <= 9 ? `ui/skins/${id}.jpg` : '';
}

// 每次按现有待办统计各张图片的使用次数，删除或换图后自动释放名额。
function taskSkinQueue(tasks) {
  const counts = Array(9).fill(0);
  for (const t of tasks) if (taskSkinUrl(t)) counts[t.skinId - 1]++;
  return () => {
    const least = Math.min(...counts);
    const candidates = [];
    counts.forEach((count, i) => { if (count === least) candidates.push(i); });
    const index = candidates[Math.floor(Math.random() * candidates.length)];
    counts[index]++;
    return index + 1;
  };
}
function nextTaskSkin(tasks) {
  return taskSkinQueue(tasks)();
}

// Restore the IndexedDB photo if the settings write to local storage fails.
async function saveSkin(key, photo, update) {
  const previous = await photoStore(key);
  await photoStore(key, photo);
  const saved = await change(update);
  if (!saved) await photoStore(key, previous ?? null);
  return saved;
}

function saveCardSkin(key, photo, skinId = 0, color) {
  return saveSkin(key, photo, (d) => {
    const task = d.tasks.find((t) => t.id === key.slice(5));
    if (!task) return;
    task.skinId = skinId;
    if (color) task.cover = task.groupCover = Study.color(color);
    return true;
  });
}

async function migrateTaskSkins() {
  if (!data.tasks.some((t) => t.skinId == null)) return;
  try {
    // Key lookup keeps the original photos in IndexedDB during migration.
    const db = await photos();
    const keys = await new Promise((resolve, reject) => {
      const tx = db.transaction('photos', 'readonly');
      const request = tx.objectStore('photos').getAllKeys();
      tx.oncomplete = () => resolve(new Set(request.result));
      tx.onabort = () => reject(tx.error);
    });
    const updated = await change((d) => {
      const draw = taskSkinQueue(d.tasks);
      let changed = false;
      for (const t of d.tasks) {
        if (t.skinId != null) continue;
        t.skinId = keys.has('card-' + t.id) ? 0 : draw();
        changed = true;
      }
      if (changed) return true;
    });
    if (updated) paintPhotos();
  } catch (error) {
    console.warn('Task skin migration deferred', error);
    toast('暂时无法读取旧照片，已保留原背景，下次打开重试');
  }
}

// 每次打开打卡或分享页时选图，重绘和导出共用同一张。
async function cardBackground() {
  const fixed = await photoStore('poster').catch(() => null);
  return fixed || `ui/skins/r${1 + Math.floor(Math.random() * 10)}.jpg`;
}
