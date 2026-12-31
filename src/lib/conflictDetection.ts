import { isTimeOverlap, timeToMinutes } from './sketchbook';

export interface ClassTimeEntry {
  id: string;
  day: number;
  startTime: string;
  endTime?: string;
}

/**
 * Pure read-only helper that checks same-day classes for time overlaps using
 * `startA < endB && startB < endA`, groups overlapping classes into connected
 * clusters, and assigns shared badge labels (`Conflict 1`, `Conflict 2`, ...).
 *
 * Returns a Map from entry `id` to its conflict badge label. Non-overlapping
 * entries are omitted from the returned Map.
 */
export function detectConflicts(classes: ClassTimeEntry[]): Map<string, string> {
  const result = new Map<string, string>();
  if (classes.length < 2) return result;

  // Group entries by day so we only compare same-day classes
  const byDay = new Map<number, ClassTimeEntry[]>();
  for (const entry of classes) {
    const list = byDay.get(entry.day) ?? [];
    list.push(entry);
    byDay.set(entry.day, list);
  }

  let groupCounter = 1;

  // Process days in order for deterministic labels
  const sortedDays = Array.from(byDay.keys()).sort((a, b) => a - b);
  for (const day of sortedDays) {
    const dayEntries = byDay.get(day)!;
    if (dayEntries.length < 2) continue;

    // Sort by startTime ascending, then endTime, then id for deterministic clustering
    const sorted = [...dayEntries].sort((a, b) => {
      const sDiff = timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
      if (sDiff !== 0) return sDiff;
      return a.id.localeCompare(b.id);
    });

    const ranges = sorted.map((e) => {
      const start = timeToMinutes(e.startTime);
      const endRaw = e.endTime ? timeToMinutes(e.endTime) : start + 60;
      const end = endRaw > start ? endRaw : start + 60;
      return { id: e.id, start, end };
    });

    // Union-Find for grouping transitive overlaps into shared conflict groups
    const parent = ranges.map((_, idx) => idx);
    const find = (x: number): number => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    };
    const union = (a: number, b: number) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    };

    for (let i = 0; i < ranges.length; i++) {
      for (let j = i + 1; j < ranges.length; j++) {
        const a = ranges[i];
        const b = ranges[j];
        if (isTimeOverlap(a.start, a.end, b.start, b.end)) {
          union(i, j);
        }
      }
    }

    // Collect components in order of first appearance
    const components = new Map<number, number[]>();
    for (let i = 0; i < ranges.length; i++) {
      const root = find(i);
      const members = components.get(root) ?? [];
      members.push(i);
      components.set(root, members);
    }

    for (const members of components.values()) {
      if (members.length < 2) continue;
      const label = `Conflict ${groupCounter++}`;
      for (const idx of members) {
        result.set(ranges[idx].id, label);
      }
    }
  }

  return result;
}
