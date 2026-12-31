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
  /** Optional additive YYYY-MM-DD slot start date (defaults to active semester start) */
  startDate?: string;
  /** Optional additive YYYY-MM-DD slot end date (defaults to active semester end) */
  endDate?: string;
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
  /** Optional additive YYYY-MM-DD subject start/end date window (defaults to active semester) */
  startDate?: string;
  endDate?: string;
  /** Optional additive YYYY-MM-DD overrides for Class (lecture) sessions */
  classStartDate?: string;
  classEndDate?: string;
  /** Optional additive YYYY-MM-DD overrides for Lab sessions */
  labStartDate?: string;
  labEndDate?: string;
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
    Array.isArray(item.skippedDates) && item.skippedDates.includes(dateIso)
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

/**
 * A session enriched with virtual-projection metadata so UI views can
 * seamlessly unify persisted Firestore logs with dynamically projected
 * scheduled classes without double-counting or dropping entries.
 */
export interface ProjectedSession extends Session {
  isVirtual?: boolean;
  slotStartTime?: string;
  slotEndTime?: string;
  slotRoom?: string;
}

export interface ProjectSessionsOptions {
  semester?: Pick<Semester, 'startDate' | 'endDate' | 'createdAt'> | null;
  calItems?: CalItem[];
  startDate?: string;
  endDate?: string;
  todayIso?: string;
  includeVirtual?: boolean;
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

/**
 * Single resolution hierarchy for a slot/component's effective `{ startDate, endDate }`:
 * 1. Slot's own `startDate`/`endDate` (Day Editor)
 * 2. Component's range (`classStartDate`/`classEndDate` or `labStartDate`/`labEndDate`)
 * 3. Subject's `startDate`/`endDate`
 * 4. Active semester's `startDate`/`endDate`
 */
export function resolveEffectiveSlotWindow(
  slot?: Partial<Pick<ScheduleSlot, 'startDate' | 'endDate' | 'type'>> | null,
  subject?: Partial<
    Pick<
      Subject,
      | 'startDate'
      | 'endDate'
      | 'classStartDate'
      | 'classEndDate'
      | 'labStartDate'
      | 'labEndDate'
    >
  > | null,
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null
): { startDate?: string; endDate?: string } {
  const isLab = slot?.type === 'lab';
  const compStart = isLab ? subject?.labStartDate : subject?.classStartDate;
  const compEnd = isLab ? subject?.labEndDate : subject?.classEndDate;
  const startDate =
    slot?.startDate || compStart || subject?.startDate || semester?.startDate || undefined;
  const endDate =
    slot?.endDate || compEnd || subject?.endDate || semester?.endDate || undefined;
  return {
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
  };
}

/**
 * Resolves the effective range for a Subject tab (`'class' | 'lab' | 'combined'`).
 */
export function resolveSubjectComponentWindow(
  subject?: Partial<
    Pick<
      Subject,
      | 'startDate'
      | 'endDate'
      | 'classStartDate'
      | 'classEndDate'
      | 'labStartDate'
      | 'labEndDate'
    >
  > | null,
  component: 'class' | 'lab' | 'combined' = 'combined',
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null
): { startDate?: string; endDate?: string } {
  if (component === 'class' || component === 'lab') {
    return resolveEffectiveSlotWindow({ type: component }, subject, semester);
  }
  const startDate = subject?.startDate || semester?.startDate || undefined;
  const endDate = subject?.endDate || semester?.endDate || undefined;
  return {
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
  };
}

/**
 * Derives clean Subject / Class / Lab date windows from active `components`.
 * - Ignores and clears any range for unchecked components.
 * - Omits component dates that equal the semester default.
 * - Derives subject-level `startDate`/`endDate` as min start / max end of active
 *   component ranges (omitted when equal to semester default).
 */
export function deriveSubjectDateRanges(
  components: SubjectComponent[],
  input: {
    classStartDate?: string;
    classEndDate?: string;
    labStartDate?: string;
    labEndDate?: string;
  },
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null
): {
  startDate?: string;
  endDate?: string;
  classStartDate?: string;
  classEndDate?: string;
  labStartDate?: string;
  labEndDate?: string;
} {
  const semStart = semester?.startDate || undefined;
  const semEnd = semester?.endDate || undefined;
  const hasClass = components.includes('class');
  const hasLab = components.includes('lab');
  const clean = (v?: string) => (v && v.trim() ? v.trim() : undefined);

  const cStartRaw = hasClass ? clean(input.classStartDate) : undefined;
  const cEndRaw = hasClass ? clean(input.classEndDate) : undefined;
  const lStartRaw = hasLab ? clean(input.labStartDate) : undefined;
  const lEndRaw = hasLab ? clean(input.labEndDate) : undefined;

  const classStartDate = cStartRaw && cStartRaw !== semStart ? cStartRaw : undefined;
  const classEndDate = cEndRaw && cEndRaw !== semEnd ? cEndRaw : undefined;
  const labStartDate = lStartRaw && lStartRaw !== semStart ? lStartRaw : undefined;
  const labEndDate = lEndRaw && lEndRaw !== semEnd ? lEndRaw : undefined;

  const activeStarts: string[] = [];
  const activeEnds: string[] = [];
  if (hasClass) {
    if (cStartRaw || semStart) activeStarts.push(cStartRaw || semStart!);
    if (cEndRaw || semEnd) activeEnds.push(cEndRaw || semEnd!);
  }
  if (hasLab) {
    if (lStartRaw || semStart) activeStarts.push(lStartRaw || semStart!);
    if (lEndRaw || semEnd) activeEnds.push(lEndRaw || semEnd!);
  }

  const minStart = activeStarts.length > 0 ? activeStarts.reduce((a, b) => (a < b ? a : b)) : undefined;
  const maxEnd = activeEnds.length > 0 ? activeEnds.reduce((a, b) => (a > b ? a : b)) : undefined;

  return {
    startDate: minStart && minStart !== semStart ? minStart : undefined,
    endDate: maxEnd && maxEnd !== semEnd ? maxEnd : undefined,
    classStartDate,
    classEndDate,
    labStartDate,
    labEndDate,
  };
}

/** Compact local short date range label, e.g. `Aug 4 – Oct 30`. */
export function formatShortDateRange(
  window?: { startDate?: string; endDate?: string } | null
): string {
  if (!window) return '';
  if (window.startDate && window.endDate) {
    return `${formatShortDate(window.startDate)} – ${formatShortDate(window.endDate)}`;
  }
  if (window.startDate) return `From ${formatShortDate(window.startDate)}`;
  if (window.endDate) return `Until ${formatShortDate(window.endDate)}`;
  return '';
}

/**
 * Returns a concise custom date-range label for a Subject card ONLY when the
 * subject (or its Class/Lab component) differs from the semester default window.
 */
export function getSubjectCustomRangeLabel(
  subject?: Subject | null,
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null,
  sessions?: Pick<Session, 'subjectId' | 'component'>[]
): string | null {
  if (!subject) return null;
  const semStart = semester?.startDate || undefined;
  const semEnd = semester?.endDate || undefined;
  const differs = (w: { startDate?: string; endDate?: string }) =>
    (w.startDate || undefined) !== semStart || (w.endDate || undefined) !== semEnd;

  const classWin = resolveEffectiveSlotWindow({ type: 'class' }, subject, semester);
  const labWin = resolveEffectiveSlotWindow({ type: 'lab' }, subject, semester);
  const comps = getSubjectComponents(subject, sessions);
  const hasBoth = comps.includes('class') && comps.includes('lab');
  const classDiff = differs(classWin);
  const labDiff = differs(labWin);

  if (hasBoth) {
    if (!classDiff && !labDiff) return null;
    if (
      classWin.startDate === labWin.startDate &&
      classWin.endDate === labWin.endDate
    ) {
      return formatShortDateRange(classWin);
    }
    const parts: string[] = [];
    if (classDiff) parts.push(`Class: ${formatShortDateRange(classWin)}`);
    if (labDiff) parts.push(`Lab: ${formatShortDateRange(labWin)}`);
    return parts.join(' · ');
  }

  const singleWin = comps[0] === 'lab' ? labWin : classWin;
  return differs(singleWin) ? formatShortDateRange(singleWin) : null;
}

/**
 * Always returns the active date-range label for a Subject's active component(s)
 * (`Class` / `Lab`), even when equal to the semester default window.
 */
export function getSubjectActiveRangeLabel(
  subject?: Subject | null,
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null,
  sessions?: Pick<Session, 'subjectId' | 'component'>[]
): string | null {
  if (!subject) return null;
  const classWin = resolveEffectiveSlotWindow({ type: 'class' }, subject, semester);
  const labWin = resolveEffectiveSlotWindow({ type: 'lab' }, subject, semester);
  const comps = getSubjectComponents(subject, sessions);
  const hasBoth = comps.includes('class') && comps.includes('lab');
  if (hasBoth) {
    if (
      classWin.startDate === labWin.startDate &&
      classWin.endDate === labWin.endDate
    ) {
      return formatShortDateRange(classWin) || null;
    }
    const parts: string[] = [];
    const cLabel = formatShortDateRange(classWin);
    const lLabel = formatShortDateRange(labWin);
    if (cLabel) parts.push(`Class: ${cLabel}`);
    if (lLabel) parts.push(`Lab: ${lLabel}`);
    return parts.length > 0 ? parts.join(' · ') : null;
  }
  const singleWin = comps[0] === 'lab' ? labWin : classWin;
  return formatShortDateRange(singleWin) || null;
}

/**
 * Computes the safe recurring-slot update when stopping a weekly slot from `stopFromDate`.
 * Sets `endDate` to the calendar day before `stopFromDate` so earlier history & heatmap
 * remain intact. Returns `action: 'remove'` when `stopFromDate` is on or before the slot start.
 */
export function stopSlotFromDate(
  slot: Pick<ScheduleSlot, 'startDate' | 'endDate' | 'type'>,
  stopFromDate: string,
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null,
  subject?: Partial<
    Pick<
      Subject,
      | 'startDate'
      | 'endDate'
      | 'classStartDate'
      | 'classEndDate'
      | 'labStartDate'
      | 'labEndDate'
    >
  > | null
): { action: 'remove' } | { action: 'update'; endDate: string } {
  const eff = resolveEffectiveSlotWindow(slot, subject, semester);
  if (eff.startDate && stopFromDate <= eff.startDate) {
    return { action: 'remove' };
  }
  const dayBefore = toIsoDate(addDays(parseIsoDate(stopFromDate), -1));
  if (eff.startDate && dayBefore < eff.startDate) {
    return { action: 'remove' };
  }
  const clampedEnd =
    semester?.endDate && dayBefore > semester.endDate ? semester.endDate : dayBefore;
  return { action: 'update', endDate: clampedEnd };
}

/**
 * Pure YYYY-MM-DD range check for an individual weekly slot using the single
 * resolution hierarchy (`slot` > `component` > `subject` > `semester`),
 * still clamped strictly within the semester window.
 */
export function isWithinSlotRange(
  dateStr: string,
  slot: Pick<ScheduleSlot, 'startDate' | 'endDate' | 'type'>,
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null,
  subject?: Partial<
    Pick<
      Subject,
      | 'startDate'
      | 'endDate'
      | 'classStartDate'
      | 'classEndDate'
      | 'labStartDate'
      | 'labEndDate'
    >
  > | null
): boolean {
  if (!isWithinSemester(dateStr, semester)) return false;
  const eff = resolveEffectiveSlotWindow(slot, subject, semester);
  if (eff.startDate && dateStr < eff.startDate) return false;
  if (eff.endDate && dateStr > eff.endDate) return false;
  return true;
}

/**
 * Finds persisted **marked** (`P` / `A` / `C`) sessions belonging to a subject
 * that fall outside proposed Subject / Class / Lab date ranges.
 * Each session is checked against its own component (`class` vs `lab`) window.
 * Never includes unlogged `U` docs, skipped markers, or Tasks.
 */
export function findSubjectOutOfRangeMarkedSessions(
  subjectId: string,
  nextRanges: Partial<
    Pick<
      Subject,
      | 'startDate'
      | 'endDate'
      | 'classStartDate'
      | 'classEndDate'
      | 'labStartDate'
      | 'labEndDate'
    >
  >,
  sessions: Session[],
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null
): Session[] {
  return sessions.filter((s) => {
    if (s.subjectId !== subjectId) return false;
    if (isSkippedRegularSession(s) || s.status === 'U') return false;
    const comp: SubjectComponent = s.component === 'lab' ? 'lab' : 'class';
    const eff = resolveEffectiveSlotWindow({ type: comp }, nextRanges, semester);
    const dateKey = normalizeLocalDateKey(s.date) || s.date;
    return !isWithinSemester(dateKey, eff);
  });
}

/**
 * Validates whether a session date is within both the semester window and the
 * subject/component's effective window (`resolveEffectiveSlotWindow`).
 * Returns a human-readable error message when blocked, or `null` when valid.
 */
export function validateSessionDateInWindow(
  dateIso: string,
  component: SubjectComponent,
  subject?: Partial<
    Pick<
      Subject,
      | 'name'
      | 'startDate'
      | 'endDate'
      | 'classStartDate'
      | 'classEndDate'
      | 'labStartDate'
      | 'labEndDate'
    >
  > | null,
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null
): string | null {
  if (!dateIso) return 'Please pick a valid date.';
  if (semester && !isWithinSemester(dateIso, semester)) {
    const rangeLabel = formatSemesterWindowLabel(semester);
    return `You are outside the semester range (${rangeLabel}).`;
  }
  if (subject) {
    const eff = resolveEffectiveSlotWindow({ type: component }, subject, semester);
    if (!isWithinSemester(dateIso, eff)) {
      const compLabel = component === 'lab' ? 'Lab' : 'Class';
      const rangeLabel = formatShortDateRange(eff);
      return `Cannot add: date is outside ${subject.name || 'subject'} ${compLabel} range (${rangeLabel}).`;
    }
  }
  return null;
}

/**
 * Finds persisted **marked** (`P` / `A` / `C`) regular sessions belonging to a
 * specific weekly slot that fall outside a proposed `[startDate, endDate]` range.
 * Never includes unlogged `U` docs, skipped markers, or Tasks.
 */
export function findSlotOutOfRangeMarkedSessions(
  subjectId: string,
  day: number,
  slotStartTime: string,
  sessions: Session[],
  nextRange: Pick<ScheduleSlot, 'startDate' | 'endDate'>,
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null
): Session[] {
  if (!nextRange.startDate && !nextRange.endDate) return [];
  return sessions.filter((s) => {
    if (s.subjectId !== subjectId || s.type !== 'regular') return false;
    if (isSkippedRegularSession(s) || s.status === 'U') return false;
    if (s.day !== day) return false;
    const canonId = buildRegularSessionKey(subjectId, s.date, slotStartTime);
    if (s.id !== canonId && s.timeSlot !== slotStartTime) return false;
    const dateKey = normalizeLocalDateKey(s.date) || s.date;
    return !isWithinSlotRange(dateKey, nextRange, semester);
  });
}

/**
 * Formats a semester window into a readable local date range label,
 * e.g. `Aug 4, 2026 – Nov 30, 2026`.
 */
export function formatSemesterWindowLabel(
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null
): string {
  if (!semester) return '';
  const fmt = (iso: string) =>
    parseIsoDate(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  if (semester.startDate && semester.endDate) {
    return `${fmt(semester.startDate)} – ${fmt(semester.endDate)}`;
  }
  if (semester.startDate) return `From ${fmt(semester.startDate)}`;
  if (semester.endDate) return `Until ${fmt(semester.endDate)}`;
  return '';
}

export const SKIPPED_REGULAR_SESSION_NOTE = '__skipped_regular_slot__';

export type HolidayCancelScope = 'pending_regular' | 'pending_all' | 'overwrite_all';

export interface HolidayCancelPlan {
  /** Existing persisted sessions to update to status 'C' */
  toUpdate: Session[];
  /** Newly materialized regular sessions to create with status 'C' */
  toCreate: Session[];
  /** Tasks to mark as completed on `dateIso` when `markTasksCompleted` is ON (never deleted or hidden) */
  tasksToComplete: CalItem[];
  /** Legacy alias kept for compatibility (always empty unless legacy `includeTasks` skip is explicitly requested) */
  tasksToSkip: CalItem[];
}

/**
 * Computes the exact session updates/creates and optional task completions for a Holiday action on `dateIso`.
 * - `target`: `'regular' | 'all'` (defaults derived from legacy `scope`).
 * - `keepMarked`: defaults `true` — preserves already-marked `P`/`A`/`C` sessions when `true`,
 *   overwrites `P`/`A` to `C` when `false`.
 * - `markTasksCompleted`: defaults `false` — when `true`, checks pending tasks on `dateIso`
 *   as completed (never deletes or hides tasks).
 */
export function computeHolidayCancelPlan(input: {
  ownerId: string;
  semId?: string;
  dateIso: string;
  scope?: HolidayCancelScope;
  target?: 'regular' | 'all';
  keepMarked?: boolean;
  markTasksCompleted?: boolean;
  subjects: Subject[];
  sessions: Session[];
  calItems?: CalItem[];
  /** @deprecated Prefer `markTasksCompleted` (checks tasks instead of hiding/skipping them). */
  includeTasks?: boolean;
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null;
}): HolidayCancelPlan {
  const {
    ownerId,
    semId,
    dateIso,
    scope,
    subjects,
    sessions,
    calItems = [],
    includeTasks = false,
    semester,
  } = input;
  const effectiveTarget: 'regular' | 'all' =
    input.target ?? (scope === 'pending_all' || scope === 'overwrite_all' ? 'all' : 'regular');
  const overwrite =
    input.keepMarked !== undefined ? !input.keepMarked : scope === 'overwrite_all';
  const markTasksCompleted = Boolean(input.markTasksCompleted);
  const dayIdx = toMonDayIndex(parseIsoDate(dateIso));
  const daySessions = sessions.filter(
    (s) =>
      (!semId || s.semId === semId) &&
      (normalizeLocalDateKey(s.date) || s.date) === dateIso &&
      !isSkippedRegularSession(s)
  );
  const allDayRaw = sessions.filter(
    (s) => (!semId || s.semId === semId) && (normalizeLocalDateKey(s.date) || s.date) === dateIso
  );
  const matchedIds = new Set<string>();
  const toUpdate: Session[] = [];
  const toCreate: Session[] = [];

  for (const subj of subjects) {
    const defaultComp: SubjectComponent = getSubjectComponents(subj, sessions)[0] || 'class';
    const slots = (subj.schedule || []).filter((sl) => sl.day === dayIdx);
    for (const sl of slots) {
      if (!isWithinSlotRange(dateIso, sl, semester, subj)) continue;
      const existing = matchSessionToSlot(subj.id, dateIso, sl, allDayRaw, matchedIds);
      if (existing) {
        if (isSkippedRegularSession(existing)) continue;
        if (existing.status === 'C') continue;
        if (!overwrite && existing.status !== 'U') continue;
        toUpdate.push(existing);
      } else {
        const canonId = buildRegularSessionKey(subj.id, dateIso, sl.startTime);
        const comp: SubjectComponent =
          sl.type === 'lab' || sl.type === 'class' ? sl.type : defaultComp;
        toCreate.push({
          id: canonId,
          ownerId,
          ...(semId ? { semId } : {}),
          subjectId: subj.id,
          date: dateIso,
          day: dayIdx,
          timeSlot: sl.startTime,
          ...(sl.endTime ? { endTime: sl.endTime } : {}),
          ...(sl.room ? { room: sl.room } : {}),
          type: 'regular',
          component: comp,
          status: 'C',
        });
      }
    }
  }

  if (effectiveTarget === 'all') {
    for (const s of daySessions) {
      if (matchedIds.has(s.id)) continue;
      if (s.status === 'C') continue;
      if (!overwrite && s.status !== 'U') continue;
      toUpdate.push(s);
    }
  }

  const tasksToComplete: CalItem[] = [];
  const tasksToSkip: CalItem[] = [];
  if (markTasksCompleted || includeTasks) {
    const dayTasks = calItems.filter(
      (item) =>
        item.kind === 'task' &&
        (!semId || !item.semId || item.semId === semId) &&
        !isCalItemSkippedOnDate(item, dateIso) &&
        ((!item.isTemplate && (normalizeLocalDateKey(item.date) || item.date) === dateIso) ||
          (Boolean(item.isTemplate) && item.day === dayIdx))
    );
    for (const t of dayTasks) {
      const done = isCalItemDoneOnDate(t, dateIso);
      if (markTasksCompleted) {
        if (!done) tasksToComplete.push(t);
      } else if (includeTasks) {
        if (!overwrite && done) continue;
        tasksToSkip.push(t);
      }
    }
  }

  return { toUpdate, toCreate, tasksToComplete, tasksToSkip };
}

export function isSkippedRegularSession(s?: Pick<Session, 'note'> | null): boolean {
  return Boolean(s && s.note === SKIPPED_REGULAR_SESSION_NOTE);
}

/**
 * Finds persisted class sessions and non-template holidays belonging to a semester
 * that fall outside a proposed `[startDate, endDate]` window.
 * NEVER includes Tasks (`kind === 'task'`).
 */
export function findOutOfRangeRecords(
  sessions: Session[],
  calItems: CalItem[],
  semId: string,
  window: Pick<Semester, 'startDate' | 'endDate'>
): {
  outOfRangeSessions: Session[];
  markedOutOfRangeCount: number;
  outOfRangeHolidays: CalItem[];
} {
  if (!window.startDate && !window.endDate) {
    return { outOfRangeSessions: [], markedOutOfRangeCount: 0, outOfRangeHolidays: [] };
  }
  const outOfRangeSessions = sessions.filter((s) => {
    if (s.semId !== semId) return false;
    const dateKey = normalizeLocalDateKey(s.date) || s.date;
    return !isWithinSemester(dateKey, window);
  });
  const markedOutOfRangeCount = outOfRangeSessions.filter(
    (s) => !isSkippedRegularSession(s) && (s.status !== 'U' || s.type === 'extra')
  ).length;
  const outOfRangeHolidays = calItems.filter((c) => {
    if (c.semId !== semId || c.kind !== 'holiday' || c.isTemplate || !c.date) return false;
    const dateKey = normalizeLocalDateKey(c.date) || c.date;
    return !isWithinSemester(dateKey, window);
  });
  return { outOfRangeSessions, markedOutOfRangeCount, outOfRangeHolidays };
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

/**
 * Normalizes any Date, Firestore Timestamp, ISO datetime string, epoch ms,
 * or YYYY-MM-DD key into a strict local calendar date key (YYYY-MM-DD).
 * Never uses UTC conversion on YYYY-MM-DD strings.
 */
export function normalizeLocalDateKey(val: unknown): string | null {
  return toLocalDateFromUnknown(val);
}

/**
 * Groups sessions by normalized local YYYY-MM-DD date key, accumulating
 * every session on the same date into an array (never overwriting keys).
 */
export function groupSessionsByDate(sessions: Session[]): Map<string, Session[]> {
  const byDate = new Map<string, Session[]>();
  for (const s of sessions) {
    const key = normalizeLocalDateKey(s.date) || s.date;
    const arr = byDate.get(key);
    if (arr) {
      arr.push(s);
    } else {
      byDate.set(key, [s]);
    }
  }
  return byDate;
}

/**
 * Matches a scheduled slot on a specific date to a persisted Session record.
 * Checks canonical ID (`reg_{subjectId}_{date}_{HHMM}`) first, then falls back
 * to an unmatched regular session with matching `(subjectId, date, timeSlot)`.
 */
export function matchSessionToSlot(
  subjectId: string,
  dateIso: string,
  slot: Pick<ScheduleSlot, 'startTime'>,
  daySessions: Session[],
  matchedIds: Set<string>
): Session | undefined {
  const regKey = buildRegularSessionKey(subjectId, dateIso, slot.startTime);
  const byId = daySessions.find((s) => s.id === regKey && !matchedIds.has(s.id));
  if (byId) {
    matchedIds.add(byId.id);
    return byId;
  }
  const byFields = daySessions.find(
    (s) =>
      !matchedIds.has(s.id) &&
      s.subjectId === subjectId &&
      s.type === 'regular' &&
      s.timeSlot === slot.startTime
  );
  if (byFields) {
    matchedIds.add(byFields.id);
    return byFields;
  }
  return undefined;
}

/**
 * Deduplicates sessions so a regular session logged under a non-canonical ID
 * does not double-count alongside a canonical `reg_` session for the same slot.
 * Enforces an optional local YYYY-MM-DD `upToDate` cutoff (defaults to today)
 * and optional `semester` window boundary.
 */
export function filterEffectiveSessions(
  sessions: Session[],
  upToDate?: string,
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null
): Session[] {
  const cutoff = upToDate ?? toIsoDate(new Date());
  const seenIds = new Set<string>();
  const seenCanonicalRegular = new Map<string, Session>();
  const out: Session[] = [];

  for (const s of sessions) {
    if (seenIds.has(s.id)) continue;
    seenIds.add(s.id);
    if (isSkippedRegularSession(s)) continue;
    const dateKey = normalizeLocalDateKey(s.date) || s.date;
    if (cutoff && dateKey > cutoff) continue;
    if (semester && !isWithinSemester(dateKey, semester)) continue;

    if (s.type === 'regular') {
      const regKey = buildRegularSessionKey(s.subjectId, dateKey, s.timeSlot);
      const isCanonical = s.id === regKey;
      // Include endTime so distinct regular sessions sharing subjectId+date+timeSlot+component
      // with different durations are NEVER collapsed into one row.
      const canonKey = `${s.subjectId}|${dateKey}|${s.timeSlot}|${s.endTime || ''}|${s.component || 'class'}`;
      const existing = seenCanonicalRegular.get(canonKey);
      if (existing) {
        const existingIsCanonical = existing.id === regKey;
        if (isCanonical || existingIsCanonical) {
          // Always prefer canonical `reg_` record so explicit resets back to Pending ('U')
          // are never masked by a stale non-canonical duplicate.
          if (isCanonical && !existingIsCanonical) {
            const idx = out.indexOf(existing);
            if (idx >= 0) out[idx] = s;
            seenCanonicalRegular.set(canonKey, s);
          }
          continue;
        }
      } else {
        seenCanonicalRegular.set(canonKey, s);
      }
    }

    out.push(s);
  }
  return out;
}

export function computeSubjectStats(
  subject: Subject,
  sessions: Session[],
  upToDate?: string,
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null
): SubjectStats {
  const { baseA, baseT } = subjectBaseCounts(subject);
  const subSessions = filterEffectiveSessions(
    sessions.filter((s) => s.subjectId === subject.id),
    upToDate,
    semester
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

export interface DashboardBreakdownRow {
  key: string;
  subject: Subject;
  stats: SubjectStats;
  component: 'class' | 'lab' | 'combined';
  badge?: 'CLASS' | 'LAB';
}

/**
 * Partitions Dashboard breakdown rows into `TODAY` vs `OTHER`:
 * - When `subject.separateOnDashboard` is ON and the subject has both Class & Lab,
 *   evaluates `Class` and `Lab` independently against today's sessions.
 * - When OFF (Combined mode), emits a single combined row placed in `TODAY` if
 *   either Class or Lab has a session today.
 * Guarantees `todaysRows.length` / `otherRows.length` always match visible rows 1:1.
 */
export function partitionDashboardSubjectRows(
  subjects: Subject[],
  sessions: Session[],
  todaysClasses: { subjectId: string; component?: SubjectComponent }[],
  todayIso: string,
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null
): { todaysRows: DashboardBreakdownRow[]; otherRows: DashboardBreakdownRow[] } {
  const todayCompsBySubj = new Map<string, Set<SubjectComponent>>();
  for (const row of todaysClasses) {
    const comp: SubjectComponent = row.component === 'lab' ? 'lab' : 'class';
    const set = todayCompsBySubj.get(row.subjectId) ?? new Set<SubjectComponent>();
    set.add(comp);
    todayCompsBySubj.set(row.subjectId, set);
  }

  const todaysRows: DashboardBreakdownRow[] = [];
  const otherRows: DashboardBreakdownRow[] = [];

  for (const subject of subjects) {
    const todayComps = todayCompsBySubj.get(subject.id);
    if (subject.separateOnDashboard && subjectHasBothComponents(subject, sessions)) {
      const classStats = computeSubjectStatsByComponent(subject, sessions, 'class', todayIso, semester);
      const labStats = computeSubjectStatsByComponent(subject, sessions, 'lab', todayIso, semester);
      const classRow: DashboardBreakdownRow = {
        key: `${subject.id}_class`,
        subject,
        stats: classStats,
        component: 'class',
        badge: 'CLASS',
      };
      const labRow: DashboardBreakdownRow = {
        key: `${subject.id}_lab`,
        subject,
        stats: labStats,
        component: 'lab',
        badge: 'LAB',
      };
      if (todayComps?.has('class')) todaysRows.push(classRow);
      else otherRows.push(classRow);
      if (todayComps?.has('lab')) todaysRows.push(labRow);
      else otherRows.push(labRow);
    } else {
      const stats = computeSubjectStats(subject, sessions, todayIso, semester);
      const combinedRow: DashboardBreakdownRow = {
        key: subject.id,
        subject,
        stats,
        component: 'combined',
      };
      if (todayComps && todayComps.size > 0) todaysRows.push(combinedRow);
      else otherRows.push(combinedRow);
    }
  }

  const sortByUrgency = (a: DashboardBreakdownRow, b: DashboardBreakdownRow) => {
    const aGap = a.stats.hasData ? a.stats.percentage - a.stats.target : 999;
    const bGap = b.stats.hasData ? b.stats.percentage - b.stats.target : 999;
    if (aGap !== bGap) return aGap - bGap;
    const nameCmp = a.subject.name.localeCompare(b.subject.name);
    if (nameCmp !== 0) return nameCmp;
    return a.component.localeCompare(b.component);
  };

  return {
    todaysRows: todaysRows.sort(sortByUrgency),
    otherRows: otherRows.sort(sortByUrgency),
  };
}

export function computeOverallStats(
  subjects: Subject[],
  sessions: Session[],
  defaultTarget = 75,
  upToDate?: string,
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null
) {
  let attended = 0;
  let total = 0;
  let cancelled = 0;
  for (const subj of subjects) {
    const st = computeSubjectStats(subj, sessions, upToDate, semester);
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
 * Computes each subject's earliest active local YYYY-MM-DD date from
 * `createdAt` or earliest regular session (never a one-off extra class),
 * clamped to `<= todayIso`.
 */
export function computeSubjectStartDates(
  subjects: Subject[],
  sessions: Session[],
  todayIso: string,
  semesterWindow?: Pick<Semester, 'startDate' | 'endDate'> | null
): Map<string, string> {
  const earliestRegularSessBySubj = new Map<string, string>();
  for (const s of sessions) {
    if (s.type !== 'regular') continue;
    const dateKey = normalizeLocalDateKey(s.date) || s.date;
    const prev = earliestRegularSessBySubj.get(s.subjectId);
    if (!prev || dateKey < prev) earliestRegularSessBySubj.set(s.subjectId, dateKey);
  }
  const explicitSemStart = normalizeLocalDateKey(semesterWindow?.startDate);
  const map = new Map<string, string>();
  for (const subj of subjects) {
    const { baseT } = subjectBaseCounts(subj);
    const hasPriorBaseline = baseT > 0;
    const createdIso = toLocalDateFromUnknown(subj.createdAt);
    const firstRegIso = earliestRegularSessBySubj.get(subj.id);
    let start: string;
    if (explicitSemStart && !hasPriorBaseline) {
      start = explicitSemStart;
      if (firstRegIso && firstRegIso < start) start = firstRegIso;
    } else {
      start = createdIso || firstRegIso || todayIso;
      if (firstRegIso && firstRegIso < start) start = firstRegIso;
    }
    if (start > todayIso) start = todayIso;
    map.set(subj.id, start);
  }
  return map;
}

/**
 * Resolves the effective start date for a semester in local YYYY-MM-DD:
 * considers explicit `semesterWindow.startDate`, `semesterCreatedAt`,
 * earliest regular session, and earliest date-specific calendar item,
 * clamped to `<= todayIso`.
 */
export function resolveSemesterStartDate(
  semesterCreatedAt: unknown,
  sessions: Session[],
  calItems: CalItem[],
  todayIso: string,
  semesterWindow?: Pick<Semester, 'startDate' | 'endDate'> | null
): string {
  const semCreatedIso = toLocalDateFromUnknown(semesterCreatedAt);
  const explicitStart = normalizeLocalDateKey(semesterWindow?.startDate);
  let semesterStartDate = semCreatedIso || todayIso;
  if (explicitStart && explicitStart < semesterStartDate) {
    semesterStartDate = explicitStart;
  }
  for (const s of sessions) {
    if (s.type !== 'regular') continue;
    const dateKey = normalizeLocalDateKey(s.date) || s.date;
    if (dateKey < semesterStartDate && dateKey <= todayIso) {
      semesterStartDate = dateKey;
    }
  }
  for (const c of calItems) {
    if (!c.isTemplate && c.date) {
      const dateKey = normalizeLocalDateKey(c.date) || c.date;
      if (dateKey < semesterStartDate && dateKey <= todayIso) {
        semesterStartDate = dateKey;
      }
    }
  }
  if (semesterStartDate > todayIso) semesterStartDate = todayIso;
  return semesterStartDate;
}

/**
 * Hybrid Virtual Projection: unifies persisted Firestore sessions with
 * dynamically projected scheduled slots (`subject.schedule`) up to `todayIso`.
 *
 * - Real persisted sessions ALWAYS take precedence (never overwritten or dropped).
 * - Unlogged scheduled slots on active non-holiday days within the semester window
 *   (from `subjectStart` through `effectiveEnd <= todayIso`) are emitted as
 *   virtual pending (`status: 'U'`, `isVirtual: true`) entries.
 * - Duplicate matching via `matchSessionToSlot` prevents double-counting when a
 *   regular session has a non-canonical Firestore document ID.
 */
export function projectSessionsForDateRange(
  subjects: Subject[],
  sessions: Session[],
  options: ProjectSessionsOptions = {}
): ProjectedSession[] {
  const todayIso = options.todayIso || toIsoDate(new Date());
  const calItems = options.calItems || [];
  const semester = options.semester || null;
  const includeVirtual = options.includeVirtual !== false;

  const subjectIds = new Set(subjects.map((s) => s.id));
  const scopedSessions = sessions.filter((s) => subjectIds.has(s.subjectId));
  const sessByDate = groupSessionsByDate(scopedSessions);
  const subjectStartById = computeSubjectStartDates(
    subjects,
    scopedSessions,
    todayIso,
    semester
  );

  const effectiveEndRaw = options.endDate || todayIso;
  const effectiveEnd = effectiveEndRaw > todayIso ? todayIso : effectiveEndRaw;

  const projected: ProjectedSession[] = [];
  const consumedSessionIds = new Set<string>();

  // 1. Always keep every real persisted (non-skipped) session within semester window & up to effectiveEnd.
  const effectiveReal = filterEffectiveSessions(scopedSessions, effectiveEnd, semester);
  for (const s of effectiveReal) {
    const dateKey = normalizeLocalDateKey(s.date) || s.date;
    if (options.startDate && dateKey < options.startDate) continue;
    projected.push({ ...s, date: dateKey, isVirtual: false });
    consumedSessionIds.add(s.id);
  }
  for (const s of scopedSessions) {
    if (isSkippedRegularSession(s)) consumedSessionIds.add(s.id);
  }

  if (!includeVirtual || subjects.length === 0) {
    return projected.sort((a, b) =>
      a.date === b.date ? b.timeSlot.localeCompare(a.timeSlot) : b.date.localeCompare(a.date)
    );
  }

  const explicitSemStart = normalizeLocalDateKey(semester?.startDate);
  // 2. Determine earliest projection start across the subjects in scope
  let minStart = options.startDate || '';
  if (!minStart) {
    for (const subj of subjects) {
      if (!subj.schedule || subj.schedule.length === 0) continue;
      const st = subjectStartById.get(subj.id) || todayIso;
      if (!minStart || st < minStart) minStart = st;
    }
  }
  if (!minStart) minStart = explicitSemStart || todayIso;
  if (explicitSemStart && minStart < explicitSemStart && !options.startDate) {
    minStart = explicitSemStart;
  }
  if (minStart > effectiveEnd) {
    return projected.sort((a, b) =>
      a.date === b.date ? b.timeSlot.localeCompare(a.timeSlot) : b.date.localeCompare(a.date)
    );
  }

  // 3. Walk local calendar days from minStart..effectiveEnd (inclusive, strictly <= todayIso)
  const startDateObj = parseIsoDate(minStart);
  const endDateObj = parseIsoDate(effectiveEnd);
  for (
    let cursor = new Date(startDateObj.getFullYear(), startDateObj.getMonth(), startDateObj.getDate());
    cursor <= endDateObj;
    cursor = addDays(cursor, 1)
  ) {
    const iso = toIsoDate(cursor);
    if (iso > todayIso) break;
    if (!isWithinSemester(iso, semester)) continue;
    const dayIdx = toMonDayIndex(cursor);
    if (isDateOrDayHoliday(calItems, iso, dayIdx)) continue;

    const daySessions = sessByDate.get(iso) ?? [];
    const matchedIds = new Set<string>();

    for (const subj of subjects) {
      const subjStart = subjectStartById.get(subj.id) || todayIso;
      const appliesToDate = iso === todayIso || iso >= subjStart;
      if (!appliesToDate) continue;
      const defaultComp: SubjectComponent = getSubjectComponents(subj, scopedSessions)[0] || 'class';
      const slots = (subj.schedule || []).filter((sl) => sl.day === dayIdx);
      for (const sl of slots) {
        if (!isWithinSlotRange(iso, sl, semester, subj)) continue;
        const match = matchSessionToSlot(subj.id, iso, sl, daySessions, matchedIds);
        if (match) continue;
        const regKey = buildRegularSessionKey(subj.id, iso, sl.startTime);
        if (consumedSessionIds.has(regKey)) continue;
        const slotComp: SubjectComponent =
          sl.type === 'lab' || sl.type === 'class' ? sl.type : defaultComp;
        projected.push({
          id: regKey,
          ownerId: subj.ownerId,
          semId: subj.semId,
          subjectId: subj.id,
          date: iso,
          day: dayIdx,
          timeSlot: sl.startTime,
          ...(sl.endTime ? { endTime: sl.endTime } : {}),
          ...(sl.room ? { room: sl.room } : {}),
          type: 'regular',
          component: slotComp,
          status: 'U',
          isVirtual: true,
          slotStartTime: sl.startTime,
          slotEndTime: sl.endTime,
          slotRoom: sl.room,
        });
      }
    }
  }

  return projected.sort((a, b) =>
    a.date === b.date ? b.timeSlot.localeCompare(a.timeSlot) : b.date.localeCompare(a.date)
  );
}

interface DayAggregationContext {
  subjects: Subject[];
  sessByDate: Map<string, Session[]>;
  calItems: CalItem[];
  holidayDates: Set<string>;
  workingDayOverrides: Set<string>;
  holidayDays: Set<number>;
  subjectStartById: Map<string, string>;
  semesterStartDate: string;
  todayIso: string;
  semesterWindow?: Pick<Semester, 'startDate' | 'endDate'> | null;
}

function createDayAggregationContext(
  subjects: Subject[],
  sessions: Session[],
  calItems: CalItem[],
  semesterCreatedAt?: unknown,
  semesterWindow?: Pick<Semester, 'startDate' | 'endDate'> | null,
  todayOverride?: Date
): DayAggregationContext {
  const today = todayOverride || new Date();
  const todayIso = toIsoDate(today);
  const holidayDates = new Set(
    calItems
      .filter((c) => c.kind === 'holiday' && !c.isTemplate && c.date && c.subtitle !== WORKING_DAY_OVERRIDE_SUBTITLE)
      .map((c) => normalizeLocalDateKey(c.date) || (c.date as string))
  );
  const workingDayOverrides = new Set(
    calItems
      .filter((c) => c.kind === 'holiday' && !c.isTemplate && c.date && c.subtitle === WORKING_DAY_OVERRIDE_SUBTITLE)
      .map((c) => normalizeLocalDateKey(c.date) || (c.date as string))
  );
  const holidayDays = new Set(
    calItems.filter((c) => c.kind === 'holiday' && c.isTemplate).map((c) => c.day)
  );

  const sessByDate = groupSessionsByDate(sessions);
  const subjectStartById = computeSubjectStartDates(
    subjects,
    sessions,
    todayIso,
    semesterWindow
  );
  const semesterStartDate = resolveSemesterStartDate(
    semesterCreatedAt,
    sessions,
    calItems,
    todayIso,
    semesterWindow
  );

  return {
    subjects,
    sessByDate,
    calItems,
    holidayDates,
    workingDayOverrides,
    holidayDays,
    subjectStartById,
    semesterStartDate,
    todayIso,
    semesterWindow,
  };
}

/**
 * Single shared per-date aggregator used by all heatmap builders.
 * - Accumulates ALL scheduled slots and persisted sessions for the same date (never overwrites).
 * - Uses `matchSessionToSlot` so non-canonical regular session IDs never double-count.
 * - Respects semester window, working-day overrides, weekly holiday templates, and today cutoff.
 */
function buildHeatmapCellForDate(
  d: Date,
  ctx: DayAggregationContext,
  options: { emptyState: 'complete' | 'free'; respectSemesterWindow: boolean }
): HeatmapCell {
  const iso = toIsoDate(d);
  const dayIdx = toMonDayIndex(d);
  const isToday = iso === ctx.todayIso;
  const isFuture = iso > ctx.todayIso;
  const isHoliday =
    !ctx.workingDayOverrides.has(iso) &&
    (ctx.holidayDates.has(iso) ||
      (ctx.holidayDays.has(dayIdx) && (isFuture || iso >= ctx.semesterStartDate)));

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
      labsCount: 0,
    };
  }

  const daySessions = (ctx.sessByDate.get(iso) ?? []).filter((s) => !isSkippedRegularSession(s));
  let p = 0;
  let a = 0;
  let c = 0;
  for (const s of daySessions) {
    if (s.status === 'P') p++;
    else if (s.status === 'A') a++;
    else if (s.status === 'C') c++;
  }

  const dateSpecificTasks = ctx.calItems.filter(
    (item) =>
      item.kind === 'task' &&
      !item.isTemplate &&
      !isCalItemSkippedOnDate(item, iso) &&
      (normalizeLocalDateKey(item.date) || item.date) === iso
  );
  const templateTasksToday = isToday
    ? ctx.calItems.filter(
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

  const inSemesterWindow = options.respectSemesterWindow
    ? isWithinSemester(iso, ctx.semesterWindow)
    : true;

  // Outside semester window: never show classes, sessions, or holidays.
  // Tasks remain preserved and visible if any exist on this date.
  if (!inSemesterWindow) {
    const hasTasks = tasksTotal > 0;
    return {
      date: iso,
      dayNum: d.getDate(),
      label: formatDayDateLabel(iso),
      state: hasTasks
        ? tasksDone >= tasksTotal
          ? 'complete'
          : tasksDone > 0
          ? 'partial'
          : 'missed'
        : 'outside',
      isHoliday: false,
      isToday,
      isFuture: false,
      totalExpected: tasksTotal,
      updatedCount: tasksDone,
      pendingClasses: 0,
      p: 0,
      a: 0,
      c: 0,
      tasksDone,
      tasksTotal,
      labsCount: 0,
    };
  }

  const labsCount = ctx.calItems.filter(
    (item) =>
      item.kind === 'lab' &&
      !isCalItemSkippedOnDate(item, iso) &&
      ((!item.isTemplate && (normalizeLocalDateKey(item.date) || item.date) === iso) ||
        (isToday && item.isTemplate && item.day === dayIdx))
  ).length;

  const matchedSessionIds = new Set<string>();
  let regExpected = 0;
  let regUpdated = 0;
  if (!isHoliday) {
    const allDayRaw = ctx.sessByDate.get(iso) ?? [];
    for (const subj of ctx.subjects) {
      const slots = (subj.schedule || []).filter((sl) => sl.day === dayIdx);
      if (slots.length === 0) continue;
      const subjStart = ctx.subjectStartById.get(subj.id) || ctx.todayIso;
      for (const sl of slots) {
        if (!isWithinSlotRange(iso, sl, ctx.semesterWindow, subj)) continue;
        const rawMatch = matchSessionToSlot(subj.id, iso, sl, allDayRaw, matchedSessionIds);
        if (rawMatch && isSkippedRegularSession(rawMatch)) continue;
        const appliesToDate =
          inSemesterWindow && (isToday || Boolean(rawMatch) || iso >= subjStart);
        if (!appliesToDate) continue;
        regExpected++;
        if (rawMatch && rawMatch.status !== 'U') regUpdated++;
      }
    }
  }

  // On holidays, suppress unlogged virtual regular slots, but DO count explicitly logged sessions (P/A/C or extra)
  const explicitHolidaySessions = isHoliday
    ? daySessions.filter((s) => s.status !== 'U' || s.type === 'extra')
    : [];
  const explicitHolidayDone = explicitHolidaySessions.filter((s) => s.status !== 'U').length;
  const extraSessions = isHoliday
    ? explicitHolidaySessions
    : daySessions.filter((s) => !matchedSessionIds.has(s.id));
  const extraUpdated = isHoliday
    ? explicitHolidayDone
    : extraSessions.filter((s) => s.status !== 'U').length;
  const pendingClasses =
    Math.max(0, regExpected - regUpdated) + Math.max(0, extraSessions.length - extraUpdated);
  const totalExpected = regExpected + extraSessions.length + tasksTotal;
  const updatedCount = regUpdated + extraUpdated + tasksDone;
  const hasExplicitActivity = daySessions.length > 0 || dateSpecificTasks.length > 0 || isHoliday;

  let state: HeatmapState;
  if (isHoliday) {
    if (totalExpected > 0 && updatedCount < totalExpected) {
      state = updatedCount > 0 ? 'partial' : 'missed';
    } else {
      state = 'holiday';
    }
  } else if (!isToday && !hasExplicitActivity && iso < ctx.semesterStartDate) {
    state = 'before';
  } else if (totalExpected === 0) {
    state = options.emptyState;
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
}

/**
 * Builds an aligned 7-column (Mon..Sun) x weeksCount heatmap strictly up to today.
 * Shares exact per-date aggregation logic with `buildYearlyHeatmap`.
 */
export function buildStatusHeatmap(
  subjects: Subject[],
  sessions: Session[],
  calItems: CalItem[],
  semesterCreatedAt?: unknown,
  weeksCount = 12,
  semesterWindow?: Pick<Semester, 'startDate' | 'endDate'> | null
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
  const todayIdx = toMonDayIndex(today);
  const thisMonday = addDays(today, -todayIdx);
  const startDate = addDays(thisMonday, -(weeksCount - 1) * 7);
  const totalDays = weeksCount * 7;

  const ctx = createDayAggregationContext(
    subjects,
    sessions,
    calItems,
    semesterCreatedAt,
    semesterWindow,
    today
  );

  const cells: HeatmapCell[] = [];
  const weeks: HeatmapCell[][] = [];
  const monthLabels: { weekIdx: number; label: string }[] = [];
  let lastMonthKey = '';

  for (let i = 0; i < totalDays; i++) {
    const d = addDays(startDate, i);
    const iso = toIsoDate(d);
    if (iso > ctx.todayIso) break; // Strictly stop at today
    const dayIdx = toMonDayIndex(d);
    const weekIdx = Math.floor(i / 7);

    if (dayIdx === 0 || weeks.length <= weekIdx) {
      if (weeks.length <= weekIdx) weeks.push([]);
      if (dayIdx === 0) {
        const mKey = `${d.getFullYear()}-${d.getMonth()}`;
        if (mKey !== lastMonthKey) {
          monthLabels.push({
            weekIdx,
            label: d.toLocaleDateString('en-US', { month: 'short' }),
          });
          lastMonthKey = mKey;
        }
      }
    }

    const cell = buildHeatmapCellForDate(d, ctx, {
      emptyState: 'complete',
      respectSemesterWindow: Boolean(semesterWindow),
    });
    cells.push(cell);
    weeks[weekIdx].push(cell);
  }

  let streak = 0;
  const pastCells = [...cells].reverse();
  for (let i = 0; i < pastCells.length; i++) {
    const c = pastCells[i];
    if (c.state === 'complete') streak++;
    else if (c.state === 'holiday') continue;
    else if (i === 0 && c.isToday && (c.state === 'partial' || c.state === 'missed')) continue;
    else break;
  }

  return {
    cells,
    weeks,
    monthLabels,
    completeDays: cells.filter((cell) => cell.state === 'complete').length,
    holidayDays: cells.filter((cell) => cell.isHoliday && !cell.isFuture).length,
    trackedDays: cells.filter((cell) => !cell.isFuture && cell.state !== 'before' && cell.state !== 'outside').length,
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
 * Strictly omits dates after today and shares exact per-date aggregation with `buildYearlyHeatmap`.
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
  const ctx = createDayAggregationContext(
    subjects,
    sessions,
    calItems,
    semesterCreatedAt,
    semesterWindow,
    today
  );

  const months: HeatmapMonth[] = [];
  const allCells: HeatmapCell[] = [];

  for (let mOffset = monthsCount - 1; mOffset >= 0; mOffset--) {
    const first = new Date(today.getFullYear(), today.getMonth() - mOffset, 1);
    const year = first.getFullYear();
    const month = first.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startPad = toMonDayIndex(first);

    const weeks: (HeatmapCell | null)[][] = [];
    let currentWeek: (HeatmapCell | null)[] = Array.from({ length: startPad }, () => null);
    let hasAnyDay = false;

    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      if (toIsoDate(d) > ctx.todayIso) {
        currentWeek.push(null);
      } else {
        const cell = buildHeatmapCellForDate(d, ctx, {
          emptyState: 'free',
          respectSemesterWindow: true,
        });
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
    streak,
    completeDays: allCells.filter((c) => c.state === 'complete').length,
    partialDays: allCells.filter((c) => c.state === 'partial').length,
    pendingDays: allCells.filter((c) => c.state === 'missed').length,
    holidayDays: allCells.filter((c) => c.isHoliday && !c.isFuture).length,
  };
}

export type HeatmapRangeMode = 'current' | number;

/**
 * Builds a LeetCode-style full-year heatmap grid (separate Mon..Sun month clusters).
 * - 'current': rolling last 1 year strictly up to today
 * - number (e.g. 2026, 2025): calendar year Jan 1 – Dec 31 capped strictly at today
 * Shares exact per-date aggregation with `buildStatusHeatmap` and `buildMonthlySplitHeatmap`.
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

  const ctx = createDayAggregationContext(
    subjects,
    sessions,
    calItems,
    semesterCreatedAt,
    semesterWindow,
    today
  );

  // Determine available calendar years from semester, sessions, and non-template calItems
  const yearSet = new Set<number>([todayYear]);
  const addYearFromIso = (iso: string | null | undefined) => {
    if (!iso || !/^\d{4}-/.test(iso)) return;
    const yr = Number(iso.slice(0, 4));
    if (Number.isInteger(yr) && yr >= 2020 && yr <= todayYear) yearSet.add(yr);
  };
  addYearFromIso(toLocalDateFromUnknown(semesterCreatedAt));
  addYearFromIso(normalizeLocalDateKey(semesterWindow?.startDate));
  for (const s of sessions) addYearFromIso(normalizeLocalDateKey(s.date) || s.date);
  for (const c of calItems) {
    if (!c.isTemplate) addYearFromIso(normalizeLocalDateKey(c.date) || c.date);
  }
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);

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
      if (toIsoDate(d) > ctx.todayIso) {
        currentWeek.push(null);
      } else {
        const cell = buildHeatmapCellForDate(d, ctx, {
          emptyState: 'free',
          respectSemesterWindow: true,
        });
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
  const validSessions = (hasSemFilter
    ? sessions.filter((sess) => subjectById.has(sess.subjectId))
    : sessions
  ).filter((sess) => !isSkippedRegularSession(sess));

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

export function isTimeOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): boolean {
  return aStart < bEnd && bStart < aEnd;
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
  return isTimeOverlap(as, ae, bs, be);
}

/**
 * Checks whether a candidate class/session is an **exact duplicate** of an existing
 * scheduled slot or persisted non-skipped session on the same date:
 * same `subjectId` + same `date` + same `startTime` + same `endTime` + same `component`.
 * Partial/intermediate overlaps are intentionally allowed (tagged as `Conflict N`).
 */
export function hasExactDuplicateSession(
  candidate: {
    subjectId: string;
    date: string;
    startTime: string;
    endTime?: string;
    component?: SubjectComponent;
    excludeSessionId?: string;
    excludeOriginalSlotStart?: string;
  },
  subjects: Subject[],
  sessions: Session[]
): boolean {
  const dateKey = normalizeLocalDateKey(candidate.date) || candidate.date;
  const dayIdx = toMonDayIndex(parseIsoDate(dateKey));
  const subj = subjects.find((s) => s.id === candidate.subjectId);
  const candComp: SubjectComponent = candidate.component || 'class';
  const candStart = candidate.startTime.trim();
  const candEnd = (candidate.endTime || '').trim();
  const daySessions = (groupSessionsByDate(sessions).get(dateKey) ?? []).filter(
    (s) => s.subjectId === candidate.subjectId && !isSkippedRegularSession(s)
  );
  const matchedIds = new Set<string>();

  if (subj) {
    const defaultComp: SubjectComponent = getSubjectComponents(subj, sessions)[0] || 'class';
    for (const sl of (subj.schedule || []).filter((x) => x.day === dayIdx)) {
      const match = matchSessionToSlot(subj.id, dateKey, sl, daySessions, matchedIds);
      if (candidate.excludeOriginalSlotStart && sl.startTime === candidate.excludeOriginalSlotStart) {
        continue;
      }
      if (match && candidate.excludeSessionId && match.id === candidate.excludeSessionId) {
        continue;
      }
      const effStart = (match?.timeSlot || sl.startTime).trim();
      const effEnd = (match?.endTime || sl.endTime || '').trim();
      const effComp: SubjectComponent =
        match?.component || (sl.type === 'lab' || sl.type === 'class' ? sl.type : defaultComp);
      if (effStart === candStart && effEnd === candEnd && effComp === candComp) {
        return true;
      }
    }
  }

  for (const s of daySessions) {
    if (candidate.excludeSessionId && s.id === candidate.excludeSessionId) continue;
    if (matchedIds.has(s.id)) continue;
    const effStart = s.timeSlot.trim();
    const effEnd = (s.endTime || '').trim();
    const effComp: SubjectComponent = s.component || 'class';
    if (effStart === candStart && effEnd === candEnd && effComp === candComp) {
      return true;
    }
  }

  return false;
}

/**
 * Checks whether a candidate class/session overlaps an existing scheduled slot
 * or persisted non-skipped session for the **same subject on the same date**.
 */
export function hasSameSubjectOverlap(
  candidate: {
    subjectId: string;
    date: string;
    startTime: string;
    endTime?: string;
    excludeSessionId?: string;
    excludeOriginalSlotStart?: string;
  },
  subjects: Subject[],
  sessions: Session[]
): boolean {
  const dateKey = normalizeLocalDateKey(candidate.date) || candidate.date;
  const dayIdx = toMonDayIndex(parseIsoDate(dateKey));
  const subj = subjects.find((s) => s.id === candidate.subjectId);
  const daySessions = (groupSessionsByDate(sessions).get(dateKey) ?? []).filter(
    (s) => s.subjectId === candidate.subjectId && !isSkippedRegularSession(s)
  );
  const matchedIds = new Set<string>();

  if (subj) {
    for (const sl of (subj.schedule || []).filter((x) => x.day === dayIdx)) {
      const match = matchSessionToSlot(subj.id, dateKey, sl, daySessions, matchedIds);
      if (candidate.excludeOriginalSlotStart && sl.startTime === candidate.excludeOriginalSlotStart) {
        continue;
      }
      if (match && candidate.excludeSessionId && match.id === candidate.excludeSessionId) {
        continue;
      }
      const effStart = match?.timeSlot || sl.startTime;
      const effEnd = match?.endTime || sl.endTime;
      if (slotsOverlap(candidate.startTime, candidate.endTime, effStart, effEnd)) {
        return true;
      }
    }
  }

  for (const s of daySessions) {
    if (candidate.excludeSessionId && s.id === candidate.excludeSessionId) continue;
    if (matchedIds.has(s.id)) continue;
    if (slotsOverlap(candidate.startTime, candidate.endTime, s.timeSlot, s.endTime)) {
      return true;
    }
  }

  return false;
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

  let base: string;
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
  filter: 'class' | 'lab' | 'combined',
  upToDate?: string,
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null
): SubjectStats {
  if (filter === 'combined') return computeSubjectStats(subject, sessions, upToDate, semester);

  const comps = getSubjectComponents(subject);
  const { baseA: subjBaseA, baseT: subjBaseT } = subjectBaseCounts(subject);
  const includeBase = filter === 'class' ? comps.includes('class') : !comps.includes('class');
  const baseA = includeBase ? subjBaseA : 0;
  const baseT = includeBase ? subjBaseT : 0;

  const subSessions = filterEffectiveSessions(
    sessions.filter(
      (s) => s.subjectId === subject.id && (s.component || 'class') === filter
    ),
    upToDate,
    semester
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
