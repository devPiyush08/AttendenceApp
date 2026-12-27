package com.piyushpatel.attendance;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import org.json.JSONObject;

/**
 * Custom full-screen sketchbook-themed alarm activity shown over the lock screen.
 * Mirrors the app's exact Light (#EDE7DC / #2B2A24) or Dark (#1A1A18 / #ECE6DA) palette.
 */
public class AlarmActivity extends Activity {
    private MediaPlayer player;
    private Vibrator vibrator;
    private int alarmId = 1001;
    private String alarmTitle = "Attendance Reminder";
    private String alarmBody = "Don't forget to mark today's classes.";
    private String sessionId = "";

    private int dp(int val) {
        return (int) TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            val,
            getResources().getDisplayMetrics()
        );
    }

    private GradientDrawable roundedBox(int fill, int stroke, int strokeDp, int radiusDp) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(fill);
        d.setCornerRadius(dp(radiusDp));
        d.setStroke(dp(strokeDp), stroke);
        return d;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Show cleanly over lock screen and turn the display on
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                    | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
            );
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        Intent intent = getIntent();
        if (intent != null) {
            alarmId = intent.getIntExtra("id", 1001);
            String t = intent.getStringExtra("title");
            String b = intent.getStringExtra("body");
            String s = intent.getStringExtra("sessionId");
            if (t != null && !t.isEmpty()) alarmTitle = t;
            if (b != null && !b.isEmpty()) alarmBody = b;
            if (s != null) sessionId = s;
        }

        boolean isDark = "dark".equals(AlarmStore.getTheme(this));

        int bg = Color.parseColor(isDark ? "#1A1A18" : "#EDE7DC");
        int cardBg = Color.parseColor(isDark ? "#222825" : "#F7F1E5");
        int ink = Color.parseColor(isDark ? "#ECE6DA" : "#2B2A24");
        int muted = Color.parseColor(isDark ? "#A6A196" : "#6E685C");
        int border = Color.parseColor(isDark ? "#7D786E" : "#2B2A24");
        int sageBg = Color.parseColor(isDark ? "#1F3828" : "#E5EFE7");
        int sageInk = Color.parseColor(isDark ? "#BCE5C4" : "#3F6A4A");
        int honeyBg = Color.parseColor(isDark ? "#423519" : "#FBF0D3");
        int honeyInk = Color.parseColor(isDark ? "#F7DC94" : "#8A5E11");
        int neutralBg = Color.parseColor(isDark ? "#2E2E29" : "#ECE8DF");

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(bg);
        root.setPadding(dp(24), dp(32), dp(24), dp(32));

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setBackground(roundedBox(cardBg, border, 2, 18));
        card.setPadding(dp(24), dp(28), dp(24), dp(24));

        TextView badge = new TextView(this);
        badge.setText("REMINDER");
        badge.setTextColor(honeyInk);
        badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        badge.setTypeface(null, Typeface.BOLD);
        badge.setBackground(roundedBox(honeyBg, honeyInk, 1, 8));
        badge.setPadding(dp(12), dp(5), dp(12), dp(5));
        card.addView(badge);

        TextView titleView = new TextView(this);
        titleView.setText(alarmTitle);
        titleView.setTextColor(ink);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 26);
        titleView.setTypeface(Typeface.SERIF, Typeface.BOLD);
        titleView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        titleLp.topMargin = dp(18);
        card.addView(titleView, titleLp);

        TextView bodyView = new TextView(this);
        bodyView.setText(alarmBody);
        bodyView.setTextColor(muted);
        bodyView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        bodyView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams bodyLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        bodyLp.topMargin = dp(8);
        bodyLp.bottomMargin = dp(24);
        card.addView(bodyView, bodyLp);

        Button markBtn = makeButton("Mark Present", sageBg, sageInk, border);
        markBtn.setOnClickListener(v -> {
            stopAlarmEffects();
            dismissNotification();
            if (!sessionId.isEmpty()) {
                AlarmStore.setPendingMarkSession(this, sessionId);
            }
            Intent openApp = new Intent(this, MainActivity.class);
            openApp.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(openApp);
            finish();
        });
        card.addView(markBtn, buttonLayoutParams(0));

        Button snoozeBtn = makeButton("Snooze (10 min)", honeyBg, honeyInk, border);
        snoozeBtn.setOnClickListener(v -> {
            stopAlarmEffects();
            dismissNotification();
            try {
                JSONObject snooze = new JSONObject();
                snooze.put("id", alarmId + 50000);
                snooze.put("title", alarmTitle);
                snooze.put("body", alarmBody);
                snooze.put("triggerAt", System.currentTimeMillis() + 10L * 60L * 1000L);
                snooze.put("repeatDaily", false);
                snooze.put("sessionId", sessionId);
                AlarmScheduler.schedule(this, snooze);
            } catch (Exception ignored) {}
            finish();
        });
        card.addView(snoozeBtn, buttonLayoutParams(12));

        Button dismissBtn = makeButton("Dismiss", neutralBg, ink, border);
        dismissBtn.setOnClickListener(v -> {
            stopAlarmEffects();
            dismissNotification();
            finish();
        });
        card.addView(dismissBtn, buttonLayoutParams(12));

        LinearLayout.LayoutParams cardLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        root.addView(card, cardLp);
        setContentView(root);

        startAlarmEffects();
    }

    private Button makeButton(String label, int fill, int textColor, int borderColor) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextColor(textColor);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        b.setTypeface(null, Typeface.BOLD);
        b.setBackground(roundedBox(fill, borderColor, 2, 12));
        b.setPadding(dp(16), dp(14), dp(16), dp(14));
        return b;
    }

    private LinearLayout.LayoutParams buttonLayoutParams(int topDp) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.topMargin = dp(topDp);
        return lp;
    }

    private void startAlarmEffects() {
        try {
            Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (uri == null) {
                uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            }
            player = new MediaPlayer();
            player.setDataSource(this, uri);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                player.setAudioAttributes(
                    new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                );
            }
            player.setLooping(true);
            player.prepare();
            player.start();
        } catch (Exception ignored) {}

        try {
            vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrator != null) {
                long[] pattern = new long[]{0, 500, 350, 500};
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
                } else {
                    vibrator.vibrate(pattern, 0);
                }
            }
        } catch (Exception ignored) {}
    }

    private void stopAlarmEffects() {
        try {
            if (player != null) {
                if (player.isPlaying()) player.stop();
                player.release();
                player = null;
            }
        } catch (Exception ignored) {}

        try {
            if (vibrator != null) {
                vibrator.cancel();
                vibrator = null;
            }
        } catch (Exception ignored) {}
    }

    private void dismissNotification() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(alarmId);
    }

    @Override
    protected void onDestroy() {
        stopAlarmEffects();
        super.onDestroy();
    }
}
