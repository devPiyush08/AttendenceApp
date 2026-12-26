import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  DAYS,
  MAX_ROOM_LEN,
  MAX_SEMESTER_NAME_LEN,
  MAX_SLOTS_PER_SUBJECT,
  MAX_SUBJECT_CODE_LEN,
  MAX_SUBJECT_NAME_LEN,
  ScheduleSlot,
  Semester,
  Subject,
  subjectBaseCounts,
} from '../lib/sketchbook';

interface SubjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTarget: number;
  semesters?: Semester[];
  defaultSemId?: string;
  onCreateSemester?: (name: string) => Promise<string | null>;
  editing?: Subject | null;
  existingSubjects?: Subject[];
  onSave: (input: {
    name: string;
    code?: string;
    semId?: string;
    targetPercentage: number;
    baseA: number;
    baseT: number;
    schedule: ScheduleSlot[];
  }) => Promise<void>;
}

export function SubjectDialog({
  open,
  onOpenChange,
  defaultTarget,
  semesters = [],
  defaultSemId = '',
  onCreateSemester,
  editing,
  onSave,
}: SubjectDialogProps) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [semId, setSemId] = useState(defaultSemId);
  const [creatingSem, setCreatingSem] = useState(false);
  const [newSemName, setNewSemName] = useState('');
  const [target, setTarget] = useState(String(defaultTarget));
  const [baseA, setBaseA] = useState(0);
  const [baseT, setBaseT] = useState(0);
  const [schedule, setSchedule] = useState<ScheduleSlot[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setCreatingSem(false);
    setNewSemName('');
    if (editing) {
      const base = subjectBaseCounts(editing);
      setName(editing.name);
      setCode(editing.code || '');
      setSemId(editing.semId || '');
      setTarget(String(editing.targetPercentage ?? defaultTarget));
      setBaseA(base.baseA);
      setBaseT(base.baseT);
      setSchedule(editing.schedule ? editing.schedule.map((s) => ({ ...s })) : []);
    } else {
      setName('');
      setCode('');
      setSemId(defaultSemId || '');
      setTarget(String(defaultTarget));
      setBaseA(0);
      setBaseT(0);
      setSchedule([]);
    }
  }, [open, editing, defaultTarget, defaultSemId]);

  const addSlot = () => {
    if (schedule.length >= MAX_SLOTS_PER_SUBJECT) return;
    setSchedule((prev) => [...prev, { day: 0, startTime: '09:00', endTime: '10:00', room: '' }]);
  };

  const updateSlot = (idx: number, patch: Partial<ScheduleSlot>) => {
    setSchedule((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const removeSlot = (idx: number) => {
    setSchedule((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleQuickCreateSem = async () => {
    if (!onCreateSemester || !newSemName.trim()) return;
    setError(null);
    try {
      const createdId = await onCreateSemester(newSemName.trim());
      if (createdId) {
        setSemId(createdId);
        setCreatingSem(false);
        setNewSemName('');
      }
    } catch {
      setError('Could not create semester.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    const normalizedCode = code.trim().toUpperCase().slice(0, MAX_SUBJECT_CODE_LEN);
    if (!trimmed) {
      setError('Please enter a subject name.');
      return;
    }
    if (baseA > baseT) {
      setError('Prior attended classes cannot exceed prior total classes.');
      return;
    }
    const parsedTarget = target.trim() === '' ? NaN : Number(target);
    if (!Number.isFinite(parsedTarget) || parsedTarget < 1 || parsedTarget > 100) {
      setError('Target percentage must be between 1 and 100.');
      return;
    }
    for (const sl of schedule) {
      if (sl.endTime <= sl.startTime) {
        setError(`End time must be after start time on ${DAYS[sl.day]}.`);
        return;
      }
    }

    let finalSemId = semId;
    if ((creatingSem || semesters.length === 0) && newSemName.trim() && onCreateSemester) {
      const createdId = await onCreateSemester(newSemName.trim());
      if (createdId) finalSemId = createdId;
    }
    if (!finalSemId) {
      setError('Please select or create a semester first.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave({
        name: trimmed.slice(0, MAX_SUBJECT_NAME_LEN),
        code: normalizedCode || undefined,
        semId: finalSemId,
        targetPercentage: Math.round(parsedTarget),
        baseA: Math.max(0, Math.floor(Number(baseA) || 0)),
        baseT: Math.max(0, Math.floor(Number(baseT) || 0)),
        schedule,
      });
      onOpenChange(false);
    } catch {
      setError('Could not save subject. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit Subject' : 'Add Subject'}</DialogTitle>
          <DialogDescription>
            {editing
              ? 'Update semester, baseline counts, attendance goal, and weekly slots.'
              : 'Create a subject inside a semester and optionally add weekly lecture slots.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-3.5">
          {/* Semester indicator (auto-targets selected semester when adding; editable when moving an existing subject) */}
          {editing ? (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span
                  className="text-[11px] font-bold uppercase tracking-wider"
                  style={{ color: 'var(--muted)' }}
                >
                  Semester
                </span>
                {onCreateSemester && semesters.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCreatingSem((v) => !v)}
                    className="cursor-pointer border-0 bg-transparent text-[11px] font-bold"
                    style={{ color: 'var(--sage-d)' }}
                  >
                    {creatingSem ? 'Choose existing' : '+ New semester'}
                  </button>
                )}
              </div>

              {creatingSem || semesters.length === 0 ? (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newSemName}
                    onChange={(e) => setNewSemName(e.target.value)}
                    maxLength={MAX_SEMESTER_NAME_LEN}
                    placeholder="Enter semester name"
                    className="sk-input flex-1 px-3 py-2 text-[13px] font-medium"
                    required={semesters.length === 0}
                  />
                  {semesters.length > 0 && (
                    <button
                      type="button"
                      onClick={handleQuickCreateSem}
                      disabled={!newSemName.trim()}
                      className="sk-btn sk-btn-sage px-3 py-2 text-[12px]"
                    >
                      Create
                    </button>
                  )}
                </div>
              ) : (
                <select
                  value={semId}
                  onChange={(e) => setSemId(e.target.value)}
                  className="sk-input px-3 py-2 text-[13px] font-semibold"
                  required
                >
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          ) : (
            <div
              className="flex items-center justify-between rounded-[11px] px-3 py-2"
              style={{
                background: 'var(--sage-bg)',
                border: '1.5px solid var(--sage-d)',
              }}
            >
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--sage-d)' }}>
                Semester
              </span>
              <span className="serif text-[14px]" style={{ color: 'var(--sage-d)' }}>
                {semesters.find((s) => s.id === (semId || defaultSemId))?.name || 'None'}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_110px]">
            <label className="flex flex-col gap-1">
              <span
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--muted)' }}
              >
                Subject Name
              </span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={MAX_SUBJECT_NAME_LEN}
                placeholder="Subject name"
                className="sk-input px-3 py-2 text-[13px] font-medium"
                required
              />
            </label>
            <label className="flex flex-col gap-1">
              <span
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--muted)' }}
              >
                Code (optional)
              </span>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                maxLength={MAX_SUBJECT_CODE_LEN}
                placeholder="CS301"
                className="sk-input px-3 py-2 text-[13px] font-semibold uppercase"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <label className="flex flex-col gap-1">
              <span
                className="text-[10.5px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--muted)' }}
              >
                Prior Attended
              </span>
              <input
                type="number"
                min={0}
                value={baseA}
                onChange={(e) => setBaseA(Number(e.target.value))}
                className="sk-input tabular px-3 py-2 text-[13px] font-semibold"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span
                className="text-[10.5px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--muted)' }}
              >
                Prior Total
              </span>
              <input
                type="number"
                min={0}
                value={baseT}
                onChange={(e) => setBaseT(Number(e.target.value))}
                className="sk-input tabular px-3 py-2 text-[13px] font-semibold"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span
                className="text-[10.5px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--muted)' }}
              >
                Target %
              </span>
              <input
                type="number"
                min={1}
                max={100}
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="sk-input tabular px-3 py-2 text-[13px] font-semibold"
                required
              />
            </label>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--muted)' }}
              >
                Weekly Lecture Slots ({schedule.length}/{MAX_SLOTS_PER_SUBJECT})
              </span>
              <button
                type="button"
                onClick={addSlot}
                disabled={schedule.length >= MAX_SLOTS_PER_SUBJECT}
                className="sk-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
              >
                <Plus className="h-3.5 w-3.5" /> Add Slot
              </button>
            </div>

            {schedule.length === 0 ? (
              <p
                className="rounded-[10px] border border-dashed px-3 py-2 text-[12px]"
                style={{ borderColor: 'var(--border-soft)', color: 'var(--muted)' }}
              >
                Optional — add timetable slots now or log classes manually anytime.
              </p>
            ) : (
              <div className="flex max-h-[190px] flex-col gap-2 overflow-y-auto pr-0.5">
                {schedule.map((slot, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-[76px_1fr_1fr_32px] items-center gap-1.5 rounded-[11px] p-2"
                    style={{
                      background: 'var(--surface-2)',
                      border: '1.5px solid var(--border-soft)',
                    }}
                  >
                    <select
                      value={slot.day}
                      onChange={(e) => updateSlot(idx, { day: Number(e.target.value) })}
                      className="sk-input px-1.5 py-1 text-[12px] font-bold"
                    >
                      {DAYS.map((d, di) => (
                        <option key={d} value={di}>
                          {d}
                        </option>
                      ))}
                    </select>
                    <input
                      type="time"
                      value={slot.startTime}
                      onChange={(e) => updateSlot(idx, { startTime: e.target.value })}
                      className="sk-input px-2 py-1 text-[12px]"
                      aria-label="Start time"
                    />
                    <input
                      type="time"
                      value={slot.endTime}
                      onChange={(e) => updateSlot(idx, { endTime: e.target.value })}
                      className="sk-input px-2 py-1 text-[12px]"
                      aria-label="End time"
                    />
                    <button
                      type="button"
                      onClick={() => removeSlot(idx)}
                      aria-label="Remove slot"
                      className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg"
                      style={{ color: 'var(--terra)' }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                    <input
                      type="text"
                      value={slot.room || ''}
                      onChange={(e) => updateSlot(idx, { room: e.target.value })}
                      maxLength={MAX_ROOM_LEN}
                      placeholder="Room (optional)"
                      className="sk-input col-span-4 px-2.5 py-1 text-[11.5px]"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && (
            <p
              className="rounded-[10px] px-3 py-2 text-[12px] font-semibold"
              style={{ background: 'var(--terra-bg)', color: 'var(--terra)' }}
            >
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
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Subject'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
