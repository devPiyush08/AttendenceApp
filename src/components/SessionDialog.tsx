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
  MAX_NOTE_LEN,
  MAX_ROOM_LEN,
  parseIsoDate,
  Session,
  SessionStatus,
  SessionType,
  Subject,
  SubjectComponent,
  toIsoDate,
  toMonDayIndex,
} from '../lib/sketchbook';

interface SessionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode?: 'add' | 'edit';
  subjects: Subject[];
  defaultSubjectId?: string;
  defaultDate?: string;
  defaultTimeSlot?: string;
  defaultEndTime?: string;
  defaultRoom?: string;
  defaultStatus?: SessionStatus;
  defaultType?: SessionType;
  defaultComponent?: SubjectComponent;
  lockType?: SessionType;
  editing?: Session | null;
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
  defaultSubjectId,
  defaultDate,
  defaultTimeSlot,
  defaultEndTime,
  defaultRoom,
  defaultStatus,
  defaultType = 'extra',
  defaultComponent,
  lockType,
  editing,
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

  const selectedSubject = subjects.find((s) => s.id === subjectId);
  const selectedComponents = getSubjectComponents(selectedSubject);
  const showComponentPicker =
    selectedComponents.includes('class') && selectedComponents.includes('lab');
  const activeComponent: SubjectComponent = showComponentPicker
    ? component
    : selectedComponents[0] || 'class';
  const isLabSelected = activeComponent === 'lab';
  const effectiveType: SessionType = isLabSelected
    ? 'regular'
    : isLockedRegular && editing
    ? editing.type
    : type;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectId) {
      setError('Please pick a subject.');
      return;
    }
    const cleanStart = timeSlot || '11:00';
    const cleanEnd = endTime.trim();
    if (cleanEnd && cleanEnd <= cleanStart) {
      setError('End time must be after start time.');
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
    } catch {
      setError('Could not save session. Please try again.');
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
              ? 'Changes apply to this date only.'
              : 'Cancelled classes never affect attended or total counts.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-3.5">
          {!isEditMode && (
            <label className="flex flex-col gap-1">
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
                  if (nextComp === 'lab') setType('regular');
                }}
                className="sk-input px-3 py-2 text-[13px] font-semibold"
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

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
              Date{isLockedRegular ? ' (Locked)' : ''}
            </span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              disabled={isLockedRegular}
              className="sk-input px-3 py-2 text-[13px] disabled:cursor-not-allowed disabled:opacity-60"
              required
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Start Time
              </span>
              <input
                type="time"
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                className="sk-input px-3 py-2 text-[13px]"
                required
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                End Time (optional)
              </span>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="sk-input px-3 py-2 text-[13px]"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
              Room (optional)
            </span>
            <input
              type="text"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              maxLength={MAX_ROOM_LEN}
              placeholder="e.g. Room 204, Lab B"
              className="sk-input px-3 py-2 text-[13px]"
            />
          </label>

          {showComponentPicker && (
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Class / Lab
              </span>
              <select
                value={component}
                onChange={(e) => {
                  const nextComp = e.target.value as SubjectComponent;
                  setComponent(nextComp);
                  if (nextComp === 'lab') setType('regular');
                }}
                className="sk-input px-3 py-2 text-[13px] font-semibold"
              >
                <option value="class">Class</option>
                <option value="lab">Lab</option>
              </select>
            </label>
          )}

          {isLockedRegular || isLabSelected ? null : (
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Type
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(['regular', 'extra'] as SessionType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    disabled={Boolean(editing)}
                    onClick={() => setType(t)}
                    className={`sk-btn py-2 text-[12.5px] capitalize disabled:cursor-not-allowed disabled:opacity-70 ${
                      type === t ? 'sk-btn-active' : ''
                    }`}
                    style={{
                      background:
                        type === t
                          ? t === 'extra'
                            ? 'var(--terra-bg)'
                            : 'var(--sage-bg)'
                          : 'var(--surface-2)',
                      color:
                        type === t
                          ? t === 'extra'
                            ? 'var(--terra)'
                            : 'var(--sage-d)'
                          : 'var(--muted)',
                    }}
                  >
                    {t} class
                  </button>
                ))}
              </div>
              {!editing && (
                <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
                  {type === 'regular'
                    ? 'Logs a regular session on this date.'
                    : 'One-time class on this date only (not added to Day schedule).'}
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
              disabled={saving}
              className="sk-btn sk-btn-sage px-4 py-2 text-[12.5px]"
            >
              {saving ? 'Saving…' : isEditMode ? 'Save Changes' : 'Add Session'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
