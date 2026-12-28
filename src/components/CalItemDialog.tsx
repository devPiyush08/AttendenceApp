import React, { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  CalItem,
  CalItemKind,
  DAYS,
  MAX_CAL_SUBTITLE_LEN,
  MAX_CAL_TITLE_LEN,
  parseIsoDate,
  toIsoDate,
  toMonDayIndex,
} from '../lib/sketchbook';

interface CalItemDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultDay: number;
  defaultDate?: string;
  isTemplateDefault?: boolean;
  editing?: CalItem | null;
  onSave: (input: {
    kind: CalItemKind;
    title: string;
    subtitle?: string;
    day: number;
    date?: string;
    timeSlot: string;
    notify?: boolean;
    isTemplate: boolean;
  }) => Promise<void>;
}

export function CalItemDialog({
  open,
  onOpenChange,
  defaultDay,
  defaultDate,
  isTemplateDefault = false,
  editing,
  onSave,
}: CalItemDialogProps) {
  const [kind, setKind] = useState<CalItemKind>('task');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [day, setDay] = useState(defaultDay);
  const [date, setDate] = useState(defaultDate || toIsoDate(new Date()));
  const [timeSlot, setTimeSlot] = useState('14:00');
  const [isTemplate, setIsTemplate] = useState(isTemplateDefault);
  const [notify, setNotify] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setKind(editing.kind === 'lab' ? 'lab' : 'task');
      setTitle(editing.title || '');
      setSubtitle(editing.subtitle || '');
      setDay(editing.day);
      setDate(editing.date || defaultDate || toIsoDate(new Date()));
      setTimeSlot(editing.timeSlot || '14:00');
      setIsTemplate(Boolean(editing.isTemplate));
      setNotify(Boolean(editing.notify));
    } else {
      setKind('task');
      setTitle('');
      setSubtitle('');
      setDay(defaultDay);
      setDate(defaultDate || toIsoDate(new Date()));
      setTimeSlot('14:00');
      setIsTemplate(isTemplateDefault);
      setNotify(false);
    }
  }, [open, editing, defaultDay, defaultDate, isTemplateDefault]);

  const saveItem = async (keepOpen: boolean) => {
    if (!title.trim()) return;
    setSaving(true);
    try {
      await onSave({
        kind,
        title: title.trim().slice(0, MAX_CAL_TITLE_LEN),
        subtitle: subtitle.trim().slice(0, MAX_CAL_SUBTITLE_LEN) || undefined,
        day,
        date: isTemplate ? undefined : date,
        timeSlot: timeSlot || '14:00',
        notify,
        isTemplate,
      });
      if (keepOpen) {
        setTitle('');
        setSubtitle('');
      } else {
        onOpenChange(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveItem(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit Lab or Task' : 'Add Lab or Task'}</DialogTitle>
          <DialogDescription>
            Labs and tasks live on your calendar only — they never affect lecture attendance %.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-3.5">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setKind('task')}
              className={`sk-btn py-2 text-[12.5px] ${kind === 'task' ? 'sk-btn-active' : ''}`}
              style={{
                background: kind === 'task' ? 'var(--slate-bg)' : 'var(--surface-2)',
                color: kind === 'task' ? 'var(--ink)' : 'var(--muted)',
              }}
            >
              Task / Reminder
            </button>
            <button
              type="button"
              onClick={() => setKind('lab')}
              className={`sk-btn py-2 text-[12.5px] ${kind === 'lab' ? 'sk-btn-active' : ''}`}
              style={{
                background: kind === 'lab' ? 'var(--honey-bg)' : 'var(--surface-2)',
                color: kind === 'lab' ? 'var(--honey-ink)' : 'var(--muted)',
              }}
            >
              Lab Session
            </button>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
              Title
            </span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={MAX_CAL_TITLE_LEN}
              placeholder={kind === 'lab' ? 'e.g. Networks Lab' : 'e.g. Submit OS assignment'}
              className="sk-input px-3 py-2 text-[13px] font-medium"
              required
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
              Details / Room (optional)
            </span>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              maxLength={MAX_CAL_SUBTITLE_LEN}
              placeholder="e.g. Lab 302 · Bring notebook"
              className="sk-input px-3 py-2 text-[13px]"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            {isTemplate ? (
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                  Day of Week
                </span>
                <select
                  value={day}
                  onChange={(e) => setDay(Number(e.target.value))}
                  className="sk-input px-3 py-2 text-[13px] font-semibold"
                >
                  {DAYS.map((d, i) => (
                    <option key={d} value={i}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                  Date
                </span>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    setDate(nextDate);
                    if (/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
                      setDay(toMonDayIndex(parseIsoDate(nextDate)));
                    }
                  }}
                  className="sk-input px-3 py-2 text-[13px]"
                  required
                />
              </label>
            )}

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Time
              </span>
              <input
                type="time"
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                className="sk-input px-3 py-2 text-[13px]"
                required
              />
            </label>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-[11px] px-3 py-2.5" style={{ background: 'var(--surface-2)', border: '1.5px solid var(--border-soft)' }}>
            <span className="text-[12.5px] font-semibold">Repeat every week on {DAYS[day]}</span>
            <button
              type="button"
              role="switch"
              aria-checked={isTemplate}
              onClick={() => setIsTemplate((v) => !v)}
              className={`sk-toggle ${isTemplate ? '' : 'off'}`}
            />
          </label>

          <div className="flex flex-col gap-2.5 rounded-[11px] px-3 py-2.5" style={{ background: 'var(--surface-2)', border: '1.5px solid var(--border-soft)' }}>
            <label className="flex cursor-pointer items-center justify-between">
              <div className="pr-2">
                <span className="block text-[12.5px] font-semibold">Notification reminder (optional)</span>
                <span className="block text-[10.5px]" style={{ color: 'var(--muted)' }}>
                  Get alerted for this {kind === 'lab' ? 'lab' : 'task'}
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

          <div className="mt-1 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="sk-btn px-3.5 py-2 text-[12.5px]"
            >
              Cancel
            </button>
            {!editing && (
              <button
                type="button"
                disabled={saving || !title.trim()}
                onClick={() => saveItem(true)}
                className="sk-btn px-3.5 py-2 text-[12.5px] disabled:opacity-50"
                style={{ background: 'var(--honey-bg)', color: 'var(--honey-ink)' }}
              >
                + Add Another
              </button>
            )}
            <button
              type="submit"
              disabled={saving || !title.trim()}
              className="sk-btn sk-btn-sage px-4 py-2 text-[12.5px] disabled:opacity-50"
            >
              {saving
                ? editing
                  ? 'Saving…'
                  : 'Adding…'
                : editing
                ? 'Save Changes'
                : kind === 'lab'
                ? 'Add Lab'
                : 'Add Task'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
