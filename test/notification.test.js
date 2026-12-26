const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');

const native = join(__dirname, '..', 'native');
const source = (file) => readFileSync(join(native, file), 'utf8');

test('timer, completion and reminder share the system notification template', () => {
  for (const file of ['TimerForegroundService.java', 'TimerSoundReceiver.java', 'TimerNotifierPlugin.java']) {
    const code = source(file);
    assert.ok(code.includes('StudyNotification.builder('), file);
    assert.doesNotMatch(code, /set(?:Small|Large)Icon|notificationLargeIcon/, file);
  }
  const shared = source('StudyNotification.java');
  assert.doesNotMatch(shared, /setLargeIcon|setCustom[A-Za-z]*View|new RemoteViews/);
  assert.ok(shared.includes('setSmallIcon(R.drawable.ic_daystudy_notification)'));
  assert.doesNotMatch(shared, /setColor|setTint|Bitmap|Canvas|RemoteViews/);
  const patch = source('patch_android.py');
  assert.ok(patch.includes('"ic_daystudy_notification.png"'));
  assert.ok(patch.includes('shutil.copyfile(res / "mipmap-xxxhdpi" / "ic_launcher.png", notification_icon)'));
  const timer = source('TimerForegroundService.java');
  for (const flag of ['CATEGORY_STOPWATCH', 'FOREGROUND_SERVICE_IMMEDIATE', 'PRIORITY_MAX', 'setOnlyAlertOnce(true)', 'setOngoing(true)']) {
    assert.ok(timer.includes(flag), flag);
  }
  assert.equal(existsSync(join(native, '..', 'assets', 'icon.png')), false);
});

test('the status channel is silent and respects user-selected importance', () => {
  const service = source('TimerForegroundService.java');
  assert.ok(service.includes('hasUserSetImportance()'));
  assert.ok(service.includes('NotificationManager.IMPORTANCE_DEFAULT'));
  assert.ok(service.includes('ch.setSound(null, null)'));
  assert.ok(service.includes('ch.enableVibration(false)'));
});
