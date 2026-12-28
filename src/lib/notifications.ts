import { LocalNotifications } from '@capacitor/local-notifications';
import { isAndroidApp, isNativeApp } from './platform';
import { getNativeTheme, NativeAlarm } from './nativeAlarm';

export const REMINDER_CHANNEL_ID = 'attendance_reminders';
export const REMINDER_MODE_STORAGE_KEY = 'sam_reminder_mode';
const DAILY_REMINDER_ID = 1001;

export type ReminderMode = 'notification' | 'alarm';

export function getReminderMode(): ReminderMode {
  try {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(REMINDER_MODE_STORAGE_KEY);
      if (saved === 'alarm' || saved === 'notification') return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'notification';
}

export function setReminderMode(mode: ReminderMode): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(REMINDER_MODE_STORAGE_KEY, mode);
    }
  } catch {
    // ignore storage errors
  }
}

export interface SessionReminderInput {
  id: string;
  subjectName?: string;
  title?: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
}

/** Deterministic positive 31-bit integer ID from a string key. */
function hashToNotificationId(key: string): number {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  // Reserve 1..1999 for system/daily reminders
  return 2000 + (Math.abs(hash) % 2_000_000_000);
}

function parseTime(time: string): { hour: number; minute: number } {
  const [hStr, mStr] = (time || '20:00').split(':');
  const hour = Number.parseInt(hStr, 10);
  const minute = Number.parseInt(mStr, 10);
  return {
    hour: Number.isFinite(hour) && hour >= 0 && hour <= 23 ? hour : 20,
    minute: Number.isFinite(minute) && minute >= 0 && minute <= 59 ? minute : 0,
  };
}

/** Ensure the high-importance notification channel exists before scheduling on Android 8+. */
export async function ensureReminderChannel(): Promise<void> {
  if (!isAndroidApp()) return;
  try {
    await LocalNotifications.createChannel({
      id: REMINDER_CHANNEL_ID,
      name: 'Attendance Reminders',
      description: 'High-priority attendance class and daily reminders',
      importance: 5,
      visibility: 1,
      sound: 'default',
      vibration: true,
      lights: true,
    });
  } catch (error) {
    console.warn('Failed to create notification channel:', error);
  }
}

/** Request Android 13+ / iOS local notification permission. Safe no-op on web. */
export async function requestNotificationPermission(): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    const current = await LocalNotifications.checkPermissions();
    if (current.display === 'granted') return true;
    const requested = await LocalNotifications.requestPermissions();
    return requested.display === 'granted';
  } catch (error) {
    console.warn('Notification permission request failed:', error);
    return false;
  }
}

/** Schedule (or cancel when disabled) the daily attendance reminder. Safe no-op on web. */
export async function scheduleDailyReminder(
  time: string,
  enabled: boolean,
  mode?: ReminderMode
): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await ensureReminderChannel();
    await LocalNotifications.cancel({ notifications: [{ id: DAILY_REMINDER_ID }] });

    if (isAndroidApp()) {
      await NativeAlarm.cancelAlarm({ id: DAILY_REMINDER_ID }).catch(() => {});
    }

    if (!enabled) return;

    const granted = await requestNotificationPermission();
    if (!granted) return;

    const { hour, minute } = parseTime(time);
    const resolvedMode = mode ?? getReminderMode();

    if (isAndroidApp() && resolvedMode === 'alarm') {
      // Use native exact AlarmManager + full-screen sketchbook AlarmActivity on Android
      await NativeAlarm.scheduleAlarm({
        id: DAILY_REMINDER_ID,
        title: 'Attendance Reminder',
        body: "Don't forget to mark today's classes.",
        repeatDaily: true,
        hour,
        minute,
        theme: getNativeTheme(),
      });
      return;
    }

    await LocalNotifications.schedule({
      notifications: [
        {
          id: DAILY_REMINDER_ID,
          channelId: REMINDER_CHANNEL_ID,
          title: 'Attendance Reminder',
          body: "Don't forget to mark today's classes.",
          schedule: {
            on: { hour, minute },
            repeats: true,
            allowWhileIdle: true,
          },
        },
      ],
    });
  } catch (error) {
    console.warn('Failed to schedule daily reminder:', error);
  }
}

/**
 * Schedule upcoming session notifications using deterministic numeric IDs
 * so edits or re-syncs never create duplicate notifications. Safe no-op on web.
 */
export async function scheduleSessionNotifications(
  sessions: SessionReminderInput[],
  mode?: ReminderMode
): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await ensureReminderChannel();

    const pending = await LocalNotifications.getPending();
    const oldSessionIds = pending.notifications
      .filter((n) => n.id !== DAILY_REMINDER_ID)
      .map((n) => ({ id: n.id }));
    if (oldSessionIds.length > 0) {
      await LocalNotifications.cancel({ notifications: oldSessionIds });
    }

    const now = Date.now();
    const upcoming = sessions
      .map((s) => {
        if (!s.date || !s.time) return null;
        const { hour, minute } = parseTime(s.time);
        const [y, m, d] = s.date.split('-').map(Number);
        if (!y || !m || !d) return null;
        const at = new Date(y, m - 1, d, hour, minute, 0, 0);
        if (at.getTime() <= now) return null;
        const label = s.title || s.subjectName || 'Upcoming class';
        return {
          id: hashToNotificationId(`session:${s.id}`),
          sessionId: s.id,
          title: label,
          body: `Scheduled at ${s.time}`,
          at,
        };
      })
      .filter((n): n is NonNullable<typeof n> => n !== null);

    if (upcoming.length === 0) return;

    const granted = await requestNotificationPermission();
    if (!granted) return;

    const resolvedMode = mode ?? getReminderMode();
    if (isAndroidApp() && resolvedMode === 'alarm') {
      const theme = getNativeTheme();
      for (const item of upcoming.slice(0, 40)) {
        await NativeAlarm.scheduleAlarm({
          id: item.id,
          title: item.title,
          body: item.body,
          triggerAt: item.at.getTime(),
          repeatDaily: false,
          theme,
          sessionId: item.sessionId,
        }).catch(() => {});
      }
      return;
    }

    await LocalNotifications.schedule({
      notifications: upcoming.map((item) => ({
        id: item.id,
        channelId: REMINDER_CHANNEL_ID,
        title: item.title,
        body: item.body,
        schedule: { at: item.at, allowWhileIdle: true },
      })),
    });
  } catch (error) {
    console.warn('Failed to schedule session notifications:', error);
  }
}

/** Cancel all scheduled local notifications & native alarms (e.g. on sign-out). Safe no-op on web. */
export async function cancelAllReminders(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }
    if (isAndroidApp()) {
      await NativeAlarm.cancelAllAlarms().catch(() => {});
    }
  } catch (error) {
    console.warn('Failed to cancel reminders:', error);
  }
}
