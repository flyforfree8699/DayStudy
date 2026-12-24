package com.study.pomodoro;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class StudyWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        SharedPreferences prefs = context.getSharedPreferences("widget", Context.MODE_PRIVATE);
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        String summary = today.equals(prefs.getString("day", "")) ?
                prefs.getString("summary", "") : "0 分钟 · 0 次";
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.study_widget);
        view.setTextViewText(R.id.summary, "今日专注\n" + summary);
        view.setOnClickPendingIntent(R.id.summary, PendingIntent.getActivity(context, 0,
                new Intent(context, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
        manager.updateAppWidget(ids, view);
    }

    static boolean update(Context context, String day, int seconds, int count, boolean pin) {
        context.getSharedPreferences("widget", Context.MODE_PRIVATE).edit()
                .putString("day", day).putString("summary", seconds / 60 + " 分钟 · " + count + " 次").apply();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName name = new ComponentName(context, StudyWidget.class);
        new StudyWidget().onUpdate(context, manager, manager.getAppWidgetIds(name));
        return pin && Build.VERSION.SDK_INT >= 26 && manager.isRequestPinAppWidgetSupported()
                && manager.requestPinAppWidget(name, null, null);
    }
}
