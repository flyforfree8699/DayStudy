package com.study.pomodoro;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONObject;

import java.util.Locale;

/**
 * 前台服务：常驻通知 + 系统 Chronometer 每秒自动走字 + 准点完成闹钟。
 * 结构与 Timety 的 FocusTimerService 一致：setOngoing + Chronometer + setExactAndAllowWhileIdle。
 */
public class TimerForegroundService extends Service {

    private static final String CHANNEL_ID = "study_timer";
    private static final String STATUS_CHANNEL_ID = "study_timer_status";
    public static final int NOTIFICATION_ID = 1001;

    private static final String ACTION_START = "com.study.pomodoro.START";
    private static final String ACTION_STOP_BTN = "com.study.pomodoro.STOP_BTN";
    private static final String ACTION_PAUSE_BTN = "com.study.pomodoro.PAUSE_BTN";
    private static final String ACTION_RESUME_BTN = "com.study.pomodoro.RESUME_BTN";
    private static final String EXTRA_CONFIG = "config";

    private static final int ALARM_FOCUS = 9001;
    private static final int ALARM_BREAK = 9002;
    private static final int ALARM_COUNTDOWN = 9003;

    private String timerChannel;
    private FocusOverlay overlay;
    private final Handler pauseHandler = new Handler(Looper.getMainLooper());
    private AlarmManager.OnAlarmListener resumeAlarm;
    private Handler tickHandler;
    private Runnable tickRunnable;
    private Config lastCfg;
    private long cfgStartElapsed;
    private long cfgTotalMs;
    private long cfgElapsedMs;

