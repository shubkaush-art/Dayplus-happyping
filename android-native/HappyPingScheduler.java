package com.daypulse.reminder;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;

public class HappyPingScheduler {
    private static final String TAG = "HappyPingScheduler";
    public static final String PREFS_NAME = "HappyPingNativePrefs";
    private static final String KEY_CONFIG = "configJson";
    private static final String KEY_QUEUE_IDX = "queueIndex";
    private static final String KEY_PENDING_EVENTS = "pendingEvents";
    private static final String KEY_NEXT_FIRE = "nextFireAt";

    public static final int REQ_PERIODIC = 9051;
    public static final int REQ_TEST = 9052;
    public static final int REQ_FUTURE_BASE = 9100;
    public static final int MAX_FUTURE_SLOTS = 20;
    public static final int NOTIF_POPUP_ID = 9055;

    public static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void saveConfig(Context ctx, String configJson) {
        prefs(ctx).edit().putString(KEY_CONFIG, configJson).apply();
    }

    public static JSONObject getConfig(Context ctx) {
        String raw = prefs(ctx).getString(KEY_CONFIG, "{}");
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    public static long getNextFireAt(Context ctx) {
        return prefs(ctx).getLong(KEY_NEXT_FIRE, 0L);
    }

    public static int parseTimeMinutes(String hhmm, int fallbackMinutes) {
        if (hhmm == null || !hhmm.contains(":")) return fallbackMinutes;
        try {
            String[] parts = hhmm.trim().split(":");
            int h = Integer.parseInt(parts[0]);
            int m = Integer.parseInt(parts[1]);
            return h * 60 + m;
        } catch (Exception e) {
            return fallbackMinutes;
        }
    }

    /** Supports both daytime windows (14:00-16:00) and overnight windows (23:00-07:00). */
    public static boolean isInTimeWindow(String startStr, String endStr, Calendar cal) {
        int start = parseTimeMinutes(startStr, 23 * 60);
        int end = parseTimeMinutes(endStr, 7 * 60);
        int cur = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);
        if (start == end) return false;
        if (start < end) {
            return cur >= start && cur < end;
        }
        return cur >= start || cur < end;
    }

    /** Returns the next timestamp when a specific HH:MM occurs strictly after `from`. */
    public static long nextOccurrenceOfTime(String hhmm, Calendar from) {
        int targetMin = parseTimeMinutes(hhmm, 7 * 60);
        Calendar next = (Calendar) from.clone();
        next.set(Calendar.HOUR_OF_DAY, targetMin / 60);
        next.set(Calendar.MINUTE, targetMin % 60);
        next.set(Calendar.SECOND, 5);
        next.set(Calendar.MILLISECOND, 0);
        if (next.getTimeInMillis() <= from.getTimeInMillis()) {
            next.add(Calendar.DAY_OF_YEAR, 1);
        }
        return next.getTimeInMillis();
    }

    public static boolean isQuietDay(JSONObject cfg, Calendar cal) {
        JSONArray arr = cfg.optJSONArray("quietDays");
        if (arr == null || arr.length() == 0) return false;
        int jsDay = cal.get(Calendar.DAY_OF_WEEK) - 1; // 0=Sun .. 6=Sat
        for (int i = 0; i < arr.length(); i++) {
            if (arr.optInt(i, -1) == jsDay) return true;
        }
        return false;
    }

    public static boolean isBlockedNow(JSONObject cfg, Calendar now) {
        if (!cfg.optBoolean("enabled", true)) return true;
        long nowMs = now.getTimeInMillis();
        long pausedUntil = cfg.optLong("pausedUntil", 0L);
        if (pausedUntil > nowMs) return true;
        long focusHoldUntil = cfg.optLong("focusHoldUntil", 0L);
        if (focusHoldUntil > nowMs) return true;
        if (isQuietDay(cfg, now)) return true;
        if (cfg.optBoolean("dndEnabled", false)) {
            String dStart = cfg.optString("dndStart", "23:00");
            String dEnd = cfg.optString("dndEnd", "07:00");
            if (isInTimeWindow(dStart, dEnd, now)) return true;
        }
        if (cfg.optBoolean("activeHoursEnabled", false)) {
            String aStart = cfg.optString("activeStart", "09:00");
            String aEnd = cfg.optString("activeEnd", "22:00");
            if (!isInTimeWindow(aStart, aEnd, now)) return true;
        }
        return false;
    }

