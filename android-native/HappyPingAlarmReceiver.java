package com.daypulse.reminder;

import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import org.json.JSONObject;

import java.util.Calendar;

public class HappyPingAlarmReceiver extends BroadcastReceiver {
    private static final String TAG = "HappyPingAlarmReceiver";
    private static final String CHANNEL_ID = "happyping_wakeup_popup";

    @Override
    public void onReceive(Context context, Intent intent) {
        boolean isTest = intent != null && intent.getBooleanExtra("isTest", false);
        boolean isFuture = intent != null && intent.getBooleanExtra("isFuture", false);
        String futureId = intent != null ? intent.getStringExtra("futureId") : null;
        String overrideJson = intent != null ? intent.getStringExtra("overrideJson") : null;
        JSONObject cfg = HappyPingScheduler.getConfig(context);

        if (!isTest && !isFuture) {
            Calendar now = Calendar.getInstance();
            if (HappyPingScheduler.isBlockedNow(cfg, now)) {
                // Strictly respect DND / Quiet Days / Snooze / Focus Hold silently!
                HappyPingScheduler.scheduleNext(context);
                return;
            }
            HappyPingScheduler.scheduleNext(context);
        }

        if (isFuture && futureId != null && !futureId.isEmpty()) {
            HappyPingScheduler.appendPendingEvent(context, "future_sent", futureId, futureId);
        }

        JSONObject msg = null;
        if (overrideJson != null && !overrideJson.isEmpty()) {
            try { msg = new JSONObject(overrideJson); } catch (Exception ignored) {}
        }
        if (msg == null) {
            msg = HappyPingScheduler.pickNextMessage(context, cfg);
        }

        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        KeyguardManager km = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
        boolean screenInteractive = pm == null || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT_WATCH ? pm.isInteractive() : true);
        boolean deviceLocked = km != null && km.isKeyguardLocked();

        // Build Popup Activity Intent
        Intent popupIntent = new Intent(context, HappyPingPopupActivity.class);
        popupIntent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_CLEAR_TOP
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS
        );
        popupIntent.putExtra("msgJson", msg.toString());
        popupIntent.putExtra("cfgJson", cfg.toString());

        // Case A: Screen is ON and UNLOCKED — launch directly ONCE if overlay allowed (no double trigger!)
        boolean canOverlay = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context);
        if (screenInteractive && !deviceLocked && (canOverlay || Build.VERSION.SDK_INT < 29)) {
            try {
                context.startActivity(popupIntent);
                return;
            } catch (Exception e) {
                Log.w(TAG, "Direct startActivity failed, falling back to notification: " + e.getMessage());
            }
        }

        // Case B: Screen is OFF or LOCKED (or overlay not granted) — Wake screen + FullScreenIntent ONCE
        if (pm != null && (!screenInteractive || deviceLocked)) {
            try {
                @SuppressWarnings("deprecation")
                PowerManager.WakeLock wl = pm.newWakeLock(
                    PowerManager.SCREEN_BRIGHT_WAKE_LOCK
                        | PowerManager.ACQUIRE_CAUSES_WAKEUP
                        | PowerManager.ON_AFTER_RELEASE,
                    "DayPulse:HappyPingWake"
                );
                wl.acquire(10_000L);
            } catch (Exception e) {
                Log.w(TAG, "WakeLock skipped: " + e.getMessage());
            }
        }

        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent fullScreenPi = PendingIntent.getActivity(context, HappyPingScheduler.NOTIF_POPUP_ID, popupIntent, piFlags);

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "Happy Ping Screen-Wakeup Popups",
                    NotificationManager.IMPORTANCE_HIGH
                );
                ch.setDescription("Wakes your screen to display your styled Happy Ping card");
                ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                ch.setSound(null, null);
                ch.enableVibration(false);
                nm.createNotificationChannel(ch);
            }

            String emoji = msg.optString("emoji", "💗");
            String catLabel = msg.optString("categoryLabel", "Happy Ping");
            String text = msg.optString("text", "Take a calm breath.");

            int smallIconId = context.getResources().getIdentifier("ic_stat_daypulse", "drawable", context.getPackageName());
            if (smallIconId == 0) smallIconId = android.R.drawable.ic_popup_reminder;

            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(smallIconId)
                .setContentTitle(emoji + " " + catLabel + " · Happy Ping")
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setContentIntent(fullScreenPi)
                .setFullScreenIntent(fullScreenPi, true);

            try {
                nm.notify(HappyPingScheduler.NOTIF_POPUP_ID, builder.build());
            } catch (Exception e) {
                Log.e(TAG, "Notification notify failed: " + e.getMessage());
            }
        }
    }
}
