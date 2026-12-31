import { describe, expect, it } from 'vitest';
import { detectConflicts } from '../conflictDetection';
import {
  groupEntriesBySubject,
  parseAndValidateScheduleCsv,
  partitionMergeEntries,
  recomputeComponentsFromSlots,
} from '../scheduleImport';
import {
  addMonthsSafe,
  computeSubjectStatsByComponent,
  generateCourseCode,
  getSubjectComponents,
  isWithinSemester,
  normalizeCourseCodeKey,
} from '../sketchbook';

describe('detectConflicts', () => {
  it('groups overlapping same-day classes into shared conflict badges', () => {
    const map = detectConflicts([
      { id: 'a', day: 0, startTime: '09:00', endTime: '10:00' },
      { id: 'b', day: 0, startTime: '09:30', endTime: '10:30' },
      { id: 'c', day: 0, startTime: '10:15', endTime: '11:00' }, // transitive overlap with b -> C1
      { id: 'd', day: 0, startTime: '11:00', endTime: '12:00' }, // touches end of c -> no overlap
      { id: 'e', day: 0, startTime: '14:00', endTime: '15:00' },
      { id: 'f', day: 0, startTime: '14:30', endTime: '15:30' },
      { id: 'g', day: 1, startTime: '09:00', endTime: '10:00' }, // different day
    ]);

    expect(map.get('a')).toBe('Conflict 1');
    expect(map.get('b')).toBe('Conflict 1');
    expect(map.get('c')).toBe('Conflict 1');
    expect(map.has('d')).toBe(false);
    expect(map.get('e')).toBe('Conflict 2');
    expect(map.get('f')).toBe('Conflict 2');
    expect(map.has('g')).toBe(false);
  });
});

