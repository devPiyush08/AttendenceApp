import React, { useEffect, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  DAY_FULL,
  getSubjectComponents,
  hasExactDuplicateSession,
  MAX_NOTE_LEN,
  MAX_ROOM_LEN,
  parseIsoDate,
  Semester,
  Session,
  SessionStatus,
  SessionType,
  Subject,
  SubjectComponent,
  timeToMinutes,
  toIsoDate,
  toMonDayIndex,
  validateSessionDateInWindow,
} from '../lib/sketchbook';

interface SessionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode?: 'add' | 'edit';
  subjects: Subject[];
  sessions?: Session[];
  defaultSubjectId?: string;
  defaultDate?: string;
  defaultTimeSlot?: string;
  defaultEndTime?: string;
  defaultRoom?: string;
  defaultStatus?: SessionStatus;
  defaultType?: SessionType;
  defaultComponent?: SubjectComponent;
  lockType?: SessionType;
  lockDate?: boolean;
  editing?: Session | null;
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null;
  semesterEndDate?: string;
  onSave: (input: {
    sessionId?: string;
    subjectId: string;
    date: string;
    timeSlot: string;
    originalTimeSlot?: string;
    endTime?: string;
    room?: string;
    type: SessionType;
    component?: SubjectComponent;
    status: SessionStatus;
    notify?: boolean;
    note?: string;
    applyToWeekly?: boolean;
  }) => Promise<void>;
}