    public static String ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return CHANNEL_ID;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        // Preserve the channel if the user already adjusted its importance or disabled it.
        NotificationChannel current = nm.getNotificationChannel(STATUS_CHANNEL_ID);
        if (current != null) return STATUS_CHANNEL_ID;
        NotificationChannel old = nm.getNotificationChannel(CHANNEL_ID);
        if (old != null && (old.getImportance() != NotificationManager.IMPORTANCE_LOW
                || Build.VERSION.SDK_INT < 29 || old.hasUserSetImportance())) return CHANNEL_ID;
        NotificationChannel ch = new NotificationChannel(STATUS_CHANNEL_ID, "专注计时状态", NotificationManager.IMPORTANCE_DEFAULT);
        ch.setSound(null, null);
        ch.enableVibration(false);
        ch.setDescription("在状态栏显示计时，保持静音");
        nm.createNotificationChannel(ch);
        return STATUS_CHANNEL_ID;
    }

    public static void start(Context context, JSONObject config) {
        Intent intent = new Intent(context, TimerForegroundService.class);
        intent.setAction(ACTION_START);
        intent.putExtra(EXTRA_CONFIG, config == null ? "{}" : config.toString());
        ContextCompat.startForegroundService(context, intent);
    }

    public static void stop(Context context) {
        TimerNotifierPlugin.timerPrefs(context).edit().remove("session").remove("revision").apply();
        context.stopService(new Intent(context, TimerForegroundService.class));
    }

    private void rememberControls(Config cfg) {
        TimerNotifierPlugin.timerPrefs(this).edit().putString("session", cfg.sessionId)
                .putLong("revision", cfg.revision).apply();
    }

    public static void scheduleDone(Context context, long at, String phase, String soundMode, String lang, String title, String body) {
        scheduleDoneElapsed(context, Math.max(0L, at - System.currentTimeMillis()), phase, soundMode, lang, title, body);
    }

    /**
     * 用系统运行时长（elapsedRealtime）挂准点闹钟：不受用户改时间/时区/NTP 校正影响，
     * 并把目标时刻写进 extras，接收器可据此丢弃提前触发的陈旧闹钟。
     */
    public static void scheduleDoneElapsed(Context context, long remainingMs, String phase, String soundMode, String lang, String title, String body) {
        scheduleDoneAlarm(context, SystemClock.elapsedRealtime() + Math.max(1000L, remainingMs), false,
                phase, soundMode, lang, title, body);
    }

    private static void scheduleDoneAlarm(Context context, long at, boolean wallClock,
            String phase, String soundMode, String lang, String title, String body) {
        try {
            int code = ALARM_FOCUS;
            if ("shortBreak".equals(phase) || "longBreak".equals(phase)) code = ALARM_BREAK;
            else if ("countdown".equals(phase)) code = ALARM_COUNTDOWN;

            Intent intent = new Intent(context, TimerSoundReceiver.class);
            intent.setAction(TimerSoundReceiver.ACTION_DONE);
            intent.putExtra(TimerSoundReceiver.EXTRA_PHASE, phase);
            intent.putExtra(TimerSoundReceiver.EXTRA_SOUND_MODE, soundMode);
            intent.putExtra(TimerSoundReceiver.EXTRA_LANG, lang);
            intent.putExtra(TimerSoundReceiver.EXTRA_TITLE, title);
            intent.putExtra(TimerSoundReceiver.EXTRA_BODY, body);
            int alarmType = wallClock ? AlarmManager.RTC_WAKEUP : AlarmManager.ELAPSED_REALTIME_WAKEUP;
            intent.putExtra(TimerSoundReceiver.EXTRA_AT_ELAPSED, wallClock ? 0L : at);
            PendingIntent pi = PendingIntent.getBroadcast(context, code, intent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            // 与 Timety 相同的守卫：Android 12+ 精确闹钟权限可能被收回
            boolean canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms();
            if (!canExact && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                try {
                    canExact = context.checkSelfPermission(android.Manifest.permission.USE_EXACT_ALARM)
                            == PackageManager.PERMISSION_GRANTED;
                } catch (Throwable ignore) {
                    canExact = false;
                }
            }
            if (canExact) {
                am.setExactAndAllowWhileIdle(alarmType, at, pi);
            } else {
                am.setAndAllowWhileIdle(alarmType, at, pi);
            }
        } catch (Throwable t) {
            // 闹钟权限异常：忽略，前台服务通知仍会刷新
        }
    }

    public static void cancelDone(Context context) {
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            for (int code : new int[]{ALARM_FOCUS, ALARM_BREAK, ALARM_COUNTDOWN}) {
                Intent intent = new Intent(context, TimerSoundReceiver.class);
                intent.setAction(TimerSoundReceiver.ACTION_DONE);
                PendingIntent pi = PendingIntent.getBroadcast(context, code, intent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                am.cancel(pi);
            }
        } catch (Throwable t) {
            // 忽略
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            if (intent == null) {
                // 没有计时配置时退出，保留已经预约的完成提醒。
                stopTicker();
                stopForeground(STOP_FOREGROUND_REMOVE);
                stopSelf();
                return START_NOT_STICKY;
            }
            String action = intent.getAction();
            if (ACTION_START.equals(action)) {
                timerChannel = ensureChannel(this);
                Config cfg = parse(intent.getStringExtra(EXTRA_CONFIG));
                lastCfg = cfg;
                rememberControls(cfg);
                cancelResume();
                if (overlay == null) overlay = new FocusOverlay(this);
                if (!cfg.overlay) overlay.hide();
                if (cfg.isPaused && cfg.overlay) overlay.show(cfg.pausedText);
                if (cfg.isRunning && !cfg.isPaused) {
                    cfgStartElapsed = SystemClock.elapsedRealtime();
                    cfgTotalMs = cfg.remainingMs;
                    cfgElapsedMs = cfg.elapsedMs;
                    startTicker();
                } else {
                    stopTicker();
                }
                if (Build.VERSION.SDK_INT >= 34) {
                    startForeground(NOTIFICATION_ID, buildNotification(cfg), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
                } else {
                    startForeground(NOTIFICATION_ID, buildNotification(cfg));
                }
                if (cfg.isPaused) {
                    cancelDone(this);
                    if (cfg.pauseDeadline > 0) {
                        // Resume and its reserved completion must follow the same clock while paused.
                        long doneAt = cfg.pauseDeadline + cfg.remainingMs;
                        if (!"countup".equals(cfg.mode) && doneAt > System.currentTimeMillis()) {
                            scheduleDoneAlarm(this, doneAt, true, cfg.phase, cfg.soundMode, cfg.lang, null, null);
                        }
                        scheduleResume(cfg);
                    }
                } else if (cfg.isRunning && cfg.remainingMs > 0 && !"countup".equals(cfg.mode)) {
                    // 先取消旧的再挂新的，避免任何残留/陈旧的完成闹钟
                    cancelDone(this);
                    scheduleDoneElapsed(this, cfg.remainingMs,
                            cfg.phase, cfg.soundMode, cfg.lang, null, null);
                }
            } else {
                android.content.SharedPreferences prefs = TimerNotifierPlugin.timerPrefs(this);
                String session = intent.getStringExtra("sessionId");
                long revision = intent.getLongExtra("revision", -1L);
                String button = ACTION_STOP_BTN.equals(action) ? "stop" : ACTION_PAUSE_BTN.equals(action)
                        ? "pause" : ACTION_RESUME_BTN.equals(action) ? "resume" : null;
                if (button != null && session != null && session.equals(prefs.getString("session", null))
                        && revision == prefs.getLong("revision", -2L)) {
                    if (!"resume".equals(button)) {
                        cancelResume();
                        cancelDone(this);
                        stopTicker();
                    }
                    if ("stop".equals(button)) {
                        stopForeground(STOP_FOREGROUND_REMOVE);
                        stopSelf(startId);
                    }
                    TimerNotifierPlugin.notifyTimerAction(this, button, session, revision);
                }
                if (lastCfg == null) stopSelf(startId);
            }
        } catch (Throwable t) {
            // 任何异常都不允许拖垮进程
        }
        return START_NOT_STICKY;
    }

    private void cancelResume() {
        pauseHandler.removeCallbacksAndMessages(null);
        if (resumeAlarm != null) {
            getSystemService(AlarmManager.class).cancel(resumeAlarm);
            resumeAlarm = null;
        }
    }

    private void scheduleResume(Config cfg) {
        // Handler uses uptime (stops during deep sleep); also request a wall-clock wakeup.
        Runnable resume = () -> {
            if (lastCfg != cfg || !cfg.isPaused) return;
            cancelResume();
            long late = System.currentTimeMillis() - cfg.pauseDeadline;
            if (late < 0) {
                scheduleResume(cfg);
                return;
            }
            long pausedRevision = cfg.revision;
            cfg.revision = cfg.pauseDeadline;
            cfg.pauseDeadline = 0;
            cfg.isPaused = false;
            cfg.isRunning = true;
            cfgStartElapsed = SystemClock.elapsedRealtime() - late;
            cfgTotalMs = cfg.remainingMs;
            cfgElapsedMs = cfg.elapsedMs;
            if (!"countup".equals(cfg.mode) && cfg.remainingMs > late) {
                cancelDone(this);
                scheduleDoneElapsed(this, cfg.remainingMs - late, cfg.phase, cfg.soundMode, cfg.lang, null, null);
            }
            startTicker();
            rememberControls(cfg);
            TimerNotifierPlugin.notifyTimerAction(this, "timeout", cfg.sessionId, pausedRevision);
        };
        pauseHandler.postDelayed(resume, Math.max(0L, cfg.pauseDeadline - System.currentTimeMillis()));
        resumeAlarm = resume::run;
        try {
            getSystemService(AlarmManager.class).setExact(AlarmManager.RTC_WAKEUP,
                    cfg.pauseDeadline, "DayStudy:resume", resumeAlarm, pauseHandler);
        } catch (SecurityException unavailable) {
            resumeAlarm = null; // Handler and WebView still reconcile against the same deadline.
        }
    }

    private void startTicker() {
        if (tickHandler == null) tickHandler = new Handler(Looper.getMainLooper());
        if (tickRunnable != null) tickHandler.removeCallbacks(tickRunnable);
        tickRunnable = new Runnable() {
            @Override
            public void run() {
                try {
                    Config c = lastCfg;
                    if (c == null || !c.isRunning || c.isPaused) return;
                    long elapsed = SystemClock.elapsedRealtime() - cfgStartElapsed;
                    if ("countup".equals(c.mode)) {
                        c.elapsedMs = cfgElapsedMs + elapsed;
                        c.contentText = c.stateLabel + " · "
                                + ("en".equals(c.lang) ? "Elapsed " : "已计时 ") + fmtClock(c.elapsedMs);
                    } else {
                        long remaining = Math.max(0, cfgTotalMs - elapsed);
                        if (remaining == 0L) {
                            stopForeground(STOP_FOREGROUND_REMOVE);
                            stopSelf();
                            return;
                        }
                        c.remainingMs = remaining;
                        c.contentText = c.stateLabel + " · "
                                + ("en".equals(c.lang) ? "Remaining " : "剩余 ") + fmtClock(remaining);
                    }
                    if (c.overlay && overlay != null) overlay.show(fmtClock(
                            "countup".equals(c.mode) ? c.elapsedMs : c.remainingMs));
                    NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                    nm.notify(NOTIFICATION_ID, buildNotification(c));
                } catch (Throwable t) {
                    // 单次刷新失败忽略
                }
                if (tickHandler != null && tickRunnable != null) {
                    tickHandler.postDelayed(tickRunnable, 1000L);
                }
            }
        };
        tickHandler.postDelayed(tickRunnable, 0L);
    }

    @Override
    public void onDestroy() {
        stopTicker();
        lastCfg = null;
        cancelResume();
        if (overlay != null) overlay.hide();
        super.onDestroy();
    }

    private void stopTicker() {
        if (tickHandler != null && tickRunnable != null) {
            tickHandler.removeCallbacks(tickRunnable);
        }
        tickRunnable = null;
    }

    private static String fmtClock(long ms) {
        long totalSec = ms / 1000;
        long h = totalSec / 3600, m = (totalSec % 3600) / 60, s = totalSec % 60;
        return h > 0
                ? String.format(Locale.US, "%d:%02d:%02d", h, m, s)
                : String.format(Locale.US, "%02d:%02d", m, s);
    }

    private Notification buildNotification(Config cfg) {
        PendingIntent contentIntent = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class)
                        .setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP),
                PendingIntent.FLAG_IMMUTABLE);

        NotificationCompat.Builder b = StudyNotification.builder(this, timerChannel)
                .setContentTitle(cfg.title)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(contentIntent)
                .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .setPriority(NotificationCompat.PRIORITY_MAX);

        if (cfg.isRunning && !cfg.isPaused) {
            String bodyText = (cfg.contentText != null && cfg.contentText.length() > 0)
                    ? cfg.contentText : cfg.stateLabel;
            b.setContentText(bodyText);
        } else {
            b.setContentText(cfg.pausedText);
        }

        if (cfg.isRunning && !cfg.isPaused) {
            PendingIntent pausePi = PendingIntent.getService(this, 1,
                    actionIntent(ACTION_PAUSE_BTN, cfg),
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            if (!cfg.strict) b.addAction(0, cfg.pauseLabel, pausePi);
        } else if (cfg.isPaused) {
            PendingIntent resumePi = PendingIntent.getService(this, 2,
                    actionIntent(ACTION_RESUME_BTN, cfg),
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            b.addAction(0, cfg.resumeLabel, resumePi);
        }
        PendingIntent stopPi = PendingIntent.getService(this, 3,
                actionIntent(ACTION_STOP_BTN, cfg),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (!cfg.strict) b.addAction(0, cfg.stopLabel, stopPi);

        return b.build();
    }

    private Intent actionIntent(String action, Config config) {
        return new Intent(this, TimerForegroundService.class).setAction(action)
                .putExtra("sessionId", config.sessionId).putExtra("revision", config.revision);
    }

    private static class Config {
        String sessionId = "";
        long revision = 0L;
        String title = "学习打卡";
        String mode = "pomodoro";
        String phase = "focus";
        String lang = "zh";
        String soundMode = "silent";
        String stateLabel = "专注中";
        String pauseLabel = "暂停";
        String resumeLabel = "继续";
        String stopLabel = "停止";
        boolean overlay;
        long pauseDeadline;
        boolean strict;
        boolean isRunning = true;
        boolean isPaused = false;
        long remainingMs = 0L;
        long elapsedMs = 0L;
        String pausedText = "已暂停";
        String contentText = null;
    }

    private Config parse(String raw) {
        JSONObject o;
        try {
            o = new JSONObject(raw == null ? "{}" : raw);
        } catch (Exception e) {
            o = new JSONObject();
        }
        Config c = new Config();
        c.sessionId = o.optString("sessionId", "");
        c.revision = o.optLong("revision", 0L);
        c.title = o.optString("title", "学习打卡");
        c.mode = o.optString("mode", "pomodoro");
        c.phase = o.optString("phase", "focus");
        c.lang = o.optString("lang", "zh");
        c.soundMode = o.optString("soundMode", "silent");
        c.stateLabel = o.optString("stateLabel", "专注中");
        c.pauseLabel = o.optString("pauseLabel", "暂停");
        c.resumeLabel = o.optString("resumeLabel", "继续");
        c.stopLabel = o.optString("stopLabel", "停止");
        c.overlay = o.optBoolean("overlay", false);
        c.pauseDeadline = o.optLong("pauseDeadline", 0L);
        c.strict = o.optBoolean("strict",false);
        c.isRunning = o.optBoolean("running", true);
        c.isPaused = o.optBoolean("paused", false);
        c.remainingMs = o.optLong("remainingMs", 0L);
        c.elapsedMs = o.optLong("elapsedMs", 0L);
        c.pausedText = o.optString("pausedText", "已暂停");
        return c;
    }

}
