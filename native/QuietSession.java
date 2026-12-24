package com.study.pomodoro;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import android.service.notification.Condition;

/** Changes only DayStudy's own rule. The system can always override it. */
public final class QuietSession extends BroadcastReceiver {
    static void set(Context c, long until) {
        if (Build.VERSION.SDK_INT < 29) return;
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        if(!nm.isNotificationPolicyAccessGranted()) return;
        SharedPreferences pref=c.getSharedPreferences("focus_rule",Context.MODE_PRIVATE);
        String id=pref.getString("rule",null);
        boolean active=until>System.currentTimeMillis();
        Uri uri=new Uri.Builder().scheme("condition").authority(c.getPackageName()).appendPath("focus").build();
        if(id==null || nm.getAutomaticZenRule(id)==null){
            if(!active)return;
            AutomaticZenRule rule=new AutomaticZenRule("DayStudy 专注",null,new ComponentName(c,MainActivity.class),
                    uri,null,NotificationManager.INTERRUPTION_FILTER_ALARMS,true);
            id=nm.addAutomaticZenRule(rule);
            if(id==null)throw new IllegalStateException("系统拒绝了勿扰规则");
            pref.edit().putString("rule",id).apply();
        }
        AlarmManager alarms=c.getSystemService(AlarmManager.class);
        PendingIntent end=PendingIntent.getBroadcast(c,407,new Intent(c,QuietSession.class),
                PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        if(active){
            if(Build.VERSION.SDK_INT<31 || alarms.canScheduleExactAlarms())
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,until,end);
            else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,until,end);
        }
        nm.setAutomaticZenRuleState(id,new Condition(uri,"DayStudy 专注",active?Condition.STATE_TRUE:Condition.STATE_FALSE));
        if(!active)alarms.cancel(end);
    }
    @Override public void onReceive(Context c,Intent intent){
        try{set(c,0);}catch(RuntimeException ignored){}
    }
}
