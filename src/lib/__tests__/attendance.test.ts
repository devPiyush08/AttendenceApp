import { describe, expect, it } from 'vitest';
import {
  canSkip,
  computeOverallStats,
  computeSubjectStats,
  formatPct,
  needMore,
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

const makeSession = (
  id: string,
  status: Session['status'],
  subjectId = 'sub_1'
): Session => ({
  id,
  ownerId: 'u_1',
  subjectId,
  day: 0,
  date: '2026-12-28',
  timeSlot: '09:00',
  type: 'regular',
  status,
});

describe('attendance math', () => {
  it('handles 0-class edge case cleanly without NaN or division by zero', () => {
    const stats = computeSubjectStats(makeSubject(), []);
    expect(stats.total).toBe(0);
    expect(stats.attended).toBe(0);
    expect(stats.percentage).toBe(100);
    expect(stats.hasData).toBe(false);
    expect(canSkip(0, 0, 75)).toBe(0);
    expect(needMore(0, 0, 75)).toBe(0);
  });

  it('excludes cancelled (C) and pending (U) classes from total', () => {
    const sessions: Session[] = [
      makeSession('1', 'P'),
      makeSession('2', 'P'),
      makeSession('3', 'P'),
      makeSession('4', 'A'),
      makeSession('5', 'C'),
      makeSession('6', 'U'),
    ];
    const stats = computeSubjectStats(makeSubject(), sessions);
    expect(stats.attended).toBe(3);
    expect(stats.total).toBe(4);
    expect(stats.cancelled).toBe(1);
    expect(stats.pending).toBe(1);
    expect(stats.percentage).toBe(75);
  });

  it('calculates bunkable classes accurately at 75% target', () => {
    // 15/20 = 75% -> can skip 0
    expect(canSkip(15, 20, 75)).toBe(0);
    // 16/20 = 80% -> can skip 1 (16/21 = 76.19%)
    expect(canSkip(16, 20, 75)).toBe(1);
    // 3/3 = 100% -> can skip 1 (3/4 = 75%)
    expect(canSkip(3, 3, 75)).toBe(1);
    // Floating point boundary: 9/12 = 75% -> can skip 0
    expect(canSkip(9, 12, 75)).toBe(0);
  });

  it('calculates required classes to reach 75% target accurately', () => {
    // 14/20 = 70% -> need 4 (18/24 = 75%)
    expect(needMore(14, 20, 75)).toBe(4);
    // 15/20 = 75% -> need 0
    expect(needMore(15, 20, 75)).toBe(0);
    // 100% target with an absence -> Infinity
    expect(needMore(4, 5, 100)).toBe(Infinity);
    // 100% target with zero absences -> 0
    expect(needMore(5, 5, 100)).toBe(0);
  });

  it('formats percentages with consistent 1-decimal rounding', () => {
    expect(formatPct(75)).toBe('75');
    expect(formatPct(75.04)).toBe('75');
    expect(formatPct(76.19)).toBe('76.2');
    expect(formatPct(Number.NaN)).toBe('0');
  });

  it('aggregates overall stats across multiple subjects including base counts', () => {
    const subA = makeSubject({ id: 'a', baseA: 6, baseT: 8 });
    const subB = makeSubject({ id: 'b', baseA: 2, baseT: 4 });
    const sessions = [makeSession('s1', 'P', 'a'), makeSession('s2', 'A', 'b')];
    const overall = computeOverallStats([subA, subB], sessions, 75);
    expect(overall.attended).toBe(9);
    expect(overall.total).toBe(14);
    expect(overall.percentage).toBeCloseTo((9 / 14) * 100, 5);
  });
});
