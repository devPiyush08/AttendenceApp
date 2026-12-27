package com.piyushpatel.attendance;

import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import org.json.JSONObject;

/** Receives exact alarm broadcasts, posts a high-priority full-screen intent notification, and reschedules daily repeats. */
public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        PowerManager.WakeLock wakeLock = null;
        if (pm != null) {
            wakeLock = pm.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK,
                "attendance:alarm_wakelock"
            );
            wakeLock.acquire(10_000L);
        }

        try {
            int id = intent.getIntExtra("id", 1001);
            String title = intent.getStringExtra("title");
            String body = intent.getStringExtra("body");
            boolean repeatDaily = intent.getBooleanExtra("repeatDaily", false);
            int hour = intent.getIntExtra("hour", 20);
            int minute = intent.getIntExtra("minute", 0);
            String sessionId = intent.getStringExtra("sessionId");

            if (title == null || title.isEmpty()) title = "Attendance Reminder";
            if (body == null || body.isEmpty()) body = "Don't forget to mark today's classes.";

            AlarmScheduler.ensureChannel(context);

            Intent fullScreenIntent = new Intent(context, AlarmActivity.class);
            fullScreenIntent.putExtra("id", id);
            fullScreenIntent.putExtra("title", title);
            fullScreenIntent.putExtra("body", body);
            fullScreenIntent.putExtra("sessionId", sessionId != null ? sessionId : "");
            fullScreenIntent.addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK
                    | Intent.FLAG_ACTIVITY_CLEAR_TOP
                    | Intent.FLAG_ACTIVITY_SINGLE_TOP
            );

            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent fullScreenPi = PendingIntent.getActivity(
                context,
                id,
                fullScreenIntent,
                flags
            );

            NotificationCompat.Builder builder = new NotificationCompat.Builder(
                context,
                AlarmScheduler.CHANNEL_ID
            )
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setOngoing(true)
                .setContentIntent(fullScreenPi)
                .setFullScreenIntent(fullScreenPi, true);

            NotificationManager nm = (NotificationManager) context.getSystemService(
                Context.NOTIFICATION_SERVICE
            );
            if (nm != null) {
                nm.notify(id, builder.build());
            }

            if (repeatDaily) {
                JSONObject next = new JSONObject();
                next.put("id", id);
                next.put("title", title);
                next.put("body", body);
                next.put("repeatDaily", true);
                next.put("hour", hour);
                next.put("minute", minute);
                next.put("sessionId", sessionId != null ? sessionId : "");
                AlarmScheduler.schedule(context, next);
            } else {
                AlarmStore.removeAlarm(context, id);
            }
        } catch (Exception e) {
            e.printStackTrace();
        } finally {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        }
    }
}
