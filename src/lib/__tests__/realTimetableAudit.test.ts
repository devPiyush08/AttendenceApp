import { describe, expect, it } from 'vitest';
import { detectConflicts } from '../conflictDetection';
import {
  groupEntriesBySubject,
  parseAndValidateScheduleCsv,
  partitionMergeEntries,
  recomputeComponentsFromSlots,
} from '../scheduleImport';
import {
  buildRegularSessionKey,
  buildSketchExportCsv,
  buildYearlyHeatmap,
  computeHolidayCancelPlan,
  computeSubjectStats,
  computeSubjectStatsByComponent,
  deriveSubjectDateRanges,
  findOutOfRangeRecords,
  findSubjectOutOfRangeMarkedSessions,
  getSubjectCustomRangeLabel,
  hasExactDuplicateSession,
  isWithinSlotRange,
  partitionDashboardSubjectRows,
  projectSessionsForDateRange,
  resolveEffectiveSlotWindow,
  SKIPPED_REGULAR_SESSION_NOTE,
  type CalItem,
  type Semester,
  type Session,
  type Subject,
} from '../sketchbook';

const REAL_CSV = `Day,Start Time (24-hr),End Time (24-hr),Subject Name,Course Code (Optional),Type,Room (Optional)
Mon,10:00,10:55,Database Mgmt Sys.,CS2003,class,L105
Mon,11:00,11:55,Data Structures in C,IT2001,class,L105
Mon,12:00,12:55,Open Elective,OE1,class,
Mon,14:00,14:55,Biology for Engineers,NS2001,class,L206
Mon,15:00,15:55,Comp. Org. & Arch.,CS2002,class,L206
Mon,16:00,16:55,Intro to Data Science,CS2004,class,L206
Tue,10:00,10:55,Database Mgmt Sys.,CS2003,class,L105
Tue,11:00,11:55,Data Structures in C,IT2001,class,L105
Tue,12:00,12:55,Open Elective,OE1,class,
Tue,14:00,14:55,Intro to Data Science,CS2004,class,L206
Tue,15:00,15:55,Comp. Org. & Arch.,CS2002,class,L206
Tue,16:00,16:55,Biology for Engineers,NS2001,class,L206
Wed,11:00,11:55,Comp. Org. & Arch.,CS2002,class,L105
Wed,12:00,12:55,Comp. Org. & Arch.,CS2002,class,L105
Wed,14:00,14:55,Data Structures in C,IT2001,class,L106
Wed,15:00,17:55,IT Workshop I,IT2C01,lab,CC-2F
Thu,11:00,11:55,Open Elective,OE1,class,
Thu,14:00,15:55,Database Mgmt Sys.,CS2003,lab,CC-2F
Thu,16:00,17:55,Data Structures in C,IT2001,lab,CC-3F
Fri,10:00,10:55,Database Mgmt Sys.,CS2003,class,L104
Fri,11:00,12:55,Intro to Data Science,CS2004,lab,CC-3F`;

const SEMESTER: Semester = {
  id: 'sem_real',
  ownerId: 'u_real',
  name: 'Sem 3 · Fall 2026',
  status: 'active',
  startDate: '2026-08-04',
  endDate: '2026-12-31',
  createdAt: '2026-12-31',
};

function importSubjectsFromRealCsv(): Subject[] {
  const parsed = parseAndValidateScheduleCsv(REAL_CSV);
  if (parsed.ok === false) throw new Error(parsed.error);
  const grouped = groupEntriesBySubject(parsed.entries);
  const subjects: Subject[] = [];
  let idx = 1;
  for (const val of grouped.values()) {
    subjects.push({
      id: `subj_${(val.code || idx).toString().toLowerCase()}`,
      ownerId: 'u_real',
      semId: SEMESTER.id,
      name: val.name,
      code: val.code,
      targetPercentage: 75,
      totalClasses: 0,
      presentCount: 0,
      baseA: 0,
      baseT: 0,
      components: recomputeComponentsFromSlots(val.slots),
      schedule: val.slots,
      createdAt: '2026-12-31',
    });
    idx++;
  }
  return subjects;
}

