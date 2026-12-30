import React, { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  addMonthsSafe,
  MAX_SEMESTER_NAME_LEN,
  Semester,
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
  onSave: (value: SemesterFormValue) => Promise<void>;
}

export function SemesterDialog({
  open,
  onOpenChange,
  initialSemester,
  onSave,
}: SemesterDialogProps) {
  const isEdit = Boolean(initialSemester);
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim().slice(0, MAX_SEMESTER_NAME_LEN);
    if (!trimmedName) {
      setError('Please enter a semester name.');
      return;
    }

    const finalStart = startDate.trim();
    let finalEnd = endDate.trim();

    // Partial input guard: if startDate is set and endDate is blank, auto-fill +6 months
    if (finalStart && !finalEnd) {
      finalEnd = addMonthsSafe(finalStart, 6);
    }

    if (finalStart && finalEnd && finalEnd < finalStart) {
      setError('End date must be on or after the start date.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave({
        name: trimmedName,
        startDate: finalStart || undefined,
        endDate: finalEnd || undefined,
      });
      onOpenChange(false);
    } catch {
      setError('Could not save semester. Please try again.');
    } finally {
      setSaving(false);
    }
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

          <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2">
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
                className="sk-input w-full px-3 py-2 text-[13px]"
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
                className="sk-input w-full px-3 py-2 text-[13px]"
              />
            </label>
          </div>

          {isShrinkingRange && (
            <p
              className="rounded-[10px] px-3 py-2 text-[11.5px] font-medium"
              style={{
                background: 'var(--honey-bg)',
                color: 'var(--honey-ink)',
                border: '1.2px solid var(--honey)',
              }}
            >
              Existing logs outside the new range won&apos;t be deleted.
            </p>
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
              {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Semester'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
