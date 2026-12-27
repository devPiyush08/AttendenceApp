package com.piyushpatel.attendance;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

/** Persistent SharedPreferences store for native alarms, theme, and quick actions. */
public class AlarmStore {
    private static final String PREFS = "attendance_native_alarm";
    private static final String KEY_ALARMS = "scheduled_alarms";
    private static final String KEY_THEME = "theme";
    private static final String KEY_PENDING_MARK_SESSION = "pending_mark_session_id";

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static void setTheme(Context ctx, String theme) {
        String safe = "dark".equals(theme) ? "dark" : "light";
        prefs(ctx).edit().putString(KEY_THEME, safe).apply();
    }

    public static String getTheme(Context ctx) {
        return prefs(ctx).getString(KEY_THEME, "light");
    }

    public static void setPendingMarkSession(Context ctx, String sessionId) {
        if (sessionId == null || sessionId.isEmpty()) {
            prefs(ctx).edit().remove(KEY_PENDING_MARK_SESSION).apply();
        } else {
            prefs(ctx).edit().putString(KEY_PENDING_MARK_SESSION, sessionId).apply();
        }
    }

    public static String consumePendingMarkSession(Context ctx) {
        SharedPreferences p = prefs(ctx);
        String id = p.getString(KEY_PENDING_MARK_SESSION, "");
        if (!id.isEmpty()) {
            p.edit().remove(KEY_PENDING_MARK_SESSION).apply();
        }
        return id;
    }

    public static JSONArray getAlarms(Context ctx) {
        String raw = prefs(ctx).getString(KEY_ALARMS, "[]");
        try {
            return new JSONArray(raw);
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public static void saveAlarm(Context ctx, JSONObject alarm) {
        int id = alarm.optInt("id", -1);
        if (id < 0) return;
        JSONArray current = getAlarms(ctx);
        JSONArray next = new JSONArray();
        for (int i = 0; i < current.length(); i++) {
            JSONObject item = current.optJSONObject(i);
            if (item != null && item.optInt("id", -1) != id) {
                next.put(item);
            }
        }
        next.put(alarm);
        prefs(ctx).edit().putString(KEY_ALARMS, next.toString()).apply();
    }

    public static void removeAlarm(Context ctx, int id) {
        JSONArray current = getAlarms(ctx);
        JSONArray next = new JSONArray();
        for (int i = 0; i < current.length(); i++) {
            JSONObject item = current.optJSONObject(i);
            if (item != null && item.optInt("id", -1) != id) {
                next.put(item);
            }
        }
        prefs(ctx).edit().putString(KEY_ALARMS, next.toString()).apply();
    }

    public static void clearAlarms(Context ctx) {
        prefs(ctx).edit().putString(KEY_ALARMS, "[]").apply();
    }
}
