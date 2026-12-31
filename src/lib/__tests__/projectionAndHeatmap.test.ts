import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PlainMathLine } from '../../components/SketchbookPrimitives';
import { detectConflicts } from '../conflictDetection';
import {
  buildMonthlySplitHeatmap,
  buildRegularSessionKey,
  buildStatusHeatmap,
  buildYearlyHeatmap,
  computeHolidayCancelPlan,
  computeSubjectStats,
  computeSubjectStatsByComponent,
  deriveSubjectDateRanges,
  filterEffectiveSessions,
  findOutOfRangeRecords,
  findSlotOutOfRangeMarkedSessions,
  findSubjectOutOfRangeMarkedSessions,
  formatSemesterWindowLabel,
  getSubjectCustomRangeLabel,
  groupSessionsByDate,
  hasExactDuplicateSession,
  hasSameSubjectOverlap,
  isTimeOverlap,
  isWithinSlotRange,
  matchSessionToSlot,
  normalizeLocalDateKey,
  partitionDashboardSubjectRows,
  projectSessionsForDateRange,
  resolveEffectiveSlotWindow,
  SKIPPED_REGULAR_SESSION_NOTE,
  stopSlotFromDate,
  toIsoDate,
  toMonDayIndex,
  validateSessionDateInWindow,
  type CalItem,
  type Session,
  type Subject,
} from '../sketchbook';

const makeSubject = (overrides: Partial<Subject> = {}): Subject => ({
  id: 'sub_1',
  ownerId: 'u_1',
  name: 'Algorithms',
  targetPercentage: 75,
  totalClasses: 0,
  presentCount: 0,
  baseA: 0,
  baseT: 0,
  schedule: [],
  ...overrides,
});

const makeSession = (overrides: Partial<Session> = {}): Session => ({
  id: 's_1',
  ownerId: 'u_1',
  subjectId: 'sub_1',
  date: '2026-12-30',
  day: 2, // Wed
  timeSlot: '09:00',
  type: 'regular',
  status: 'P',
  ...overrides,
});

describe('multi-class aggregation & Wednesday schedules', () => {
  it('accumulates all classes on the same date without overwriting date keys', () => {
    const wedIso = '2026-12-30'; // Wednesday
    expect(toMonDayIndex(new Date(2026, 11, 30))).toBe(2);

    const sessions: Session[] = [
      makeSession({ id: 'reg_sub1_2026-12-30_0900', subjectId: 'sub_1', date: wedIso, timeSlot: '09:00', status: 'P' }),
      makeSession({ id: 'reg_sub2_2026-12-30_1000', subjectId: 'sub_2', date: wedIso, timeSlot: '10:00', status: 'A' }),
      makeSession({ id: 'reg_sub1_2026-12-30_1400', subjectId: 'sub_1', date: wedIso, timeSlot: '14:00', component: 'lab', status: 'P' }),
    ];

    const grouped = groupSessionsByDate(sessions);
    expect(grouped.get(wedIso)).toHaveLength(3);
  });

  it('matches non-canonical regular session IDs to scheduled slots without double-counting', () => {
    const wedIso = '2026-12-30';
    const subj = makeSubject({
      id: 'sub_wed',
      createdAt: '2026-12-28',
      schedule: [
        { day: 2, startTime: '09:00', endTime: '10:00', type: 'class' },
        { day: 2, startTime: '14:00', endTime: '16:00', type: 'lab' },
      ],
    });

    // First session uses random ID (not reg_...) — must match 09:00 slot instead of double-counting!
    const sessions: Session[] = [
      makeSession({
        id: 'reg_random_doc_id',
        subjectId: 'sub_wed',
        date: wedIso,
        day: 2,
        timeSlot: '09:00',
        type: 'regular',
        component: 'class',
        status: 'P',
      }),
    ];

    const daySessions = groupSessionsByDate(sessions).get(wedIso) ?? [];
    const matchedIds = new Set<string>();
    const match1 = matchSessionToSlot('sub_wed', wedIso, subj.schedule![0], daySessions, matchedIds);
    const match2 = matchSessionToSlot('sub_wed', wedIso, subj.schedule![1], daySessions, matchedIds);

    expect(match1?.id).toBe('reg_random_doc_id');
    expect(match2).toBeUndefined();

    const yearly = buildYearlyHeatmap([subj], sessions, [], '2026-12-28', 'current', {
      startDate: '2026-12-28',
      endDate: '2027-01-31',
    });
    const wedCell = yearly.cells.find((c) => c.date === wedIso);
    expect(wedCell).toBeDefined();
    expect(wedCell?.totalExpected).toBe(2); // 1 matched class + 1 unlogged lab (NOT 3!)
    expect(wedCell?.updatedCount).toBe(1);
    expect(wedCell?.pendingClasses).toBe(1);
    expect(wedCell?.state).toBe('partial');
  });
});

describe('future date cutoff & local timezone keys', () => {
  it('omits dates strictly after today across all heatmap builders', () => {
    const todayIso = toIsoDate(new Date());

    const yearly = buildYearlyHeatmap([], [], [], undefined, 'current');
    expect(yearly.cells.every((c) => c.date <= todayIso)).toBe(true);

    const monthly = buildMonthlySplitHeatmap([], [], [], undefined, 3);
    expect(monthly.cells.every((c) => c.date <= todayIso)).toBe(true);

    const status = buildStatusHeatmap([], [], [], undefined, 4);
    expect(status.cells.every((c) => c.date <= todayIso)).toBe(true);
  });

  it('excludes future-dated sessions from attendance stats and respects explicit cutoff', () => {
    const subj = makeSubject({ id: 'sub_cut' });
    const sessions: Session[] = [
      makeSession({ id: 'past_p', subjectId: 'sub_cut', date: '2026-12-20', status: 'P' }),
      makeSession({ id: 'future_a', subjectId: 'sub_cut', date: '2027-06-15', status: 'A' }),
    ];

    const stats = computeSubjectStats(subj, sessions, '2026-12-31');
    expect(stats.attended).toBe(1);
    expect(stats.total).toBe(1);
    expect(stats.percentage).toBe(100);

    const compStats = computeSubjectStatsByComponent(subj, sessions, 'class', '2026-12-31');
    expect(compStats.attended).toBe(1);
    expect(compStats.total).toBe(1);
  });

  it('preserves local calendar date keys without UTC offset shift', () => {
    // Plain YYYY-MM-DD key stays untouched
    expect(normalizeLocalDateKey('2026-12-31')).toBe('2026-12-31');

    // Local Date right after midnight stays on that local day
    const localMidnight = new Date(2026, 11, 31, 0, 5, 0);
    expect(normalizeLocalDateKey(localMidnight)).toBe('2026-12-31');
  });
});

