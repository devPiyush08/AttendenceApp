import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  getMonthGrid,
  isSameDay,
  MONTH_NAMES,
  shiftMonth,
  WEEKDAY_SHORT,
} from '../lib/calendarDate';

interface MonthPickerPopoverProps {
  open: boolean;
  selectedDate: Date;
  today: Date;
  onSelectDate: (date: Date) => void;
  onClose: () => void;
  /** Optional ref to the trigger button so clicking it doesn't double-fire outside click. */
  anchorRef?: React.RefObject<HTMLElement | null>;
}

/**
 * Standalone Month & Date Picker matching the warm paper / pastel editorial theme.
 * - Desktop (md+): compact popover anchored under the month/year trigger.
 * - Mobile (< md): centered modal sheet with backdrop.
 */
export function MonthPickerPopover({
  open,
  selectedDate,
  today,
  onSelectDate,
  onClose,
  anchorRef,
}: MonthPickerPopoverProps) {
  const [viewYear, setViewYear] = useState(selectedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(selectedDate.getMonth());
  const panelRef = useRef<HTMLDivElement>(null);

  // Sync displayed month whenever the picker opens
  useEffect(() => {
    if (!open) return;
    setViewYear(selectedDate.getFullYear());
    setViewMonth(selectedDate.getMonth());
  }, [open, selectedDate]);

  // Close on Escape key and outside click (desktop popover)
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef?.current?.contains(target)) return;
      onClose();
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [open, onClose, anchorRef]);

  const cells = useMemo(() => getMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const yearOptions = useMemo(() => {
    const center = today.getFullYear();
    const minY = Math.min(center - 5, viewYear, selectedDate.getFullYear());
    const maxY = Math.max(center + 5, viewYear, selectedDate.getFullYear());
    const list: number[] = [];
    for (let y = minY; y <= maxY; y++) list.push(y);
    return list;
  }, [today, viewYear, selectedDate]);

  if (!open) return null;

  const handlePrevMonth = () => {
    const next = shiftMonth(viewYear, viewMonth, -1);
    setViewYear(next.year);
    setViewMonth(next.month);
  };

  const handleNextMonth = () => {
    const next = shiftMonth(viewYear, viewMonth, 1);
    setViewYear(next.year);
    setViewMonth(next.month);
  };

  const handlePickDate = (date: Date) => {
    onSelectDate(date);
    onClose();
  };

  const handleJumpToday = () => {
    onSelectDate(new Date());
    onClose();
  };

  return (
    <>
      {/* Mobile backdrop (< md) */}
      <div
        className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[1px] md:hidden"
        aria-hidden="true"
        onClick={onClose}
      />

      {/* Popover on desktop (md+), centered modal sheet on mobile (< md) */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Choose month and date"
        className="fixed inset-x-4 top-1/2 z-50 mx-auto max-w-[330px] -translate-y-1/2 rounded-[16px] p-3.5 md:absolute md:inset-x-auto md:left-0 md:top-full md:mt-2 md:w-[308px] md:max-w-none md:translate-y-0"
        style={{
          background: 'var(--surface)',
          border: '2px solid var(--border)',
          boxShadow: 'var(--shadow)',
          color: 'var(--ink)',
        }}
      >
        {/* Header: Prev / Month & Year dropdowns / Next / Mobile close */}
        <div className="mb-3 flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Previous month"
            className="sk-btn grid h-8 w-8 shrink-0 place-items-center rounded-[9px] p-0"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
            <select
              value={viewMonth}
              onChange={(e) => setViewMonth(Number(e.target.value))}
              aria-label="Select month"
              className="sk-input min-w-0 cursor-pointer px-2 py-1 text-[12.5px] font-bold"
              style={{
                background: 'var(--surface-2)',
                border: '1.5px solid var(--border)',
              }}
            >
              {MONTH_NAMES.map((name, idx) => (
                <option key={name} value={idx}>
                  {name}
                </option>
              ))}
            </select>
            <select
              value={viewYear}
              onChange={(e) => setViewYear(Number(e.target.value))}
              aria-label="Select year"
              className="sk-input w-[74px] shrink-0 cursor-pointer px-2 py-1 text-[12.5px] font-bold"
              style={{
                background: 'var(--surface-2)',
                border: '1.5px solid var(--border)',
              }}
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="Next month"
            className="sk-btn grid h-8 w-8 shrink-0 place-items-center rounded-[9px] p-0"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close calendar picker"
            className="sk-btn grid h-8 w-8 shrink-0 place-items-center rounded-[9px] p-0 md:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Weekday Header Row (Mon–Sun) */}
        <div className="mb-1 grid grid-cols-7 gap-1 text-center">
          {WEEKDAY_SHORT.map((lbl) => (
            <span
              key={lbl}
              className="py-1 text-[10.5px] font-bold uppercase tracking-wide"
              style={{ color: 'var(--muted)' }}
            >
              {lbl.slice(0, 2)}
            </span>
          ))}
        </div>

        {/* 7-Column Date Grid */}
        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell) => {
            const isSelected = isSameDay(cell.date, selectedDate);
            const isTodayCell = isSameDay(cell.date, today);

            const bg = isSelected
              ? 'var(--honey)'
              : isTodayCell
              ? 'var(--honey-bg)'
              : 'transparent';
            const color = isSelected
              ? '#2B2A24'
              : cell.inMonth
              ? 'var(--ink)'
              : 'var(--muted)';
            const border = isSelected
              ? '1.6px solid var(--border)'
              : isTodayCell
              ? '1.6px solid var(--honey)'
              : '1.6px solid transparent';

            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => handlePickDate(cell.date)}
                aria-current={isTodayCell ? 'date' : undefined}
                aria-pressed={isSelected}
                className="tabular grid h-9 w-full cursor-pointer place-items-center rounded-[9px] text-[12.5px] font-bold transition-colors hover:bg-[var(--surface-2)]"
                style={{
                  background: bg,
                  color,
                  border,
                  opacity: cell.inMonth || isSelected ? 1 : 0.45,
                  boxShadow: isSelected ? 'var(--shadow-sm)' : 'none',
                }}
              >
                {cell.day}
              </button>
            );
          })}
        </div>

        {/* Footer: Jump to Today */}
        <div
          className="mt-3 flex items-center justify-between gap-2 pt-2.5"
          style={{ borderTop: '1.5px dashed var(--border-soft)' }}
        >
          <span className="text-[11px] font-semibold" style={{ color: 'var(--muted)' }}>
            {today.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
          </span>
          <button
            type="button"
            onClick={handleJumpToday}
            className="sk-btn px-3 py-1 text-[11.5px] font-bold"
            style={{
              background: 'var(--honey-bg)',
              color: 'var(--honey-ink)',
            }}
          >
            Today
          </button>
        </div>
      </div>
    </>
  );
}
