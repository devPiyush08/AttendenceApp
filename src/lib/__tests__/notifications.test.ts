import { beforeEach, describe, expect, it } from 'vitest';

function formatLocalHHMM(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function shouldTriggerReminder(opts: {
  enabled: boolean;
  targetTime: string;
  now: Date;
  todayIso: string;
  isHoliday: boolean;
  hasScheduledItems: boolean;
  storage: Storage;
}): boolean {
  if (!opts.enabled) return false;
  const key = `sam_reminded_${opts.todayIso}_${opts.targetTime}`;
  if (opts.storage.getItem(key) === '1') return false;
  if (formatLocalHHMM(opts.now) !== opts.targetTime) return false;
  if (opts.isHoliday && !opts.hasScheduledItems) return false;
  opts.storage.setItem(key, '1');
  return true;
}

describe('notification reminder logic', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('matches reminder time in local timezone and avoids duplicate triggers on the same day', () => {
    const now = new Date(2026, 11, 28, 20, 0, 0);
    const params = {
      enabled: true,
      targetTime: '20:00',
      now,
      todayIso: '2026-12-28',
      isHoliday: false,
      hasScheduledItems: true,
      storage: window.localStorage,
    };
    expect(shouldTriggerReminder(params)).toBe(true);
    expect(shouldTriggerReminder(params)).toBe(false); // duplicate blocked
  });

  it('skips holidays when nothing is scheduled but still fires if an item is scheduled', () => {
    const now = new Date(2026, 11, 28, 20, 0, 0);
    expect(
      shouldTriggerReminder({
        enabled: true,
        targetTime: '20:00',
        now,
        todayIso: '2026-12-28',
        isHoliday: true,
        hasScheduledItems: false,
        storage: window.localStorage,
      })
    ).toBe(false);

    expect(
      shouldTriggerReminder({
        enabled: true,
        targetTime: '20:00',
        now,
        todayIso: '2026-12-28',
        isHoliday: true,
        hasScheduledItems: true,
        storage: window.localStorage,
      })
    ).toBe(true);
  });

  it('safely no-ops when reminders are disabled or outside target minute', () => {
    const now = new Date(2026, 11, 28, 19, 59, 0);
    expect(
      shouldTriggerReminder({
        enabled: false,
        targetTime: '19:59',
        now,
        todayIso: '2026-12-28',
        isHoliday: false,
        hasScheduledItems: true,
        storage: window.localStorage,
      })
    ).toBe(false);

    expect(
      shouldTriggerReminder({
        enabled: true,
        targetTime: '20:00',
        now,
        todayIso: '2026-12-28',
        isHoliday: false,
        hasScheduledItems: true,
        storage: window.localStorage,
      })
    ).toBe(false);
  });
});
