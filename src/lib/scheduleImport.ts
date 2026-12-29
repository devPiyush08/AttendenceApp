import {
  DAYS,
  MAX_IMPORT_ITEMS,
  MAX_ROOM_LEN,
  MAX_SUBJECT_CODE_LEN,
  MAX_SUBJECT_NAME_LEN,
  normalizeCourseCode,
  normalizeCourseCodeKey,
  ScheduleSlot,
  Subject,
  SubjectComponent,
  timeToMinutes,
} from './sketchbook';

export const SCHEDULE_TEMPLATE_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/14owSdhfP6vRC7ci-BQkYIJJH9bmR14AO5qBG0GUZokw/edit';

export type ImportedScheduleType = 'class' | 'lab';

export interface ImportedScheduleEntry {
  /** 0 = Mon, 1 = Tue, 2 = Wed, 3 = Thu, 4 = Fri, 5 = Sat, 6 = Sun */
  day: number;
  /** 24-hour HH:MM */
  startTime: string;
  /** 24-hour HH:MM */
  endTime: string;
  /** Subject name */
  subject: string;
  /** Optional subject code */
  code?: string;
  /** 'class' | 'lab' (defaults to 'class'; 'tutorial' maps to 'class') */
  type: ImportedScheduleType;
  /** Optional room / hall */
  room?: string;
}

export interface ScheduleImportSummary {
  totalClasses: number;
  uniqueDays: number;
  uniqueSubjects: number;
}

export type ScheduleParseResult =
  | { ok: true; entries: ImportedScheduleEntry[]; summary: ScheduleImportSummary }
  | { ok: false; error: string };

interface IndexedCsvRow {
  rowNumber: number;
  cells: string[];
}

interface ColumnMap {
  day: number;
  startTime: number;
  endTime: number;
  subject: number;
  code: number;
  type: number;
  room: number;
}

const DAY_ALIASES: Record<string, number> = {
  mon: 0,
  monday: 0,
  tue: 1,
  tues: 1,
  tuesday: 1,
  wed: 2,
  wednesday: 2,
  thu: 3,
  thur: 3,
  thurs: 3,
  thursday: 3,
  fri: 4,
  friday: 4,
  sat: 5,
  saturday: 5,
  sun: 6,
  sunday: 6,
  '0': 0,
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
};

const HHMM_RE = /^(\d{1,2}):([0-5]\d)$/;

/**
 * Lightweight, dependency-free CSV tokenizer supporting CRLF/LF,
 * quoted fields with embedded commas, escaped quotes (""), and blank lines.
 * Preserves 1-based row numbers for clear validation errors.
 */
export function parseCsvRows(raw: string): IndexedCsvRow[] {
  const input = raw.replace(/^\uFEFF/, '');
  const rows: IndexedCsvRow[] = [];
  let cells: string[] = [];
  let field = '';
  let inQuotes = false;
  let rowNumber = 1;
  let rowStartLine = 1;

  const pushRow = () => {
    cells.push(field);
    field = '';
    const hasContent = cells.some((c) => c.trim().length > 0);
    if (hasContent) {
      rows.push({ rowNumber: rowStartLine, cells });
    }
    cells = [];
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n' || ch === '\r') {
          if (ch === '\r' && input[i + 1] === '\n') i++;
          rowNumber++;
          field += '\n';
        } else {
          field += ch;
        }
      }
      continue;
    }

    if (ch === '"') {
      if (field.trim().length === 0) {
        field = '';
        inQuotes = true;
      } else {
        field += ch;
      }
    } else if (ch === ',') {
      cells.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      pushRow();
      rowNumber++;
      rowStartLine = rowNumber;
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new Error(`Row ${rowStartLine}: unclosed quote in CSV data`);
  }

  if (field.length > 0 || cells.length > 0) {
    pushRow();
  }

  return rows;
}

