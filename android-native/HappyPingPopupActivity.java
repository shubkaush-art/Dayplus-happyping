package com.daypulse.reminder;

import android.app.Activity;
import android.app.KeyguardManager;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ClipDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.LayerDrawable;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Bundle;
import android.os.CountDownTimer;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

public class HappyPingPopupActivity extends Activity {
    private static long lastOpenedAtMs = 0L;
    private static String lastOpenedMsgId = "";

    private MediaPlayer mediaPlayer;
    private CountDownTimer autoCloseTimer;
    private ProgressBar progressBar;
    private TextView feedbackBanner;
    private String currentMsgId = "";
    private JSONObject currentCfg = new JSONObject();
    private boolean userInteracted = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        }
        getWindow().addFlags(
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_DIM_BEHIND
        );
        WindowManager.LayoutParams lp = getWindow().getAttributes();
        lp.dimAmount = 0.52f;
        getWindow().setAttributes(lp);

        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(HappyPingScheduler.NOTIF_POPUP_ID);

        renderFromIntent(getIntent(), false);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        stopAudioAndTimer();
        renderFromIntent(intent, false);
    }

    private int dp(int value) {
        return (int) TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()
        );
    }

    private int safeColor(String hex, int fallback) {
        try {
            return Color.parseColor(hex);
        } catch (Exception e) {
            return fallback;
        }
    }

    private void renderFromIntent(Intent intent, boolean isShuffle) {
        JSONObject msg = new JSONObject();
        JSONObject cfg = HappyPingScheduler.getConfig(this);
        try {
            String mRaw = intent != null ? intent.getStringExtra("msgJson") : null;
            if (mRaw != null && !mRaw.isEmpty()) msg = new JSONObject(mRaw);
            String cRaw = intent != null ? intent.getStringExtra("cfgJson") : null;
            if (cRaw != null && !cRaw.isEmpty()) cfg = new JSONObject(cRaw);
        } catch (Exception ignored) {}

        currentCfg = cfg;
        renderCard(msg, cfg, isShuffle);
    }

    private void renderCard(JSONObject msg, JSONObject cfg, boolean isShuffle) {
        userInteracted = false;
        currentMsgId = msg.optString("id", "");

        // Deduplicate rapid duplicate fires within 3 seconds
        long nowMs = System.currentTimeMillis();
        boolean isDuplicate = !isShuffle && currentMsgId.equals(lastOpenedMsgId) && (nowMs - lastOpenedAtMs) < 3000L;
        lastOpenedAtMs = nowMs;
        lastOpenedMsgId = currentMsgId;

        String emoji = msg.optString("emoji", "💗");
        String catLabel = msg.optString("categoryLabel", "Happy Ping");
        String text = msg.optString("text", "Take one slow breath, drop your shoulders, and smile.");
        String subtag = msg.optString("subtag", "");
        int catAccent = safeColor(msg.optString("color", "#EC4899"), Color.parseColor("#EC4899"));

        JSONObject theme = cfg.optJSONObject("themeColors");
        boolean isDark = theme != null && theme.optBoolean("isDark", false);
        int bg1 = safeColor(theme != null ? theme.optString("bg1", "#FFE3EC") : "#FFE3EC", Color.parseColor("#FFE3EC"));
        int bg2 = safeColor(theme != null ? theme.optString("bg2", "#E4F0FF") : "#E4F0FF", Color.parseColor("#E4F0FF"));
        int cardBg = safeColor(theme != null ? theme.optString("cardBg", isDark ? "#181C30" : "#FFFFFF") : (isDark ? "#181C30" : "#FFFFFF"), isDark ? Color.parseColor("#181C30") : Color.WHITE);
        int textColor = safeColor(theme != null ? theme.optString("text", isDark ? "#F8FAFC" : "#1E1B3A") : (isDark ? "#F8FAFC" : "#1E1B3A"), isDark ? Color.WHITE : Color.parseColor("#1E1B3A"));
        int mutedColor = safeColor(theme != null ? theme.optString("muted", isDark ? "#94A3B8" : "#64748B") : (isDark ? "#94A3B8" : "#64748B"), Color.GRAY);
        int chipBg = safeColor(theme != null ? theme.optString("chipBg", isDark ? "#262D48" : "#F1F5F9") : (isDark ? "#262D48" : "#F1F5F9"), Color.parseColor("#F1F5F9"));
        int borderCol = isDark ? Color.argb(48, 255, 255, 255) : Color.argb(35, 37, 99, 235);

        if (!isDuplicate) {
            HappyPingScheduler.appendPendingEvent(this, "shown", catLabel, currentMsgId);
        }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setPadding(dp(20), dp(30), dp(20), dp(30));
        GradientDrawable backdropGrad = new GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            new int[] {
                Color.argb(236, Color.red(bg1), Color.green(bg1), Color.blue(bg1)),
                Color.argb(244, Color.red(bg2), Color.green(bg2), Color.blue(bg2))
            }
        );
        root.setBackground(backdropGrad);
        root.setOnClickListener(v -> finishCleanly());

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(false);
        root.addView(scroll, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(22), dp(20), dp(22), dp(20));
        GradientDrawable cardBgDraw = new GradientDrawable();
        cardBgDraw.setColor(Color.argb(isDark ? 244 : 252, Color.red(cardBg), Color.green(cardBg), Color.blue(cardBg)));
        cardBgDraw.setCornerRadius(dp(26));
        cardBgDraw.setStroke(dp(1), borderCol);
        card.setBackground(cardBgDraw);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            card.setElevation(dp(16));
        }
        card.setOnClickListener(v -> pauseAutoClose());
        scroll.addView(card, new ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        // Top Accent Bar
        View accentBar = new View(this);
        GradientDrawable accDraw = new GradientDrawable(
            GradientDrawable.Orientation.LEFT_RIGHT,
            new int[] { catAccent, Color.parseColor("#2563EB"), Color.parseColor("#10B981") }
        );
        accDraw.setCornerRadius(dp(4));
        accentBar.setBackground(accDraw);
        LinearLayout.LayoutParams accLp = new LinearLayout.LayoutParams(dp(64), dp(5));
        accLp.bottomMargin = dp(14);
        card.addView(accentBar, accLp);

        // Header Row: Category Pill + Shuffle Button + Close X
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams headLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
        );
        headLp.bottomMargin = dp(14);

        TextView catPill = new TextView(this);
        catPill.setText(emoji + "  " + catLabel + (subtag.isEmpty() ? "" : " · " + subtag));
        catPill.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f);
        catPill.setTypeface(null, Typeface.BOLD);
        catPill.setTextColor(textColor);
        catPill.setPadding(dp(12), dp(6), dp(12), dp(6));
        GradientDrawable pillBg = new GradientDrawable();
        pillBg.setColor(chipBg);
        pillBg.setCornerRadius(dp(20));
        catPill.setBackground(pillBg);
        header.addView(catPill, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        TextView shuffleBtn = makeHeaderIconBtn("🔀", chipBg, textColor);
        LinearLayout.LayoutParams shufLp = new LinearLayout.LayoutParams(dp(36), dp(36));
        shufLp.leftMargin = dp(8);
        shuffleBtn.setOnClickListener(v -> {
            stopAudioAndTimer();
            JSONObject nextMsg = HappyPingScheduler.pickNextMessage(this, currentCfg);
            renderCard(nextMsg, currentCfg, true);
        });
        header.addView(shuffleBtn, shufLp);

        TextView closeX = makeHeaderIconBtn("✕", chipBg, mutedColor);
        LinearLayout.LayoutParams closeLp = new LinearLayout.LayoutParams(dp(36), dp(36));
        closeLp.leftMargin = dp(8);
        closeX.setOnClickListener(v -> finishCleanly());
        header.addView(closeX, closeLp);
        card.addView(header, headLp);

        // Main Message
        TextView msgView = new TextView(this);
        msgView.setText(text);
        msgView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f);
        msgView.setTypeface(null, Typeface.BOLD);
        msgView.setTextColor(textColor);
        msgView.setLineSpacing(dp(4), 1.05f);
        LinearLayout.LayoutParams msgLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
        );
        msgLp.bottomMargin = dp(16);
        card.addView(msgView, msgLp);

        TextView brandSub = new TextView(this);
        brandSub.setText("💗 DayPulse · Happy Ping Check-In — How do you feel?");
        brandSub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        brandSub.setTextColor(mutedColor);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
        );
        subLp.bottomMargin = dp(10);
        card.addView(brandSub, subLp);

        // 2x2 Mood Pills
        LinearLayout moodRow1 = makeRow(dp(8));
        moodRow1.addView(makeMoodButton("😊 Great", "great", chipBg, textColor, catAccent), weightLp(dp(4)));
        moodRow1.addView(makeMoodButton("😌 Calm", "calm", chipBg, textColor, catAccent), weightLp(dp(4)));
        card.addView(moodRow1);

        LinearLayout moodRow2 = makeRow(dp(14));
        moodRow2.addView(makeMoodButton("😐 Meh", "meh", chipBg, textColor, catAccent), weightLp(dp(4)));
        moodRow2.addView(makeMoodButton("😮‍💨 Stressed", "stressed", chipBg, textColor, catAccent), weightLp(dp(4)));
        card.addView(moodRow2);

        // Feedback Banner
        feedbackBanner = new TextView(this);
        feedbackBanner.setVisibility(View.GONE);
        feedbackBanner.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f);
        feedbackBanner.setTypeface(null, Typeface.BOLD);
        feedbackBanner.setGravity(Gravity.CENTER);
        feedbackBanner.setTextColor(Color.WHITE);
        feedbackBanner.setPadding(dp(12), dp(8), dp(12), dp(8));
        GradientDrawable fbBg = new GradientDrawable();
        fbBg.setColor(Color.parseColor("#10B981"));
        fbBg.setCornerRadius(dp(12));
        feedbackBanner.setBackground(fbBg);
        LinearLayout.LayoutParams fbLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
        );
        fbLp.bottomMargin = dp(12);
        card.addView(feedbackBanner, fbLp);

        // Quick Action Row 1
        LinearLayout actRow1 = makeRow(dp(8));
        actRow1.addView(makeActionChip("💧 +1 Water", chipBg, textColor, v -> {
            pauseAutoClose();
            HappyPingScheduler.appendPendingEvent(this, "water", "1", currentMsgId);
            showFeedback("💧 +1 glass logged! Stay hydrated.");
        }), weightLp(dp(4)));

        actRow1.addView(makeActionChip("💤 Snooze 15m", chipBg, textColor, v -> {
            pauseAutoClose();
            HappyPingScheduler.appendPendingEvent(this, "snooze", "15", currentMsgId);
            showFeedback("💤 Paused Happy Pings for 15 mins.");
            delayedClose(900);
        }), weightLp(dp(4)));
        card.addView(actRow1);

        // Quick Action Row 2: Open Breathe (with smooth lockscreen unlock!) & Got It
        LinearLayout actRow2 = makeRow(dp(14));
        actRow2.addView(makeActionChip("🌬️ Open Breathe", Color.parseColor("#2563EB"), Color.WHITE, v -> {
            pauseAutoClose();
            HappyPingScheduler.appendPendingEvent(this, "open_breathe", "box", currentMsgId);
            unlockAndOpenMain();
        }), weightLp(dp(4)));

        actRow2.addView(makeActionChip("✓ Got It", Color.parseColor("#10B981"), Color.WHITE, v -> finishCleanly()), weightLp(dp(4)));
        card.addView(actRow2);

        // Styled Auto-Close Progress Bar
        int autoCloseSec = cfg.optInt("autoCloseSeconds", 15);
        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(1000);
        progressBar.setProgress(1000);
        GradientDrawable pbTrack = new GradientDrawable();
        pbTrack.setColor(chipBg);
        pbTrack.setCornerRadius(dp(4));
        GradientDrawable pbFill = new GradientDrawable(
            GradientDrawable.Orientation.LEFT_RIGHT,
            new int[] { catAccent, Color.parseColor("#2563EB") }
        );
        pbFill.setCornerRadius(dp(4));
        ClipDrawable pbClip = new ClipDrawable(pbFill, Gravity.START, ClipDrawable.HORIZONTAL);
        LayerDrawable pbLayers = new LayerDrawable(new android.graphics.drawable.Drawable[] { pbTrack, pbClip });
        pbLayers.setId(0, android.R.id.background);
        pbLayers.setId(1, android.R.id.progress);
        progressBar.setProgressDrawable(pbLayers);
        card.addView(progressBar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(6)));

        if (autoCloseSec > 0) {
            startAutoClose(autoCloseSec);
        } else {
            progressBar.setVisibility(View.GONE);
        }

        setContentView(root);

        if (!isDuplicate && !isShuffle) {
            if (cfg.optBoolean("soundEnabled", true)) {
                playConfiguredSound(cfg.optString("soundType", "chime"), (float) cfg.optDouble("soundVolume", 0.65));
            }
            if (cfg.optBoolean("vibrateEnabled", true)) {
                triggerGentleVibrate();
            }
        }
    }

    private TextView makeHeaderIconBtn(String glyph, int bgCol, int txtCol) {
        TextView btn = new TextView(this);
        btn.setText(glyph);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f);
        btn.setTypeface(null, Typeface.BOLD);
        btn.setTextColor(txtCol);
        btn.setGravity(Gravity.CENTER);
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(bgCol);
        gd.setCornerRadius(dp(18));
        btn.setBackground(gd);
        return btn;
    }

    private void unlockAndOpenMain() {
        KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && km != null && km.isKeyguardLocked()) {
            km.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                @Override
                public void onDismissSucceeded() {
                    launchMainApp();
                }
                @Override
                public void onDismissCancelled() {
                    finishCleanly();
                }
            });
        } else {
            launchMainApp();
        }
    }

    private void launchMainApp() {
        Intent main = new Intent(this, MainActivity.class);
        main.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        startActivity(main);
        finishCleanly();
    }

    private LinearLayout makeRow(int bottomMargin) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
        );
        lp.bottomMargin = bottomMargin;
        row.setLayoutParams(lp);
        return row;
    }

    private LinearLayout.LayoutParams weightLp(int hMargin) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        lp.leftMargin = hMargin;
        lp.rightMargin = hMargin;
        return lp;
    }

    private TextView makeMoodButton(String label, String moodKey, int bgCol, int txtCol, int accentCol) {
        TextView btn = new TextView(this);
        btn.setText(label);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f);
        btn.setTypeface(null, Typeface.BOLD);
        btn.setTextColor(txtCol);
        btn.setGravity(Gravity.CENTER);
        btn.setPadding(dp(10), dp(11), dp(10), dp(11));
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(bgCol);
        gd.setCornerRadius(dp(14));
        btn.setBackground(gd);

        btn.setOnClickListener(v -> {
            pauseAutoClose();
            GradientDrawable sel = new GradientDrawable();
            sel.setColor(accentCol);
            sel.setCornerRadius(dp(14));
            btn.setBackground(sel);
            btn.setTextColor(Color.WHITE);
            HappyPingScheduler.appendPendingEvent(this, "mood", moodKey, currentMsgId);
            String note = "stressed".equals(moodKey)
                ? "💛 Logged. Tap Open Breathe for a quick calm reset."
                : "💗 Mood saved! Keep shining today.";
            showFeedback(note);
            if (!"stressed".equals(moodKey)) {
                delayedClose(1100);
            }
        });
        return btn;
    }

    private TextView makeActionChip(String label, int bgCol, int txtCol, View.OnClickListener listener) {
        TextView btn = new TextView(this);
        btn.setText(label);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f);
        btn.setTypeface(null, Typeface.BOLD);
        btn.setTextColor(txtCol);
        btn.setGravity(Gravity.CENTER);
        btn.setPadding(dp(10), dp(12), dp(10), dp(12));
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(bgCol);
        gd.setCornerRadius(dp(14));
        btn.setBackground(gd);
        btn.setOnClickListener(listener);
        return btn;
    }

    private void showFeedback(String message) {
        if (feedbackBanner != null) {
            feedbackBanner.setText(message);
            feedbackBanner.setVisibility(View.VISIBLE);
        }
    }

    private void startAutoClose(int seconds) {
        final long totalMs = seconds * 1000L;
        autoCloseTimer = new CountDownTimer(totalMs, 50) {
            @Override
            public void onTick(long millisUntilFinished) {
                if (progressBar != null && !userInteracted) {
                    progressBar.setProgress((int) ((millisUntilFinished * 1000L) / totalMs));
                }
            }
            @Override
            public void onFinish() {
                if (!userInteracted) finishCleanly();
            }
        }.start();
    }

    private void pauseAutoClose() {
        userInteracted = true;
        if (autoCloseTimer != null) {
            autoCloseTimer.cancel();
            autoCloseTimer = null;
        }
    }

    private void delayedClose(long ms) {
        new Handler(Looper.getMainLooper()).postDelayed(this::finishCleanly, ms);
    }

    /** Plays chime using USAGE_NOTIFICATION stream so it stays audible even when media volume is 0. */
    private void playConfiguredSound(String soundType, float volume) {
        if (soundType == null || "silent".equals(soundType) || volume <= 0.01f) return;
        String resName = "hp_" + soundType;
        int resId = getResources().getIdentifier(resName, "raw", getPackageName());
        if (resId == 0) resId = getResources().getIdentifier("hp_chime", "raw", getPackageName());
        if (resId == 0) return;

        try {
            AssetFileDescriptor afd = getResources().openRawResourceFd(resId);
            if (afd == null) return;
            mediaPlayer = new MediaPlayer();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                mediaPlayer.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build());
            }
            mediaPlayer.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            afd.close();
            float v = Math.max(0.05f, Math.min(1.0f, volume));
            mediaPlayer.setVolume(v, v);
            mediaPlayer.setOnCompletionListener(mp -> {
                try { mp.release(); } catch (Exception ignored) {}
                mediaPlayer = null;
            });
            mediaPlayer.prepare();
            mediaPlayer.start();
        } catch (Exception ignored) {}
    }

    private void triggerGentleVibrate() {
        try {
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                v.vibrate(VibrationEffect.createOneShot(160, VibrationEffect.DEFAULT_AMPLITUDE));
            } else {
                @SuppressWarnings("deprecation")
                long dur = 160L;
                v.vibrate(dur);
            }
        } catch (Exception ignored) {}
    }

    private void stopAudioAndTimer() {
        if (autoCloseTimer != null) {
            autoCloseTimer.cancel();
            autoCloseTimer = null;
        }
        if (mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) mediaPlayer.stop();
                mediaPlayer.release();
            } catch (Exception ignored) {}
            mediaPlayer = null;
        }
    }

    private void finishCleanly() {
        stopAudioAndTimer();
        finish();
    }

    @Override
    protected void onDestroy() {
        stopAudioAndTimer();
        super.onDestroy();
    }
}
