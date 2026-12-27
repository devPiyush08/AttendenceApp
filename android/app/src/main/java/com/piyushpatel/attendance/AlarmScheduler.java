package com.piyushpatel.attendance;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import java.util.Calendar;
import org.json.JSONArray;
import org.json.JSONObject;

/** Shared helper for creating the high-importance channel and scheduling exact alarms. */
public class AlarmScheduler {
    public static final String CHANNEL_ID = "attendance_reminders";
    public static final String CHANNEL_NAME = "Attendance Reminders";

    public static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel existing = nm.getNotificationChannel(CHANNEL_ID);
        if (existing != null && existing.getImportance() >= NotificationManager.IMPORTANCE_HIGH) {
            return;
        }
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            CHANNEL_NAME,
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("High-priority attendance class and daily reminders");
        channel.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
        channel.enableVibration(true);
        channel.setVibrationPattern(new long[]{0, 400, 250, 400});
        Uri alarmSound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (alarmSound == null) {
            alarmSound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        }
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        channel.setSound(alarmSound, attrs);
        nm.createNotificationChannel(channel);
    }

    public static long computeNextDailyTrigger(int hour, int minute) {
        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, Math.max(0, Math.min(23, hour)));
        cal.set(Calendar.MINUTE, Math.max(0, Math.min(59, minute)));
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= System.currentTimeMillis() + 1000L) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }
        return cal.getTimeInMillis();
    }

    public static PendingIntent buildReceiverIntent(Context ctx, JSONObject alarm) {
        int id = alarm.optInt("id", 1001);
        Intent intent = new Intent(ctx, AlarmReceiver.class);
        intent.putExtra("id", id);
        intent.putExtra("title", alarm.optString("title", "Attendance Reminder"));
        intent.putExtra("body", alarm.optString("body", "Time to mark your classes."));
        intent.putExtra("repeatDaily", alarm.optBoolean("repeatDaily", false));
        intent.putExtra("hour", alarm.optInt("hour", 20));
        intent.putExtra("minute", alarm.optInt("minute", 0));
        intent.putExtra("sessionId", alarm.optString("sessionId", ""));
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(ctx, id, intent, flags);
    }

    public static void schedule(Context ctx, JSONObject alarm) {
        ensureChannel(ctx);
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        boolean repeatDaily = alarm.optBoolean("repeatDaily", false);
        long triggerAt = alarm.optLong("triggerAt", 0L);
        if (repeatDaily) {
            triggerAt = computeNextDailyTrigger(
                alarm.optInt("hour", 20),
                alarm.optInt("minute", 0)
            );
            try {
                alarm.put("triggerAt", triggerAt);
            } catch (Exception ignored) {}
        }
        if (triggerAt <= System.currentTimeMillis()) return;

        AlarmStore.saveAlarm(ctx, alarm);
        PendingIntent pi = buildReceiverIntent(ctx, alarm);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, triggerAt, pi);
            }
        } catch (SecurityException se) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi);
            }
        }
    }

    public static void cancel(Context ctx, int id) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        Intent intent = new Intent(ctx, AlarmReceiver.class);
        int flags = PendingIntent.FLAG_NO_CREATE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getBroadcast(ctx, id, intent, flags);
        if (pi != null && am != null) {
            am.cancel(pi);
            pi.cancel();
        }
        AlarmStore.removeAlarm(ctx, id);
    }

    public static void cancelAll(Context ctx) {
        JSONArray alarms = AlarmStore.getAlarms(ctx);
        for (int i = 0; i < alarms.length(); i++) {
            JSONObject item = alarms.optJSONObject(i);
            if (item != null) {
                cancel(ctx, item.optInt("id", -1));
            }
        }
        AlarmStore.clearAlarms(ctx);
    }

    public static void rescheduleAll(Context ctx) {
        JSONArray alarms = AlarmStore.getAlarms(ctx);
        for (int i = 0; i < alarms.length(); i++) {
            JSONObject item = alarms.optJSONObject(i);
            if (item != null) {
                schedule(ctx, item);
            }
        }
    }
}
