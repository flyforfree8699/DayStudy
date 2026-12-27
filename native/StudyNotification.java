package com.study.pomodoro;

import android.content.Context;

import androidx.core.app.NotificationCompat;

/** Resolve the same icon as the installed application, including its adaptive layers. */
final class StudyNotification {
    private StudyNotification() {}

    static NotificationCompat.Builder builder(Context context, String channel) {
        return new NotificationCompat.Builder(context, channel)
                .setSmallIcon(context.getApplicationInfo().icon);
    }
}
