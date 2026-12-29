package com.daypulse.reminder;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

@CapacitorPlugin(name = "HappyPingNative")
public class HappyPingNativePlugin extends Plugin {

    @PluginMethod
    public void syncConfig(PluginCall call) {
        String configJson = call.getString("configJson", "{}");
        Context ctx = getContext();
        HappyPingScheduler.saveConfig(ctx, configJson);
        long nextAt = HappyPingScheduler.scheduleNext(ctx);
        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("nextFireAt", nextAt);
        call.resolve(ret);
    }

    @PluginMethod
    public void triggerPopupNow(PluginCall call) {
        Context ctx = getContext();
        int delaySeconds = call.getInt("delaySeconds", 0);
        String msgJson = call.getString("msgJson", "");

        if (delaySeconds > 0) {
            HappyPingScheduler.scheduleTestInSeconds(ctx, delaySeconds, msgJson);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("scheduledInSeconds", delaySeconds);
            call.resolve(ret);
            return;
        }

        Intent popup = new Intent(ctx, HappyPingPopupActivity.class);
        popup.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (msgJson != null && !msgJson.isEmpty()) {
            popup.putExtra("msgJson", msgJson);
        }
        popup.putExtra("cfgJson", HappyPingScheduler.getConfig(ctx).toString());
        ctx.startActivity(popup);

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void drainPendingEvents(PluginCall call) {
        String eventsJson = HappyPingScheduler.drainPendingEvents(getContext());
        JSObject ret = new JSObject();
        ret.put("eventsJson", eventsJson);
        ret.put("nextFireAt", HappyPingScheduler.getNextFireAt(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void exitApp(PluginCall call) {
        if (getActivity() != null) {
            getActivity().finish();
        }
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    /** Native Android file export for PNG quote cards (Pictures/DayPulse) & JSON backups (Downloads/DayPulse). */
    @PluginMethod
    public void saveAndShareFile(PluginCall call) {
        String filename = call.getString("filename", "daypulse-export.dat");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String base64Data = call.getString("base64Data", "");
        boolean openShare = Boolean.TRUE.equals(call.getBoolean("share", true));

        Context ctx = getContext();
        try {
            byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
            Uri savedUri = null;
            String savedLocation = "Downloads/DayPulse";

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = ctx.getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                Uri collection;
                if (mimeType != null && mimeType.startsWith("image/")) {
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/DayPulse");
                    collection = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
                    savedLocation = "Pictures/DayPulse";
                } else {
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/DayPulse");
                    collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                    savedLocation = "Downloads/DayPulse";
                }
                savedUri = resolver.insert(collection, values);
                if (savedUri != null) {
                    try (OutputStream os = resolver.openOutputStream(savedUri)) {
                        if (os != null) os.write(bytes);
                    }
                }
            } else {
                File dir = ctx.getExternalFilesDir(
                    (mimeType != null && mimeType.startsWith("image/"))
                        ? Environment.DIRECTORY_PICTURES
                        : Environment.DIRECTORY_DOWNLOADS
                );
                if (dir != null) {
                    if (!dir.exists()) dir.mkdirs();
                    File outFile = new File(dir, filename);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                    }
                    savedLocation = outFile.getAbsolutePath();
                }
            }

            if (openShare && savedUri != null) {
                Intent share = new Intent(Intent.ACTION_SEND);
                share.setType(mimeType);
                share.putExtra(Intent.EXTRA_STREAM, savedUri);
                share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                Intent chooser = Intent.createChooser(share, "Share " + filename);
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(chooser);
            }

            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("location", savedLocation);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("File export failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        Context ctx = getContext();
        boolean exactAlarms = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            exactAlarms = am != null && am.canScheduleExactAlarms();
        }

        boolean fullScreenIntent = true;
        if (Build.VERSION.SDK_INT >= 34) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            fullScreenIntent = nm != null && nm.canUseFullScreenIntent();
        }

        boolean overlay = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(ctx);

        boolean batteryUnrestricted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            batteryUnrestricted = pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
        }

        JSObject ret = new JSObject();
        ret.put("exactAlarms", exactAlarms);
        ret.put("fullScreenIntent", fullScreenIntent);
        ret.put("overlay", overlay);
        ret.put("batteryUnrestricted", batteryUnrestricted);
        ret.put("sdkInt", Build.VERSION.SDK_INT);
        call.resolve(ret);
    }

    @PluginMethod
    public void openPermissionSettings(PluginCall call) {
        String target = call.getString("target", "full_screen_intent");
        Context ctx = getContext();
        String pkg = ctx.getPackageName();
        Intent intent = null;

        try {
            if ("exact_alarm".equals(target) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                intent = new Intent("android.settings.REQUEST_SCHEDULE_EXACT_ALARM", Uri.parse("package:" + pkg));
            } else if ("full_screen_intent".equals(target) && Build.VERSION.SDK_INT >= 34) {
                intent = new Intent("android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT", Uri.parse("package:" + pkg));
            } else if ("overlay".equals(target) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                intent = new Intent("android.settings.action.MANAGE_OVERLAY_PERMISSION", Uri.parse("package:" + pkg));
            } else if ("battery".equals(target) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                intent = new Intent("android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS", Uri.parse("package:" + pkg));
            }

            if (intent == null) {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
        } catch (Exception e) {
            Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg));
            fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(fallback);
        }

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }
}
