import { describe, expect, it } from 'vitest';
import {
  formatMonthHeading,
  getMonthGrid,
  getWeekDays,
  isSameDay,
  parseIsoDate,
  shiftMonth,
  shiftWeek,
  toIsoDate,
  toMonDayIndex,
} from '../calendarDate';
import {
  isDateOrDayHoliday,
  isWorkingDayOverride,
  WORKING_DAY_OVERRIDE_SUBTITLE,
  type CalItem,
} from '../sketchbook';

const makeHoliday = (overrides: Partial<CalItem> = {}): CalItem => ({
  id: 'hol_1',
  ownerId: 'u_1',
  kind: 'holiday',
  title: 'Holiday',
  day: 6, // Sunday
  timeSlot: '00:00',
  ...overrides,
});

describe('calendar & date utilities', () => {
  it('formats and parses YYYY-MM-DD keys consistently in local time', () => {
    const d = new Date(2026, 11, 28); // Dec 28, 2026
    const iso = toIsoDate(d);
    expect(iso).toBe('2026-12-28');
    const parsed = parseIsoDate(iso);
    expect(isSameDay(d, parsed)).toBe(true);
  });

  it('maps Sunday to index 6 and Monday to index 0', () => {
    expect(toMonDayIndex(new Date(2026, 11, 28))).toBe(0); // Mon
    expect(toMonDayIndex(new Date(2026, 11, 27))).toBe(6); // Sun
  });

  it('builds a 7-day Mon..Sun week and shifts cleanly across months/years', () => {
    const week = getWeekDays(new Date(2026, 11, 30)); // Wed Dec 30, 2026
    expect(week).toHaveLength(7);
    expect(toIsoDate(week[0])).toBe('2026-12-28'); // Mon
    expect(toIsoDate(week[6])).toBe('2027-01-03'); // Sun
    expect(formatMonthHeading(week)).toContain('2026');
    expect(formatMonthHeading(week)).toContain('2027');

    const prev = shiftWeek(week[0], -1);
    expect(toIsoDate(prev)).toBe('2026-12-21');
  });

  it('shifts months across year boundaries and returns full Mon..Sun month grids', () => {
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 });

    const grid = getMonthGrid(2026, 11); // December 2026
    expect(grid.length % 7).toBe(0);
    expect(grid.filter((c) => c.inMonth)).toHaveLength(31);
  });

  it('respects weekly holiday templates and working-day overrides', () => {
    const items: CalItem[] = [
      makeHoliday({ id: 'tpl_sun', isTemplate: true, day: 6 }),
      makeHoliday({
        id: 'ovr_sun',
        isTemplate: false,
        date: '2026-12-27',
        subtitle: WORKING_DAY_OVERRIDE_SUBTITLE,
      }),
      makeHoliday({ id: 'exp_mon', isTemplate: false, date: '2026-12-28', day: 0 }),
    ];

    expect(isWorkingDayOverride(items, '2026-12-27')).toBe(true);
    expect(isDateOrDayHoliday(items, '2026-12-27', 6)).toBe(false); // overridden to working day
    expect(isDateOrDayHoliday(items, '2026-12-20', 6)).toBe(true); // template Sunday holiday
    expect(isDateOrDayHoliday(items, '2026-12-28', 0)).toBe(true); // explicit date holiday
    expect(isDateOrDayHoliday(items, '2026-12-29', 1)).toBe(false); // normal working day
  });
});
