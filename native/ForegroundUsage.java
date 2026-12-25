package com.study.pomodoro;

import android.app.usage.UsageEvents.Event;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** Fold chronological UsageEvents into per-package foreground time in [start, end). */
final class ForegroundUsage {
    private static final class Session {
        final Set<String> activities = new HashSet<>();
        long since;
    }

    private final long start;
    private final long end;
    private final Map<String, Session> active = new HashMap<>();
    private final Map<String, Long> totals = new HashMap<>();

    ForegroundUsage(long start, long end) {
        this.start = start;
        this.end = end;
    }

    void accept(int type, long time, String pkg, String activity) {
        if (time >= end) return;
        switch (type) {
            case Event.SCREEN_NON_INTERACTIVE:
            case Event.KEYGUARD_SHOWN:
            case Event.DEVICE_SHUTDOWN:
            case Event.DEVICE_STARTUP:
                closeAll(time);
                return;
            case Event.ACTIVITY_RESUMED: // Same event ID as MOVE_TO_FOREGROUND before API 29.
                if (pkg == null) return;
                Session session = active.computeIfAbsent(pkg, ignored -> new Session());
                if (session.activities.isEmpty()) session.since = Math.max(start, time);
                session.activities.add(activity);
                return;
            case Event.ACTIVITY_PAUSED:
            case Event.ACTIVITY_STOPPED:
                Session current = active.get(pkg);
                if (current == null) return;
                if (activity == null) current.activities.clear();
                else current.activities.remove(activity);
                if (current.activities.isEmpty()) {
                    close(pkg, current, time);
                    active.remove(pkg);
                }
        }
    }

    private void close(String pkg, Session session, long time) {
        if (time > session.since) totals.merge(pkg, time - session.since, Long::sum);
    }

    private void closeAll(long time) {
        active.forEach((pkg, session) -> close(pkg, session, time));
        active.clear();
    }

    Map<String, Long> finish() {
        closeAll(end);
        return totals;
    }
}