function normalizeHeader(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function resolveColumns(headerCells: string[]): ColumnMap {
  const map: ColumnMap = {
    day: -1,
    startTime: -1,
    endTime: -1,
    subject: -1,
    code: -1,
    type: -1,
    room: -1,
  };

  headerCells.forEach((rawHeader, idx) => {
    const h = normalizeHeader(rawHeader);
    if (!h) return;

    if (map.day === -1 && (h === 'day' || h === 'weekday' || h === 'day of week' || h.startsWith('day '))) {
      map.day = idx;
    } else if (
      map.startTime === -1 &&
      (h === 'start time (24-hr)' ||
        h === 'start time (24hr)' ||
        h === 'start time (24h)' ||
        h === 'start time' ||
        h === 'starttime' ||
        h === 'start' ||
        h.startsWith('start time'))
    ) {
      map.startTime = idx;
    } else if (
      map.endTime === -1 &&
      (h === 'end time (24-hr)' ||
        h === 'end time (24hr)' ||
        h === 'end time (24h)' ||
        h === 'end time' ||
        h === 'endtime' ||
        h === 'end' ||
        h.startsWith('end time'))
    ) {
      map.endTime = idx;
    } else if (
      map.subject === -1 &&
      (h === 'subject name' ||
        h === 'subject' ||
        h === 'course name' ||
        h === 'course' ||
        h === 'title' ||
        h.startsWith('subject '))
    ) {
      map.subject = idx;
    } else if (
      map.code === -1 &&
      (h === 'course code (optional)' ||
        h === 'course code' ||
        h === 'subject code' ||
        h === 'code' ||
        h.startsWith('course code') ||
        h.startsWith('subject code'))
    ) {
      map.code = idx;
    } else if (
      map.type === -1 &&
      (h === 'type' || h === 'class type' || h === 'session type' || h === 'kind')
    ) {
      map.type = idx;
    } else if (
      map.room === -1 &&
      (h === 'room (optional)' ||
        h === 'room' ||
        h === 'location' ||
        h === 'hall' ||
        h === 'venue' ||
        h.startsWith('room '))
    ) {
      map.room = idx;
    }
  });

  return map;
}

function parseDayValue(raw: string): number | null {
  const key = raw.trim().toLowerCase();
  if (key in DAY_ALIASES) return DAY_ALIASES[key];
  return null;
}

function normalizeTime24h(raw: string): string | null {
  const trimmed = raw.trim();
  const match = trimmed.match(HHMM_RE);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function parseTypeValue(raw: string): ImportedScheduleType | null {
  const key = raw.trim().toLowerCase();
  if (!key || key === 'class' || key === 'lecture' || key === 'lec' || key === 'tutorial' || key === 'tut') {
    return 'class';
  }
  if (key === 'lab' || key === 'laboratory' || key === 'practical' || key === 'prac') {
    return 'lab';
  }
  return null;
}

/**
 * Parses and validates imported schedule CSV matching the `Fill_Here` Google Sheet template.
 * Returns clear, row-numbered error messages on validation failure.
 */
export function parseAndValidateScheduleCsv(raw: string): ScheduleParseResult {
  try {
    if (!raw || !raw.trim()) {
      return { ok: false, error: 'Upload a .csv file or paste CSV rows to continue.' };
    }

    const rows = parseCsvRows(raw);
    if (rows.length === 0) {
      return { ok: false, error: 'The CSV file is empty. Add a header row and at least one class.' };
    }

    const headerRow = rows[0];
    const cols = resolveColumns(headerRow.cells);

    const missing: string[] = [];
    if (cols.day === -1) missing.push('Day');
    if (cols.startTime === -1) missing.push('Start Time (24-hr)');
    if (cols.endTime === -1) missing.push('End Time (24-hr)');
    if (cols.subject === -1) missing.push('Subject Name');

    if (missing.length > 0) {
      return {
        ok: false,
        error: `Missing required CSV column${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}. Make sure you downloaded the Fill_Here tab.`,
      };
    }

    const dataRows = rows.slice(1);
    if (dataRows.length === 0) {
      return { ok: false, error: 'No class rows found below the header row.' };
    }

    if (dataRows.length > MAX_IMPORT_ITEMS) {
      return {
        ok: false,
        error: `Too many rows (${dataRows.length}). Maximum allowed is ${MAX_IMPORT_ITEMS}.`,
      };
    }

    const entries: ImportedScheduleEntry[] = [];
    const daySet = new Set<number>();
    const subjectSet = new Set<string>();

    for (const row of dataRows) {
      const r = row.rowNumber;
      const cell = (idx: number) => (idx >= 0 ? (row.cells[idx] ?? '').trim() : '');

      const rawDay = cell(cols.day);
      const day = parseDayValue(rawDay);
      if (day === null) {
        return {
          ok: false,
          error: rawDay
            ? `Row ${r}: invalid Day '${rawDay}' (expected Mon–Sun)`
            : `Row ${r}: missing Day (expected Mon–Sun)`,
        };
      }

      const rawStart = cell(cols.startTime);
      const startTime = normalizeTime24h(rawStart);
      if (!startTime) {
        return {
          ok: false,
          error: rawStart
            ? `Row ${r}: invalid Start Time '${rawStart}' (use 24-hr HH:MM)`
            : `Row ${r}: missing Start Time (use 24-hr HH:MM)`,
        };
      }

      const rawEnd = cell(cols.endTime);
      const endTime = normalizeTime24h(rawEnd);
      if (!endTime) {
        return {
          ok: false,
          error: rawEnd
            ? `Row ${r}: invalid End Time '${rawEnd}' (use 24-hr HH:MM)`
            : `Row ${r}: missing End Time (use 24-hr HH:MM)`,
        };
      }

      if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
        return {
          ok: false,
          error: `Row ${r}: End Time must be after Start Time (${DAYS[day]} ${startTime}–${endTime})`,
        };
      }

      const rawSubject = cell(cols.subject);
      if (!rawSubject) {
        return {
          ok: false,
          error: `Row ${r}: missing Subject Name`,
        };
      }
      const subject = rawSubject.slice(0, MAX_SUBJECT_NAME_LEN);

      const rawCode = cell(cols.code);
      const code = rawCode
        ? normalizeCourseCode(rawCode).slice(0, MAX_SUBJECT_CODE_LEN) || undefined
        : undefined;

      const rawType = cell(cols.type);
      const type = parseTypeValue(rawType);
      if (!type) {
        return {
          ok: false,
          error: `Row ${r}: invalid Type '${rawType}' (use Class, Lab, or Tutorial)`,
        };
      }

      const rawRoom = cell(cols.room);
      const room = rawRoom ? rawRoom.slice(0, MAX_ROOM_LEN) : undefined;

      entries.push({
        day,
        startTime,
        endTime,
        subject,
        type,
        ...(code ? { code } : {}),
        ...(room ? { room } : {}),
      });
      daySet.add(day);
      subjectSet.add(subject.toLowerCase());
    }

    return {
      ok: true,
      entries,
      summary: {
        totalClasses: entries.length,
        uniqueDays: daySet.size,
        uniqueSubjects: subjectSet.size,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected CSV validation error';
    return { ok: false, error: msg };
  }
}

export function buildDuplicateKey(day: number, startTime: string, subject: string): string {
  return `${day}|${startTime.trim()}|${subject.trim().toLowerCase()}`;
}

/** Canonical matching key for deduplicating subjects: normalized code (no spaces/hyphens), else lowercase name. */
export function buildSubjectDedupKey(code: string | undefined, name: string): string {
  const codeKey = normalizeCourseCodeKey(code);
  return codeKey ? `code:${codeKey}` : `name:${name.trim().toLowerCase()}`;
}

/**
 * Splits incoming schedule entries into new entries vs exact duplicates
 * matching `day + startTime + subject` against existing subjects.
 */
export function partitionMergeEntries(
  existingSubjects: Pick<Subject, 'name' | 'code' | 'schedule'>[],
  incoming: ImportedScheduleEntry[]
): { toAdd: ImportedScheduleEntry[]; skippedCount: number } {
  const existingKeys = new Set<string>();
  const existingByCode = new Map<string, string>();
  for (const subj of existingSubjects) {
    const ck = normalizeCourseCodeKey(subj.code);
    if (ck) existingByCode.set(ck, subj.name);
    for (const sl of subj.schedule || []) {
      existingKeys.add(buildDuplicateKey(sl.day, sl.startTime, subj.name));
      if (ck) existingKeys.add(`${sl.day}|${sl.startTime.trim()}|code:${ck}`);
    }
  }

  const seenIncoming = new Set<string>();
  const toAdd: ImportedScheduleEntry[] = [];
  let skippedCount = 0;

  for (const entry of incoming) {
    const nameKey = buildDuplicateKey(entry.day, entry.startTime, entry.subject);
    const ck = normalizeCourseCodeKey(entry.code);
    const codeKey = ck ? `${entry.day}|${entry.startTime.trim()}|code:${ck}` : '';
    if (
      existingKeys.has(nameKey) ||
      (codeKey && existingKeys.has(codeKey)) ||
      seenIncoming.has(nameKey) ||
      (codeKey && seenIncoming.has(codeKey))
    ) {
      skippedCount++;
      continue;
    }
    seenIncoming.add(nameKey);
    if (codeKey) seenIncoming.add(codeKey);
    toAdd.push(entry);
  }

  return { toAdd, skippedCount };
}

/**
 * Recomputes a subject's unique component tags strictly from its scheduled slots.
 * - Lab-only slots -> ['lab'] (never seeds 'class')
 * - Class + Lab slots -> ['class', 'lab']
 * - Class-only or untyped slots -> ['class']
 */
export function recomputeComponentsFromSlots(slots: ScheduleSlot[]): SubjectComponent[] {
  const seen = new Set<SubjectComponent>();
  for (const sl of slots) {
    if (sl.type === 'lab') seen.add('lab');
    else if (sl.type === 'class') seen.add('class');
  }
  if (seen.size === 0) return ['class'];
  const ordered: SubjectComponent[] = [];
  if (seen.has('class')) ordered.push('class');
  if (seen.has('lab')) ordered.push('lab');
  return ordered;
}

/**
 * Converts validated imported entries into grouped subject records (deduplicated by
 * normalized course code, or normalized subject name when code is blank).
 * Attaches both 'class' and 'lab' tags onto a single subject when both appear.
 */
export function groupEntriesBySubject(entries: ImportedScheduleEntry[]): Map<
  string,
  { name: string; code?: string; components: SubjectComponent[]; slots: ScheduleSlot[] }
> {
  const grouped = new Map<
    string,
    { name: string; code?: string; components: SubjectComponent[]; slots: ScheduleSlot[] }
  >();
  for (const entry of entries) {
    const key = buildSubjectDedupKey(entry.code, entry.subject);
    const existing = grouped.get(key) ?? {
      name: entry.subject.trim(),
      ...(entry.code ? { code: entry.code } : {}),
      components: [],
      slots: [],
    };
    if (!existing.code && entry.code) existing.code = entry.code;
    if (!existing.components.includes(entry.type)) {
      existing.components.push(entry.type);
    }
    const slot: ScheduleSlot = {
      day: entry.day,
      startTime: entry.startTime,
      endTime: entry.endTime,
      type: entry.type,
      ...(entry.room ? { room: entry.room } : {}),
    };
    existing.slots.push(slot);
    grouped.set(key, existing);
  }
  return grouped;
}
