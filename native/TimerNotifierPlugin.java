package com.study.pomodoro;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * JS <-> 原生通知桥：网页里的计时逻辑通过这个插件控制前台服务和准点闹钟。
 */
@CapacitorPlugin(name = "TimerNotifier", permissions = {
        @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS})
})
public class TimerNotifierPlugin extends Plugin {

    private static TimerNotifierPlugin instance;

    public static void notifyTimerAction(String action, String sessionId, long revision) {
        try {
            TimerNotifierPlugin p = instance;
            if (p != null) {
                p.notifyListeners("timerAction", new JSObject().put("action", action).put("sessionId", sessionId).put("revision", revision));
            }
        } catch (Throwable t) {
            // 页面未就绪时忽略（如进程刚被拉起）
        }
    }

    @Override
    public void load() {
        super.load();
        instance = this;
        TimerForegroundService.ensureChannel(getContext());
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
        Double at = call.getDouble("at", 0.0);
        String phase = call.getString("phase");
        String soundMode = call.getString("soundMode");
        String lang = call.getString("lang");
        String title = call.getString("title");
        String body = call.getString("body");
        long remaining = Math.max(0L, at.longValue() - System.currentTimeMillis());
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
}