describe('scheduleImport (CSV)', () => {
  const HEADER =
    'Day,Start Time (24-hr),End Time (24-hr),Subject Name,Course Code (Optional),Type,Room (Optional)';

  it('parses valid rows with CRLF, blank rows, full/short day names, and missing optional fields', () => {
    const csv = [
      HEADER,
      '',
      'Mon,9:00,10:00,Linear Algebra,MA101,Class,B-204',
      '   ,   ,   ,   ,   ,   ,   ',
      'Wednesday,14:00,16:00,Physics Lab,,Lab,',
      'Friday,11:00,12:00,Discrete Math,CS201,,',
    ].join('\r\n');

    const res = parseAndValidateScheduleCsv(csv);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.entries).toHaveLength(3);
      expect(res.entries[0]).toEqual({
        day: 0,
        startTime: '09:00',
        endTime: '10:00',
        subject: 'Linear Algebra',
        code: 'MA101',
        type: 'class',
        room: 'B-204',
      });
      expect(res.entries[1]).toEqual({
        day: 2,
        startTime: '14:00',
        endTime: '16:00',
        subject: 'Physics Lab',
        type: 'lab',
      });
      expect(res.entries[2]).toEqual({
        day: 4,
        startTime: '11:00',
        endTime: '12:00',
        subject: 'Discrete Math',
        code: 'CS201',
        type: 'class',
      });
      expect(res.summary).toEqual({
        totalClasses: 3,
        uniqueDays: 3,
        uniqueSubjects: 3,
      });
    }
  });

  it('handles quoted commas and maps tutorial -> class', () => {
    const csv = [
      '  day , start time , end time , subject , course code , type , room ',
      'Tue,10:00,11:00,"Signals, Systems & Control",EE202,Tutorial,"Hall A, Wing 2"',
    ].join('\n');

    const res = parseAndValidateScheduleCsv(csv);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.entries[0]).toEqual({
        day: 1,
        startTime: '10:00',
        endTime: '11:00',
        subject: 'Signals, Systems & Control',
        code: 'EE202',
        type: 'class',
        room: 'Hall A, Wing 2',
      });
    }
  });

  it('reports clear row-numbered errors for invalid Day and endTime <= startTime', () => {
    const badDayCsv = [
      HEADER,
      'Mon,09:00,10:00,Math,MA101,Class,101',
      '',
      'Funday,11:00,12:00,History,HI101,Class,102',
    ].join('\n');

    const badDay = parseAndValidateScheduleCsv(badDayCsv);
    expect(badDay.ok).toBe(false);
    if ('error' in badDay) {
      expect(badDay.error).toContain("Row 4: invalid Day 'Funday'");
    }

    const badTimeCsv = [
      HEADER,
      'Thu,14:00,13:30,Algorithms,CS301,Class,202',
    ].join('\n');

    const badTime = parseAndValidateScheduleCsv(badTimeCsv);
    expect(badTime.ok).toBe(false);
    if ('error' in badTime) {
      expect(badTime.error).toContain('Row 2: End Time must be after Start Time');
    }

    const equalTimeCsv = [
      HEADER,
      'Fri,09:00,09:00,Operating Systems,CS302,Class,203',
    ].join('\n');

    const equalTime = parseAndValidateScheduleCsv(equalTimeCsv);
    expect(equalTime.ok).toBe(false);
    if ('error' in equalTime) {
      expect(equalTime.error).toContain('End Time must be after Start Time');
    }
  });

  it('skips exact duplicates matching day + startTime + subject when merging', () => {
    const existing = [
      {
        name: 'Linear Algebra',
        schedule: [{ day: 0, startTime: '09:00', endTime: '10:00' }],
      },
    ];
    const incoming = [
      {
        day: 0,
        startTime: '09:00',
        endTime: '10:00',
        subject: 'linear algebra',
        type: 'class' as const,
      },
      {
        day: 1,
        startTime: '09:00',
        endTime: '10:00',
        subject: 'Linear Algebra',
        type: 'class' as const,
      },
    ];
    const { toAdd, skippedCount } = partitionMergeEntries(existing, incoming);
    expect(toAdd).toHaveLength(1);
    expect(toAdd[0].day).toBe(1);
    expect(skippedCount).toBe(1);
  });

  it('deduplicates class and lab for the same normalized course code onto one subject', () => {
    const grouped = groupEntriesBySubject([
      { day: 0, startTime: '09:00', endTime: '10:00', subject: 'Data Structures', code: 'CS-201', type: 'class' },
      { day: 2, startTime: '14:00', endTime: '16:00', subject: 'DS Lab', code: 'cs 201', type: 'lab' },
    ]);
    expect(grouped.size).toBe(1);
    const [entry] = Array.from(grouped.values());
    expect(entry.components).toEqual(['class', 'lab']);
    expect(entry.slots).toHaveLength(2);
    expect(entry.slots[1].type).toBe('lab');
  });

  it('generates collision-safe course codes and computes component analytics', () => {
    expect(normalizeCourseCodeKey(' cs-101 ')).toBe('CS101');
    const c1 = generateCourseCode('Linear Algebra', []);
    const c2 = generateCourseCode('Linear Algebra', [{ code: c1 }]);
    expect(c1.length).toBeLessThanOrEqual(8);
    expect(c2).not.toBe(c1);

    const subj = {
      id: 's1',
      ownerId: 'u1',
      name: 'Physics',
      targetPercentage: 75,
      totalClasses: 0,
      presentCount: 0,
      baseA: 0,
      baseT: 0,
      components: ['class', 'lab'] as ('class' | 'lab')[],
    };
    const sess = [
      { id: '1', ownerId: 'u1', subjectId: 's1', date: '2026-12-01', day: 1, timeSlot: '09:00', type: 'regular' as const, component: 'class' as const, status: 'P' as const },
      { id: '2', ownerId: 'u1', subjectId: 's1', date: '2026-12-02', day: 2, timeSlot: '09:00', type: 'regular' as const, component: 'class' as const, status: 'A' as const },
      { id: '3', ownerId: 'u1', subjectId: 's1', date: '2026-12-03', day: 3, timeSlot: '14:00', type: 'regular' as const, component: 'lab' as const, status: 'P' as const },
    ];
    expect(computeSubjectStatsByComponent(subj, sess, 'class').percentage).toBe(50);
    expect(computeSubjectStatsByComponent(subj, sess, 'lab').percentage).toBe(100);
    expect(computeSubjectStatsByComponent(subj, sess, 'combined').attended).toBe(2);
    expect(computeSubjectStatsByComponent(subj, sess, 'combined').total).toBe(3);
  });

  it('derives lab-only vs class+lab components dynamically from schedule slots when components is missing', () => {
    expect(
      getSubjectComponents({
        components: undefined,
        schedule: [{ day: 3, startTime: '14:00', endTime: '16:00', type: 'lab', room: 'CC-2F' }],
      })
    ).toEqual(['lab']);

    expect(
      getSubjectComponents({
        components: undefined,
        schedule: [
          { day: 0, startTime: '09:00', endTime: '10:00', type: 'class' },
          { day: 3, startTime: '14:00', endTime: '16:00', type: 'lab' },
        ],
      })
    ).toEqual(['class', 'lab']);

    expect(
      getSubjectComponents({
        components: undefined,
        schedule: [{ day: 1, startTime: '10:00', endTime: '11:00' }],
      })
    ).toEqual(['class']);

    // CSV lab-only subject preserves type='lab' and components=['lab']
    const csv = [
      'Day,Start Time (24-hr),End Time (24-hr),Subject Name,Course Code (Optional),Type,Room (Optional)',
      'Thu,14:00,16:00,IT Workshop I,IT2C01,lab,CC-2F',
    ].join('\n');
    const parsed = parseAndValidateScheduleCsv(csv);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const grouped = groupEntriesBySubject(parsed.entries);
      const [workshop] = Array.from(grouped.values());
      expect(workshop.components).toEqual(['lab']);
      expect(workshop.slots[0].type).toBe('lab');
      expect(recomputeComponentsFromSlots(workshop.slots)).toEqual(['lab']);
    }
  });

  it('recomputes components purely from slots and treats legacy untyped sessions as class', () => {
    expect(
      recomputeComponentsFromSlots([
        { day: 3, startTime: '14:00', endTime: '16:00', type: 'lab' },
        { day: 4, startTime: '14:00', endTime: '16:00', type: 'lab' },
      ])
    ).toEqual(['lab']);

    expect(
      recomputeComponentsFromSlots([
        { day: 0, startTime: '09:00', endTime: '10:00', type: 'class' },
        { day: 3, startTime: '14:00', endTime: '16:00', type: 'lab' },
      ])
    ).toEqual(['class', 'lab']);

    expect(
      recomputeComponentsFromSlots([
        { day: 1, startTime: '10:00', endTime: '11:00', type: 'class' },
      ])
    ).toEqual(['class']);

    const subj = {
      id: 's2',
      ownerId: 'u1',
      name: 'Networks',
      targetPercentage: 75,
      totalClasses: 0,
      presentCount: 0,
      baseA: 0,
      baseT: 0,
      components: ['class', 'lab'] as ('class' | 'lab')[],
    };
    const sessions = [
      // Legacy session without component field -> counted under 'class'
      { id: '1', ownerId: 'u1', subjectId: 's2', date: '2026-12-01', day: 1, timeSlot: '09:00', type: 'regular' as const, status: 'P' as const },
      { id: '2', ownerId: 'u1', subjectId: 's2', date: '2026-12-02', day: 2, timeSlot: '14:00', type: 'regular' as const, component: 'lab' as const, status: 'A' as const },
    ];
    expect(computeSubjectStatsByComponent(subj, sessions, 'class').attended).toBe(1);
    expect(computeSubjectStatsByComponent(subj, sessions, 'class').total).toBe(1);
    expect(computeSubjectStatsByComponent(subj, sessions, 'lab').attended).toBe(0);
    expect(computeSubjectStatsByComponent(subj, sessions, 'lab').total).toBe(1);
    expect(computeSubjectStatsByComponent(subj, sessions, 'combined').attended).toBe(1);
    expect(computeSubjectStatsByComponent(subj, sessions, 'combined').total).toBe(2);
  });
});