describe('hybrid virtual projection & semester boundaries', () => {
  it('unifies real logged sessions with virtual pending scheduled slots up to today', () => {
    const subj = makeSubject({
      id: 'sub_proj',
      createdAt: '2026-12-21', // Monday
      schedule: [
        { day: 0, startTime: '09:00', endTime: '10:00', type: 'class' }, // Mon
        { day: 2, startTime: '11:00', endTime: '12:00', type: 'class' }, // Wed
        { day: 5, startTime: '10:00', endTime: '11:00', type: 'class' }, // Sat (weekend)
      ],
    });

    const realKey = buildRegularSessionKey('sub_proj', '2026-12-21', '09:00');
    const sessions: Session[] = [
      makeSession({
        id: realKey,
        subjectId: 'sub_proj',
        date: '2026-12-21',
        day: 0,
        timeSlot: '09:00',
        status: 'P',
      }),
      // Duplicate regular session with non-canonical ID must NOT double-count
      makeSession({
        id: 'dup_non_canon',
        subjectId: 'sub_proj',
        date: '2026-12-21',
        day: 0,
        timeSlot: '09:00',
        status: 'U',
      }),
    ];

    const holidays: CalItem[] = [
      {
        id: 'hol_23',
        ownerId: 'u_1',
        kind: 'holiday',
        title: 'Holiday',
        date: '2026-12-23', // Wed holiday -> no virtual slot
        day: 2,
        timeSlot: '00:00',
        isTemplate: false,
      },
    ];

    const projected = projectSessionsForDateRange([subj], sessions, {
      semester: { startDate: '2026-12-21', endDate: '2026-12-26' },
      calItems: holidays,
      todayIso: '2026-12-30',
    });

    // Expected dates inside 2026-12-21..2026-12-26:
    // - 2026-12-21 (Mon, real P)
    // - 2026-12-23 (Wed, holiday -> skipped)
    // - 2026-12-26 (Sat, virtual U)
    const dates = projected.map((s) => `${s.date}:${s.status}:${s.isVirtual ? 'v' : 'r'}`);
    expect(dates).toEqual(['2026-12-26:U:v', '2026-12-21:P:r']);
  });

  it('excludes out-of-range class sessions while keeping out-of-range tasks intact', () => {
    const todayIso = '2026-12-30';
    const subj = makeSubject({
      id: 'sub_out',
      createdAt: todayIso,
      schedule: [],
    });
    const outSession = makeSession({
      id: 'out_c',
      subjectId: 'sub_out',
      date: '2026-12-10',
      day: 3,
      timeSlot: '10:00',
      type: 'extra',
      status: 'C',
    });
    const outTask: CalItem = {
      id: 'task_out',
      ownerId: 'u_1',
      kind: 'task',
      title: 'Prepare slides',
      date: '2026-12-12',
      day: 5,
      timeSlot: '18:00',
      isTemplate: false,
      done: true,
    };

    const semWindow = { startDate: '2026-12-20', endDate: '2027-01-31' };
    const yearly = buildYearlyHeatmap([subj], [outSession], [outTask], todayIso, 'current', semWindow);

    const outClassCell = yearly.cells.find((c) => c.date === '2026-12-10');
    expect(outClassCell?.state).toBe('outside');
    expect(outClassCell?.totalExpected).toBe(0);
    expect(outClassCell?.c).toBe(0);

    const outTaskCell = yearly.cells.find((c) => c.date === '2026-12-12');
    expect(outTaskCell?.tasksTotal).toBe(1);
    expect(outTaskCell?.tasksDone).toBe(1);
    expect(outTaskCell?.state).toBe('complete');

    // Stats exclude out-of-range session
    const stats = computeSubjectStats(subj, [outSession], todayIso, semWindow);
    expect(stats.cancelled).toBe(0);
    expect(stats.total).toBe(0);
  });

  it('prefers canonical reg_ reset to Pending (U) over stale non-canonical duplicate', () => {
    const canonId = buildRegularSessionKey('sub_1', '2026-12-28', '09:00');
    const canonicalReset = makeSession({
      id: canonId,
      subjectId: 'sub_1',
      date: '2026-12-28',
      day: 0,
      timeSlot: '09:00',
      type: 'regular',
      status: 'U',
    });
    const staleDuplicate = makeSession({
      id: 'legacy_non_canon',
      subjectId: 'sub_1',
      date: '2026-12-28',
      day: 0,
      timeSlot: '09:00',
      type: 'regular',
      status: 'P',
    });

    const effective = filterEffectiveSessions([staleDuplicate, canonicalReset], '2026-12-31');
    expect(effective).toHaveLength(1);
    expect(effective[0].id).toBe(canonId);
    expect(effective[0].status).toBe('U');
  });

  it('semester shrink cleanup selects out-of-range sessions & holidays while preserving tasks', () => {
    const semId = 'sem_test';
    const nextWindow = { startDate: '2026-08-04', endDate: '2026-11-30' };
    const sessions: Session[] = [
      makeSession({ id: 'in_sess', semId, date: '2026-09-10' }),
      makeSession({ id: 'out_sess', semId, date: '2026-12-31' }),
    ];
    const calItems: CalItem[] = [
      { id: 'in_hol', ownerId: 'u_1', semId, kind: 'holiday', title: 'Hol', date: '2026-10-02', day: 4, timeSlot: '00:00', isTemplate: false },
      { id: 'out_hol', ownerId: 'u_1', semId, kind: 'holiday', title: 'Hol', date: '2026-12-25', day: 4, timeSlot: '00:00', isTemplate: false },
      { id: 'out_task', ownerId: 'u_1', semId, kind: 'task', title: 'Submit form', date: '2026-12-20', day: 6, timeSlot: '10:00', isTemplate: false },
    ];

    const { outOfRangeSessions, outOfRangeHolidays } = findOutOfRangeRecords(
      sessions,
      calItems,
      semId,
      nextWindow
    );
    expect(outOfRangeSessions.map((s) => s.id)).toEqual(['out_sess']);
    expect(outOfRangeHolidays.map((h) => h.id)).toEqual(['out_hol']);
    expect(formatSemesterWindowLabel(nextWindow)).toBe('Aug 4, 2026 – Nov 30, 2026');
  });

  it('back-dated semester shows 1/6 partial (not 1/1 done) and projects all 5 other Tuesday classes as virtual U', () => {
    const semWindow = { startDate: '2026-08-04', endDate: '2026-11-28' };
    const createdToday = '2026-12-31';

    const tuesdaySubjects: Subject[] = [
      makeSubject({ id: 'dbms', name: 'Database Mgmt Sys.', createdAt: createdToday, schedule: [{ day: 1, startTime: '09:00', endTime: '10:00', type: 'class' }] }),
      makeSubject({ id: 'dsc', name: 'Data Structures in C', createdAt: createdToday, schedule: [{ day: 1, startTime: '10:00', endTime: '11:00', type: 'class' }] }),
      makeSubject({ id: 'oe', name: 'Open Elective', createdAt: createdToday, schedule: [{ day: 1, startTime: '11:00', endTime: '12:00', type: 'class' }] }),
      makeSubject({ id: 'ids', name: 'Intro to Data Science', createdAt: createdToday, schedule: [{ day: 1, startTime: '13:00', endTime: '14:00', type: 'class' }] }),
      makeSubject({ id: 'coa', name: 'Comp. Org. & Arch.', createdAt: createdToday, schedule: [{ day: 1, startTime: '14:00', endTime: '15:00', type: 'class' }] }),
      makeSubject({ id: 'bio', name: 'Biology for Engineers', createdAt: createdToday, schedule: [{ day: 1, startTime: '15:00', endTime: '17:00', type: 'lab' }] }),
    ];

    const loggedDbms = makeSession({
      id: buildRegularSessionKey('dbms', '2026-08-04', '09:00'),
      subjectId: 'dbms',
      date: '2026-08-04',
      day: 1,
      timeSlot: '09:00',
      type: 'regular',
      component: 'class',
      status: 'P',
    });

    const yearly = buildYearlyHeatmap(tuesdaySubjects, [loggedDbms], [], createdToday, 'current', semWindow);
    const aug4 = yearly.cells.find((c) => c.date === '2026-08-04');
    expect(aug4).toBeDefined();
    expect(aug4?.updatedCount).toBe(1);
    expect(aug4?.totalExpected).toBe(6);
    expect(aug4?.pendingClasses).toBe(5);
    expect(aug4?.state).toBe('partial');

    // No future cells after today
    const todayIso = toIsoDate(new Date());
    expect(yearly.cells.every((c) => c.date <= todayIso)).toBe(true);

    // Virtual projection for Tue Aug 4 returns 1 real P + 5 virtual U with accurate subject & component type
    const projected = projectSessionsForDateRange(tuesdaySubjects, [loggedDbms], {
      semester: semWindow,
      startDate: '2026-08-04',
      endDate: '2026-08-04',
      todayIso: createdToday,
    });
    expect(projected).toHaveLength(6);
    const virtualOnes = projected.filter((s) => s.isVirtual);
    expect(virtualOnes).toHaveLength(5);
    expect(virtualOnes.every((s) => s.status === 'U')).toBe(true);
    expect(virtualOnes.find((s) => s.subjectId === 'bio')?.component).toBe('lab');
    expect(virtualOnes.find((s) => s.subjectId === 'dsc')?.component).toBe('class');
  });

  it('does not flood mid-semester subjects that have explicit prior baselines (baseT > 0)', () => {
    const semWindow = { startDate: '2026-08-04', endDate: '2026-11-28' };
    const subjWithBase = makeSubject({
      id: 'sub_base',
      createdAt: '2026-12-31',
      baseA: 24,
      baseT: 30,
      schedule: [{ day: 1, startTime: '09:00', endTime: '10:00', type: 'class' }],
    });

    const projected = projectSessionsForDateRange([subjWithBase], [], {
      semester: semWindow,
      todayIso: '2026-12-31',
    });
    expect(projected).toHaveLength(0);
  });
});

describe('skip-margin status copy (PlainMathLine)', () => {
  it('never says "Right at 75%" when percentage is 100% (1/1) with 75% target', () => {
    const html100 = renderToStaticMarkup(
      React.createElement(PlainMathLine, { attended: 1, total: 1, target: 75 })
    );
    expect(html100).not.toContain('Right at 75%');
    expect(html100).toContain('On track');

    const htmlExact = renderToStaticMarkup(
      React.createElement(PlainMathLine, { attended: 3, total: 4, target: 75 })
    );
    expect(htmlExact).toContain('Right at 75%');

    const htmlSkip = renderToStaticMarkup(
      React.createElement(PlainMathLine, { attended: 4, total: 4, target: 75 })
    );
    expect(htmlSkip).toContain('Can skip 1 class');

    const htmlNeed = renderToStaticMarkup(
      React.createElement(PlainMathLine, { attended: 1, total: 2, target: 75 })
    );
    expect(htmlNeed).toContain('Need 2 more classes');

    const htmlEmpty = renderToStaticMarkup(
      React.createElement(PlainMathLine, { attended: 0, total: 0, target: 75 })
    );
    expect(htmlEmpty).toContain('No lectures logged yet');
  });

  it('What-If copy logic does not say "Right at your 75% goal." when 100% (1/1) at 75% target', () => {
    const target = 75;
    const nextPct = (1 / 1) * 100;
    const skip = 0;
    const copy =
      skip > 0
        ? `Safe! You can still skip ${skip} more.`
        : Math.abs(nextPct - target) < 1e-9
        ? `Right at your ${target}% goal.`
        : `Above your ${target}% goal · missing 1 drops below ${target}%.`;
    expect(copy).not.toContain('Right at your 75% goal.');
    expect(copy).toContain('Above your 75% goal');
  });
});