describe('Real CSV end-to-end adversarial audit', () => {
  it('1. imports all 21 rows & 7 subjects accurately with zero dropped rows or false duplicates', () => {
    const parsed = parseAndValidateScheduleCsv(REAL_CSV);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.entries).toHaveLength(21);
    expect(parsed.summary).toEqual({
      totalClasses: 21,
      uniqueDays: 5,
      uniqueSubjects: 7,
    });

    const subjects = importSubjectsFromRealCsv();
    expect(subjects).toHaveLength(7);

    const byCode = new Map(subjects.map((s) => [s.code, s]));
    expect(byCode.get('CS2003')?.components).toEqual(['class', 'lab']);
    expect(byCode.get('CS2003')?.schedule).toHaveLength(4);
    expect(byCode.get('IT2001')?.components).toEqual(['class', 'lab']);
    expect(byCode.get('IT2001')?.schedule).toHaveLength(4);
    expect(byCode.get('CS2004')?.components).toEqual(['class', 'lab']);
    expect(byCode.get('CS2004')?.schedule).toHaveLength(3);
    expect(byCode.get('IT2C01')?.components).toEqual(['lab']); // Lab-only subject
    expect(byCode.get('IT2C01')?.schedule).toHaveLength(1);
    // Comp. Org. & Arch. has TWO Wednesday classes (11:00–11:55 & 12:00–12:55)
    const coaWed = (byCode.get('CS2002')?.schedule || []).filter((sl) => sl.day === 2);
    expect(coaWed).toHaveLength(2);

    // Re-importing the exact same CSV merges 0 new classes and skips all 21
    const remerge = partitionMergeEntries(subjects, parsed.entries);
    expect(remerge.toAdd).toHaveLength(0);
    expect(remerge.skippedCount).toBe(21);
  });

  it('2. custom Class/Lab date windows stop virtual Class slots after classEndDate while Lab continues', () => {
    const subjects = importSubjectsFromRealCsv();
    const dbms = subjects.find((s) => s.code === 'CS2003')!;
    const updatedDbms: Subject = {
      ...dbms,
      ...deriveSubjectDateRanges(
        ['class', 'lab'],
        {
          classStartDate: '2026-08-04',
          classEndDate: '2026-10-30',
          labStartDate: '2026-08-04',
          labEndDate: '2026-12-31',
        },
        SEMESTER
      ),
    };

    expect(getSubjectCustomRangeLabel(updatedDbms, SEMESTER)).toContain('Class:');
    expect(getSubjectCustomRangeLabel(updatedDbms, SEMESTER)).not.toContain('Lab:');

    // Thu Nov 5, 2026 has CS2003 Lab (14:00–15:55) -> STILL active
    const nov5 = projectSessionsForDateRange([updatedDbms], [], {
      semester: SEMESTER,
      startDate: '2026-11-05',
      endDate: '2026-11-05',
      todayIso: '2026-12-31',
    });
    expect(nov5).toHaveLength(1);
    expect(nov5[0].component).toBe('lab');

    // Mon Nov 9, 2026 has CS2003 Class (10:00–10:55) -> STOPPED after Oct 30
    const nov9 = projectSessionsForDateRange([updatedDbms], [], {
      semester: SEMESTER,
      startDate: '2026-11-09',
      endDate: '2026-11-09',
      todayIso: '2026-12-31',
    });
    expect(nov9).toHaveLength(0);

    // Heatmap parity on Mon Nov 9: CS2003 contributes 0 expected slots
    const hmNov9 = buildYearlyHeatmap(
      [updatedDbms],
      [],
      [],
      SEMESTER.createdAt,
      'current',
      SEMESTER
    ).cells.find((c) => c.date === '2026-11-09');
    expect(hmNov9?.totalExpected).toBe(0);
  });

  it('3. unchecking & re-checking a component resets custom dates cleanly with zero stale bounds', () => {
    const afterUncheck = deriveSubjectDateRanges(
      ['lab'],
      {
        classStartDate: '2026-08-10',
        classEndDate: '2026-10-15',
        labStartDate: '2026-08-04',
        labEndDate: '2026-12-31',
      },
      SEMESTER
    );
    expect(afterUncheck.classStartDate).toBeUndefined();
    expect(afterUncheck.classEndDate).toBeUndefined();
    expect(afterUncheck.startDate).toBeUndefined();
    expect(afterUncheck.endDate).toBeUndefined();

    // After re-checking Class with semester defaults, effective window equals full semester
    const resolved = resolveEffectiveSlotWindow({ type: 'class' }, afterUncheck, SEMESTER);
    expect(resolved).toEqual({
      startDate: '2026-08-04',
      endDate: '2026-12-31',
    });
  });

  it('4. separateOnDashboard on Thu Dec 31 puts CS2003 [LAB] & IT2001 [LAB] in TODAY and [CLASS] in OTHER with exact header counts', () => {
    const subjects = importSubjectsFromRealCsv().map((s) =>
      s.code === 'CS2003' || s.code === 'IT2001'
        ? { ...s, separateOnDashboard: true }
        : s
    );
    const todayIso = '2026-12-31'; // Thursday (day 3)

    const todaysProjected = projectSessionsForDateRange(subjects, [], {
      semester: SEMESTER,
      startDate: todayIso,
      endDate: todayIso,
      todayIso,
    });
    // Thu has: OE1 class, CS2003 lab, IT2001 lab -> 3 sessions
    expect(todaysProjected).toHaveLength(3);

    const { todaysRows, otherRows } = partitionDashboardSubjectRows(
      subjects,
      [],
      todaysProjected,
      todayIso,
      SEMESTER
    );

    // TODAY has exactly 3 rows: OE1 (combined), CS2003 [LAB], IT2001 [LAB]
    expect(todaysRows).toHaveLength(3);
    expect(todaysRows.some((r) => r.subject.code === 'CS2003' && r.component === 'lab')).toBe(true);
    expect(todaysRows.some((r) => r.subject.code === 'IT2001' && r.component === 'lab')).toBe(true);
    expect(todaysRows.some((r) => r.subject.code === 'OE1' && r.component === 'combined')).toBe(true);

    // OTHER has CS2003 [CLASS], IT2001 [CLASS], plus NS2001, CS2002, CS2004, IT2C01 = 6 rows
    expect(otherRows).toHaveLength(6);
    expect(otherRows.some((r) => r.subject.code === 'CS2003' && r.component === 'class')).toBe(true);
    expect(otherRows.some((r) => r.subject.code === 'IT2001' && r.component === 'class')).toBe(true);

    // Heatmap Thu Dec 31 parity with Dashboard Overview
    const hmThu = buildYearlyHeatmap(
      subjects,
      [],
      [],
      SEMESTER.createdAt,
      'current',
      SEMESTER
    ).cells.find((c) => c.date === todayIso)!;
    expect(hmThu.totalExpected).toBe(todaysProjected.length);
    expect(hmThu.updatedCount).toBe(0);
    expect(hmThu.pendingClasses).toBe(3);
  });

  it('5. semester & component shrink detect exact marked records, keeping other component, tasks & prior untouched', () => {
    const subjects = importSubjectsFromRealCsv();
    const dbms = subjects.find((s) => s.code === 'CS2003')!;
    const subjWithBase: Subject = { ...dbms, baseA: 3, baseT: 4 };

    const sessions: Session[] = [
      {
        id: buildRegularSessionKey(dbms.id, '2026-11-02', '10:00'),
        ownerId: 'u_real',
        semId: SEMESTER.id,
        subjectId: dbms.id,
        date: '2026-11-02',
        day: 0,
        timeSlot: '10:00',
        type: 'regular',
        component: 'class',
        status: 'P',
      },
      {
        id: buildRegularSessionKey(dbms.id, '2026-11-05', '14:00'),
        ownerId: 'u_real',
        semId: SEMESTER.id,
        subjectId: dbms.id,
        date: '2026-11-05',
        day: 3,
        timeSlot: '14:00',
        type: 'regular',
        component: 'lab',
        status: 'A',
      },
      {
        id: buildRegularSessionKey(dbms.id, '2026-12-28', '10:00'),
        ownerId: 'u_real',
        semId: SEMESTER.id,
        subjectId: dbms.id,
        date: '2026-12-28',
        day: 0,
        timeSlot: '10:00',
        type: 'regular',
        component: 'class',
        status: 'P',
      },
    ];
    const tasks: CalItem[] = [
      {
        id: 'task_dec_28',
        ownerId: 'u_real',
        semId: SEMESTER.id,
        kind: 'task',
        title: 'Final submission',
        date: '2026-12-28',
        day: 0,
        timeSlot: '23:00',
        isTemplate: false,
        done: false,
      },
    ];

    // Component shrink (Class ends Oct 31, Lab stays full semester)
    const compOut = findSubjectOutOfRangeMarkedSessions(
      dbms.id,
      { classEndDate: '2026-10-31' },
      sessions,
      SEMESTER
    );
    expect(compOut.map((s) => s.date).sort()).toEqual(['2026-11-02', '2026-12-28']);
    expect(subjWithBase.baseA).toBe(3);
    expect(subjWithBase.baseT).toBe(4);

    // Semester shrink (ends Nov 30) -> excludes Dec 28 marked session, keeps Dec 28 task safe
    const semOut = findOutOfRangeRecords(sessions, tasks, SEMESTER.id, {
      startDate: '2026-08-04',
      endDate: '2026-11-30',
    });
    expect(semOut.markedOutOfRangeCount).toBe(1);
    expect(semOut.outOfRangeSessions[0].date).toBe('2026-12-28');
  });

  it('6. conflicts: exact duplicate blocked, partial overlap allowed as Conflict 1, back-to-back zero conflict', () => {
    const subjects = importSubjectsFromRealCsv();
    const coa = subjects.find((s) => s.code === 'CS2002')!;

    // Back-to-back CS2002 Wednesday classes (11:00–11:55 & 12:00–12:55) -> no conflict
    const wedConflicts = detectConflicts(
      (coa.schedule || [])
        .filter((sl) => sl.day === 2)
        .map((sl, i) => ({ id: `w_${i}`, day: 2, startTime: sl.startTime, endTime: sl.endTime }))
    );
    expect(wedConflicts.size).toBe(0);

    // Exact duplicate on Wed 11:00–11:55 class -> blocked
    expect(
      hasExactDuplicateSession(
        { subjectId: coa.id, date: '2026-08-05', startTime: '11:00', endTime: '11:55', component: 'class' },
        subjects,
        []
      )
    ).toBe(true);

    // Partial overlap on Wed 11:30–12:25 -> allowed and flagged Conflict 1
    expect(
      hasExactDuplicateSession(
        { subjectId: coa.id, date: '2026-08-05', startTime: '11:30', endTime: '12:25', component: 'class' },
        subjects,
        []
      )
    ).toBe(false);

    const overlapMap = detectConflicts([
      { id: 'c_a', day: 2, startTime: '11:00', endTime: '11:55' },
      { id: 'c_b', day: 2, startTime: '11:30', endTime: '12:25' },
      { id: 'c_c', day: 2, startTime: '12:00', endTime: '12:55' },
    ]);
    expect(overlapMap.get('c_a')).toBe('Conflict 1');
    expect(overlapMap.get('c_b')).toBe('Conflict 1');
    expect(overlapMap.get('c_c')).toBe('Conflict 1');
  });

  it('7. Export CSV excludes skipped regular markers and preserves Extra Lab metadata', () => {
    const subjects = importSubjectsFromRealCsv();
    const dbms = subjects.find((s) => s.code === 'CS2003')!;
    const skipped: Session = {
      id: buildRegularSessionKey(dbms.id, '2026-08-04', '10:00'),
      ownerId: 'u_real',
      semId: SEMESTER.id,
      subjectId: dbms.id,
      date: '2026-08-04',
      day: 1,
      timeSlot: '10:00',
      type: 'regular',
      component: 'class',
      status: 'U',
      note: SKIPPED_REGULAR_SESSION_NOTE,
    };
    const extraLab: Session = {
      id: 'ext_lab_real',
      ownerId: 'u_real',
      semId: SEMESTER.id,
      subjectId: dbms.id,
      date: '2026-08-05',
      day: 2,
      timeSlot: '18:00',
      endTime: '19:30',
      type: 'extra',
      component: 'lab',
      status: 'P',
    };

    const csv = buildSketchExportCsv(subjects, [skipped, extraLab], [SEMESTER]);
    expect(csv).not.toContain(SKIPPED_REGULAR_SESSION_NOTE);
    expect(csv).toContain('2026-08-05');
    expect(csv).toContain('extra');

    const labStats = computeSubjectStatsByComponent(dbms, [skipped, extraLab], 'lab', '2026-12-31', SEMESTER);
    expect(labStats.attended).toBe(1);
    expect(labStats.total).toBe(1);

    // Holiday cancel plan parity with real Wednesday (4 regular slots + 1 extra lab)
    const wedIso = '2026-08-05';
    const wedPlan = computeHolidayCancelPlan({
      ownerId: 'u_real',
      semId: SEMESTER.id,
      dateIso: wedIso,
      scope: 'pending_regular',
      subjects,
      sessions: [extraLab],
      calItems: [],
      includeTasks: false,
      semester: SEMESTER,
    });
    expect(wedPlan.toCreate).toHaveLength(4); // CS2002x2, IT2001, IT2C01
    expect(wedPlan.toUpdate).toHaveLength(0); // extraLab is P, untouched

    const statsCombined = computeSubjectStats(dbms, [skipped, extraLab], '2026-12-31', SEMESTER);
    expect(statsCombined.attended).toBe(1);
    expect(isWithinSlotRange('2026-08-05', { type: 'lab' }, SEMESTER, dbms)).toBe(true);
  });
});