describe('semester date helpers & CSV weekend support', () => {
  it('addMonthsSafe clamps month-end dates without timezone drift', () => {
    expect(addMonthsSafe('2026-08-31', 6)).toBe('2027-02-28');
    expect(addMonthsSafe('2027-08-31', 6)).toBe('2028-02-29'); // leap year
    expect(addMonthsSafe('2026-01-15', 6)).toBe('2026-07-15');
  });

  it('isWithinSemester handles legacy semesters and inclusive boundaries', () => {
    expect(isWithinSemester('2026-05-01', {})).toBe(true);
    expect(isWithinSemester('2026-05-01', null)).toBe(true);
    const sem = { startDate: '2026-08-01', endDate: '2026-12-31' };
    expect(isWithinSemester('2026-07-31', sem)).toBe(false);
    expect(isWithinSemester('2026-08-01', sem)).toBe(true);
    expect(isWithinSemester('2026-12-31', sem)).toBe(true);
    expect(isWithinSemester('2027-01-01', sem)).toBe(false);
  });

  it('supports Sat/Sun CSV rows (0=Mon..6=Sun) and silently skips incomplete template rows', () => {
    const csv = [
      'Day,Start Time (24-hr),End Time (24-hr),Subject Name,Course Code (Optional),Type,Room (Optional)',
      'Sat,10:00,11:00,Weekend Seminar,SE101,Class,H1',
      'Sun,14:00,15:00,Sunday Lab,SL101,Lab,L2',
      'Sat,,,,',
      'Sun,09:00,,',
    ].join('\n');
    const res = parseAndValidateScheduleCsv(csv);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.entries).toHaveLength(2);
      expect(res.entries[0].day).toBe(5); // Sat in 0=Mon..6=Sun
      expect(res.entries[1].day).toBe(6); // Sun in 0=Mon..6=Sun
    }
  });
});