describe('QA audit regression checks', () => {
  it('holiday cell with scheduled classes does not report misleading pendingClasses or 0/N done', () => {
    const subj = makeSubject({
      id: 'sub_hol',
      createdAt: '2026-12-01',
      schedule: [
        { day: 1, startTime: '09:00', endTime: '10:00', type: 'class' },
        { day: 1, startTime: '11:00', endTime: '12:00', type: 'class' },
      ],
    });
    const holiday: CalItem = {
      id: 'hol_tue',
      ownerId: 'u_1',
      kind: 'holiday',
      title: 'Holiday',
      date: '2026-12-22', // Tuesday
      day: 1,
      timeSlot: '00:00',
      isTemplate: false,
    };

    const yearly = buildYearlyHeatmap([subj], [], [holiday], '2026-12-01', 'current', {
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    });
    const holCell = yearly.cells.find((c) => c.date === '2026-12-22');
    expect(holCell?.state).toBe('holiday');
    expect(holCell?.totalExpected).toBe(0);
    expect(holCell?.pendingClasses).toBe(0);
  });

  it('heatmap counts only kind=task (not kind=lab) in totalExpected for Overview parity', () => {
    const labItem: CalItem = {
      id: 'lab_1',
      ownerId: 'u_1',
      kind: 'lab',
      title: 'Physics Lab',
      date: '2026-12-22',
      day: 1,
      timeSlot: '14:00',
      isTemplate: false,
    };
    const taskItem: CalItem = {
      id: 'task_1',
      ownerId: 'u_1',
      kind: 'task',
      title: 'Read notes',
      date: '2026-12-22',
      day: 1,
      timeSlot: '18:00',
      isTemplate: false,
      done: true,
    };
    const yearly = buildYearlyHeatmap([], [], [labItem, taskItem], '2026-12-01', 'current', {
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    });
    const cell = yearly.cells.find((c) => c.date === '2026-12-22');
    expect(cell?.tasksTotal).toBe(1);
    expect(cell?.tasksDone).toBe(1);
    expect(cell?.totalExpected).toBe(1);
    expect(cell?.updatedCount).toBe(1);
    expect(cell?.labsCount).toBe(1);
  });

  it('normalizes late-UTC / IST midnight boundary timestamps in local calendar time', () => {
    // 2026-12-30T19:00:00Z == 2026-12-31 00:30 IST (+05:30)
    const utcTimestamp = '2026-12-30T19:00:00Z';
    const expectedLocal = toIsoDate(new Date(utcTimestamp));
    expect(normalizeLocalDateKey(utcTimestamp)).toBe(expectedLocal);
    if (new Date(utcTimestamp).getTimezoneOffset() === -330) {
      expect(normalizeLocalDateKey(utcTimestamp)).toBe('2026-12-31');
    }
  });

  it('isTimeOverlap checks strict interval overlaps without flagging back-to-back slots', () => {
    // Back-to-back: 10:00–11:00 and 11:00–12:00 -> false
    expect(isTimeOverlap(600, 660, 660, 720)).toBe(false);
    // Partial/middle overlap: 10:00–11:00 and 10:30–11:30 -> true
    expect(isTimeOverlap(600, 660, 630, 690)).toBe(true);
    // Contained overlap: 09:00–12:00 and 10:00–11:00 -> true
    expect(isTimeOverlap(540, 720, 600, 660)).toBe(true);
    // Exact match: 10:00–11:00 and 10:00–11:00 -> true
    expect(isTimeOverlap(600, 660, 600, 660)).toBe(true);
  });

  it('blocks same-subject overlap while allowing different-subject overlap on the same date', () => {
    const subA = makeSubject({
      id: 'sub_a',
      createdAt: '2026-12-01',
      schedule: [{ day: 2, startTime: '10:00', endTime: '11:00', type: 'class' }],
    });
    const subB = makeSubject({
      id: 'sub_b',
      createdAt: '2026-12-01',
      schedule: [{ day: 2, startTime: '14:00', endTime: '15:00', type: 'class' }],
    });

    // Same subject partial overlap -> blocked
    expect(
      hasSameSubjectOverlap(
        { subjectId: 'sub_a', date: '2026-12-30', startTime: '10:30', endTime: '11:30' },
        [subA, subB],
        []
      )
    ).toBe(true);

    // Same subject back-to-back -> allowed
    expect(
      hasSameSubjectOverlap(
        { subjectId: 'sub_a', date: '2026-12-30', startTime: '11:00', endTime: '12:00' },
        [subA, subB],
        []
      )
    ).toBe(false);

    // Different subject overlapping subA -> allowed (clash badge shown in Calendar & SubjectDetail)
    expect(
      hasSameSubjectOverlap(
        { subjectId: 'sub_b', date: '2026-12-30', startTime: '10:30', endTime: '11:30' },
        [subA, subB],
        []
      )
    ).toBe(false);
  });

  it('holiday suppresses unlogged virtual slots, counts explicit extra class, and stays holiday blue', () => {
    const subj = makeSubject({
      id: 'sub_hol2',
      createdAt: '2026-12-01',
      schedule: [{ day: 1, startTime: '09:00', endTime: '10:00', type: 'class' }],
    });
    const holiday: CalItem = {
      id: 'hol_22',
      ownerId: 'u_1',
      kind: 'holiday',
      title: 'Holiday',
      date: '2026-12-22', // Tuesday
      day: 1,
      timeSlot: '00:00',
      isTemplate: false,
    };
    const extraClass = makeSession({
      id: 'ext_hol_1',
      subjectId: 'sub_hol2',
      date: '2026-12-22',
      day: 1,
      timeSlot: '15:00',
      type: 'extra',
      status: 'P',
    });

    const semWindow = { startDate: '2026-12-01', endDate: '2026-12-31' };
    const projected = projectSessionsForDateRange([subj], [extraClass], {
      semester: semWindow,
      calItems: [holiday],
      startDate: '2026-12-22',
      endDate: '2026-12-22',
      todayIso: '2026-12-31',
    });
    // Only the explicit extra class appears — unlogged 09:00 regular slot is suppressed
    expect(projected).toHaveLength(1);
    expect(projected[0].id).toBe('ext_hol_1');

    const yearly = buildYearlyHeatmap([subj], [extraClass], [holiday], '2026-12-01', 'current', semWindow);
    const cell = yearly.cells.find((c) => c.date === '2026-12-22');
    expect(cell?.state).toBe('holiday');
    expect(cell?.p).toBe(1);
    expect(cell?.totalExpected).toBe(1);
    expect(cell?.updatedCount).toBe(1);
    expect(cell?.pendingClasses).toBe(0);
  });

  it('regular single-date skip override prevents virtual projection from re-appearing', () => {
    const subj = makeSubject({
      id: 'sub_skip',
      createdAt: '2026-12-21',
      schedule: [{ day: 0, startTime: '09:00', endTime: '10:00', type: 'class' }],
    });
    const skipMarker = makeSession({
      id: buildRegularSessionKey('sub_skip', '2026-12-21', '09:00'),
      subjectId: 'sub_skip',
      date: '2026-12-21',
      day: 0,
      timeSlot: '09:00',
      type: 'regular',
      status: 'U',
      note: SKIPPED_REGULAR_SESSION_NOTE,
    });

    const semWindow = { startDate: '2026-12-21', endDate: '2026-12-27' };
    const projected = projectSessionsForDateRange([subj], [skipMarker], {
      semester: semWindow,
      startDate: '2026-12-21',
      endDate: '2026-12-21',
      todayIso: '2026-12-31',
    });
    expect(projected).toHaveLength(0);

    const yearly = buildYearlyHeatmap([subj], [skipMarker], [], '2026-12-21', 'current', semWindow);
    const cell = yearly.cells.find((c) => c.date === '2026-12-21');
    expect(cell?.totalExpected).toBe(0);
    expect(cell?.pendingClasses).toBe(0);
  });

  it('extra Lab (component=lab, type=extra) filters strictly under Lab tab and preserves metadata', () => {
    const subj = makeSubject({
      id: 'sub_xl',
      components: ['class', 'lab'],
    });
    const sessions: Session[] = [
      makeSession({
        id: 'reg_c',
        subjectId: 'sub_xl',
        date: '2026-12-20',
        type: 'regular',
        component: 'class',
        status: 'A',
      }),
      makeSession({
        id: 'ext_lab_1',
        subjectId: 'sub_xl',
        date: '2026-12-21',
        day: 0,
        timeSlot: '15:00',
        type: 'extra',
        component: 'lab',
        status: 'P',
      }),
    ];

    expect(computeSubjectStatsByComponent(subj, sessions, 'lab', '2026-12-31').attended).toBe(1);
    expect(computeSubjectStatsByComponent(subj, sessions, 'lab', '2026-12-31').total).toBe(1);
    expect(computeSubjectStatsByComponent(subj, sessions, 'class', '2026-12-31').attended).toBe(0);
    expect(computeSubjectStatsByComponent(subj, sessions, 'class', '2026-12-31').total).toBe(1);
    expect(computeSubjectStatsByComponent(subj, sessions, 'combined', '2026-12-31').attended).toBe(1);
    expect(computeSubjectStatsByComponent(subj, sessions, 'combined', '2026-12-31').total).toBe(2);

    // Extra Lab Undo payload preserves day, component: 'lab', type: 'extra'
    const existing = sessions[1];
    const restorePayload = {
      date: existing.date,
      day: existing.day,
      timeSlot: existing.timeSlot,
      type: existing.type,
      component: existing.component,
      status: existing.status,
    };
    expect(restorePayload.day).toBe(0);
    expect(restorePayload.component).toBe('lab');
    expect(restorePayload.type).toBe('extra');
  });

  it('holiday shows pending (missed) or partial when tasks/extra items remain unmarked, and holiday when empty/done', () => {
    const semWindow = { startDate: '2026-12-01', endDate: '2026-12-31' };
    const holiday: CalItem = {
      id: 'hol_22',
      ownerId: 'u_1',
      kind: 'holiday',
      title: 'Holiday',
      date: '2026-12-22',
      day: 1,
      timeSlot: '00:00',
      isTemplate: false,
    };

    // No tasks or extra items -> holiday (blue)
    const emptyHol = buildYearlyHeatmap([], [], [holiday], '2026-12-01', 'current', semWindow);
    expect(emptyHol.cells.find((c) => c.date === '2026-12-22')?.state).toBe('holiday');

    // Pending task on holiday -> missed (rendered as Pending)
    const pendingTask: CalItem = {
      id: 'task_hol_1',
      ownerId: 'u_1',
      kind: 'task',
      title: 'Revise notes',
      date: '2026-12-22',
      day: 1,
      timeSlot: '10:00',
      isTemplate: false,
      done: false,
    };
    const pendingHol = buildYearlyHeatmap([], [], [holiday, pendingTask], '2026-12-01', 'current', semWindow);
    const pendingCell = pendingHol.cells.find((c) => c.date === '2026-12-22');
    expect(pendingCell?.isHoliday).toBe(true);
    expect(pendingCell?.state).toBe('missed');
    expect(pendingCell?.totalExpected).toBe(1);
    expect(pendingCell?.updatedCount).toBe(0);

    // One done extra class + one pending task -> partial
    const doneExtra = makeSession({
      id: 'ext_hol_done',
      subjectId: 'sub_1',
      date: '2026-12-22',
      day: 1,
      timeSlot: '15:00',
      type: 'extra',
      status: 'P',
    });
    const partialHol = buildYearlyHeatmap([], [doneExtra], [holiday, pendingTask], '2026-12-01', 'current', semWindow);
    const partialCell = partialHol.cells.find((c) => c.date === '2026-12-22');
    expect(partialCell?.isHoliday).toBe(true);
    expect(partialCell?.state).toBe('partial');
    expect(partialCell?.totalExpected).toBe(2);
    expect(partialCell?.updatedCount).toBe(1);
  });

  it('blocks only exact duplicates while allowing partial same-subject overlap tagged Conflict 1', () => {
    const subj = makeSubject({
      id: 'sub_dup',
      createdAt: '2026-12-01',
      schedule: [{ day: 2, startTime: '10:00', endTime: '11:00', type: 'class' }],
    });

    // Exact duplicate (same subject, date, startTime, endTime, component) -> blocked
    expect(
      hasExactDuplicateSession(
        { subjectId: 'sub_dup', date: '2026-12-30', startTime: '10:00', endTime: '11:00', component: 'class' },
        [subj],
        []
      )
    ).toBe(true);

    // Different component at same time -> allowed
    expect(
      hasExactDuplicateSession(
        { subjectId: 'sub_dup', date: '2026-12-30', startTime: '10:00', endTime: '11:00', component: 'lab' },
        [subj],
        []
      )
    ).toBe(false);

    // Partial same-subject overlap -> allowed and tagged Conflict 1
    expect(
      hasExactDuplicateSession(
        { subjectId: 'sub_dup', date: '2026-12-30', startTime: '10:30', endTime: '11:30', component: 'class' },
        [subj],
        []
      )
    ).toBe(false);

    const conflicts = detectConflicts([
      { id: 'slot_1', day: 2, startTime: '10:00', endTime: '11:00' },
      { id: 'slot_2', day: 2, startTime: '10:30', endTime: '11:30' },
      { id: 'slot_b2b', day: 2, startTime: '11:30', endTime: '12:30' },
    ]);
    expect(conflicts.get('slot_1')).toBe('Conflict 1');
    expect(conflicts.get('slot_2')).toBe('Conflict 1');
    expect(conflicts.has('slot_b2b')).toBe(false);
  });

  it('preserves distinct persisted regular sessions sharing subjectId+date+timeSlot+component with different endTime', () => {
    const subj = makeSubject({
      id: 'sub_dbms',
      name: 'Database Mgmt Sys.',
      createdAt: '2026-12-01',
      schedule: [{ day: 3, startTime: '09:00', endTime: '10:00', type: 'class' }],
    });
    const sessions: Session[] = [
      makeSession({
        id: buildRegularSessionKey('sub_dbms', '2026-12-31', '09:00'),
        subjectId: 'sub_dbms',
        date: '2026-12-31',
        day: 3,
        timeSlot: '09:00',
        endTime: '10:00',
        type: 'regular',
        component: 'class',
        status: 'P',
      }),
      makeSession({
        id: 'reg_dbms_alt_duration',
        subjectId: 'sub_dbms',
        date: '2026-12-31',
        day: 3,
        timeSlot: '09:00',
        endTime: '10:30',
        type: 'regular',
        component: 'class',
        status: 'A',
      }),
      makeSession({
        id: 'ext_dbms_1',
        subjectId: 'sub_dbms',
        date: '2026-12-31',
        day: 3,
        timeSlot: '11:00',
        endTime: '12:00',
        type: 'extra',
        component: 'class',
        status: 'P',
      }),
      makeSession({
        id: 'ext_dbms_2',
        subjectId: 'sub_dbms',
        date: '2026-12-31',
        day: 3,
        timeSlot: '11:30',
        endTime: '12:30',
        type: 'extra',
        component: 'lab',
        status: 'P',
      }),
    ];

    const projected = projectSessionsForDateRange([subj], sessions, {
      semester: { startDate: '2026-12-01', endDate: '2026-12-31' },
      startDate: '2026-12-31',
      endDate: '2026-12-31',
      todayIso: '2026-12-31',
    });
    expect(projected).toHaveLength(4);
    expect(new Set(projected.map((s) => s.id)).size).toBe(4);
  });

  it('holiday with cancelled regular classes keeps state=holiday and allows overriding any row to P/A/C', () => {
    const semWindow = { startDate: '2026-12-01', endDate: '2026-12-31' };
    const subj = makeSubject({
      id: 'sub_h',
      createdAt: '2026-12-01',
      schedule: [{ day: 1, startTime: '09:00', endTime: '10:00', type: 'class' }],
    });
    const holiday: CalItem = {
      id: 'hol_h',
      ownerId: 'u_1',
      kind: 'holiday',
      title: 'Holiday',
      date: '2026-12-22',
      day: 1,
      timeSlot: '00:00',
      isTemplate: false,
    };
    const cancelledReg = makeSession({
      id: buildRegularSessionKey('sub_h', '2026-12-22', '09:00'),
      subjectId: 'sub_h',
      date: '2026-12-22',
      day: 1,
      timeSlot: '09:00',
      type: 'regular',
      component: 'class',
      status: 'C',
    });
    const overriddenExtra = makeSession({
      id: 'ext_h_override',
      subjectId: 'sub_h',
      date: '2026-12-22',
      day: 1,
      timeSlot: '14:00',
      type: 'extra',
      component: 'class',
      status: 'P',
    });

    const yearly = buildYearlyHeatmap(
      [subj],
      [cancelledReg, overriddenExtra],
      [holiday],
      '2026-12-01',
      'current',
      semWindow
    );
    const cell = yearly.cells.find((c) => c.date === '2026-12-22');
    expect(cell?.state).toBe('holiday');
    expect(cell?.c).toBe(1);
    expect(cell?.p).toBe(1);
    expect(cell?.totalExpected).toBe(2);
    expect(cell?.updatedCount).toBe(2);
    expect(cell?.pendingClasses).toBe(0);
  });

  it('respects per-slot startDate/endDate in virtual projection and detects shrink marked records without touching prior baseline', () => {
    const semWindow = { startDate: '2026-12-01', endDate: '2026-12-31' };
    const subj = makeSubject({
      id: 'sub_slot_rng',
      createdAt: '2026-12-01',
      baseA: 2,
      baseT: 4,
      schedule: [
        {
          day: 0, // Mondays: Dec 7, Dec 14, Dec 21, Dec 28
          startTime: '09:00',
          endTime: '10:00',
          type: 'class',
          startDate: '2026-12-14',
          endDate: '2026-12-21',
        },
      ],
    });

    expect(isWithinSlotRange('2026-12-07', subj.schedule![0], semWindow)).toBe(false);
    expect(isWithinSlotRange('2026-12-14', subj.schedule![0], semWindow)).toBe(true);
    expect(isWithinSlotRange('2026-12-21', subj.schedule![0], semWindow)).toBe(true);
    expect(isWithinSlotRange('2026-12-28', subj.schedule![0], semWindow)).toBe(false);

    const projected = projectSessionsForDateRange([subj], [], {
      semester: semWindow,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      todayIso: '2026-12-31',
    });
    expect(projected.map((s) => s.date)).toEqual(['2026-12-21', '2026-12-14']);

    // Marked record outside narrowed range is flagged; unlogged U is ignored; baseA/baseT untouched
    const oldMarked = makeSession({
      id: buildRegularSessionKey('sub_slot_rng', '2026-12-07', '09:00'),
      subjectId: 'sub_slot_rng',
      date: '2026-12-07',
      day: 0,
      timeSlot: '09:00',
      type: 'regular',
      status: 'P',
    });
    const oldUnmarked = makeSession({
      id: buildRegularSessionKey('sub_slot_rng', '2026-12-28', '09:00'),
      subjectId: 'sub_slot_rng',
      date: '2026-12-28',
      day: 0,
      timeSlot: '09:00',
      type: 'regular',
      status: 'U',
    });
    const inRangeMarked = makeSession({
      id: buildRegularSessionKey('sub_slot_rng', '2026-12-14', '09:00'),
      subjectId: 'sub_slot_rng',
      date: '2026-12-14',
      day: 0,
      timeSlot: '09:00',
      type: 'regular',
      status: 'A',
    });

    const flagged = findSlotOutOfRangeMarkedSessions(
      'sub_slot_rng',
      0,
      '09:00',
      [oldMarked, oldUnmarked, inRangeMarked],
      { startDate: '2026-12-14', endDate: '2026-12-21' },
      semWindow
    );
    expect(flagged.map((s) => s.id)).toEqual([oldMarked.id]);
    expect(subj.baseA).toBe(2);
    expect(subj.baseT).toBe(4);
  });

  it('Holiday modal keep-marked options preserve P/A while overwrite cancels everything and keeps tasks untouched', () => {
    const semWindow = { startDate: '2026-12-01', endDate: '2026-12-31' };
    const dateIso = '2026-12-22'; // Tuesday (day 1)
    const subA = makeSubject({
      id: 'sub_a',
      createdAt: '2026-12-01',
      schedule: [
        { day: 1, startTime: '09:00', endTime: '10:00', type: 'class' },
        { day: 1, startTime: '10:00', endTime: '11:00', type: 'class' },
      ],
    });
    const subB = makeSubject({
      id: 'sub_b',
      createdAt: '2026-12-01',
      schedule: [{ day: 1, startTime: '11:00', endTime: '12:00', type: 'lab' }],
    });

    const markedP = makeSession({
      id: buildRegularSessionKey('sub_a', dateIso, '09:00'),
      semId: 'sem_1',
      subjectId: 'sub_a',
      date: dateIso,
      day: 1,
      timeSlot: '09:00',
      type: 'regular',
      component: 'class',
      status: 'P',
    });
    const pendingReg = makeSession({
      id: buildRegularSessionKey('sub_a', dateIso, '10:00'),
      semId: 'sem_1',
      subjectId: 'sub_a',
      date: dateIso,
      day: 1,
      timeSlot: '10:00',
      type: 'regular',
      component: 'class',
      status: 'U',
    });
    const pendingExtra = makeSession({
      id: 'ext_pending',
      semId: 'sem_1',
      subjectId: 'sub_b',
      date: dateIso,
      day: 1,
      timeSlot: '15:00',
      type: 'extra',
      component: 'class',
      status: 'U',
    });
    const markedExtraA = makeSession({
      id: 'ext_marked_a',
      semId: 'sem_1',
      subjectId: 'sub_b',
      date: dateIso,
      day: 1,
      timeSlot: '16:00',
      type: 'extra',
      component: 'class',
      status: 'A',
    });
    const task: CalItem = {
      id: 'task_hol',
      ownerId: 'u_1',
      semId: 'sem_1',
      kind: 'task',
      title: 'Keep me',
      date: dateIso,
      day: 1,
      timeSlot: '18:00',
      isTemplate: false,
      done: false,
    };
    const holiday: CalItem = {
      id: 'hol_22',
      ownerId: 'u_1',
      semId: 'sem_1',
      kind: 'holiday',
      title: 'Holiday',
      date: dateIso,
      day: 1,
      timeSlot: '00:00',
      isTemplate: false,
    };

    const sessions = [markedP, pendingReg, pendingExtra, markedExtraA];

    // 1. pending_regular: only cancels pendingReg (update) and subB 11:00 virtual lab (create)
    const pReg = computeHolidayCancelPlan({
      ownerId: 'u_1',
      semId: 'sem_1',
      dateIso,
      scope: 'pending_regular',
      subjects: [subA, subB],
      sessions,
      semester: semWindow,
    });
    expect(pReg.toUpdate.map((s) => s.id)).toEqual([pendingReg.id]);
    expect(pReg.toCreate.map((s) => s.id)).toEqual([
      buildRegularSessionKey('sub_b', dateIso, '11:00'),
    ]);

    // 2. pending_all: also cancels pendingExtra, keeps markedP and markedExtraA untouched
    const pAll = computeHolidayCancelPlan({
      ownerId: 'u_1',
      semId: 'sem_1',
      dateIso,
      scope: 'pending_all',
      subjects: [subA, subB],
      sessions,
      semester: semWindow,
    });
    expect(pAll.toUpdate.map((s) => s.id).sort()).toEqual(
      [pendingReg.id, pendingExtra.id].sort()
    );
    expect(pAll.toCreate).toHaveLength(1);

    // 3. overwrite_all: cancels markedP, pendingReg, pendingExtra, markedExtraA + creates subB 11:00
    const pOver = computeHolidayCancelPlan({
      ownerId: 'u_1',
      semId: 'sem_1',
      dateIso,
      scope: 'overwrite_all',
      subjects: [subA, subB],
      sessions,
      semester: semWindow,
    });
    expect(pOver.toUpdate.map((s) => s.id).sort()).toEqual(
      [markedP.id, pendingReg.id, pendingExtra.id, markedExtraA.id].sort()
    );
    expect(pOver.toCreate).toHaveLength(1);

    // Cross-view parity after applying pending_regular
    const applyPlan = (base: Session[], plan: { toUpdate: Session[]; toCreate: Session[] }) => {
      const updatedIds = new Set(plan.toUpdate.map((s) => s.id));
      return [
        ...base.map((s) => (updatedIds.has(s.id) ? { ...s, status: 'C' as const } : s)),
        ...plan.toCreate,
      ];
    };

    const afterPendingReg = applyPlan(sessions, pReg);
    const hmReg = buildYearlyHeatmap(
      [subA, subB],
      afterPendingReg,
      [holiday, task],
      '2026-12-01',
      'current',
      semWindow
    ).cells.find((c) => c.date === dateIso)!;
    expect(hmReg.p).toBe(1); // markedP preserved
    expect(hmReg.a).toBe(1); // markedExtraA preserved
    expect(hmReg.c).toBe(2); // pendingReg + subB virtual lab cancelled
    expect(hmReg.tasksTotal).toBe(1);
    expect(hmReg.tasksDone).toBe(0);
    expect(hmReg.totalExpected).toBe(6); // 5 sessions + 1 task
    expect(hmReg.updatedCount).toBe(4); // 1P + 1A + 2C marked; pendingExtra + task unmarked
    expect(hmReg.state).toBe('partial');

    const statsA = computeSubjectStats(subA, afterPendingReg, '2026-12-31', semWindow);
    expect(statsA.attended).toBe(1);
    expect(statsA.cancelled).toBe(1);
    expect(statsA.total).toBe(1);

    // Cross-view parity after overwrite_all (tasks remain untouched/incomplete)
    const afterOverwrite = applyPlan(sessions, pOver);
    const hmOver = buildYearlyHeatmap(
      [subA, subB],
      afterOverwrite,
      [holiday, task],
      '2026-12-01',
      'current',
      semWindow
    ).cells.find((c) => c.date === dateIso)!;
    expect(hmOver.p).toBe(0);
    expect(hmOver.a).toBe(0);
    expect(hmOver.c).toBe(5);
    expect(hmOver.tasksTotal).toBe(1);
    expect(hmOver.tasksDone).toBe(0);
    expect(hmOver.state).toBe('partial');
  });

  it('resolveEffectiveSlotWindow enforces strict precedence: slot > component > subject > semester', () => {
    const semester = { startDate: '2026-08-01', endDate: '2026-12-31' };
    const subject = {
      startDate: '2026-08-10',
      endDate: '2026-12-20',
      classStartDate: '2026-08-12',
      classEndDate: '2026-11-30',
      labStartDate: '2026-08-20',
      labEndDate: '2026-12-15',
    };

    // Slot overrides component
    expect(
      resolveEffectiveSlotWindow(
        { type: 'class', startDate: '2026-09-01', endDate: '2026-10-31' },
        subject,
        semester
      )
    ).toEqual({ startDate: '2026-09-01', endDate: '2026-10-31' });

    // Component overrides subject
    expect(resolveEffectiveSlotWindow({ type: 'class' }, subject, semester)).toEqual({
      startDate: '2026-08-12',
      endDate: '2026-11-30',
    });
    expect(resolveEffectiveSlotWindow({ type: 'lab' }, subject, semester)).toEqual({
      startDate: '2026-08-20',
      endDate: '2026-12-15',
    });

    // Subject overrides semester when component range is absent
    expect(
      resolveEffectiveSlotWindow(
        { type: 'class' },
        { startDate: '2026-08-10', endDate: '2026-12-20' },
        semester
      )
    ).toEqual({ startDate: '2026-08-10', endDate: '2026-12-20' });

    // Semester fallback when nothing else is set
    expect(resolveEffectiveSlotWindow({ type: 'class' }, {}, semester)).toEqual({
      startDate: '2026-08-01',
      endDate: '2026-12-31',
    });
  });

  it('Class ending earlier than Lab stops virtual Class slots while Lab continues; shrink detects only that component', () => {
    const semWindow = { startDate: '2026-12-01', endDate: '2026-12-31' };
    const subj = makeSubject({
      id: 'sub_cl',
      name: 'Networks',
      createdAt: '2026-12-01',
      baseA: 1,
      baseT: 2,
      components: ['class', 'lab'],
      classStartDate: '2026-12-01',
      classEndDate: '2026-12-15', // Class stops after Dec 15
      labStartDate: '2026-12-01',
      labEndDate: '2026-12-29', // Lab continues through Dec 29
      schedule: [
        { day: 1, startTime: '09:00', endTime: '10:00', type: 'class' }, // Tue: Dec 1, 8, 15, 22, 29
        { day: 1, startTime: '14:00', endTime: '16:00', type: 'lab' },   // Tue: Dec 1, 8, 15, 22, 29
      ],
    });

    expect(getSubjectCustomRangeLabel(subj, semWindow)).toContain('Class:');
    expect(getSubjectCustomRangeLabel(subj, semWindow)).toContain('Lab:');

    const projected = projectSessionsForDateRange([subj], [], {
      semester: semWindow,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      todayIso: '2026-12-31',
    });
    const classDates = projected.filter((s) => s.component === 'class').map((s) => s.date).sort();
    const labDates = projected.filter((s) => s.component === 'lab').map((s) => s.date).sort();
    expect(classDates).toEqual(['2026-12-01', '2026-12-08', '2026-12-15']);
    expect(labDates).toEqual(['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29']);

    // Cross-view parity on Dec 22: only the Lab slot is expected on Heatmap (Class has ended)
    const hmDec22 = buildYearlyHeatmap([subj], [], [], '2026-12-01', 'current', semWindow).cells.find(
      (c) => c.date === '2026-12-22'
    );
    expect(hmDec22?.totalExpected).toBe(1);
    expect(hmDec22?.pendingClasses).toBe(1);

    // Shrinking Class end date to Dec 10 flags ONLY the Dec 15 Class marked record (leaves Lab & prior untouched)
    const markedClassDec15 = makeSession({
      id: 'reg_cl_15',
      subjectId: 'sub_cl',
      date: '2026-12-15',
      day: 1,
      timeSlot: '09:00',
      type: 'regular',
      component: 'class',
      status: 'P',
    });
    const markedLabDec22 = makeSession({
      id: 'reg_lab_22',
      subjectId: 'sub_cl',
      date: '2026-12-22',
      day: 1,
      timeSlot: '14:00',
      type: 'regular',
      component: 'lab',
      status: 'P',
    });
    const out = findSubjectOutOfRangeMarkedSessions(
      'sub_cl',
      {
        classStartDate: '2026-12-01',
        classEndDate: '2026-12-10',
        labStartDate: '2026-12-01',
        labEndDate: '2026-12-29',
      },
      [markedClassDec15, markedLabDec22],
      semWindow
    );
    expect(out.map((s) => s.id)).toEqual(['reg_cl_15']);
    expect(subj.baseA).toBe(1);
    expect(subj.baseT).toBe(2);
  });

  it('deriveSubjectDateRanges derives subject bounds from active components and clears unchecked component dates', () => {
    const sem = { startDate: '2026-08-01', endDate: '2026-12-31' };

    // Class-only subject
    expect(
      deriveSubjectDateRanges(
        ['class'],
        {
          classStartDate: '2026-08-10',
          classEndDate: '2026-11-30',
          labStartDate: '2026-09-01', // ignored because Lab is unchecked
          labEndDate: '2026-10-15',
        },
        sem
      )
    ).toEqual({
      startDate: '2026-08-10',
      endDate: '2026-11-30',
      classStartDate: '2026-08-10',
      classEndDate: '2026-11-30',
      labStartDate: undefined,
      labEndDate: undefined,
    });

    // Both selected with Lab starting later and Class ending earlier -> subject spans min..max
    expect(
      deriveSubjectDateRanges(
        ['class', 'lab'],
        {
          classStartDate: '2026-08-01', // equals sem start -> omitted
          classEndDate: '2026-11-20',
          labStartDate: '2026-08-15',
          labEndDate: '2026-12-10',
        },
        sem
      )
    ).toEqual({
      startDate: undefined,
      endDate: '2026-12-10',
      classStartDate: undefined,
      classEndDate: '2026-11-20',
      labStartDate: '2026-08-15',
      labEndDate: '2026-12-10',
    });

    // Both equal semester default -> all omitted
    expect(
      deriveSubjectDateRanges(
        ['class', 'lab'],
        {
          classStartDate: '2026-08-01',
          classEndDate: '2026-12-31',
          labStartDate: '2026-08-01',
          labEndDate: '2026-12-31',
        },
        sem
      )
    ).toEqual({
      startDate: undefined,
      endDate: undefined,
      classStartDate: undefined,
      classEndDate: undefined,
      labStartDate: undefined,
      labEndDate: undefined,
    });
  });

  it('Holiday includeTasks toggle defaults to false and respects all 3 scopes when true (including zero tasks & Undo parity)', () => {
    const semWindow = { startDate: '2026-12-01', endDate: '2026-12-31' };
    const dateIso = '2026-12-22'; // Tuesday (day 1)
    const pendingTask: CalItem = {
      id: 'task_p',
      ownerId: 'u_1',
      semId: 'sem_1',
      kind: 'task',
      title: 'Pending task',
      date: dateIso,
      day: 1,
      timeSlot: '10:00',
      isTemplate: false,
      done: false,
    };
    const doneTask: CalItem = {
      id: 'task_d',
      ownerId: 'u_1',
      semId: 'sem_1',
      kind: 'task',
      title: 'Done task',
      date: dateIso,
      day: 1,
      timeSlot: '12:00',
      isTemplate: false,
      done: true,
    };
    const holiday: CalItem = {
      id: 'hol_t',
      ownerId: 'u_1',
      semId: 'sem_1',
      kind: 'holiday',
      title: 'Holiday',
      date: dateIso,
      day: 1,
      timeSlot: '00:00',
      isTemplate: false,
    };

    // Default includeTasks=false -> leaves all tasks untouched
    const offPlan = computeHolidayCancelPlan({
      ownerId: 'u_1',
      semId: 'sem_1',
      dateIso,
      scope: 'overwrite_all',
      subjects: [],
      sessions: [],
      calItems: [pendingTask, doneTask],
      includeTasks: false,
      semester: semWindow,
    });
    expect(offPlan.tasksToSkip).toHaveLength(0);

    // includeTasks=true + pending_regular / pending_all -> skips ONLY pendingTask, keeps doneTask
    const pRegPlan = computeHolidayCancelPlan({
      ownerId: 'u_1',
      semId: 'sem_1',
      dateIso,
      scope: 'pending_regular',
      subjects: [],
      sessions: [],
      calItems: [pendingTask, doneTask],
      includeTasks: true,
      semester: semWindow,
    });
    expect(pRegPlan.tasksToSkip.map((t) => t.id)).toEqual(['task_p']);

    const pAllPlan = computeHolidayCancelPlan({
      ownerId: 'u_1',
      semId: 'sem_1',
      dateIso,
      scope: 'pending_all',
      subjects: [],
      sessions: [],
      calItems: [pendingTask, doneTask],
      includeTasks: true,
      semester: semWindow,
    });
    expect(pAllPlan.tasksToSkip.map((t) => t.id)).toEqual(['task_p']);

    // includeTasks=true + overwrite_all -> skips BOTH pendingTask and doneTask
    const overPlan = computeHolidayCancelPlan({
      ownerId: 'u_1',
      semId: 'sem_1',
      dateIso,
      scope: 'overwrite_all',
      subjects: [],
      sessions: [],
      calItems: [pendingTask, doneTask],
      includeTasks: true,
      semester: semWindow,
    });
    expect(overPlan.tasksToSkip.map((t) => t.id).sort()).toEqual(['task_d', 'task_p']);

    // Zero tasks on date -> graceful no-op
    const emptyPlan = computeHolidayCancelPlan({
      ownerId: 'u_1',
      semId: 'sem_1',
      dateIso,
      scope: 'overwrite_all',
      subjects: [],
      sessions: [],
      calItems: [],
      includeTasks: true,
      semester: semWindow,
    });
    expect(emptyPlan.tasksToSkip).toHaveLength(0);

    // Heatmap parity after skipping pendingTask: only doneTask remains -> state 'holiday' (1/1 done)
    const skippedPending: CalItem = { ...pendingTask, skippedDates: [dateIso] };
    const hmAfter = buildYearlyHeatmap(
      [],
      [],
      [holiday, skippedPending, doneTask],
      '2026-12-01',
      'current',
      semWindow
    ).cells.find((c) => c.date === dateIso)!;
    expect(hmAfter.tasksTotal).toBe(1);
    expect(hmAfter.tasksDone).toBe(1);
    expect(hmAfter.state).toBe('holiday');

    // Undo restoring original skippedDates brings pendingTask back -> state 'partial' (1/2 done)
    const hmUndo = buildYearlyHeatmap(
      [],
      [],
      [pendingTask, doneTask],
      '2026-12-01',
      'current',
      semWindow
    ).cells.find((c) => c.date === dateIso)!;
    expect(hmUndo.tasksTotal).toBe(2);
    expect(hmUndo.tasksDone).toBe(1);
    expect(hmUndo.state).toBe('partial');
  });

  it('partitionDashboardSubjectRows splits Class/Lab independently between TODAY and OTHER with exact row counts', () => {
    const semWindow = { startDate: '2026-12-01', endDate: '2026-12-31' };
    const todayIso = '2026-12-31';

    const splitSubj = makeSubject({
      id: 'sub_split',
      name: 'Database Mgmt Sys.',
      components: ['class', 'lab'],
      separateOnDashboard: true,
    });
    const combinedSubj = makeSubject({
      id: 'sub_comb',
      name: 'Networks',
      components: ['class', 'lab'],
      separateOnDashboard: false,
    });

    // Case 1: Only Lab scheduled today for splitSubj -> Lab in TODAY, Class in OTHER (exact counts 1 & 1)
    const c1 = partitionDashboardSubjectRows(
      [splitSubj],
      [],
      [{ subjectId: 'sub_split', component: 'lab' }],
      todayIso,
      semWindow
    );
    expect(c1.todaysRows).toHaveLength(1);
    expect(c1.todaysRows[0].component).toBe('lab');
    expect(c1.todaysRows[0].badge).toBe('LAB');
    expect(c1.otherRows).toHaveLength(1);
    expect(c1.otherRows[0].component).toBe('class');
    expect(c1.otherRows[0].badge).toBe('CLASS');

    // Case 2: Both Class and Lab scheduled today for splitSubj -> both in TODAY, 0 in OTHER
    const c2 = partitionDashboardSubjectRows(
      [splitSubj],
      [],
      [
        { subjectId: 'sub_split', component: 'class' },
        { subjectId: 'sub_split', component: 'lab' },
      ],
      todayIso,
      semWindow
    );
    expect(c2.todaysRows).toHaveLength(2);
    expect(c2.otherRows).toHaveLength(0);

    // Case 3: separateOnDashboard=false with only Lab today -> single combined row in TODAY
    const c3 = partitionDashboardSubjectRows(
      [combinedSubj],
      [],
      [{ subjectId: 'sub_comb', component: 'lab' }],
      todayIso,
      semWindow
    );
    expect(c3.todaysRows).toHaveLength(1);
    expect(c3.todaysRows[0].component).toBe('combined');
    expect(c3.todaysRows[0].badge).toBeUndefined();
    expect(c3.otherRows).toHaveLength(0);
  });

  it('Holiday markTasksCompleted keeps tasks visible as completed (never skipped) and Undo restores them', () => {
    const semWindow = { startDate: '2026-12-01', endDate: '2026-12-31' };
    const dateIso = '2026-12-22'; // Tuesday (day 1)
    const pendingTask: CalItem = {
      id: 'task_keep_p',
      ownerId: 'u_1',
      semId: 'sem_1',
      kind: 'task',
      title: 'Submit lab report',
      date: dateIso,
      day: 1,
      timeSlot: '10:00',
      isTemplate: false,
      done: false,
    };
    const doneTask: CalItem = {
      id: 'task_keep_d',
      ownerId: 'u_1',
      semId: 'sem_1',
      kind: 'task',
      title: 'Read chapter 4',
      date: dateIso,
      day: 1,
      timeSlot: '12:00',
      isTemplate: false,
      done: true,
    };
    const holiday: CalItem = {
      id: 'hol_keep',
      ownerId: 'u_1',
      semId: 'sem_1',
      kind: 'holiday',
      title: 'Holiday',
      date: dateIso,
      day: 1,
      timeSlot: '00:00',
      isTemplate: false,
    };

    const plan = computeHolidayCancelPlan({
      ownerId: 'u_1',
      semId: 'sem_1',
      dateIso,
      target: 'regular',
      keepMarked: true,
      markTasksCompleted: true,
      subjects: [],
      sessions: [],
      calItems: [pendingTask, doneTask],
      semester: semWindow,
    });

    // Pending task is queued to be completed, NEVER skipped/hidden
    expect(plan.tasksToComplete.map((t) => t.id)).toEqual(['task_keep_p']);
    expect(plan.tasksToSkip).toHaveLength(0);

    // After applying completion, both tasks remain visible and completed on the heatmap
    const completedPending: CalItem = { ...pendingTask, done: true };
    const hmAfter = buildYearlyHeatmap(
      [],
      [],
      [holiday, completedPending, doneTask],
      '2026-12-01',
      'current',
      semWindow
    ).cells.find((c) => c.date === dateIso)!;
    expect(hmAfter.tasksTotal).toBe(2);
    expect(hmAfter.tasksDone).toBe(2);
    expect(hmAfter.state).toBe('holiday');

    // Undo restores exact prior done state (1/2 done -> partial)
    const hmUndo = buildYearlyHeatmap(
      [],
      [],
      [pendingTask, doneTask],
      '2026-12-01',
      'current',
      semWindow
    ).cells.find((c) => c.date === dateIso)!;
    expect(hmUndo.tasksTotal).toBe(2);
    expect(hmUndo.tasksDone).toBe(1);
    expect(hmUndo.state).toBe('partial');
  });

  it('Holiday keepMarked=true vs keepMarked=false across target regular and all', () => {
    const semWindow = { startDate: '2026-12-01', endDate: '2026-12-31' };
    const dateIso = '2026-12-22'; // Tuesday (day 1)
    const subj = makeSubject({
      id: 'sub_hm',
      createdAt: '2026-12-01',
      schedule: [
        { day: 1, startTime: '09:00', endTime: '10:00', type: 'class' },
        { day: 1, startTime: '10:00', endTime: '11:00', type: 'class' },
      ],
    });
    const regMarkedP = makeSession({
      id: buildRegularSessionKey('sub_hm', dateIso, '09:00'),
      semId: 'sem_1',
      subjectId: 'sub_hm',
      date: dateIso,
      day: 1,
      timeSlot: '09:00',
      type: 'regular',
      component: 'class',
      status: 'P',
    });
    const extraMarkedA = makeSession({
      id: 'ext_hm_a',
      semId: 'sem_1',
      subjectId: 'sub_hm',
      date: dateIso,
      day: 1,
      timeSlot: '15:00',
      type: 'extra',
      component: 'class',
      status: 'A',
    });
    const extraPending = makeSession({
      id: 'ext_hm_u',
      semId: 'sem_1',
      subjectId: 'sub_hm',
      date: dateIso,
      day: 1,
      timeSlot: '16:00',
      type: 'extra',
      component: 'class',
      status: 'U',
    });
    const sessions = [regMarkedP, extraMarkedA, extraPending];

    // Regular + keepMarked: true -> only creates 10:00 virtual C
    const regKeep = computeHolidayCancelPlan({
      ownerId: 'u_1',
      semId: 'sem_1',
      dateIso,
      target: 'regular',
      keepMarked: true,
      subjects: [subj],
      sessions,
      semester: semWindow,
    });
    expect(regKeep.toUpdate).toHaveLength(0);
    expect(regKeep.toCreate.map((s) => s.timeSlot)).toEqual(['10:00']);

    // Regular + keepMarked: false -> overwrites regMarkedP, leaves extras untouched
    const regOverwrite = computeHolidayCancelPlan({
      ownerId: 'u_1',
      semId: 'sem_1',
      dateIso,
      target: 'regular',
      keepMarked: false,
      subjects: [subj],
      sessions,
      semester: semWindow,
    });
    expect(regOverwrite.toUpdate.map((s) => s.id)).toEqual([regMarkedP.id]);
    expect(regOverwrite.toCreate.map((s) => s.timeSlot)).toEqual(['10:00']);

    // All + keepMarked: true -> updates only extraPending, preserves regMarkedP and extraMarkedA
    const allKeep = computeHolidayCancelPlan({
      ownerId: 'u_1',
      semId: 'sem_1',
      dateIso,
      target: 'all',
      keepMarked: true,
      subjects: [subj],
      sessions,
      semester: semWindow,
    });
    expect(allKeep.toUpdate.map((s) => s.id)).toEqual([extraPending.id]);
    expect(allKeep.toCreate.map((s) => s.timeSlot)).toEqual(['10:00']);

    // All + keepMarked: false -> overwrites regMarkedP, extraMarkedA, extraPending + creates 10:00
    const allOverwrite = computeHolidayCancelPlan({
      ownerId: 'u_1',
      semId: 'sem_1',
      dateIso,
      target: 'all',
      keepMarked: false,
      subjects: [subj],
      sessions,
      semester: semWindow,
    });
    expect(allOverwrite.toUpdate.map((s) => s.id).sort()).toEqual(
      [extraMarkedA.id, extraPending.id, regMarkedP.id].sort()
    );
    expect(allOverwrite.toCreate.map((s) => s.timeSlot)).toEqual(['10:00']);
  });

  it('validateSessionDateInWindow hard-blocks dates outside semester or active component window', () => {
    const semWindow = { startDate: '2026-08-04', endDate: '2026-12-31' };
    const subj = makeSubject({
      id: 'sub_val',
      name: 'Networks',
      components: ['class', 'lab'],
      classStartDate: '2026-08-04',
      classEndDate: '2026-11-15',
      labStartDate: '2026-09-01',
      labEndDate: '2026-12-15',
    });

    // Outside semester window
    expect(validateSessionDateInWindow('2026-08-03', 'class', subj, semWindow)).toContain(
      'outside the semester range'
    );

    // Inside semester, outside Class component range
    expect(validateSessionDateInWindow('2026-11-20', 'class', subj, semWindow)).toBe(
      'Cannot add: date is outside Networks Class range (Aug 4 – Nov 15).'
    );

    // Inside semester, outside Lab component range
    expect(validateSessionDateInWindow('2026-08-20', 'lab', subj, semWindow)).toBe(
      'Cannot add: date is outside Networks Lab range (Sep 1 – Dec 15).'
    );

    // Inside both active component windows -> valid (null)
    expect(validateSessionDateInWindow('2026-11-15', 'class', subj, semWindow)).toBeNull();
    expect(validateSessionDateInWindow('2026-11-20', 'lab', subj, semWindow)).toBeNull();
  });

  it('stopping a Day Editor slot from today preserves past dates while stopping future projections', () => {
    const semWindow = { startDate: '2026-12-01', endDate: '2026-12-31' };
    const todayIso = '2026-12-15'; // Tuesday (day 1)
    const yesterdayIso = '2026-12-14';
    const subjStopped = makeSubject({
      id: 'sub_stop',
      createdAt: '2026-12-01',
      schedule: [
        {
          day: 1, // Tuesdays: Dec 1, Dec 8, Dec 15, Dec 22, Dec 29
          startTime: '09:00',
          endTime: '10:00',
          type: 'class',
          startDate: '2026-12-01',
          endDate: yesterdayIso, // Stopped from today (Dec 15)
        },
      ],
    });

    const pastMarked = makeSession({
      id: buildRegularSessionKey('sub_stop', '2026-12-01', '09:00'),
      subjectId: 'sub_stop',
      date: '2026-12-01',
      day: 1,
      timeSlot: '09:00',
      type: 'regular',
      status: 'P',
    });

    // Projecting across full semester up to Dec 29: Dec 1 (marked) & Dec 8 (virtual) stay; Dec 15/22/29 stop
    const projected = projectSessionsForDateRange([subjStopped], [pastMarked], {
      semester: semWindow,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      todayIso: '2026-12-29',
    });
    expect(projected.map((s) => s.date).sort()).toEqual(['2026-12-01', '2026-12-08']);
    expect(isWithinSlotRange(todayIso, subjStopped.schedule![0], semWindow)).toBe(false);

    // Heatmap preserves past Dec 1 (complete) and Dec 8 (pending), zero classes on Dec 15/22
    const hm = buildYearlyHeatmap([subjStopped], [pastMarked], [], '2026-12-01', 'current', semWindow);
    expect(hm.cells.find((c) => c.date === '2026-12-01')?.state).toBe('complete');
    expect(hm.cells.find((c) => c.date === '2026-12-08')?.pendingClasses).toBe(1);
    expect(hm.cells.find((c) => c.date === '2026-12-15')?.totalExpected ?? 0).toBe(0);
    expect(hm.cells.find((c) => c.date === '2026-12-22')?.totalExpected ?? 0).toBe(0);
  });

  it('hard boundary: 2027-01-01 and 2027-01-08 return 0 virtual classes when semester/component ends 2026-12-31', () => {
    const semWindow = { startDate: '2026-08-04', endDate: '2026-12-31' };
    const cs2003 = makeSubject({
      id: 'cs2003',
      name: 'CS2003',
      createdAt: '2026-08-04',
      components: ['class'],
      classStartDate: '2026-08-04',
      classEndDate: '2026-12-31',
      schedule: [{ day: 4, startTime: '09:00', endTime: '10:00', type: 'class' }], // Friday
    });
    const cs2004 = makeSubject({
      id: 'cs2004',
      name: 'CS2004',
      createdAt: '2026-08-04',
      components: ['class'],
      classStartDate: '2026-08-04',
      classEndDate: '2026-12-31',
      schedule: [{ day: 4, startTime: '11:00', endTime: '12:00', type: 'class' }], // Friday
    });

    // Even if semester window were wider, component endDate 2026-12-31 still blocks Jan 1 & Jan 8, 2027
    const wideSem = { startDate: '2026-08-04', endDate: '2027-01-31' };
    for (const sem of [semWindow, wideSem]) {
      expect(
        isWithinSlotRange('2027-01-01', cs2003.schedule![0], sem, cs2003)
      ).toBe(false);
      expect(
        isWithinSlotRange('2027-01-08', cs2004.schedule![0], sem, cs2004)
      ).toBe(false);

      const projected = projectSessionsForDateRange([cs2003, cs2004], [], {
        semester: sem,
        startDate: '2027-01-01',
        endDate: '2027-01-08',
        todayIso: '2027-01-15',
      });
      expect(projected).toHaveLength(0);
    }
  });

  it('deleting a CANCELLED extra session with no endTime removes it permanently from re-projection', () => {
    const semWindow = { startDate: '2026-08-04', endDate: '2026-12-31' };
    const cs2003 = makeSubject({
      id: 'cs2003',
      name: 'CS2003',
      createdAt: '2026-08-04',
      schedule: [],
    });
    const cancelledExtra = makeSession({
      id: 'ext_cs2003_1100',
      subjectId: 'cs2003',
      date: '2026-12-25',
      day: 4,
      timeSlot: '11:00',
      // intentionally no endTime
      type: 'extra',
      component: 'class',
      status: 'C',
    });

    const before = projectSessionsForDateRange([cs2003], [cancelledExtra], {
      semester: semWindow,
      startDate: '2026-12-25',
      endDate: '2026-12-25',
      todayIso: '2026-12-31',
    });
    expect(before.map((s) => s.id)).toEqual(['ext_cs2003_1100']);

    const afterDelete = projectSessionsForDateRange([cs2003], [], {
      semester: semWindow,
      startDate: '2026-12-25',
      endDate: '2026-12-25',
      todayIso: '2026-12-31',
    });
    expect(afterDelete).toHaveLength(0);
  });

  it('Date Editor single-date skip hides only that exact date while other weeks stay intact', () => {
    const semWindow = { startDate: '2026-12-01', endDate: '2026-12-31' };
    const subj = makeSubject({
      id: 'sub_skip_one',
      createdAt: '2026-12-01',
      schedule: [{ day: 4, startTime: '09:00', endTime: '10:00', type: 'class' }], // Fri: Dec 4, 11, 18, 25
    });
    const skipDec11 = makeSession({
      id: buildRegularSessionKey('sub_skip_one', '2026-12-11', '09:00'),
      subjectId: 'sub_skip_one',
      date: '2026-12-11',
      day: 4,
      timeSlot: '09:00',
      type: 'regular',
      status: 'U',
      note: SKIPPED_REGULAR_SESSION_NOTE,
    });

    const projected = projectSessionsForDateRange([subj], [skipDec11], {
      semester: semWindow,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      todayIso: '2026-12-31',
    });
    expect(projected.map((s) => s.date).sort()).toEqual([
      '2026-12-04',
      '2026-12-18',
      '2026-12-25',
    ]);
  });

  it('Day Editor stopSlotFromDate preserves earlier dates and stops projections on/after stopFromDate', () => {
    const semWindow = { startDate: '2026-12-01', endDate: '2026-12-31' };
    const slot = {
      day: 4, // Fri: Dec 4, 11, 18, 25
      startTime: '09:00',
      endTime: '10:00',
      type: 'class' as const,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    };
    const res = stopSlotFromDate(slot, '2026-12-18', semWindow);
    expect(res).toEqual({ action: 'update', endDate: '2026-12-17' });

    const stoppedSubj = makeSubject({
      id: 'sub_stop_date',
      createdAt: '2026-12-01',
      schedule: [
        { ...slot, endDate: res.action === 'update' ? res.endDate : slot.endDate },
      ],
    });
    const projected = projectSessionsForDateRange([stoppedSubj], [], {
      semester: semWindow,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      todayIso: '2026-12-31',
    });
    expect(projected.map((s) => s.date).sort()).toEqual(['2026-12-04', '2026-12-11']);

    // Stopping on or before slot startDate removes the slot
    expect(stopSlotFromDate(slot, '2026-12-01', semWindow)).toEqual({ action: 'remove' });
  });

  it('rejects CS2003 Class on 2026-11-09 when classEndDate is 2026-10-30', () => {
    const semWindow = { startDate: '2026-08-04', endDate: '2026-12-31' };
    const cs2003 = makeSubject({
      id: 'cs2003',
      name: 'CS2003',
      components: ['class', 'lab'],
      classStartDate: '2026-08-04',
      classEndDate: '2026-10-30',
      labStartDate: '2026-08-04',
      labEndDate: '2026-12-31',
    });

    expect(validateSessionDateInWindow('2026-11-09', 'class', cs2003, semWindow)).toBe(
      'Cannot add: date is outside CS2003 Class range (Aug 4 – Oct 30).'
    );
    expect(validateSessionDateInWindow('2026-10-30', 'class', cs2003, semWindow)).toBeNull();
    expect(validateSessionDateInWindow('2026-11-09', 'lab', cs2003, semWindow)).toBeNull();
  });
});