export function SessionDialog({
  open,
  onOpenChange,
  mode,
  subjects,
  sessions = [],
  defaultSubjectId,
  defaultDate,
  defaultTimeSlot,
  defaultEndTime,
  defaultRoom,
  defaultStatus,
  defaultType = 'extra',
  defaultComponent,
  lockType,
  lockDate = false,
  editing,
  semester,
  semesterEndDate,
  onSave,
}: SessionDialogProps) {
  const [subjectId, setSubjectId] = useState('');
  const [date, setDate] = useState(toIsoDate(new Date()));
  const [timeSlot, setTimeSlot] = useState('11:00');
  const [endTime, setEndTime] = useState('');
  const [room, setRoom] = useState('');
  const [type, setType] = useState<SessionType>(lockType || defaultType);
  const [component, setComponent] = useState<SubjectComponent>('class');
  const [status, setStatus] = useState<SessionStatus>('U');
  const [note, setNote] = useState('');
  const [notify, setNotify] = useState(false);
  const [applyToWeekly, setApplyToWeekly] = useState(false);
  const [originalTimeSlot, setOriginalTimeSlot] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wasOpenRef = useRef(false);
  const isEditMode = mode === 'edit' || Boolean(editing);
  const isLockedRegular =
    (Boolean(editing) && editing?.type === 'regular') ||
    (isEditMode && !editing && defaultType === 'regular');
  const isDateLocked = Boolean(lockDate || isLockedRegular);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setError(null);
    setApplyToWeekly(false);
    if (editing) {
      const subj = subjects.find((s) => s.id === editing.subjectId);
      setSubjectId(editing.subjectId);
      setDate(editing.date);
      setTimeSlot(editing.timeSlot);
      setOriginalTimeSlot(defaultTimeSlot || editing.timeSlot);
      setEndTime(editing.endTime || defaultEndTime || '');
      setRoom(editing.room ?? defaultRoom ?? '');
      setType(editing.type);
      setComponent(
        editing.component || defaultComponent || getSubjectComponents(subj)[0] || 'class'
      );
      setStatus(editing.status);
      setNote(editing.note || '');
      setNotify(Boolean(editing.notify));
    } else {
      const nextSubjId = defaultSubjectId || subjects[0]?.id || '';
      const subj = subjects.find((s) => s.id === nextSubjId);
      setSubjectId(nextSubjId);
      setDate(defaultDate || toIsoDate(new Date()));
      setTimeSlot(defaultTimeSlot || '11:00');
      setOriginalTimeSlot(defaultTimeSlot || '11:00');
      setEndTime(defaultEndTime || '');
      setRoom(defaultRoom || '');
      setType(lockType || defaultType);
      setComponent(defaultComponent || getSubjectComponents(subj)[0] || 'class');
      setStatus(defaultStatus ?? 'U');
      setNote('');
      setNotify(false);
    }
  }, [open, editing, defaultSubjectId, defaultDate, defaultTimeSlot, defaultEndTime, defaultRoom, defaultStatus, defaultType, defaultComponent, lockType, subjects]);

  const activeComponent: SubjectComponent = component;
  const isLabSelected = activeComponent === 'lab';
  const effectiveType: SessionType =
    isLockedRegular && editing ? editing.type : type;
  const targetSubjectObj = subjects.find((s) => s.id === subjectId) || null;
  const effectiveDateForCheck = isLockedRegular && editing ? editing.date : date;
  const outOfRangeError = validateSessionDateInWindow(
    effectiveDateForCheck,
    activeComponent,
    targetSubjectObj,
    semester
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectId) {
      setError('Please pick a subject.');
      return;
    }
    const targetDate = isLockedRegular && editing ? editing.date : date;
    const rangeErr = validateSessionDateInWindow(
      targetDate,
      activeComponent,
      targetSubjectObj,
      semester
    );
    if (rangeErr) {
      setError(rangeErr);
      return;
    }
    const cleanStart = timeSlot || '11:00';
    const cleanEnd = endTime.trim();
    if (cleanEnd && timeToMinutes(cleanEnd) <= timeToMinutes(cleanStart)) {
      setError('End time must be after start time.');
      return;
    }
    if (
      hasExactDuplicateSession(
        {
          subjectId,
          date: targetDate,
          startTime: cleanStart,
          endTime: cleanEnd || undefined,
          component: activeComponent,
          excludeSessionId: editing?.id,
          excludeOriginalSlotStart:
            isEditMode && isLockedRegular ? originalTimeSlot || defaultTimeSlot : undefined,
        },
        subjects,
        sessions
      )
    ) {
      setError('Already scheduled at this time.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        sessionId: editing?.id,
        subjectId,
        date: isLockedRegular && editing ? editing.date : date,
        timeSlot: cleanStart,
        originalTimeSlot: originalTimeSlot || cleanStart,
        endTime: cleanEnd || undefined,
        room: room.trim().slice(0, MAX_ROOM_LEN),
        type: effectiveType,
        component: activeComponent,
        status,
        notify,
        note: note.trim().slice(0, MAX_NOTE_LEN),
        applyToWeekly: isEditMode && isLockedRegular ? applyToWeekly : false,
      });
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not save session. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {isEditMode
              ? isLabSelected
                ? 'Edit Lab'
                : 'Edit Class'
              : isLabSelected
              ? 'Add Lab'
              : 'Add Class / Lab'}
          </DialogTitle>
          <DialogDescription>
            {isEditMode
              ? 'This date only.'
              : "Cancelled classes don't count toward %."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-3 flex min-w-0 max-w-full flex-col gap-3.5">
          {!isEditMode && (
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Subject
              </span>
              <select
                value={subjectId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSubjectId(nextId);
                  const nextSubj = subjects.find((s) => s.id === nextId);
                  const nextComps = getSubjectComponents(nextSubj);
                  const nextComp = nextComps[0] || 'class';
                  setComponent(nextComp);
                }}
                className="sk-input w-full min-w-0 max-w-full px-3 py-2 text-[13px] font-semibold"
                required
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code ? `${s.code} · ${s.name}` : s.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
              Date{isDateLocked ? ' (Locked)' : ''}
            </span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              disabled={isDateLocked}
              className="sk-input w-full min-w-0 max-w-full px-3 py-2 text-[13px] disabled:cursor-not-allowed disabled:opacity-60"
              required
            />
            {outOfRangeError && (
              <span
                role="alert"
                className="text-[11px] font-semibold break-words"
                style={{ color: 'var(--terra)' }}
              >
                {outOfRangeError}
              </span>
            )}
          </label>

          <div className="grid min-w-0 grid-cols-2 gap-2.5">
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Start Time
              </span>
              <input
                type="time"
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                className="sk-input w-full min-w-0 max-w-full px-2.5 py-2 text-[13px] sm:px-3"
                required
              />
            </label>
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                End Time (optional)
              </span>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="sk-input w-full min-w-0 max-w-full px-2.5 py-2 text-[13px] sm:px-3"
              />
            </label>
          </div>

          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
              Room (optional)
            </span>
            <input
              type="text"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              maxLength={MAX_ROOM_LEN}
              placeholder="e.g. Room 204, Lab B"
              className="sk-input w-full min-w-0 max-w-full px-3 py-2 text-[13px]"
            />
          </label>

          {/* Independent Component (Class | Lab) selector */}
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
              Component
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(['class', 'lab'] as SubjectComponent[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setComponent(c);
                    setError(null);
                  }}
                  className={`sk-btn py-2 text-[12.5px] capitalize ${
                    component === c ? 'sk-btn-active' : ''
                  }`}
                  style={{
                    background:
                      component === c
                        ? c === 'lab'
                          ? 'var(--honey-bg)'
                          : 'var(--sage-bg)'
                        : 'var(--surface-2)',
                    color:
                      component === c
                        ? c === 'lab'
                          ? 'var(--honey-ink)'
                          : 'var(--sage-d)'
                        : 'var(--muted)',
                  }}
                >
                  {c === 'lab' ? 'Lab' : 'Class'}
                </button>
              ))}
            </div>
          </div>

          {/* Type selector: hidden when locked to 'extra' from Date Editor (+ Class / Lab) */}
          {lockType === 'extra' && !isEditMode ? (
            <p
              className="rounded-[10px] px-3 py-2 text-[11.5px] font-medium"
              style={{
                background: 'var(--surface-2)',
                color: 'var(--muted)',
                border: '1px dashed var(--border-soft)',
              }}
            >
              For this date only. Use Day Editor for weekly classes.
            </p>
          ) : (
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Type
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(['regular', 'extra'] as SessionType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    disabled={Boolean(editing) || isLockedRegular}
                    onClick={() => {
                      setType(t);
                      setError(null);
                    }}
                    className={`sk-btn py-2 text-[12.5px] capitalize disabled:cursor-not-allowed disabled:opacity-70 ${
                      effectiveType === t ? 'sk-btn-active' : ''
                    }`}
                    style={{
                      background:
                        effectiveType === t
                          ? t === 'extra'
                            ? 'var(--terra-bg)'
                            : 'var(--sage-bg)'
                          : 'var(--surface-2)',
                      color:
                        effectiveType === t
                          ? t === 'extra'
                            ? 'var(--terra)'
                            : 'var(--sage-d)'
                          : 'var(--muted)',
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
              {!editing && !isLockedRegular && (
                <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
                  {effectiveType === 'regular'
                    ? 'Logs a regular session on this date.'
                    : "One-time only — doesn't change weekly schedule."}
                </span>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
              {status === 'U' ? 'Status · Unmarked (optional)' : 'Status · Tap active to clear'}
            </span>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setStatus(status === 'P' ? 'U' : 'P')}
                className={`sk-btn sk-btn-p py-2 text-[12.5px] transition-opacity ${
                  status === 'P'
                    ? 'sk-btn-active'
                    : status === 'A' || status === 'C'
                    ? 'opacity-40 hover:opacity-100'
                    : ''
                }`}
              >
                ✓ Present
              </button>
              <button
                type="button"
                onClick={() => setStatus(status === 'A' ? 'U' : 'A')}
                className={`sk-btn sk-btn-a py-2 text-[12.5px] transition-opacity ${
                  status === 'A'
                    ? 'sk-btn-active'
                    : status === 'P' || status === 'C'
                    ? 'opacity-40 hover:opacity-100'
                    : ''
                }`}
              >
                ✗ Absent
              </button>
              <button
                type="button"
                onClick={() => setStatus(status === 'C' ? 'U' : 'C')}
                className={`sk-btn sk-btn-c py-2 text-[12.5px] transition-opacity ${
                  status === 'C'
                    ? 'sk-btn-active'
                    : status === 'P' || status === 'A'
                    ? 'opacity-40 hover:opacity-100'
                    : ''
                }`}
              >
                ⊘ Cancelled
              </button>
            </div>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
              Note (optional)
            </span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={MAX_NOTE_LEN}
              rows={2}
              placeholder="e.g. Guest lecture, substitute professor, quiz…"
              className="sk-input resize-none px-3 py-2 text-[13px]"
            />
          </label>

          <div className="flex flex-col gap-2.5 rounded-[11px] px-3 py-2.5" style={{ background: 'var(--surface-2)', border: '1.5px solid var(--border-soft)' }}>
            <label className="flex cursor-pointer items-center justify-between">
              <div className="pr-2">
                <span className="block text-[12.5px] font-semibold">Notification reminder (optional)</span>
                <span className="block text-[10.5px]" style={{ color: 'var(--muted)' }}>
                  Keep this class flagged for alerts
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={notify}
                onClick={() => setNotify((v) => !v)}
                className={`sk-toggle ${notify ? '' : 'off'}`}
              />
            </label>
            {notify && (
              <div className="flex items-center justify-between gap-2 pt-2" style={{ borderTop: '1px dashed var(--border-soft)' }}>
                <span className="text-[11.5px] font-semibold" style={{ color: 'var(--muted)' }}>
                  Reminder time
                </span>
                <input
                  type="time"
                  value={timeSlot}
                  onChange={(e) => setTimeSlot(e.target.value)}
                  className="sk-input px-2.5 py-1 text-[12.5px] font-bold"
                  aria-label="Reminder time"
                />
              </div>
            )}
          </div>

          {isEditMode && isLockedRegular && (
            <label
              className="flex cursor-pointer items-center justify-between gap-2.5 rounded-[11px] px-3 py-2.5"
              style={{
                background: applyToWeekly ? 'var(--sage-bg)' : 'var(--surface-2)',
                border: applyToWeekly
                  ? '1.6px solid var(--sage-d)'
                  : '1.5px solid var(--border-soft)',
              }}
            >
              <div className="min-w-0 pr-1">
                <span className="block text-[12.5px] font-bold">
                  Apply to all remaining {DAY_FULL[toMonDayIndex(parseIsoDate(date))]}s
                </span>
                <span className="block text-[10.5px] leading-snug" style={{ color: 'var(--muted)' }}>
                  {semesterEndDate
                    ? `Updates this weekly slot in Day Editor through ${semesterEndDate}. Past logged sessions stay unchanged.`
                    : 'Updates this weekly slot in Day Editor and future dates. Past logged sessions stay unchanged.'}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={applyToWeekly}
                onClick={() => setApplyToWeekly((v) => !v)}
                className={`sk-toggle ${applyToWeekly ? '' : 'off'}`}
              />
            </label>
          )}

          {error && (
            <p className="rounded-[10px] px-3 py-2 text-[12px] font-semibold" style={{ background: 'var(--terra-bg)', color: 'var(--terra)' }}>
              {error}
            </p>
          )}

          <div className="mt-1 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="sk-btn px-4 py-2 text-[12.5px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || Boolean(outOfRangeError)}
              className="sk-btn sk-btn-sage px-4 py-2 text-[12.5px] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Saving…' : isEditMode ? 'Save Changes' : 'Add Session'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
