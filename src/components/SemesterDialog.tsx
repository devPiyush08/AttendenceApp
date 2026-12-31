import React, { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  addMonthsSafe,
  CalItem,
  findOutOfRangeRecords,
  MAX_SEMESTER_NAME_LEN,
  Semester,
  Session,
  toIsoDate,
} from '../lib/sketchbook';

export interface SemesterFormValue {
  name: string;
  startDate?: string;
  endDate?: string;
}

interface SemesterDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pass an existing semester to open in Edit mode; omit for Create mode. */
  initialSemester?: Semester | null;
  sessions?: Session[];
  calItems?: CalItem[];
  onSave: (
    value: SemesterFormValue,
    options?: { cleanupOutOfRange?: boolean }
  ) => Promise<void>;
}

export function SemesterDialog({
  open,
  onOpenChange,
  initialSemester,
  sessions = [],
  calItems = [],
  onSave,
}: SemesterDialogProps) {
  const isEdit = Boolean(initialSemester);
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmShrinkOpen, setConfirmShrinkOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmShrinkOpen(false);
    if (initialSemester) {
      setName(initialSemester.name || '');
      setStartDate(initialSemester.startDate || '');
      setEndDate(initialSemester.endDate || '');
    } else {
      const today = toIsoDate(new Date());
      setName('');
      setStartDate(today);
      setEndDate(addMonthsSafe(today, 6));
    }
  }, [open, initialSemester]);

  const origStart = initialSemester?.startDate || '';
  const origEnd = initialSemester?.endDate || '';
  const isShrinkingRange =
    isEdit &&
    ((origStart && startDate && startDate > origStart) ||
      (origEnd && endDate && endDate < origEnd));

  const outOfRangeImpact = useMemo(() => {
    if (!initialSemester || !isEdit) {
      return {
        outOfRangeSessions: [] as Session[],
        markedOutOfRangeCount: 0,
        outOfRangeHolidays: [] as CalItem[],
      };
    }
    return findOutOfRangeRecords(sessions, calItems, initialSemester.id, {
      startDate: startDate.trim() || undefined,
      endDate: endDate.trim() || undefined,
    });
  }, [initialSemester, isEdit, sessions, calItems, startDate, endDate]);

  const hasOutOfRangeData =
    outOfRangeImpact.markedOutOfRangeCount > 0 ||
    outOfRangeImpact.outOfRangeHolidays.length > 0;

  const commitSave = async (cleanupOutOfRange: boolean) => {
    const trimmedName = name.trim().slice(0, MAX_SEMESTER_NAME_LEN);
    const finalStart = startDate.trim();
    const finalEnd = finalStart && !endDate.trim() ? addMonthsSafe(finalStart, 6) : endDate.trim();

    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          name: trimmedName,
          startDate: finalStart || undefined,
          endDate: finalEnd || undefined,
        },
        { cleanupOutOfRange }
      );
      onOpenChange(false);
    } catch {
      setError('Could not save semester. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim().slice(0, MAX_SEMESTER_NAME_LEN);
    if (!trimmedName) {
      setError('Please enter a semester name.');
      return;
    }

    const finalStart = startDate.trim();
    const finalEnd = finalStart && !endDate.trim() ? addMonthsSafe(finalStart, 6) : endDate.trim();

    if (finalStart && finalEnd && finalEnd < finalStart) {
      setError('End date must be on or after the start date.');
      return;
    }

    if (isEdit && hasOutOfRangeData && !confirmShrinkOpen) {
      setConfirmShrinkOpen(true);
      return;
    }

    await commitSave(Boolean(isEdit && hasOutOfRangeData));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="mx-auto box-border w-full min-w-0 max-w-[calc(100vw-24px)] overflow-x-hidden sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit Semester' : 'Create Semester'}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? 'Update the semester name or date window.'
              : 'Set a name and optional date window for this semester.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-3 flex min-w-0 flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--muted)' }}
            >
              Semester Name
            </span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={MAX_SEMESTER_NAME_LEN}
              placeholder="e.g. Sem 5 · Fall 2026"
              className="sk-input w-full px-3 py-2 text-[13px] font-medium"
              required
            />
          </label>

          <div className="grid min-w-0 grid-cols-2 gap-2">
            <label className="flex min-w-0 flex-col gap-1">
              <span
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--muted)' }}
              >
                Start Date
              </span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setStartDate(next);
                  setError(null);
                }}
                className="sk-input w-full min-w-0 max-w-full px-2.5 py-2 text-[13px] sm:px-3"
              />
            </label>

            <label className="flex min-w-0 flex-col gap-1">
              <span
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--muted)' }}
              >
                End Date
              </span>
              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setError(null);
                }}
                className="sk-input w-full min-w-0 max-w-full px-2.5 py-2 text-[13px] sm:px-3"
              />
            </label>
          </div>

          {confirmShrinkOpen && hasOutOfRangeData ? (
            <div
              role="alert"
              className="rounded-[10px] px-3 py-2.5 text-[12px] font-medium"
              style={{
                background: 'var(--terra-bg)',
                color: 'var(--ink)',
                border: '1.5px solid var(--terra)',
              }}
            >
              <p className="font-bold" style={{ color: 'var(--terra)' }}>
                Remove out-of-range marked records &amp; holidays?
              </p>
              <p className="mt-1 text-[11.5px] leading-snug" style={{ color: 'var(--muted)' }}>
                Deletes{' '}
                <b>
                  {outOfRangeImpact.markedOutOfRangeCount}{' '}
                  {outOfRangeImpact.markedOutOfRangeCount === 1
                    ? 'marked record'
                    : 'marked records'}
                </b>
                {outOfRangeImpact.outOfRangeHolidays.length > 0 ? (
                  <>
                    {' '}&amp;{' '}
                    <b>
                      {outOfRangeImpact.outOfRangeHolidays.length}{' '}
                      {outOfRangeImpact.outOfRangeHolidays.length === 1 ? 'holiday' : 'holidays'}
                    </b>
                  </>
                ) : null}{' '}
                outside this range. Unlogged classes just stop showing. <b>Tasks stay safe.</b>
              </p>
            </div>
          ) : (
            isShrinkingRange && (
              <p
                className="rounded-[10px] px-3 py-2 text-[11.5px] font-medium"
                style={{
                  background: 'var(--honey-bg)',
                  color: 'var(--honey-ink)',
                  border: '1.2px solid var(--honey)',
                }}
              >
                No marked records or holidays fall outside this new range. Unlogged scheduled classes outside it won&apos;t appear, and Tasks will stay safe.
              </p>
            )
          )}

          {error && (
            <p
              role="alert"
              className="rounded-[10px] px-3 py-2 text-[12px] font-semibold"
              style={{ background: 'var(--terra-bg)', color: 'var(--terra)' }}
            >
              {error}
            </p>
          )}

          <div className="mt-1 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                if (confirmShrinkOpen) setConfirmShrinkOpen(false);
                else onOpenChange(false);
              }}
              className="sk-btn px-4 py-2 text-[12.5px]"
            >
              {confirmShrinkOpen ? 'Back' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="sk-btn px-4 py-2 text-[12.5px]"
              style={
                confirmShrinkOpen
                  ? { background: 'var(--terra)', color: '#fff' }
                  : { background: 'var(--sage-bg)', color: 'var(--sage-d)' }
              }
            >
              {saving
                ? 'Saving…'
                : confirmShrinkOpen
                ? 'Confirm & Remove'
                : isEdit
                ? 'Save Changes'
                : 'Create Semester'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