    public static long computeNextValidFireMs(JSONObject cfg) {
        long nowMs = System.currentTimeMillis();
        int intervalMin = Math.max(1, cfg.optInt("intervalMinutes", 60));
        long candidate = nowMs + intervalMin * 60_000L;

        long pausedUntil = cfg.optLong("pausedUntil", 0L);
        if (pausedUntil > candidate) candidate = pausedUntil + 2000L;

        long focusHoldUntil = cfg.optLong("focusHoldUntil", 0L);
        if (focusHoldUntil > candidate) candidate = focusHoldUntil + 2000L;

        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(candidate);

        for (int guard = 0; guard < 10; guard++) {
            boolean shifted = false;

            if (isQuietDay(cfg, cal)) {
                cal.add(Calendar.DAY_OF_YEAR, 1);
                cal.set(Calendar.HOUR_OF_DAY, 8);
                cal.set(Calendar.MINUTE, 0);
                cal.set(Calendar.SECOND, 5);
                cal.set(Calendar.MILLISECOND, 0);
                shifted = true;
            }

            if (cfg.optBoolean("dndEnabled", false)) {
                String dStart = cfg.optString("dndStart", "23:00");
                String dEnd = cfg.optString("dndEnd", "07:00");
                if (isInTimeWindow(dStart, dEnd, cal)) {
                    cal.setTimeInMillis(nextOccurrenceOfTime(dEnd, cal));
                    shifted = true;
                }
            }

            if (cfg.optBoolean("activeHoursEnabled", false)) {
                String aStart = cfg.optString("activeStart", "09:00");
                String aEnd = cfg.optString("activeEnd", "22:00");
                if (!isInTimeWindow(aStart, aEnd, cal)) {
                    cal.setTimeInMillis(nextOccurrenceOfTime(aStart, cal));
                    shifted = true;
                }
            }

            if (!shifted) break;
        }
        return cal.getTimeInMillis();
    }

    public static long scheduleNext(Context ctx) {
        JSONObject cfg = getConfig(ctx);
        syncFutureScheduledPings(ctx, cfg);

        if (!cfg.optBoolean("enabled", false)) {
            cancelAlarm(ctx, REQ_PERIODIC);
            prefs(ctx).edit().putLong(KEY_NEXT_FIRE, 0L).apply();
            return 0L;
        }
        long triggerAt = computeNextValidFireMs(cfg);
        armExactAlarm(ctx, REQ_PERIODIC, triggerAt, false, false, null, null);
        prefs(ctx).edit().putLong(KEY_NEXT_FIRE, triggerAt).apply();
        return triggerAt;
    }

    /** Schedules Future-Self Pings natively so they wake the locked screen with full glass card! */
    public static void syncFutureScheduledPings(Context ctx, JSONObject cfg) {
        for (int i = 0; i < MAX_FUTURE_SLOTS; i++) {
            cancelAlarm(ctx, REQ_FUTURE_BASE + i);
        }
        JSONArray list = cfg.optJSONArray("scheduledPings");
        if (list == null || list.length() == 0) return;

        long now = System.currentTimeMillis();
        int slot = 0;
        for (int i = 0; i < list.length() && slot < MAX_FUTURE_SLOTS; i++) {
            JSONObject item = list.optJSONObject(i);
            if (item == null) continue;
            long atMs = item.optLong("atMs", 0L);
            if (item.optBoolean("sent", false) || atMs <= now) continue;

            JSONObject msg = new JSONObject();
            try {
                msg.put("id", item.optString("id", "future_" + i));
                msg.put("text", item.optString("text", "A note from your past self."));
                msg.put("categoryLabel", "Future-Self Ping");
                msg.put("emoji", "⏳");
                msg.put("color", "#8B5CF6");
                msg.put("subtag", "Scheduled");
            } catch (Exception ignored) {}

            armExactAlarm(ctx, REQ_FUTURE_BASE + slot, atMs, false, true, item.optString("id", ""), msg.toString());
            slot++;
        }
    }

