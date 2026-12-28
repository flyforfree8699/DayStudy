package com.study.pomodoro;

import android.Manifest;
import android.app.Activity;
import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * JS <-> 原生通知桥：网页里的计时逻辑通过这个插件控制前台服务和准点闹钟。
 */
@CapacitorPlugin(name = "TimerNotifier", permissions = {
        @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS})
})
public class TimerNotifierPlugin extends Plugin {
    @PluginMethod
    public void appVersion(PluginCall call) {
        try {
            String pkg = getContext().getPackageName();
            String version = getContext().getPackageManager().getPackageInfo(pkg, 0).versionName;
            call.resolve(new JSObject().put("version", version));
        } catch (PackageManager.NameNotFoundException e) {
            call.reject("读取版本号失败", e);
        }
    }

    @PluginMethod
    public void openRelease(PluginCall call) {
        String tag = call.getString("tag", "");
        if (!tag.matches("v?[0-9]{1,9}\\.[0-9]{1,9}\\.[0-9]{1,9}")) {
            call.reject("请重新检查版本号");
            return;
        }
        String root = "https://github.com/flyforfree8699/DayStudy/releases/";
        String version = tag.startsWith("v") ? tag.substring(1) : tag;
        String path = call.getBoolean("apk", false)
                ? "download/" + tag + "/DayStudy-" + version + ".apk" : "tag/" + tag;
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(root + path)));
            call.resolve();
        } catch (android.content.ActivityNotFoundException e) {
            call.reject("请先安装浏览器", e);
        }
    }

    @PluginMethod
    public void widget(PluginCall call) {
        JSObject result = new JSObject();
        result.put("requested", StudyWidget.update(getContext(), call.getString("day", ""),
                call.getInt("seconds", 0), call.getInt("count", 0), call.getBoolean("pin", false)));
        call.resolve(result);
    }


    private static volatile TimerNotifierPlugin instance;

    private static final Object TIMER_PREFS_LOCK = new Object();

    static android.content.SharedPreferences timerPrefs(android.content.Context context) {
        return context.getSharedPreferences("timerControls", android.content.Context.MODE_PRIVATE);
    }

    private static org.json.JSONArray pendingQueue(android.content.SharedPreferences prefs) {
        String raw = prefs.getString("pending", null);
        if (raw == null || raw.isEmpty()) return new org.json.JSONArray();
        try {
            if (raw.charAt(0) == '[') return new org.json.JSONArray(raw);
            return new org.json.JSONArray().put(raw);
        } catch (org.json.JSONException ignored) {
            return new org.json.JSONArray();
        }
    }

    static void notifyTimerAction(android.content.Context context, String action, String sessionId, long revision) {
        JSObject event = new JSObject().put("action", action).put("sessionId", sessionId)
                .put("revision", revision).put("at", System.currentTimeMillis());
        // Timeout is reconstructed from pauseDeadline. Keep every button press until JS saves it.
        if (!"timeout".equals(action)) {
            synchronized (TIMER_PREFS_LOCK) {
                android.content.SharedPreferences prefs = timerPrefs(context);
                org.json.JSONArray queue = pendingQueue(prefs);
                queue.put(event.toString());
                prefs.edit().putString("pending", queue.toString()).apply();
            }
        }
        TimerNotifierPlugin p = instance;
        if (p != null) p.notifyListeners("timerAction", event, true);
    }

    @PluginMethod
    public void pendingAction(PluginCall call) {
        synchronized (TIMER_PREFS_LOCK) {
            org.json.JSONArray queue = pendingQueue(timerPrefs(getContext()));
            String event = queue.optString(0, null);
            call.resolve(new JSObject().put("event", event));
        }
    }

    @PluginMethod
    public void acknowledgeAction(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            synchronized (TIMER_PREFS_LOCK) {
                android.content.SharedPreferences prefs = timerPrefs(getContext());
                org.json.JSONArray queue = pendingQueue(prefs);
                String head = queue.optString(0, null);
                if (head != null && call.getString("event", "").equals(head)) {
                    org.json.JSONArray remaining = new org.json.JSONArray();
                    for (int i = 1; i < queue.length(); i++) remaining.put(queue.opt(i));
                    android.content.SharedPreferences.Editor edit = prefs.edit();
                    if (remaining.length() == 0) edit.remove("pending");
                    else edit.putString("pending", remaining.toString());
                    edit.apply();
                }
            }
            call.resolve();
        });
    }

    @Override
    public void load() {
        super.load();
        instance = this;
        getActivity().getOnBackPressedDispatcher().addCallback(getActivity(),
                new androidx.activity.OnBackPressedCallback(true) {
                    @Override public void handleOnBackPressed() {
                        android.webkit.WebView web = getBridge().getWebView();
                        web.evaluateJavascript("Boolean(window.dayStudyBack?.())", handled -> {
                            if ("true".equals(handled)) return;
                            if (web.canGoBack()) web.goBack();
                            else getActivity().moveTaskToBack(true);
                        });
                    }
                });
        TimerForegroundService.ensureChannel(getContext());
        restorePinOwnership();
    }

    private boolean canNotify() {
        if (Build.VERSION.SDK_INT < 33) return true;
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (canNotify()) {
            call.resolve(new JSObject().put("granted", true));
            return;
        }
        if (getActivity() == null) {
            call.resolve(new JSObject().put("granted", false));
            return;
        }
        // 弹出系统授权框，用户在对话框上做出选择后才 resolve
        requestPermissionForAlias("notifications", call, "permissionResult");
    }

    @PermissionCallback
    private void permissionResult(PluginCall call) {
        boolean granted = getPermissionState("notifications") == PermissionState.GRANTED;
        call.resolve(new JSObject().put("granted", granted));
    }

    @PluginMethod
    public void checkPermission(PluginCall call) {
        call.resolve(new JSObject().put("granted", canNotify()));
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        try {
            String pkg = getContext().getPackageName();
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, pkg);
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + pkg));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Throwable t) {
            call.reject("无法打开通知设置");
        }
    }

    @PluginMethod
    public void saveBackup(PluginCall call) {
        String name = call.getString("name", "");
        String json = call.getString("json", "");
        if (!name.matches("DayStudy_[0-9]{4}-[0-9]{2}-[0-9]{2}\\.json")
                || json.isEmpty() || json.length() > 16 * 1024 * 1024) {
            call.reject("无效的备份");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/json")
                .putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(call, intent, "backupLocation");
    }

    @ActivityCallback
    private void backupLocation(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        try (OutputStream output = getContext().getContentResolver().openOutputStream(data.getData(), "wt")) {
            if (output == null) throw new IOException("Unable to open backup");
            output.write(call.getString("json", "").getBytes(StandardCharsets.UTF_8));
        } catch (IOException | RuntimeException error) {
            call.reject("无法写入备份文件", error);
            return;
        }
        call.resolve(new JSObject().put("saved", true));
    }

    @PluginMethod
    public void startForeground(PluginCall call) {
        if (!canNotify()) {
            call.reject("通知权限未授权");
            return;
        }
        try {
            TimerForegroundService.start(getContext(), call.getData());
            call.resolve();
        } catch (RuntimeException error) {
            call.reject("无法启动计时通知", error);
        }
    }

    @PluginMethod
    public void update(PluginCall call) {
        if (!canNotify()) {
            call.reject("通知权限未授权");
            return;
        }
        try {
            TimerForegroundService.start(getContext(), call.getData());
            call.resolve();
        } catch (RuntimeException error) {
            call.reject("无法启动计时通知", error);
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        TimerForegroundService.stop(getContext());
        call.resolve();
    }

    @PluginMethod
    public void scheduleDone(PluginCall call) {
        long at = call.getData().optLong("at", 0L);
        String phase = call.getString("phase");
        String soundMode = call.getString("soundMode");
        String lang = call.getString("lang");
        String title = call.getString("title");
        String body = call.getString("body");
        long remaining = Math.max(0L, at - System.currentTimeMillis());
        TimerForegroundService.scheduleDoneElapsed(
                getContext(), remaining,
                phase == null ? "focus" : phase,
                soundMode == null ? "ring" : soundMode,
                lang == null ? "zh" : lang,
                title, body);
        call.resolve();
    }

    @PluginMethod
    public void cancelDone(PluginCall call) {
        TimerForegroundService.cancelDone(getContext());
        call.resolve();
    }

    private final android.os.Handler pinHandler = new android.os.Handler(android.os.Looper.getMainLooper());
    private boolean requestedPin;

    private android.content.SharedPreferences pinPrefs() {
        return getContext().getSharedPreferences("dayStudyPin", android.content.Context.MODE_PRIVATE);
    }

    private boolean pinned() {
        android.app.ActivityManager manager = (android.app.ActivityManager)
                getContext().getSystemService(android.content.Context.ACTIVITY_SERVICE);
        return manager.getLockTaskModeState() == android.app.ActivityManager.LOCK_TASK_MODE_PINNED;
    }

    private boolean ownsPin(String sessionId) {
        android.content.SharedPreferences prefs = pinPrefs();
        long until = prefs.getLong("until", 0L);
        String owner = prefs.getString("sessionId", "");
        return until > System.currentTimeMillis() && owner.equals(sessionId == null ? "" : sessionId);
    }

    private void rememberPin(String sessionId, long until) {
        pinPrefs().edit().putString("sessionId", sessionId == null ? "" : sessionId).putLong("until", until).apply();
    }

    private void forgetPin() {
        pinPrefs().edit().clear().apply();
    }

    private void schedulePinRelease(long until) {
        pinHandler.removeCallbacksAndMessages(null);
        long delay = until - System.currentTimeMillis();
        if (delay > 0) pinHandler.postDelayed(() -> {
            try { releasePin(null); } catch (RuntimeException ignored) {}
        }, delay);
    }

    private void restorePinOwnership() {
        android.content.SharedPreferences prefs = pinPrefs();
        long until = prefs.getLong("until", 0L);
        if (until <= System.currentTimeMillis() || !pinned()) {
            forgetPin();
            requestedPin = false;
            return;
        }
        requestedPin = true;
        schedulePinRelease(until);
    }

    private void releasePin(String sessionId) {
        boolean owned = sessionId == null ? requestedPin : ownsPin(sessionId);
        if (!owned) return;
        if (pinned()) getActivity().stopLockTask();
        forgetPin();
        requestedPin = false;
    }

    @PluginMethod
    public void pin(PluginCall call) {
        long until = call.getData().optLong("until", 0L);
        String sessionId = call.getString("sessionId", "");
        getActivity().runOnUiThread(() -> {
            long duration = until - System.currentTimeMillis();
            boolean refresh = call.getBoolean("refresh", false);
            boolean owned = ownsPin(sessionId);
            if (duration <= 0 || duration > 43200000L || (refresh ? (!pinned() || !owned) : pinned())) {
                call.reject("屏幕固定状态或时长无效");
                return;
            }
            try {
                android.app.admin.DevicePolicyManager policy = (android.app.admin.DevicePolicyManager)
                        getContext().getSystemService(android.content.Context.DEVICE_POLICY_SERVICE);
                if (policy != null && policy.isLockTaskPermitted(getContext().getPackageName())) {
                    call.reject("此设备由管理员管理");
                    return;
                }
                if (!refresh) getActivity().startLockTask();
                requestedPin = true;
                rememberPin(sessionId, until);
                schedulePinRelease(until);
                call.resolve();
            } catch (RuntimeException e) {
                call.reject("无法固定屏幕", e);
            }
        });
    }

    @PluginMethod
    public void pinState(PluginCall call) {
        String sessionId = call.getString("sessionId", "");
        boolean isPinned = pinned();
        boolean owned = isPinned && ownsPin(sessionId);
        if (!isPinned && requestedPin) {
            requestedPin = false;
            forgetPin();
        }
        call.resolve(new JSObject().put("pinned", isPinned).put("owned", owned));
    }

    @PluginMethod
    public void unpin(PluginCall call) {
        String sessionId = call.getString("sessionId", "");
        getActivity().runOnUiThread(() -> {
            try {
                if (ownsPin(sessionId)) {
                    releasePin(sessionId);
                    pinHandler.removeCallbacksAndMessages(null);
                }
                call.resolve();
            } catch (RuntimeException e) {
                call.reject("请按系统提示解除固定", e);
            }
        });
    }

    @PluginMethod
    public void openUsage(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
            if (Build.VERSION.SDK_INT >= 29) {
                try {
                    getActivity().startActivity(intent.setData(Uri.parse("package:" + getContext().getPackageName())));
                    call.resolve();
                    return;
                } catch (android.content.ActivityNotFoundException | SecurityException ignored) {
                    intent.setData(null);
                }
            }
            getActivity().startActivity(intent);
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("此设备没有使用情况设置", e);
        }
    }

    private boolean canReadUsage() {
        AppOpsManager ops = getContext().getSystemService(AppOpsManager.class);
        if (ops == null) return false;
        int mode = ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS,
                android.os.Process.myUid(), getContext().getPackageName());
        return mode == AppOpsManager.MODE_ALLOWED || (mode == AppOpsManager.MODE_DEFAULT
                && getContext().checkSelfPermission(Manifest.permission.PACKAGE_USAGE_STATS)
                == PackageManager.PERMISSION_GRANTED);
    }

    @PluginMethod
    public void usageAccess(PluginCall call) {
        call.resolve(new JSObject().put("granted", canReadUsage()));
    }

    private static String usageIcon(Drawable icon) {
        Bitmap bitmap = Bitmap.createBitmap(72, 72, Bitmap.Config.ARGB_8888);
        try {
            icon.setBounds(0, 0, bitmap.getWidth(), bitmap.getHeight());
            icon.draw(new Canvas(bitmap));
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, bytes)) return "";
            return "data:image/png;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP);
        } finally {
            bitmap.recycle();
        }
    }

    private JSArray usageRows(long start, long end, boolean icons) {
        JSArray rows = new JSArray();
        if (end <= start) return rows;
        UsageStatsManager stats = getContext().getSystemService(UsageStatsManager.class);
        // Aggregate buckets can include adjacent days. Seed running activities from the
        // previous day, then clip to the requested local midnight boundaries instead.
        UsageEvents events = stats.queryEvents(Math.max(0L, start - 86400000L), end);
        if (events == null) throw new IllegalStateException("使用情况暂不可用");
        ForegroundUsage usage = new ForegroundUsage(start, end);
        UsageEvents.Event event = new UsageEvents.Event();
        while (events.getNextEvent(event)) {
            usage.accept(event.getEventType(), event.getTimeStamp(), event.getPackageName(), event.getClassName());
        }
        ArrayList<Map.Entry<String, Long>> sorted = new ArrayList<>(usage.finish().entrySet());
        sorted.sort(Map.Entry.<String, Long>comparingByValue().reversed());
        PackageManager pm = getContext().getPackageManager();
        for (Map.Entry<String, Long> item : sorted) {
            String pkg = item.getKey(), label = pkg, icon = "";
            try {
                ApplicationInfo info = pm.getApplicationInfo(pkg, 0);
                label = info.loadLabel(pm).toString();
                if (icons && rows.length() < 10) icon = usageIcon(info.loadIcon(pm));
            } catch (PackageManager.NameNotFoundException | RuntimeException ignored) {
                // Uninstalled/hidden packages and invalid icons must not discard usage.
            }
            rows.put(new JSObject().put("label", label).put("pkg", pkg).put("ms", item.getValue()).put("icon", icon));
        }
        return rows;
    }

    private final ExecutorService usageWorker = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void usage(PluginCall call) {
        long start = call.getData().optLong("start", 0L);
        long end = call.getData().optLong("end", 0L);
        if (start <= 0 || end <= start || end - start > 26L * 3600000L) {
            call.reject("日期无效");
            return;
        }
        usageWorker.execute(() -> {
            try {
                boolean granted = canReadUsage();
                JSArray rows = granted ? usageRows(start, Math.min(end, System.currentTimeMillis()),
                        call.getBoolean("icons", true)) : new JSArray();
                call.resolve(new JSObject().put("granted", granted).put("rows", rows));
            } catch (RuntimeException e) {
                call.reject("无法读取使用时长", e);
            }
        });
    }

    @PluginMethod
    public void shareText(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_SEND).setType("text/plain")
                .putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
        getActivity().startActivity(Intent.createChooser(intent, "分享"));
        call.resolve();
    }

    @PluginMethod
    public void sharePoster(PluginCall call) {
        try {
            java.io.File dir = new java.io.File(getContext().getCacheDir(), "shared-cards");
            if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException();
            java.io.File[] old = dir.listFiles();
            if (old != null) for (java.io.File item : old) {
                if (item.lastModified() < System.currentTimeMillis() - 86400000L) item.delete();
            }
            java.io.File image = java.io.File.createTempFile("DayStudy-", ".png", dir);
            try (OutputStream out = new java.io.FileOutputStream(image)) {
                out.write(android.util.Base64.decode(call.getString("png", ""), android.util.Base64.DEFAULT));
            }
            Uri uri = androidx.core.content.FileProvider.getUriForFile(getContext(),
                    getContext().getPackageName() + ".fileprovider", image);
            Intent send = new Intent(Intent.ACTION_SEND).setType("image/png")
                    .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            send.setClipData(android.content.ClipData.newUri(getContext().getContentResolver(), "DayStudy", uri));
            getActivity().startActivity(Intent.createChooser(send, "分享打卡图片"));
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.reject("无法分享海报", e);
        }
    }

    @PluginMethod
    public void savePoster(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 29) {
            android.content.ContentResolver resolver = getContext().getContentResolver();
            android.content.ContentValues values = new android.content.ContentValues();
            values.put(android.provider.MediaStore.Images.Media.DISPLAY_NAME, "DayStudy-" + System.currentTimeMillis() + ".png");
            values.put(android.provider.MediaStore.Images.Media.MIME_TYPE, "image/png");
            values.put(android.provider.MediaStore.Images.Media.RELATIVE_PATH, "Pictures/DayStudy");
            values.put(android.provider.MediaStore.Images.Media.IS_PENDING, 1);
            Uri uri = null;
            try {
                uri = resolver.insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IOException();
                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) throw new IOException();
                    out.write(android.util.Base64.decode(call.getString("png", ""), android.util.Base64.DEFAULT));
                }
                values.clear();
                values.put(android.provider.MediaStore.Images.Media.IS_PENDING, 0);
                if (resolver.update(uri, values, null, null) < 1) throw new IOException();
                call.resolve(new JSObject().put("album", true));
                return;
            } catch (IOException | RuntimeException e) {
                if (uri != null) {
                    try { resolver.delete(uri, null, null); } catch (RuntimeException ignored) {}
                }
                // Some devices disable gallery access. Fall back to a user-selected file.
            }
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("image/png").putExtra(Intent.EXTRA_TITLE, "DayStudy.png");
        startActivityForResult(call, intent, "posterLocation");
    }

    @ActivityCallback
    private void posterLocation(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent intent = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || intent == null || intent.getData() == null) {
            call.resolve();
            return;
        }
        try (OutputStream stream = getContext().getContentResolver().openOutputStream(intent.getData(), "wt")) {
            if (stream == null) throw new IOException();
            stream.write(android.util.Base64.decode(call.getString("png", ""), android.util.Base64.DEFAULT));
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.reject("无法保存海报", e);
        }
    }

    @PluginMethod
    public void overlayAccess(PluginCall call) {
        call.resolve(new JSObject().put("granted", Settings.canDrawOverlays(getContext())));
    }

    @PluginMethod
    public void openOverlay(PluginCall call) {
        try {
            Intent settings = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + getContext().getPackageName()));
            getActivity().startActivity(settings);
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("无法打开悬浮窗设置", e);
        }
    }

    @PluginMethod
    public void rotate(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                getActivity().setRequestedOrientation(call.getBoolean("landscape", false)
                        ? android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                        : android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                call.resolve();
            } catch (RuntimeException e) {
                call.reject("无法旋转屏幕", e);
            }
        });
    }

    @PluginMethod
    public void keepAwake(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            int flag = android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
            if (call.getBoolean("enable", false)) getActivity().getWindow().addFlags(flag);
            else getActivity().getWindow().clearFlags(flag);
            call.resolve();
        });
    }

    private final StudyRoom room = new StudyRoom();

    @PluginMethod
    public void studyRoom(PluginCall call) {
        room.worker.execute(() -> {
            try {
                call.resolve(new JSObject(room.run(getContext(),call.getData()).toString()));
            } catch (Exception error) {
                call.reject(error.getMessage());
            }
        });
    }

    @Override protected void handleOnDestroy() {
        pinHandler.removeCallbacksAndMessages(null);
        usageWorker.shutdownNow();
        room.worker.execute(room::close);
        room.worker.shutdown();
        if (instance == this) instance = null;
        super.handleOnDestroy();
    }

    @PluginMethod
    public void quietAccess(PluginCall call){
        if(Build.VERSION.SDK_INT<29){call.reject("勿扰模式需要 Android 10 及以上");return;}
        boolean ok=getContext().getSystemService(android.app.NotificationManager.class).isNotificationPolicyAccessGranted();
        try{
            if(!ok&&call.getBoolean("open",false))
                getActivity().startActivity(new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS));
            call.resolve(new JSObject().put("granted",ok));
        }catch(RuntimeException e){call.reject("请在系统设置中打开勿扰权限");}
    }

    @PluginMethod
    public void guard(PluginCall call){
        long until=call.getData().optLong("until",0);
        getActivity().runOnUiThread(()->{
            if(Build.VERSION.SDK_INT>=27)getActivity().setShowWhenLocked(call.getBoolean("show",false));
            try{
                QuietSession.set(getContext(),until);
                call.resolve();
            }catch(RuntimeException e){call.reject("无法切换勿扰规则");}
        });
    }

    @PluginMethod
    public void leftApps(PluginCall call){
        long end=System.currentTimeMillis(),start=call.getData().optLong("start",end);
        com.getcapacitor.JSArray names=new com.getcapacitor.JSArray();
        android.app.usage.UsageStatsManager manager=getContext().getSystemService(android.app.usage.UsageStatsManager.class);
        try{
            android.app.usage.UsageEvents events=manager.queryEvents(Math.max(start-350,end-86400000L),end);
            android.app.usage.UsageEvents.Event event=new android.app.usage.UsageEvents.Event();
            java.util.Set<String> unique=new java.util.HashSet<>();
            while(events!=null&&events.hasNextEvent()){
                events.getNextEvent(event);
                String pkg=event.getPackageName();
                if(event.getEventType()==1&&pkg!=null&&!pkg.equals(getContext().getPackageName())&&unique.add(pkg))names.put(pkg);
            }
        }catch(RuntimeException ignored){}
        call.resolve(new JSObject().put("packages",names));
    }

    @PluginMethod
    public void remind(PluginCall call){
        try{
            android.app.NotificationManager nm=getContext().getSystemService(android.app.NotificationManager.class);
            if(Build.VERSION.SDK_INT>=26)nm.createNotificationChannel(new android.app.NotificationChannel("study_remind","待办提醒",android.app.NotificationManager.IMPORTANCE_DEFAULT));
            android.app.PendingIntent open=android.app.PendingIntent.getActivity(getContext(),9,new Intent(getContext(),MainActivity.class),android.app.PendingIntent.FLAG_IMMUTABLE);
            NotificationCompat.Builder reminder = StudyNotification.builder(getContext(), "study_remind")
                    .setContentTitle("待办提醒").setContentText(call.getString("text", ""))
                    .setContentIntent(open).setAutoCancel(true);
            nm.notify(404, reminder.build());
            call.resolve();
        }catch(RuntimeException e){call.reject("请开启通知权限");}
    }
}
