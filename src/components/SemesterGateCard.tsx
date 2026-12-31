import React, { useState } from 'react';
import { FolderPlus } from 'lucide-react';
import { CornerPlaneDoodle, CornerSparkleDoodle } from './SketchbookPrimitives';
import { addMonthsSafe, MAX_SEMESTER_NAME_LEN, toIsoDate } from '../lib/sketchbook';

interface SemesterGateCardProps {
  onCreateSemester: (
    name: string,
    dates?: { startDate?: string; endDate?: string }
  ) => Promise<string | null>;
}

export function SemesterGateCard({ onCreateSemester }: SemesterGateCardProps) {
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(() => toIsoDate(new Date()));
  const [endDate, setEndDate] = useState(() => addMonthsSafe(toIsoDate(new Date()), 6));
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const finalStart = startDate.trim();
    const finalEnd =
      finalStart && !endDate.trim() ? addMonthsSafe(finalStart, 6) : endDate.trim();
    if (finalStart && finalEnd && finalEnd < finalStart) {
      setError('End date must be on or after the start date.');
      return;
    }
    setError(null);
    setCreating(true);
    try {
      await onCreateSemester(trimmed, {
        startDate: finalStart || undefined,
        endDate: finalEnd || undefined,
      });
      setName('');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="sk-card relative mx-auto mt-3 max-w-[500px] px-6 py-9 text-center">
      <CornerPlaneDoodle />
      <CornerSparkleDoodle />

      <div
        className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-[16px]"
        style={{
          background: 'var(--sage-bg)',
          color: 'var(--sage-d)',
          border: '2px solid var(--border)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <FolderPlus className="h-7 w-7" />
      </div>

      <h2 className="serif text-[23px] leading-tight">Create your first semester</h2>
      <p
        className="mx-auto mt-2 max-w-[360px] text-[13px] leading-relaxed"
        style={{ color: 'var(--muted)' }}
      >
        Create your first semester to start tracking classes and tasks.
      </p>

      <form onSubmit={handleSubmit} className="mx-auto mt-6 flex max-w-[380px] flex-col gap-3 text-left">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={MAX_SEMESTER_NAME_LEN}
          placeholder="Semester name (e.g. Sem 1)"
          className="sk-input w-full px-3.5 py-2.5 text-[13.5px] font-medium"
          required
        />

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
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
                setStartDate(e.target.value);
                setError(null);
              }}
              className="sk-input w-full min-w-0 max-w-full px-3 py-2 text-[13px]"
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
              className="sk-input w-full min-w-0 max-w-full px-3 py-2 text-[13px]"
            />
          </label>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-[10px] px-3 py-2 text-[12px] font-semibold"
            style={{ background: 'var(--terra-bg)', color: 'var(--terra)' }}
          >
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={creating || !name.trim()}
          className="sk-btn sk-btn-sage w-full px-5 py-2.5 text-[13.5px]"
        >
          {creating ? 'Creating…' : 'Create Semester'}
        </button>
      </form>
    </div>
  );
}
