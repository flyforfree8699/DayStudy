package com.study.pomodoro;

import android.content.Context;

import androidx.core.app.NotificationCompat;

/** Use the launcher's full-color PNG as the small icon in Android's notification template. */
final class StudyNotification {
    private StudyNotification() {}

    static NotificationCompat.Builder builder(Context context, String channel) {
        return new NotificationCompat.Builder(context, channel)
                .setSmallIcon(R.drawable.ic_daystudy_notification);
    }
}
