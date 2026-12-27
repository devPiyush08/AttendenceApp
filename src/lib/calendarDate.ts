import {
  addDays,
  formatMonthHeading,
  getWeekDates,
  parseIsoDate,
  toIsoDate,
  toMonDayIndex,
} from './sketchbook';

export {
  addDays,
  formatMonthHeading,
  getWeekDates,
  parseIsoDate,
  toIsoDate,
  toMonDayIndex,
};

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export interface MonthGridCell {
  date: Date;
  iso: string;
  day: number;
  inMonth: boolean;
}

/** Returns Mon..Sun Date objects for the week containing anchorDate. */
export function getWeekDays(anchorDate: Date): Date[] {
  return getWeekDates(anchorDate);
}

/** Shifts anchorDate by whole weeks (negative = previous, positive = next). */
export function shiftWeek(anchorDate: Date, weekDelta: number): Date {
  return addDays(anchorDate, weekDelta * 7);
}

/** Returns true if two Date objects fall on the same local calendar day. */
export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Shifts a (year, monthIndex 0..11) pair by monthDelta months. */
export function shiftMonth(
  year: number,
  month: number,
  monthDelta: number
): { year: number; month: number } {
  const next = new Date(year, month + monthDelta, 1);
  return { year: next.getFullYear(), month: next.getMonth() };
}

/**
 * Generates a Mon–Sun aligned grid covering the entire given month (0-indexed),
 * padded with trailing/leading days from adjacent months to form complete 7-day rows.
 */
export function getMonthGrid(year: number, month: number): MonthGridCell[] {
  const firstOfMonth = new Date(year, month, 1);
  const leadingOffset = toMonDayIndex(firstOfMonth);
  const gridStart = addDays(firstOfMonth, -leadingOffset);

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalRows = Math.ceil((leadingOffset + daysInMonth) / 7);
  const totalCells = totalRows * 7;

  return Array.from({ length: totalCells }, (_, i) => {
    const date = addDays(gridStart, i);
    return {
      date,
      iso: toIsoDate(date),
      day: date.getDate(),
      inMonth: date.getMonth() === month && date.getFullYear() === year,
    };
  });
}
