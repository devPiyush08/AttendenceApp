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
  const [creating, setCreating] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setCreating(true);
    try {
      const today = toIsoDate(new Date());
      await onCreateSemester(trimmed, {
        startDate: today,
        endDate: addMonthsSafe(today, 6),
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
        Your notebook starts completely blank. Add a semester first—then you can create subjects, log classes, and plan your calendar inside it.
      </p>

      <form onSubmit={handleSubmit} className="mx-auto mt-6 flex max-w-[360px] flex-col gap-2.5 sm:flex-row">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={MAX_SEMESTER_NAME_LEN}
          placeholder="Semester name (e.g. Sem 1)"
          className="sk-input flex-1 px-3.5 py-2.5 text-[13.5px] font-medium"
          required
        />
        <button
          type="submit"
          disabled={creating || !name.trim()}
          className="sk-btn sk-btn-sage shrink-0 px-5 py-2.5 text-[13.5px]"
        >
          {creating ? 'Creating…' : 'Create'}
        </button>
      </form>
    </div>
  );
}