    public static void scheduleTestInSeconds(Context ctx, int delaySec, String overrideJson) {
        long triggerAt = System.currentTimeMillis() + Math.max(1, delaySec) * 1000L;
        armExactAlarm(ctx, REQ_TEST, triggerAt, true, false, null, overrideJson);
    }

    private static void armExactAlarm(Context ctx, int reqCode, long triggerAtMs, boolean isTest, boolean isFuture, String futureId, String overrideJson) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        Intent intent = new Intent(ctx, HappyPingAlarmReceiver.class);
        intent.putExtra("isTest", isTest);
        intent.putExtra("isFuture", isFuture);
        if (futureId != null) intent.putExtra("futureId", futureId);
        if (overrideJson != null) intent.putExtra("overrideJson", overrideJson);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, reqCode, intent, flags);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (am.canScheduleExactAlarms()) {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                } else {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
            }
        } catch (SecurityException se) {
            Log.w(TAG, "Exact alarm fallback used: " + se.getMessage());
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
            }
        }
    }

    private static void cancelAlarm(Context ctx, int reqCode) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(ctx, HappyPingAlarmReceiver.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, reqCode, intent, flags);
        am.cancel(pi);
    }

    public static JSONObject pickNextMessage(Context ctx, JSONObject cfg) {
        JSONArray queue = cfg.optJSONArray("messagesQueue");
        if (queue != null && queue.length() > 0) {
            int idx = prefs(ctx).getInt(KEY_QUEUE_IDX, 0);
            if (idx < 0 || idx >= queue.length()) idx = 0;
            JSONObject item = queue.optJSONObject(idx);
            prefs(ctx).edit().putInt(KEY_QUEUE_IDX, (idx + 1) % queue.length()).apply();
            if (item != null) return item;
        }
        JSONObject fallback = new JSONObject();
        try {
            fallback.put("id", "fallback::0");
            fallback.put("text", "Take one slow breath, drop your shoulders, and give yourself a gentle smile.");
            fallback.put("categoryLabel", "Calm Mind");
            fallback.put("emoji", "💗");
            fallback.put("color", "#EC4899");
        } catch (Exception ignored) {}
        return fallback;
    }

    public static void appendPendingEvent(Context ctx, String type, String value, String msgId) {
        try {
            String raw = prefs(ctx).getString(KEY_PENDING_EVENTS, "[]");
            JSONArray arr = new JSONArray(raw);
            JSONObject ev = new JSONObject();
            ev.put("type", type);
            ev.put("value", value != null ? value : "");
            ev.put("msgId", msgId != null ? msgId : "");
            ev.put("at", System.currentTimeMillis());
            arr.put(ev);
            prefs(ctx).edit().putString(KEY_PENDING_EVENTS, arr.toString()).apply();

            if ("snooze".equals(type)) {
                int mins = 15;
                try { mins = Integer.parseInt(value); } catch (Exception ignored) {}
                JSONObject cfg = getConfig(ctx);
                cfg.put("pausedUntil", System.currentTimeMillis() + mins * 60_000L);
                saveConfig(ctx, cfg.toString());
                scheduleNext(ctx);
            }
        } catch (Exception e) {
            Log.e(TAG, "appendPendingEvent error", e);
        }
    }

    public static String drainPendingEvents(Context ctx) {
        String raw = prefs(ctx).getString(KEY_PENDING_EVENTS, "[]");
        prefs(ctx).edit().putString(KEY_PENDING_EVENTS, "[]").apply();
        return raw;
    }
}
