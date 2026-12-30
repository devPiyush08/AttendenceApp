export type SessionStatus = 'P' | 'A' | 'C' | 'U';
export type SessionType = 'regular' | 'extra';
export type SubjectComponent = 'class' | 'lab';
export type SemesterStatus = 'active' | 'archived' | 'bin';
export type CalItemKind = 'lab' | 'task' | 'holiday';

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const DAY_FULL = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

export const MAX_SEMESTER_NAME_LEN = 120;
export const MAX_SUBJECT_NAME_LEN = 100;
export const MAX_SUBJECT_CODE_LEN = 20;
export const MAX_ROOM_LEN = 40;
export const MAX_NOTE_LEN = 500;
export const MAX_CAL_TITLE_LEN = 120;
export const MAX_CAL_SUBTITLE_LEN = 200;
export const MAX_SLOTS_PER_SUBJECT = 14;
export const MAX_IMPORT_ITEMS = 500;

export interface ScheduleSlot {
  /** 0 = Mon ... 6 = Sun */
  day: number;
  startTime: string; // HH:MM
  endTime: string;   // HH:MM
  room?: string;
  /** Optional component tag ('class' | 'lab'); defaults to 'class' for legacy slots */
  type?: SubjectComponent;
}

export interface Semester {
  id: string;
  ownerId: string;
  name: string;
  status: SemesterStatus;
  /** Optional additive YYYY-MM-DD semester start date (leave undefined on legacy semesters) */
  startDate?: string;
  /** Optional additive YYYY-MM-DD semester end date (leave undefined on legacy semesters) */
  endDate?: string;
  deletedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Subject {
  id: string;
  ownerId: string;
  semId?: string;
  name: string;
  code?: string;
  baseA?: number;
  baseT?: number;
  totalClasses: number;
  presentCount: number;
  excusedCount?: number;
  targetPercentage: number;
  schedule?: ScheduleSlot[];
  /** Optional additive tags indicating whether subject includes Class, Lab, or both. Defaults to ['class']. */
  components?: SubjectComponent[];
  /** Optional toggle to display Class and Lab progress separately on Dashboard. Defaults to false (Combined %). */
  separateOnDashboard?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Session {
  id: string;
  ownerId: string;
  semId?: string;
  subjectId: string;
  date: string; // YYYY-MM-DD
  day: number;  // 0 = Mon ... 6 = Sun
  timeSlot: string; // HH:MM
  endTime?: string; // HH:MM (optional, mainly for extra classes)
  room?: string;
  type: SessionType;
  /** Optional additive component tag ('class' | 'lab'); defaults to 'class' for legacy sessions */
  component?: SubjectComponent;
  status: SessionStatus;
  notify?: boolean;
  note?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CalItem {
  id: string;
  ownerId: string;
  semId?: string;
  day: number; // 0 = Mon ... 6 = Sun
  date?: string; // YYYY-MM-DD (for date-specific items)
  timeSlot: string; // HH:MM
  kind: CalItemKind;
  title: string;
  subtitle?: string;
  done?: boolean;
  completedDates?: string[];
  skippedDates?: string[];
  notify?: boolean;
  isTemplate?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const MAX_TASK_DATE_LIST = 400;

export function isCalItemDoneOnDate(item: CalItem, dateIso: string): boolean {
  if (item.isTemplate) {
    return Array.isArray(item.completedDates) && item.completedDates.includes(dateIso);
  }
  return Boolean(item.done);
}

export function isCalItemSkippedOnDate(item: CalItem, dateIso: string): boolean {
  return Boolean(
    item.isTemplate &&
      Array.isArray(item.skippedDates) &&
      item.skippedDates.includes(dateIso)
  );
}

export function toIsoTimestampString(val: unknown): string | undefined {
  if (!val) return undefined;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString();
  }
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return new Date(val).toISOString();
  }
  if (typeof val === 'object') {
    const obj = val as { toDate?: () => Date; seconds?: number };
    if (typeof obj.toDate === 'function') {
      try {
        const d = obj.toDate();
        if (d instanceof Date && !Number.isNaN(d.getTime())) return d.toISOString();
      } catch {
        return undefined;
      }
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      return new Date(obj.seconds * 1000).toISOString();
    }
  }
  return undefined;
}

export interface SubjectStats {
  attended: number;
  total: number;
  cancelled: number;
  pending: number;
  percentage: number;
  target: number;
  baseA: number;
  baseT: number;
  hasData: boolean;
  canSkipCount: number;
  needMoreCount: number;
}

export function isValidFirestoreId(id: string): boolean {
  return typeof id === 'string' && id.length > 0 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

/** Converts JS Date (Sun=0) to Sketchbook day index (Mon=0 ... Sun=6) */
export function toMonDayIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

/**
 * Pure YYYY-MM-DD month addition with last-day clamping (zero UTC/IST timezone shift).
 * Example: addMonthsSafe('2026-08-31', 6) -> '2027-02-28'.
 */
export function addMonthsSafe(dateStr: string, months: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!m) return dateStr;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const totalMonths = year * 12 + monthIdx + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIdx = ((totalMonths % 12) + 12) % 12;
  const lastDay = new Date(targetYear, targetMonthIdx + 1, 0).getDate();
  const clampedDay = Math.min(day, lastDay);
  return `${String(targetYear).padStart(4, '0')}-${String(targetMonthIdx + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

/**
 * Pure YYYY-MM-DD range check for a semester window.
 * Legacy semesters where both startDate and endDate are undefined return true.
 */
export function isWithinSemester(
  dateStr: string,
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null
): boolean {
  if (!semester) return true;
  const { startDate, endDate } = semester;
  if (!startDate && !endDate) return true;
  if (startDate && dateStr < startDate) return false;
  if (endDate && dateStr > endDate) return false;
  return true;
}

export function addDays(date: Date, delta: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta);
  return next;
}

/** Returns Mon..Sun Date objects for the week containing anchorDate */
export function getWeekDates(anchorDate: Date): Date[] {
  const idx = toMonDayIndex(anchorDate);
  const monday = addDays(anchorDate, -idx);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function formatShortDate(iso: string): string {
  const d = parseIsoDate(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatDayDateLabel(iso: string): string {
  const d = parseIsoDate(iso);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatMonthHeading(dates: Date[]): string {
  if (!dates.length) {
    return new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }
  const first = dates[0];
  const last = dates[dates.length - 1];
  const m1 = first.toLocaleDateString('en-US', { month: 'long' });
  const m2 = last.toLocaleDateString('en-US', { month: 'long' });
  const y1 = first.getFullYear();
  const y2 = last.getFullYear();
  if (m1 === m2 && y1 === y2) {
    return `${m1} ${y1}`;
  }
  const sm1 = first.toLocaleDateString('en-US', { month: 'short' });
  const sm2 = last.toLocaleDateString('en-US', { month: 'short' });
  if (y1 === y2) {
    return `${sm1} – ${sm2} ${y1}`;
  }
  return `${sm1} ${y1} – ${sm2} ${y2}`;
}

export function formatTime12h(hhmm: string): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm || '';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatPct(v: number): string {
  if (!Number.isFinite(v)) return '0';
  const rounded = Math.round(v * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function statusColor(p: number, target = 75): string {
  if (p >= target) return 'var(--sage)';
  if (p >= target - 10) return 'var(--honey)';
  return 'var(--terra)';
}

export function statusTextColor(p: number, target = 75): string {
  if (p >= target) return 'var(--sage-d)';
  if (p >= target - 10) return 'var(--honey)';
  return 'var(--terra)';
}

export function canSkip(attended: number, total: number, target = 75): number {
  const t = target / 100;
  if (!Number.isFinite(t) || t <= 0 || t > 1) return 0;
  if (total === 0) return 0;
  return Math.max(0, Math.floor(attended / t - total + 1e-9));
}

export function needMore(attended: number, total: number, target = 75): number {
  const t = target / 100;
  if (!Number.isFinite(t) || t <= 0) return 0;
  if (t >= 1) return attended < total ? Infinity : 0;
  return Math.max(0, Math.ceil((t * total - attended) / (1 - t) - 1e-9));
}

export function subjectBaseCounts(subject: Subject): { baseA: number; baseT: number } {
  if (typeof subject.baseA === 'number' && typeof subject.baseT === 'number') {
    return {
      baseA: Math.max(0, Math.floor(subject.baseA)),
      baseT: Math.max(0, Math.floor(subject.baseT)),
    };
  }
  // Backward compatibility for subjects created prior to the session-based sketchbook model
  return {
    baseA: Math.max(0, Math.floor(subject.presentCount || 0)),
    baseT: Math.max(0, Math.floor(subject.totalClasses || 0)),
  };
}

export function computeSubjectStats(subject: Subject, sessions: Session[]): SubjectStats {
  const { baseA, baseT } = subjectBaseCounts(subject);
  const subSessions = sessions.filter((s) => s.subjectId === subject.id);
  let pCount = 0;
  let aCount = 0;
  let cCount = 0;
  let uCount = 0;
  for (const s of subSessions) {
    if (s.status === 'P') pCount++;
    else if (s.status === 'A') aCount++;
    else if (s.status === 'C') cCount++;
    else uCount++;
  }
  const attended = baseA + pCount;
  const total = baseT + pCount + aCount; // Cancelled has ZERO effect
  const target =
    typeof subject.targetPercentage === 'number' &&
    Number.isFinite(subject.targetPercentage) &&
    subject.targetPercentage >= 1 &&
    subject.targetPercentage <= 100
      ? subject.targetPercentage
      : 75;
  const percentage = total > 0 ? (attended / total) * 100 : 100;
  return {
    attended,
    total,
    cancelled: cCount,
    pending: uCount,
    percentage,
    target,
    baseA,
    baseT,
    hasData: total > 0,
    canSkipCount: canSkip(attended, total, target),
    needMoreCount: needMore(attended, total, target),
  };
}

export function computeOverallStats(
  subjects: Subject[],
  sessions: Session[],
  defaultTarget = 75
) {
  let attended = 0;
  let total = 0;
  let cancelled = 0;
  for (const subj of subjects) {
    const st = computeSubjectStats(subj, sessions);
    attended += st.attended;
    total += st.total;
    cancelled += st.cancelled;
  }
  const percentage = total > 0 ? (attended / total) * 100 : 100;
  return {
    attended,
    total,
    cancelled,
    percentage,
    target: defaultTarget,
    hasData: total > 0,
    canSkipCount: canSkip(attended, total, defaultTarget),
    needMoreCount: needMore(attended, total, defaultTarget),
  };
}

export function buildRegularSessionKey(subjectId: string, date: string, timeSlot: string): string {
  return `reg_${subjectId}_${date}_${timeSlot.replace(/[^0-9]/g, '')}`.slice(0, 120);
}

export type HeatmapState = 'holiday' | 'complete' | 'partial' | 'missed' | 'free' | 'before' | 'outside' | 'future';

export interface HeatmapCell {
  date: string;
  dayNum: number;
  label: string;
  state: HeatmapState;
  isHoliday: boolean;
  isToday: boolean;
  isFuture: boolean;
  totalExpected: number;
  updatedCount: number;
  pendingClasses: number;
  p: number;
  a: number;
  c: number;
  tasksDone: number;
  tasksTotal: number;
  labsCount: number;
}

/** Safely converts a Firestore Timestamp, Date, ISO string, or epoch ms to local YYYY-MM-DD */
export function toLocalDateFromUnknown(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return toIsoDate(val);
  }
  if (typeof val === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
    const ms = Date.parse(val);
    if (Number.isFinite(ms)) return toIsoDate(new Date(ms));
    return null;
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return toIsoDate(new Date(val));
  }
  if (typeof val === 'object') {
    const obj = val as { toDate?: () => Date; seconds?: number };
    if (typeof obj.toDate === 'function') {
      try {
        const d = obj.toDate();
        if (d instanceof Date && !Number.isNaN(d.getTime())) return toIsoDate(d);
      } catch {
        return null;
      }
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      return toIsoDate(new Date(obj.seconds * 1000));
    }
  }
  return null;
}

/**
 * Builds an aligned 7-column (Mon..Sun) x weeksCount heatmap ending on this week's Sunday:
 * - future: iso > today (never colored as missed/complete; only reflects explicit future holiday if marked)
 * - before: iso < semesterStartDate with no explicit logs/tasks/holidays (never retroactively mutated)
 * - holiday (light blue): explicit holiday marked for that exact date
 * - complete (green): all scheduled items updated for that exact day, OR nothing scheduled on a tracked non-holiday day
 * - partial (yellow): some scheduled items updated, some pending
 * - missed (red): scheduled items exist and none are updated
 *
 * Recurring template tasks' single `done` boolean applies ONLY to today (never retroactively flips past weeks).
 * Recurring subject slots apply to past dates ONLY if that subject already existed on or before that date.
 */
export function buildStatusHeatmap(
  subjects: Subject[],
  sessions: Session[],
  calItems: CalItem[],
  semesterCreatedAt?: unknown,
  weeksCount = 12
): {
  cells: HeatmapCell[];
  weeks: HeatmapCell[][];
  monthLabels: { weekIdx: number; label: string }[];
  completeDays: number;
  holidayDays: number;
  trackedDays: number;
  streak: number;
} {
  const today = new Date();
  const todayIso = toIsoDate(today);
  const todayIdx = toMonDayIndex(today);
  // Align end of grid to this week's Sunday so rows are strictly Mon..Sun (GitHub-style)
  const thisMonday = addDays(today, -todayIdx);
  const startDate = addDays(thisMonday, -(weeksCount - 1) * 7);
  const totalDays = weeksCount * 7;

  const holidayDates = new Set(
    calItems
      .filter((c) => c.kind === 'holiday' && !c.isTemplate && c.date && c.subtitle !== WORKING_DAY_OVERRIDE_SUBTITLE)
      .map((c) => c.date as string)
  );
  const workingDayOverrides = new Set(
    calItems
      .filter((c) => c.kind === 'holiday' && !c.isTemplate && c.date && c.subtitle === WORKING_DAY_OVERRIDE_SUBTITLE)
      .map((c) => c.date as string)
  );
  const holidayDays = new Set(
    calItems.filter((c) => c.kind === 'holiday' && c.isTemplate).map((c) => c.day)
  );

  const sessByDate = new Map<string, Session[]>();
  const earliestRegularSessBySubj = new Map<string, string>();
  let earliestRegularDate: string | null = null;

  for (const s of sessions) {
    const arr = sessByDate.get(s.date) ?? [];
    arr.push(s);
    sessByDate.set(s.date, arr);

    if (s.type === 'regular') {
      const prevSubjMin = earliestRegularSessBySubj.get(s.subjectId);
      if (!prevSubjMin || s.date < prevSubjMin) earliestRegularSessBySubj.set(s.subjectId, s.date);
      if (!earliestRegularDate || s.date < earliestRegularDate) earliestRegularDate = s.date;
    }
  }

  // Track when each subject became active (earliest of createdAt local date or first regular session; defaults to today)
  const subjectStartById = new Map<string, string>();
  for (const subj of subjects) {
    const createdIso = toLocalDateFromUnknown(subj.createdAt);
    const firstSessIso = earliestRegularSessBySubj.get(subj.id);
    let start = createdIso || firstSessIso || todayIso;
    if (firstSessIso && firstSessIso < start) start = firstSessIso;
    if (start > todayIso) start = todayIso;
    subjectStartById.set(subj.id, start);
  }

  // Semester start date (derived from regular sessions only so one-off extra classes never retroactively activate weekly holiday templates)
  const semCreatedIso = toLocalDateFromUnknown(semesterCreatedAt);
  let semesterStartDate = semCreatedIso || todayIso;
  if (earliestRegularDate && earliestRegularDate < semesterStartDate) {
    semesterStartDate = earliestRegularDate;
  }
  for (const c of calItems) {
    if (!c.isTemplate && c.date && c.date < semesterStartDate && c.date <= todayIso) {
      semesterStartDate = c.date;
    }
  }
  if (semesterStartDate > todayIso) semesterStartDate = todayIso;

  const cells: HeatmapCell[] = [];
  const weeks: HeatmapCell[][] = [];
  const monthLabels: { weekIdx: number; label: string }[] = [];
  let lastMonthKey = '';

  for (let i = 0; i < totalDays; i++) {
    const d = addDays(startDate, i);
    const iso = toIsoDate(d);
    const dayIdx = toMonDayIndex(d);
    const weekIdx = Math.floor(i / 7);
    const isToday = iso === todayIso;
    const isFuture = iso > todayIso;
    const isHoliday =
      !workingDayOverrides.has(iso) &&
      (holidayDates.has(iso) || (holidayDays.has(dayIdx) && (isFuture || iso >= semesterStartDate)));

    if (dayIdx === 0) {
      weeks.push([]);
      const mKey = `${d.getFullYear()}-${d.getMonth()}`;
      if (mKey !== lastMonthKey) {
        monthLabels.push({
          weekIdx,
          label: d.toLocaleDateString('en-US', { month: 'short' }),
        });
        lastMonthKey = mKey;
      }
    }

    let cell: HeatmapCell;

    // Future dates are NEVER evaluated as missed/partial/complete
    if (isFuture) {
      cell = {
        date: iso,
        dayNum: d.getDate(),
        label: formatDayDateLabel(iso),
        state: isHoliday ? 'holiday' : 'future',
        isHoliday,
        isToday: false,
        isFuture: true,
        totalExpected: 0,
        updatedCount: 0,
        pendingClasses: 0,
        p: 0,
        a: 0,
        c: 0,
        tasksDone: 0,
        tasksTotal: 0,
        labsCount: 0,
      };
    } else {
      const daySessions = sessByDate.get(iso) ?? [];
      let p = 0;
      let a = 0;
      let c = 0;
      for (const s of daySessions) {
        if (s.status === 'P') p++;
        else if (s.status === 'A') a++;
        else if (s.status === 'C') c++;
      }

      // Only count date-specific tasks on past dates; include recurring template tasks ONLY on today
      const dateSpecificTasks = calItems.filter(
        (item) => item.kind === 'task' && !item.isTemplate && item.date === iso
      );
      const templateTasksToday = isToday
        ? calItems.filter(
            (item) =>
              item.kind === 'task' &&
              item.isTemplate &&
              item.day === dayIdx &&
              !isCalItemSkippedOnDate(item, iso)
          )
        : [];
      const tasks = [...dateSpecificTasks, ...templateTasksToday];
      const tasksTotal = tasks.length;
      const tasksDone = tasks.filter((t) => isCalItemDoneOnDate(t, iso)).length;

      // Count expected regular slots ONLY if today OR subject already existed on or before iso (or has a session logged on iso)
      const regKeys = new Set<string>();
      let regUpdated = 0;
      for (const subj of subjects) {
        const slots = (subj.schedule || []).filter((sl) => sl.day === dayIdx);
        if (slots.length === 0) continue;
        const subjStart = subjectStartById.get(subj.id) || todayIso;
        for (const sl of slots) {
          const key = buildRegularSessionKey(subj.id, iso, sl.startTime);
          const match = daySessions.find((s) => s.id === key);
          const appliesToDate = isToday || Boolean(match) || iso >= subjStart;
          if (!appliesToDate) continue;
          regKeys.add(key);
          if (match && match.status !== 'U') regUpdated++;
        }
      }

      const extraSessions = daySessions.filter((s) => !regKeys.has(s.id));
      const extraUpdated = extraSessions.filter((s) => s.status !== 'U').length;

      const totalExpected = regKeys.size + extraSessions.length + tasksTotal;
      const updatedCount = regUpdated + extraUpdated + tasksDone;
      const hasExplicitActivity = daySessions.length > 0 || dateSpecificTasks.length > 0 || isHoliday;

      let state: HeatmapState;
      if (isHoliday) {
        state = 'holiday';
      } else if (!isToday && !hasExplicitActivity && iso < semesterStartDate) {
        state = 'before';
      } else if (totalExpected === 0) {
        state = 'complete';
      } else if (updatedCount >= totalExpected) {
        state = 'complete';
      } else if (updatedCount > 0) {
        state = 'partial';
      } else {
        state = 'missed';
      }

      const pendingClasses = Math.max(0, regKeys.size - regUpdated) + Math.max(0, extraSessions.length - extraUpdated);
      const labsCount = calItems.filter(
        (item) =>
          item.kind === 'lab' &&
          !isCalItemSkippedOnDate(item, iso) &&
          ((!item.isTemplate && item.date === iso) || (isToday && item.isTemplate && item.day === dayIdx))
      ).length;

      cell = {
        date: iso,
        dayNum: d.getDate(),
        label: formatDayDateLabel(iso),
        state,
        isHoliday,
        isToday,
        isFuture: false,
        totalExpected,
        updatedCount,
        pendingClasses,
        p,
        a,
        c,
        tasksDone,
        tasksTotal,
        labsCount,
      };
    }

    cells.push(cell);
    weeks[weekIdx].push(cell);
  }

  // Compute current streak (consecutive tracked complete/holiday days ending today or yesterday)
  let streak = 0;
  const pastCells = cells.filter((c) => !c.isFuture).reverse();
  for (let i = 0; i < pastCells.length; i++) {
    const c = pastCells[i];
    if (c.state === 'complete') {
      streak++;
    } else if (c.state === 'holiday') {
      // Holidays keep streak alive without breaking it
      continue;
    } else if (i === 0 && c.isToday && (c.state === 'partial' || c.state === 'missed')) {
      // Today still in progress doesn't kill yesterday's streak yet
      continue;
    } else {
      break;
    }
  }

  return {
    cells,
    weeks,
    monthLabels,
    completeDays: cells.filter((cell) => cell.state === 'complete').length,
    holidayDays: cells.filter((cell) => cell.isHoliday && !cell.isFuture).length,
    trackedDays: cells.filter((cell) => !cell.isFuture && cell.state !== 'before').length,
    streak,
  };
}

export interface HeatmapMonth {
  key: string;
  label: string;
  year: number;
  weeks: (HeatmapCell | null)[][];
}

/**
 * Builds a LeetCode / GitHub-style split-month heatmap (separate block per month, 7 rows Mon..Sun).
 * Never retroactively colors dates before semesterCreatedAt and never colors future dates.
 */
export function buildMonthlySplitHeatmap(
  subjects: Subject[],
  sessions: Session[],
  calItems: CalItem[],
  semesterCreatedAt?: unknown,
  monthsCount = 6,
  semesterWindow?: Pick<Semester, 'startDate' | 'endDate'> | null
): {
  months: HeatmapMonth[];
  cells: HeatmapCell[];
  streak: number;
  completeDays: number;
  partialDays: number;
  pendingDays: number;
  holidayDays: number;
} {
  const today = new Date();
  const todayIso = toIsoDate(today);
  const holidayDates = new Set(
    calItems
      .filter((c) => c.kind === 'holiday' && !c.isTemplate && c.date && c.subtitle !== WORKING_DAY_OVERRIDE_SUBTITLE)
      .map((c) => c.date as string)
  );
  const workingDayOverrides = new Set(
    calItems
      .filter((c) => c.kind === 'holiday' && !c.isTemplate && c.date && c.subtitle === WORKING_DAY_OVERRIDE_SUBTITLE)
      .map((c) => c.date as string)
  );
  const holidayDays = new Set(
    calItems.filter((c) => c.kind === 'holiday' && c.isTemplate).map((c) => c.day)
  );

  const sessByDate = new Map<string, Session[]>();
  const earliestRegularSessBySubj = new Map<string, string>();
  let earliestRegularDate: string | null = null;

  for (const s of sessions) {
    const arr = sessByDate.get(s.date) ?? [];
    arr.push(s);
    sessByDate.set(s.date, arr);
    if (s.type === 'regular') {
      const prevMin = earliestRegularSessBySubj.get(s.subjectId);
      if (!prevMin || s.date < prevMin) earliestRegularSessBySubj.set(s.subjectId, s.date);
      if (!earliestRegularDate || s.date < earliestRegularDate) earliestRegularDate = s.date;
    }
  }

  // Track when each subject became active using createdAt or earliest *regular* session (never a one-off extra class)
  const subjectStartById = new Map<string, string>();
  for (const subj of subjects) {
    const createdIso = toLocalDateFromUnknown(subj.createdAt);
    const firstRegIso = earliestRegularSessBySubj.get(subj.id);
    let start = createdIso || firstRegIso || todayIso;
    if (firstRegIso && firstRegIso < start) start = firstRegIso;
    if (start > todayIso) start = todayIso;
    subjectStartById.set(subj.id, start);
  }

  const semCreatedIso = toLocalDateFromUnknown(semesterCreatedAt);
  let semesterStartDate = semCreatedIso || todayIso;
  if (earliestRegularDate && earliestRegularDate < semesterStartDate) {
    semesterStartDate = earliestRegularDate;
  }
  for (const c of calItems) {
    if (!c.isTemplate && c.date && c.date < semesterStartDate && c.date <= todayIso) {
      semesterStartDate = c.date;
    }
  }
  if (semesterStartDate > todayIso) semesterStartDate = todayIso;

  const makeCell = (d: Date): HeatmapCell => {
    const iso = toIsoDate(d);
    const dayIdx = toMonDayIndex(d);
    const isToday = iso === todayIso;
    const isFuture = iso > todayIso;
    const isHoliday =
      !workingDayOverrides.has(iso) &&
      (holidayDates.has(iso) || (holidayDays.has(dayIdx) && (isFuture || iso >= semesterStartDate)));
    const labsCount = calItems.filter(
      (item) =>
        item.kind === 'lab' &&
        !isCalItemSkippedOnDate(item, iso) &&
        ((!item.isTemplate && item.date === iso) || (isToday && item.isTemplate && item.day === dayIdx))
    ).length;

    if (isFuture) {
      return {
        date: iso,
        dayNum: d.getDate(),
        label: formatDayDateLabel(iso),
        state: isHoliday ? 'holiday' : 'future',
        isHoliday,
        isToday: false,
        isFuture: true,
        totalExpected: 0,
        updatedCount: 0,
        pendingClasses: 0,
        p: 0,
        a: 0,
        c: 0,
        tasksDone: 0,
        tasksTotal: 0,
        labsCount,
      };
    }

    const daySessions = sessByDate.get(iso) ?? [];
    let p = 0;
    let a = 0;
    let c = 0;
    for (const s of daySessions) {
      if (s.status === 'P') p++;
      else if (s.status === 'A') a++;
      else if (s.status === 'C') c++;
    }

    const dateSpecificTasks = calItems.filter(
      (item) => item.kind === 'task' && !item.isTemplate && item.date === iso
    );
    const templateTasksToday = isToday
      ? calItems.filter(
          (item) =>
            item.kind === 'task' &&
            item.isTemplate &&
            item.day === dayIdx &&
            !isCalItemSkippedOnDate(item, iso)
        )
      : [];
    const tasks = [...dateSpecificTasks, ...templateTasksToday];
    const tasksTotal = tasks.length;
    const tasksDone = tasks.filter((t) => isCalItemDoneOnDate(t, iso)).length;

    const hasLoggedPAC = daySessions.some(
      (s) => s.status === 'P' || s.status === 'A' || s.status === 'C'
    );
    const inSemesterWindow = isWithinSemester(iso, semesterWindow);

    if (!inSemesterWindow && !hasLoggedPAC) {
      return {
        date: iso,
        dayNum: d.getDate(),
        label: formatDayDateLabel(iso),
        state: 'outside',
        isHoliday: false,
        isToday,
        isFuture: false,
        totalExpected: 0,
        updatedCount: 0,
        pendingClasses: 0,
        p: 0,
        a: 0,
        c: 0,
        tasksDone: 0,
        tasksTotal: 0,
        labsCount,
      };
    }

    const regKeys = new Set<string>();
    let regUpdated = 0;
    for (const subj of subjects) {
      const slots = (subj.schedule || []).filter((sl) => sl.day === dayIdx);
      if (slots.length === 0) continue;
      const subjStart = subjectStartById.get(subj.id) || todayIso;
      for (const sl of slots) {
        const key = buildRegularSessionKey(subj.id, iso, sl.startTime);
        const match = daySessions.find((s) => s.id === key);
        const appliesToDate = inSemesterWindow && (isToday || Boolean(match) || iso >= subjStart);
        if (!appliesToDate) continue;
        regKeys.add(key);
        if (match && match.status !== 'U') regUpdated++;
      }
    }

    const extraSessions = daySessions.filter((s) => !regKeys.has(s.id));
    const extraUpdated = extraSessions.filter((s) => s.status !== 'U').length;
    const pendingClasses = inSemesterWindow
      ? Math.max(0, regKeys.size - regUpdated) + Math.max(0, extraSessions.length - extraUpdated)
      : 0;
    const totalExpected = regKeys.size + extraSessions.length + tasksTotal;
    const updatedCount = regUpdated + extraUpdated + tasksDone;
    const hasExplicitActivity = daySessions.length > 0 || dateSpecificTasks.length > 0 || isHoliday;

    let state: HeatmapState;
    if (isHoliday) {
      state = 'holiday';
    } else if (!isToday && !hasExplicitActivity && iso < semesterStartDate) {
      state = 'before';
    } else if (totalExpected === 0) {
      state = 'free';
    } else if (updatedCount >= totalExpected) {
      state = 'complete';
    } else if (updatedCount > 0) {
      state = 'partial';
    } else {
      state = 'missed';
    }

    return {
      date: iso,
      dayNum: d.getDate(),
      label: formatDayDateLabel(iso),
      state,
      isHoliday,
      isToday,
      isFuture: false,
      totalExpected,
      updatedCount,
      pendingClasses,
      p,
      a,
      c,
      tasksDone,
      tasksTotal,
      labsCount,
    };
  };

  const months: HeatmapMonth[] = [];
  const allCells: HeatmapCell[] = [];

  for (let mOffset = monthsCount - 1; mOffset >= 0; mOffset--) {
    const first = new Date(today.getFullYear(), today.getMonth() - mOffset, 1);
    const year = first.getFullYear();
    const month = first.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startPad = toMonDayIndex(first); // 0=Mon..6=Sun

    const weeks: (HeatmapCell | null)[][] = [];
    let currentWeek: (HeatmapCell | null)[] = Array.from({ length: startPad }, () => null);

    for (let day = 1; day <= daysInMonth; day++) {
      const cell = makeCell(new Date(year, month, day));
      allCells.push(cell);
      currentWeek.push(cell);
      if (currentWeek.length === 7) {
        weeks.push(currentWeek);
        currentWeek = [];
      }
    }
    if (currentWeek.length > 0) {
      while (currentWeek.length < 7) currentWeek.push(null);
      weeks.push(currentWeek);
    }

    months.push({
      key: `${year}-${String(month + 1).padStart(2, '0')}`,
      label: first.toLocaleDateString('en-US', { month: 'short' }),
      year,
      weeks,
    });
  }

  let streak = 0;
  const pastCells = allCells.filter((c) => !c.isFuture).reverse();
  for (let i = 0; i < pastCells.length; i++) {
    const c = pastCells[i];
    if (c.state === 'complete') streak++;
    else if (c.state === 'holiday' || c.state === 'free') continue;
    else if (i === 0 && c.isToday && (c.state === 'partial' || c.state === 'missed')) continue;
    else break;
  }

  return {
    months,
    cells: allCells,
    streak,
    completeDays: allCells.filter((c) => c.state === 'complete').length,
    partialDays: allCells.filter((c) => c.state === 'partial').length,
    pendingDays: allCells.filter((c) => c.state === 'missed').length,
    holidayDays: allCells.filter((c) => c.isHoliday && !c.isFuture).length,
  };
}

export type HeatmapRangeMode = 'current' | number;

/**
 * Builds a LeetCode-style full-year heatmap grid (53 uniform Mon..Sun week columns):
 * - 'current': rolling last 1 year ending on this week's Sunday (365+ days back from today)
 * - number (e.g. 2026, 2025): full calendar year Jan 1 – Dec 31 aligned Mon..Sun
 * Preserves all streak, backfill, free, holiday, lab, and regular-session-only start rules.
 */
export function buildYearlyHeatmap(
  subjects: Subject[],
  sessions: Session[],
  calItems: CalItem[],
  semesterCreatedAt?: unknown,
  rangeMode: HeatmapRangeMode = 'current',
  semesterWindow?: Pick<Semester, 'startDate' | 'endDate'> | null
): {
  months: HeatmapMonth[];
  cells: HeatmapCell[];
  availableYears: number[];
  streak: number;
  completeDays: number;
  partialDays: number;
  pendingDays: number;
  holidayDays: number;
} {
  const today = new Date();
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth();
  const todayIso = toIsoDate(today);

  // Determine available calendar years from semester, sessions, and non-template calItems
  const yearSet = new Set<number>([todayYear]);
  const addYearFromIso = (iso: string | null | undefined) => {
    if (!iso || !/^\d{4}-/.test(iso)) return;
    const yr = Number(iso.slice(0, 4));
    if (Number.isInteger(yr) && yr >= 2020 && yr <= todayYear) yearSet.add(yr);
  };
  addYearFromIso(toLocalDateFromUnknown(semesterCreatedAt));
  for (const s of sessions) addYearFromIso(s.date);
  for (const c of calItems) {
    if (!c.isTemplate) addYearFromIso(c.date);
  }
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);

  const holidayDates = new Set(
    calItems
      .filter((c) => c.kind === 'holiday' && !c.isTemplate && c.date && c.subtitle !== WORKING_DAY_OVERRIDE_SUBTITLE)
      .map((c) => c.date as string)
  );
  const workingDayOverrides = new Set(
    calItems
      .filter((c) => c.kind === 'holiday' && !c.isTemplate && c.date && c.subtitle === WORKING_DAY_OVERRIDE_SUBTITLE)
      .map((c) => c.date as string)
  );
  const holidayDays = new Set(
    calItems.filter((c) => c.kind === 'holiday' && c.isTemplate).map((c) => c.day)
  );

  const sessByDate = new Map<string, Session[]>();
  const earliestRegularSessBySubj = new Map<string, string>();
  let earliestRegularDate: string | null = null;

  for (const s of sessions) {
    const arr = sessByDate.get(s.date) ?? [];
    arr.push(s);
    sessByDate.set(s.date, arr);
    if (s.type === 'regular') {
      const prevMin = earliestRegularSessBySubj.get(s.subjectId);
      if (!prevMin || s.date < prevMin) earliestRegularSessBySubj.set(s.subjectId, s.date);
      if (!earliestRegularDate || s.date < earliestRegularDate) earliestRegularDate = s.date;
    }
  }

  // Track when each subject became active using createdAt or earliest *regular* session (never a one-off extra class)
  const subjectStartById = new Map<string, string>();
  for (const subj of subjects) {
    const createdIso = toLocalDateFromUnknown(subj.createdAt);
    const firstRegIso = earliestRegularSessBySubj.get(subj.id);
    let start = createdIso || firstRegIso || todayIso;
    if (firstRegIso && firstRegIso < start) start = firstRegIso;
    if (start > todayIso) start = todayIso;
    subjectStartById.set(subj.id, start);
  }

  const semCreatedIso = toLocalDateFromUnknown(semesterCreatedAt);
  let semesterStartDate = semCreatedIso || todayIso;
  if (earliestRegularDate && earliestRegularDate < semesterStartDate) {
    semesterStartDate = earliestRegularDate;
  }
  for (const c of calItems) {
    if (!c.isTemplate && c.date && c.date < semesterStartDate && c.date <= todayIso) {
      semesterStartDate = c.date;
    }
  }
  if (semesterStartDate > todayIso) semesterStartDate = todayIso;

  const makeCell = (d: Date): HeatmapCell => {
    const iso = toIsoDate(d);
    const dayIdx = toMonDayIndex(d);
    const isToday = iso === todayIso;
    const isHoliday =
      !workingDayOverrides.has(iso) &&
      (holidayDates.has(iso) || (holidayDays.has(dayIdx) && iso >= semesterStartDate));
    const labsCount = calItems.filter(
      (item) =>
        item.kind === 'lab' &&
        !isCalItemSkippedOnDate(item, iso) &&
        ((!item.isTemplate && item.date === iso) || (isToday && item.isTemplate && item.day === dayIdx))
    ).length;

    const daySessions = sessByDate.get(iso) ?? [];
    let p = 0;
    let a = 0;
    let c = 0;
    for (const s of daySessions) {
      if (s.status === 'P') p++;
      else if (s.status === 'A') a++;
      else if (s.status === 'C') c++;
    }

    const dateSpecificTasks = calItems.filter(
      (item) => item.kind === 'task' && !item.isTemplate && item.date === iso
    );
    const templateTasksToday = isToday
      ? calItems.filter(
          (item) =>
            item.kind === 'task' &&
            item.isTemplate &&
            item.day === dayIdx &&
            !isCalItemSkippedOnDate(item, iso)
        )
      : [];
    const tasks = [...dateSpecificTasks, ...templateTasksToday];
    const tasksTotal = tasks.length;
    const tasksDone = tasks.filter((t) => isCalItemDoneOnDate(t, iso)).length;

    const hasLoggedPAC = daySessions.some(
      (s) => s.status === 'P' || s.status === 'A' || s.status === 'C'
    );
    const inSemesterWindow = isWithinSemester(iso, semesterWindow);

    if (!inSemesterWindow && !hasLoggedPAC) {
      return {
        date: iso,
        dayNum: d.getDate(),
        label: formatDayDateLabel(iso),
        state: 'outside',
        isHoliday: false,
        isToday,
        isFuture: false,
        totalExpected: 0,
        updatedCount: 0,
        pendingClasses: 0,
        p: 0,
        a: 0,
        c: 0,
        tasksDone: 0,
        tasksTotal: 0,
        labsCount,
      };
    }

    const regKeys = new Set<string>();
    let regUpdated = 0;
    for (const subj of subjects) {
      const slots = (subj.schedule || []).filter((sl) => sl.day === dayIdx);
      if (slots.length === 0) continue;
      const subjStart = subjectStartById.get(subj.id) || todayIso;
      for (const sl of slots) {
        const key = buildRegularSessionKey(subj.id, iso, sl.startTime);
        const match = daySessions.find((s) => s.id === key);
        const appliesToDate = inSemesterWindow && (isToday || Boolean(match) || iso >= subjStart);
        if (!appliesToDate) continue;
        regKeys.add(key);
        if (match && match.status !== 'U') regUpdated++;
      }
    }

    const extraSessions = daySessions.filter((s) => !regKeys.has(s.id));
    const extraUpdated = extraSessions.filter((s) => s.status !== 'U').length;
    const pendingClasses = inSemesterWindow
      ? Math.max(0, regKeys.size - regUpdated) + Math.max(0, extraSessions.length - extraUpdated)
      : 0;
    const totalExpected = regKeys.size + extraSessions.length + tasksTotal;
    const updatedCount = regUpdated + extraUpdated + tasksDone;
    const hasExplicitActivity = daySessions.length > 0 || dateSpecificTasks.length > 0 || isHoliday;

    let state: HeatmapState;
    if (isHoliday) {
      state = 'holiday';
    } else if (!isToday && !hasExplicitActivity && iso < semesterStartDate) {
      state = 'before';
    } else if (totalExpected === 0) {
      state = 'free';
    } else if (updatedCount >= totalExpected) {
      state = 'complete';
    } else if (updatedCount > 0) {
      state = 'partial';
    } else {
      state = 'missed';
    }

    return {
      date: iso,
      dayNum: d.getDate(),
      label: formatDayDateLabel(iso),
      state,
      isHoliday,
      isToday,
      isFuture: false,
      totalExpected,
      updatedCount,
      pendingClasses,
      p,
      a,
      c,
      tasksDone,
      tasksTotal,
      labsCount,
    };
  };

  // Build 12 distinct LeetCode-style month clusters (never a continuous ribbon, zero boxes for future dates)
  const monthTargets: { year: number; month: number }[] = [];
  if (rangeMode === 'current') {
    for (let mOffset = 11; mOffset >= 0; mOffset--) {
      const first = new Date(todayYear, todayMonth - mOffset, 1);
      monthTargets.push({ year: first.getFullYear(), month: first.getMonth() });
    }
  } else {
    for (let month = 0; month < 12; month++) {
      monthTargets.push({ year: rangeMode, month });
    }
  }

  const months: HeatmapMonth[] = [];
  const allCells: HeatmapCell[] = [];

  for (const { year, month } of monthTargets) {
    const first = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startPad = toMonDayIndex(first); // 0=Mon..6=Sun

    const weeks: (HeatmapCell | null)[][] = [];
    let currentWeek: (HeatmapCell | null)[] = Array.from({ length: startPad }, () => null);
    let hasAnyDay = false;

    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      const iso = toIsoDate(d);
      if (iso > todayIso) {
        // Strictly omit boxes for dates that haven't happened yet
        currentWeek.push(null);
      } else {
        const cell = makeCell(d);
        allCells.push(cell);
        currentWeek.push(cell);
        hasAnyDay = true;
      }
      if (currentWeek.length === 7) {
        weeks.push(currentWeek);
        currentWeek = [];
      }
    }
    if (currentWeek.length > 0) {
      while (currentWeek.length < 7) currentWeek.push(null);
      weeks.push(currentWeek);
    }

    // Trim completely empty trailing week columns (e.g. remaining future weeks in current month)
    while (weeks.length > 0 && weeks[weeks.length - 1].every((c) => c === null)) {
      weeks.pop();
    }

    if (!hasAnyDay || weeks.length === 0) continue;

    months.push({
      key: `${year}-${String(month + 1).padStart(2, '0')}`,
      label: first.toLocaleDateString('en-US', { month: 'short' }),
      year,
      weeks,
    });
  }

  let streak = 0;
  const pastCells = [...allCells].reverse();
  for (let i = 0; i < pastCells.length; i++) {
    const c = pastCells[i];
    if (c.state === 'complete') streak++;
    else if (c.state === 'holiday' || c.state === 'free') continue;
    else if (i === 0 && c.isToday && (c.state === 'partial' || c.state === 'missed')) continue;
    else break;
  }

  return {
    months,
    cells: allCells,
    availableYears,
    streak,
    completeDays: allCells.filter((c) => c.state === 'complete').length,
    partialDays: allCells.filter((c) => c.state === 'partial').length,
    pendingDays: allCells.filter((c) => c.state === 'missed').length,
    holidayDays: allCells.filter((c) => c.isHoliday).length,
  };
}

export function buildBinaryHeatmap(sessions: Session[], daysCount = 70) {
  const byDate = new Map<string, { p: number; a: number; c: number }>();
  for (const s of sessions) {
    if (s.status === 'U') continue;
    const cur = byDate.get(s.date) ?? { p: 0, a: 0, c: 0 };
    if (s.status === 'P') cur.p++;
    else if (s.status === 'A') cur.a++;
    else if (s.status === 'C') cur.c++;
    byDate.set(s.date, cur);
  }
  const today = new Date();
  const cells: {
    date: string;
    label: string;
    marked: boolean;
    p: number;
    a: number;
    c: number;
    isToday: boolean;
  }[] = [];

  for (let i = daysCount - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    const iso = toIsoDate(d);
    const counts = byDate.get(iso) ?? { p: 0, a: 0, c: 0 };
    const marked = counts.p + counts.a + counts.c > 0;
    cells.push({
      date: iso,
      label: formatDayDateLabel(iso),
      marked,
      p: counts.p,
      a: counts.a,
      c: counts.c,
      isToday: i === 0,
    });
  }
  const markedDays = cells.filter((c) => c.marked).length;
  return { cells, markedDays };
}

export function sanitizeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const trimmed = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${trimmed.replace(/"/g, '""')}"`;
}

export function buildSketchExportCsv(
  subjects: Subject[],
  sessions: Session[],
  semesters: Semester[] = []
): string {
  const validSemesters = semesters.filter((s) => s.status !== 'bin');
  const semById = new Map(validSemesters.map((s) => [s.id, s]));
  const hasSemFilter = semesters.length > 0;

  const validSubjects = hasSemFilter
    ? subjects.filter((subj) => Boolean(subj.semId && semById.has(subj.semId)))
    : subjects;
  const subjectById = new Map(validSubjects.map((s) => [s.id, s]));
  const validSessions = hasSemFilter
    ? sessions.filter((sess) => subjectById.has(sess.subjectId))
    : sessions;

  const lines: string[] = [];
  lines.push(
    ['Semester', 'Subject', 'Code', 'Attended', 'Total', 'Cancelled', 'Percentage', 'Target']
      .map(sanitizeCsvCell)
      .join(',')
  );
  for (const subj of validSubjects) {
    const st = computeSubjectStats(subj, validSessions);
    const semName = (subj.semId && semById.get(subj.semId)?.name) || '';
    lines.push(
      [
        semName,
        subj.name,
        subj.code || '',
        st.attended,
        st.total,
        st.cancelled,
        st.hasData ? `${formatPct(st.percentage)}%` : 'N/A',
        `${st.target}%`,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  }
  lines.push('');
  lines.push(
    ['Date', 'Day', 'Time', 'Semester', 'Subject', 'Type', 'Status', 'Room', 'Note']
      .map(sanitizeCsvCell)
      .join(',')
  );
  const sorted = [...validSessions].sort((a, b) =>
    a.date === b.date ? a.timeSlot.localeCompare(b.timeSlot) : b.date.localeCompare(a.date)
  );
  for (const sess of sorted) {
    const subj = subjectById.get(sess.subjectId);
    const semName =
      (subj?.semId && semById.get(subj.semId)?.name) ||
      (sess.semId && semById.get(sess.semId)?.name) ||
      '';
    lines.push(
      [
        sess.date,
        DAYS[sess.day] || '',
        sess.timeSlot,
        semName,
        subj?.name || sess.subjectId,
        sess.type,
        sess.status,
        sess.room || '',
        sess.note || '',
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  }
  return `\uFEFF${lines.join('\n')}`;
}

export function buildSketchBackupJson(payload: {
  semesters: Semester[];
  subjects: Subject[];
  sessions: Session[];
  calItems: CalItem[];
}): string {
  return JSON.stringify(
    {
      app: 'Smart Attendance Manager',
      version: 3,
      exportedAt: new Date().toISOString(),
      semesters: payload.semesters.map(({ id, name, status, deletedAt, createdAt }) => {
        const createdIso = toIsoTimestampString(createdAt);
        return {
          id,
          name,
          status,
          ...(deletedAt ? { deletedAt } : {}),
          ...(createdIso ? { createdAt: createdIso } : {}),
        };
      }),
      subjects: payload.subjects.map(
        ({
          id,
          semId,
          name,
          code,
          baseA,
          baseT,
          totalClasses,
          presentCount,
          excusedCount,
          targetPercentage,
          schedule,
          createdAt,
        }) => {
          const createdIso = toIsoTimestampString(createdAt);
          return {
            id,
            ...(semId ? { semId } : {}),
            name,
            ...(code ? { code } : {}),
            baseA: typeof baseA === 'number' ? baseA : presentCount,
            baseT: typeof baseT === 'number' ? baseT : totalClasses,
            totalClasses,
            presentCount,
            excusedCount: excusedCount || 0,
            targetPercentage,
            schedule: schedule || [],
            ...(createdIso ? { createdAt: createdIso } : {}),
          };
        }
      ),
      sessions: payload.sessions.map(
        ({ id, semId, subjectId, date, day, timeSlot, endTime, room, type, status, notify, note, createdAt }) => {
          const createdIso = toIsoTimestampString(createdAt);
          return {
            id,
            ...(semId ? { semId } : {}),
            subjectId,
            date,
            day,
            timeSlot,
            ...(endTime ? { endTime } : {}),
            ...(room ? { room } : {}),
            type,
            status,
            notify: Boolean(notify),
            ...(note ? { note } : {}),
            ...(createdIso ? { createdAt: createdIso } : {}),
          };
        }
      ),
      calItems: payload.calItems.map(
        ({
          id,
          semId,
          day,
          date,
          timeSlot,
          kind,
          title,
          subtitle,
          done,
          completedDates,
          skippedDates,
          notify,
          isTemplate,
          createdAt,
        }) => {
          const createdIso = toIsoTimestampString(createdAt);
          return {
            id,
            ...(semId ? { semId } : {}),
            day,
            ...(date ? { date } : {}),
            timeSlot,
            kind,
            title,
            ...(subtitle ? { subtitle } : {}),
            done: Boolean(done),
            ...(Array.isArray(completedDates) && completedDates.length > 0
              ? { completedDates: completedDates.slice(-MAX_TASK_DATE_LIST) }
              : {}),
            ...(Array.isArray(skippedDates) && skippedDates.length > 0
              ? { skippedDates: skippedDates.slice(-MAX_TASK_DATE_LIST) }
              : {}),
            notify: Boolean(notify),
            isTemplate: Boolean(isTemplate),
            ...(createdIso ? { createdAt: createdIso } : {}),
          };
        }
      ),
    },
    null,
    2
  );
}

export function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getInitials(name: string, email?: string | null): string {
  const src = (name || email || 'S').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

export function getFirstName(name: string, email?: string | null): string {
  const cleaned = (name || '').trim();
  if (cleaned) return cleaned.split(/\s+/)[0];
  if (email) return email.split('@')[0];
  return 'Student';
}

export function getGreetingPhrase(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

export function getDaysUntilBinExpiry(deletedAt?: string): number {
  if (!deletedAt) return 30;
  const elapsedDays = Math.floor((Date.now() - Date.parse(deletedAt)) / (1000 * 60 * 60 * 24));
  return Math.max(0, 30 - (Number.isFinite(elapsedDays) ? elapsedDays : 0));
}

export function timeToMinutes(hhmm: string): number {
  const [hStr, mStr] = (hhmm || '00:00').split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function addMinutesHHMM(hhmm: string, mins: number): string {
  const total = Math.min(23 * 60 + 59, Math.max(0, timeToMinutes(hhmm) + mins));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function slotsOverlap(
  aStart: string,
  aEnd: string | undefined,
  bStart: string,
  bEnd: string | undefined
): boolean {
  const as = timeToMinutes(aStart);
  const aeRaw = aEnd ? timeToMinutes(aEnd) : as + 60;
  const ae = aeRaw > as ? aeRaw : as + 60;
  const bs = timeToMinutes(bStart);
  const beRaw = bEnd ? timeToMinutes(bEnd) : bs + 60;
  const be = beRaw > bs ? beRaw : bs + 60;
  return as < be && bs < ae;
}

export const WORKING_DAY_OVERRIDE_SUBTITLE = 'working_day_override';

export function isWorkingDayOverride(calItems: CalItem[], dateIso: string): boolean {
  return calItems.some(
    (c) =>
      c.kind === 'holiday' &&
      !c.isTemplate &&
      c.date === dateIso &&
      c.subtitle === WORKING_DAY_OVERRIDE_SUBTITLE
  );
}

export function isDateOrDayHoliday(calItems: CalItem[], dateIso: string, dayIdx: number): boolean {
  if (isWorkingDayOverride(calItems, dateIso)) return false;
  return calItems.some(
    (c) =>
      c.kind === 'holiday' &&
      ((!c.isTemplate && c.date === dateIso && c.subtitle !== WORKING_DAY_OVERRIDE_SUBTITLE) ||
        (Boolean(c.isTemplate) && c.day === dayIdx))
  );
}

export function normalizeCourseCode(code?: string): string {
  return (code || '').trim().toUpperCase();
}

/** Strict key for deduplicating/matching course codes (uppercase, stripped spaces & hyphens). */
export function normalizeCourseCodeKey(code?: string): string {
  return (code || '').trim().toUpperCase().replace(/[\s-]+/g, '');
}

/**
 * Safely resolves a subject's component tags ('class', 'lab', or both).
 * If `subject.components` is missing/empty (legacy Firestore records), dynamically
 * derives unique types from `subject.schedule` (and optional `sessions`),
 * defaulting to `['class']` only when no `'lab'` entries exist.
 */
export function getSubjectComponents(
  subject?: Pick<Subject, 'components' | 'schedule'> & { id?: string } | null,
  sessions?: Pick<Session, 'subjectId' | 'component'>[]
): SubjectComponent[] {
  const raw = subject?.components;
  if (Array.isArray(raw) && raw.length > 0) {
    const out: SubjectComponent[] = [];
    if (raw.includes('class')) out.push('class');
    if (raw.includes('lab')) out.push('lab');
    if (out.length > 0) return out;
  }

  const derived = new Set<SubjectComponent>();
  if (subject && Array.isArray(subject.schedule)) {
    for (const sl of subject.schedule) {
      if (sl.type === 'lab') derived.add('lab');
      else if (sl.type === 'class') derived.add('class');
    }
  }
  if (subject?.id && Array.isArray(sessions)) {
    for (const s of sessions) {
      if (s.subjectId !== subject.id) continue;
      if (s.component === 'lab') derived.add('lab');
      else if (s.component === 'class') derived.add('class');
    }
  }

  if (derived.size > 0) {
    const out: SubjectComponent[] = [];
    if (derived.has('class')) out.push('class');
    if (derived.has('lab')) out.push('lab');
    return out;
  }

  return ['class'];
}

export function subjectHasBothComponents(
  subject?: (Pick<Subject, 'components' | 'schedule'> & { id?: string }) | null,
  sessions?: Pick<Session, 'subjectId' | 'component'>[]
): boolean {
  const comps = getSubjectComponents(subject, sessions);
  return comps.includes('class') && comps.includes('lab');
}

/**
 * Generates a collision-safe uppercase course code (max 8 chars) from a subject name.
 * Uses word initials plus short trailing letters, appending a numeric suffix if needed.
 */
export function generateCourseCode(
  name: string,
  existingSubjects: Pick<Subject, 'code'>[] = []
): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  let base = '';
  if (words.length === 0) {
    base = 'SUBJ';
  } else if (words.length === 1) {
    base = words[0].slice(0, 6).toUpperCase();
  } else {
    const initials = words.map((w) => w[0]).join('').toUpperCase();
    const lastTail = words[words.length - 1].slice(1, 3).toUpperCase();
    base = (initials + lastTail).slice(0, 8);
    if (base.length < 2) base = words.join('').slice(0, 6).toUpperCase();
  }
  base = base.slice(0, 8) || 'SUBJ';

  const used = new Set(
    existingSubjects.map((s) => normalizeCourseCodeKey(s.code)).filter(Boolean)
  );
  if (!used.has(base)) return base;

  for (let n = 2; n <= 99; n++) {
    const suffix = String(n);
    const candidate = `${base.slice(0, 8 - suffix.length)}${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
  return base;
}

/**
 * Computes attendance stats filtered by component ('class' | 'lab' | 'combined').
 * For 'combined', delegates directly to computeSubjectStats.
 */
export function computeSubjectStatsByComponent(
  subject: Subject,
  sessions: Session[],
  filter: 'class' | 'lab' | 'combined'
): SubjectStats {
  if (filter === 'combined') return computeSubjectStats(subject, sessions);

  const comps = getSubjectComponents(subject);
  const { baseA: subjBaseA, baseT: subjBaseT } = subjectBaseCounts(subject);
  const includeBase = filter === 'class' ? comps.includes('class') : !comps.includes('class');
  const baseA = includeBase ? subjBaseA : 0;
  const baseT = includeBase ? subjBaseT : 0;

  const subSessions = sessions.filter(
    (s) => s.subjectId === subject.id && (s.component || 'class') === filter
  );
  let pCount = 0;
  let aCount = 0;
  let cCount = 0;
  let uCount = 0;
  for (const s of subSessions) {
    if (s.status === 'P') pCount++;
    else if (s.status === 'A') aCount++;
    else if (s.status === 'C') cCount++;
    else uCount++;
  }
  const attended = baseA + pCount;
  const total = baseT + pCount + aCount;
  const target =
    typeof subject.targetPercentage === 'number' &&
    Number.isFinite(subject.targetPercentage) &&
    subject.targetPercentage >= 1 &&
    subject.targetPercentage <= 100
      ? subject.targetPercentage
      : 75;
  const percentage = total > 0 ? (attended / total) * 100 : 100;
  return {
    attended,
    total,
    cancelled: cCount,
    pending: uCount,
    percentage,
    target,
    baseA,
    baseT,
    hasData: total > 0,
    canSkipCount: canSkip(attended, total, target),
    needMoreCount: needMore(attended, total, target),
  };
}

export function subjectMatchKey(subj: Pick<Subject, 'id' | 'code'>): string {
  const code = normalizeCourseCode(subj.code);
  return code || subj.id;
}

export function findConflictingSubjectIds(subjects: Subject[]): Set<string> {
  const conflictIds = new Set<string>();
  const allSlots: {
    subjectId: string;
    matchKey: string;
    day: number;
    startTime: string;
    endTime: string;
  }[] = [];

  for (const s of subjects) {
    const mk = subjectMatchKey(s);
    for (const sl of s.schedule || []) {
      allSlots.push({
        subjectId: s.id,
        matchKey: mk,
        day: sl.day,
        startTime: sl.startTime,
        endTime: sl.endTime,
      });
    }
  }

  for (let i = 0; i < allSlots.length; i++) {
    for (let j = i + 1; j < allSlots.length; j++) {
      const a = allSlots[i];
      const b = allSlots[j];
      if (a.day !== b.day) continue;
      if (slotsOverlap(a.startTime, a.endTime, b.startTime, b.endTime)) {
        conflictIds.add(a.subjectId);
        conflictIds.add(b.subjectId);
      }
    }
  }

  return conflictIds;
}
