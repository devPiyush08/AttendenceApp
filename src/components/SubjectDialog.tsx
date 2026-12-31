import React, { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  deriveSubjectDateRanges,
  findSubjectOutOfRangeMarkedSessions,
  generateCourseCode,
  getSubjectComponents,
  MAX_SEMESTER_NAME_LEN,
  MAX_SUBJECT_CODE_LEN,
  MAX_SUBJECT_NAME_LEN,
  ScheduleSlot,
  Semester,
  Session,
  Subject,
  subjectBaseCounts,
  SubjectComponent,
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
  sessions?: Session[];
  onSave: (
    input: {
      name: string;
      code?: string;
      semId?: string;
      targetPercentage: number;
      baseA: number;
      baseT: number;
      schedule: ScheduleSlot[];
      components?: SubjectComponent[];
      separateOnDashboard?: boolean;
      startDate?: string;
      endDate?: string;
      classStartDate?: string;
      classEndDate?: string;
      labStartDate?: string;
      labEndDate?: string;
    },
    options?: { deleteSessionIds?: string[] }
  ) => Promise<void>;
}

export function SubjectDialog({
  open,
  onOpenChange,
  defaultTarget,
  semesters = [],
  defaultSemId = '',
  onCreateSemester,
  editing,
  existingSubjects = [],
  sessions = [],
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
  const [components, setComponents] = useState<SubjectComponent[]>(['class']);
  const [separateOnDashboard, setSeparateOnDashboard] = useState(false);
  const [classStartDate, setClassStartDate] = useState('');
  const [classEndDate, setClassEndDate] = useState('');
  const [labStartDate, setLabStartDate] = useState('');
  const [labEndDate, setLabEndDate] = useState('');
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedSemester = useMemo(
    () => semesters.find((s) => s.id === (semId || defaultSemId)) || null,
    [semesters, semId, defaultSemId]
  );

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPendingDeleteIds(null);
    setCreatingSem(false);
    setNewSemName('');
    const targetSem = semesters.find((s) => s.id === (editing?.semId || defaultSemId)) || null;
    const semStart = targetSem?.startDate || '';
    const semEnd = targetSem?.endDate || '';
    if (editing) {
      const base = subjectBaseCounts(editing);
      const comps = getSubjectComponents(editing);
      setName(editing.name);
      setCode(editing.code || '');
      setSemId(editing.semId || '');
      setTarget(String(editing.targetPercentage ?? defaultTarget));
      setBaseA(base.baseA);
      setBaseT(base.baseT);
      setComponents(comps);
      setSeparateOnDashboard(Boolean(editing.separateOnDashboard));
      setClassStartDate(
        comps.includes('class') ? editing.classStartDate || editing.startDate || semStart : semStart
      );
      setClassEndDate(
        comps.includes('class') ? editing.classEndDate || editing.endDate || semEnd : semEnd
      );
      setLabStartDate(
        comps.includes('lab') ? editing.labStartDate || editing.startDate || semStart : semStart
      );
      setLabEndDate(
        comps.includes('lab') ? editing.labEndDate || editing.endDate || semEnd : semEnd
      );
    } else {
      setName('');
      setCode('');
      setSemId(defaultSemId || '');
      setTarget(String(defaultTarget));
      setBaseA(0);
      setBaseT(0);
      setComponents(['class']);
      setSeparateOnDashboard(false);
      setClassStartDate(semStart);
      setClassEndDate(semEnd);
      setLabStartDate(semStart);
      setLabEndDate(semEnd);
    }
  }, [open, editing, defaultTarget, defaultSemId, semesters]);

  const toggleComponent = (comp: SubjectComponent) => {
    setError(null);
    setPendingDeleteIds(null);
    const semStart = selectedSemester?.startDate || '';
    const semEnd = selectedSemester?.endDate || '';
    setComponents((prev) => {
      const removing = prev.includes(comp);
      if (removing) {
        if (comp === 'class') {
          setClassStartDate(semStart);
          setClassEndDate(semEnd);
        } else {
          setLabStartDate(semStart);
          setLabEndDate(semEnd);
        }
        return prev.filter((c) => c !== comp);
      }
      // Re-checking resets cleanly to the active semester window (no stale hidden dates)
      if (comp === 'class') {
        setClassStartDate(semStart);
        setClassEndDate(semEnd);
      } else {
        setLabStartDate(semStart);
        setLabEndDate(semEnd);
      }
      return [...prev, comp];
    });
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
    if (!trimmed) {
      setError('Please enter a subject name.');
      return;
    }
    if (components.length === 0) {
      setError('Select at least one type: Class or Lab.');
      return;
    }
    const otherSubjects = editing
      ? existingSubjects.filter((s) => s.id !== editing.id)
      : existingSubjects;
    const normalizedCode = code.trim()
      ? code.trim().toUpperCase().slice(0, MAX_SUBJECT_CODE_LEN)
      : generateCourseCode(trimmed, otherSubjects);
    if (baseA > baseT) {
      setError('Prior attended classes cannot exceed prior total classes.');
      return;
    }
    const parsedTarget = target.trim() === '' ? NaN : Number(target);
    if (!Number.isFinite(parsedTarget) || parsedTarget < 1 || parsedTarget > 100) {
      setError('Target percentage must be between 1 and 100.');
      return;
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

    const semStart = selectedSemester?.startDate || '';
    const semEnd = selectedSemester?.endDate || '';
    const hasClass = components.includes('class');
    const hasLab = components.includes('lab');
    const clean = (v: string) => v.trim() || undefined;
    const csd = hasClass ? clean(classStartDate) : undefined;
    const ced = hasClass ? clean(classEndDate) : undefined;
    const lsd = hasLab ? clean(labStartDate) : undefined;
    const led = hasLab ? clean(labEndDate) : undefined;

    if (csd && ced && ced < csd) {
      setError('Class end date must be on or after class start date.');
      return;
    }
    if (lsd && led && led < lsd) {
      setError('Lab end date must be on or after lab start date.');
      return;
    }
    if (
      (semStart && ((csd && csd < semStart) || (lsd && lsd < semStart))) ||
      (semEnd && ((ced && ced > semEnd) || (led && led > semEnd)))
    ) {
      setError('Dates must stay within the active semester window.');
      return;
    }

    const nextRanges = deriveSubjectDateRanges(
      components,
      { classStartDate: csd, classEndDate: ced, labStartDate: lsd, labEndDate: led },
      selectedSemester
    );

    if (editing && !pendingDeleteIds) {
      const markedOut = findSubjectOutOfRangeMarkedSessions(
        editing.id,
        nextRanges,
        sessions,
        selectedSemester
      );
      if (markedOut.length > 0) {
        setPendingDeleteIds(markedOut.map((s) => s.id));
        return;
      }
    }

    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          name: trimmed.slice(0, MAX_SUBJECT_NAME_LEN),
          code: normalizedCode || undefined,
          semId: finalSemId,
          targetPercentage: Math.round(parsedTarget),
          baseA: Math.max(0, Math.floor(Number(baseA) || 0)),
          baseT: Math.max(0, Math.floor(Number(baseT) || 0)),
          schedule: editing?.schedule ? editing.schedule.map((s) => ({ ...s })) : [],
          components,
          separateOnDashboard:
            components.includes('class') && components.includes('lab')
              ? separateOnDashboard
              : false,
          startDate: nextRanges.startDate ?? '',
          endDate: nextRanges.endDate ?? '',
          classStartDate: nextRanges.classStartDate ?? '',
          classEndDate: nextRanges.classEndDate ?? '',
          labStartDate: nextRanges.labStartDate ?? '',
          labEndDate: nextRanges.labEndDate ?? '',
        },
        { deleteSessionIds: pendingDeleteIds || undefined }
      );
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
              ? 'Update semester, baseline counts, and attendance goal.'
              : 'Create a subject inside a semester.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-3 flex min-w-0 max-w-full flex-col gap-3.5">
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
                  className="sk-input w-full min-w-0 max-w-full px-3 py-2 text-[13px] font-semibold"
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

          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_96px] gap-2.5 sm:grid-cols-[minmax(0,1fr)_110px] sm:gap-3">
            <label className="flex min-w-0 flex-col gap-1">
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
                className="sk-input w-full min-w-0 max-w-full px-3 py-2 text-[13px] font-medium"
                required
              />
            </label>
            <label className="flex min-w-0 flex-col gap-1">
              <span
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--muted)' }}
              >
                Code (auto)
              </span>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                maxLength={MAX_SUBJECT_CODE_LEN}
                placeholder="Auto"
                className="sk-input w-full min-w-0 max-w-full px-2.5 py-2 text-[13px] font-semibold uppercase sm:px-3"
              />
            </label>
          </div>

          {/* Multi-select Class & Lab Chips */}
          <div className="flex flex-col gap-1.5">
            <span
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--muted)' }}
            >
              Includes
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {(['class', 'lab'] as SubjectComponent[]).map((comp) => {
                const active = components.includes(comp);
                const isLab = comp === 'lab';
                return (
                  <button
                    key={comp}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleComponent(comp)}
                    className="cursor-pointer rounded-full px-3.5 py-1.5 text-[12px] font-bold transition-all active:translate-y-[1px]"
                    style={{
                      background: active
                        ? isLab
                          ? 'var(--honey-bg)'
                          : 'var(--sage-bg)'
                        : 'var(--surface-2)',
                      color: active
                        ? isLab
                          ? 'var(--honey-ink)'
                          : 'var(--sage-d)'
                        : 'var(--muted)',
                      border: active
                        ? isLab
                          ? '1.8px solid var(--honey)'
                          : '1.8px solid var(--sage-d)'
                        : '1.6px dashed var(--border-soft)',
                      boxShadow: active ? 'var(--shadow-sm)' : 'none',
                    }}
                  >
                    {active ? '✓ ' : ''}
                    {isLab ? 'Lab' : 'Class'}
                  </button>
                );
              })}
              <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
                Pick Class, Lab, or both
              </span>
            </div>
          </div>

          {/* Optional Dashboard split toggle (shown in Edit Subject when subject has both Class & Lab) */}
          {editing && components.includes('class') && components.includes('lab') && (
            <label
              className="flex cursor-pointer items-center justify-between gap-2 rounded-[11px] px-3 py-2"
              style={{
                background: 'var(--surface-2)',
                border: '1.5px solid var(--border-soft)',
              }}
            >
              <div className="min-w-0">
                <span className="block text-[12px] font-bold">
                  Count separately on Dashboard
                </span>
                <span className="block text-[10.5px]" style={{ color: 'var(--muted)' }}>
                  Off = shows Combined % on Dashboard
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={separateOnDashboard}
                onClick={() => setSeparateOnDashboard((v) => !v)}
                className={`sk-toggle ${separateOnDashboard ? '' : 'off'}`}
              />
            </label>
          )}

          <div className="grid min-w-0 grid-cols-3 gap-2">
            <label className="flex min-w-0 flex-col gap-1">
              <span
                className="text-[10.5px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--muted)' }}
              >
                Attended
              </span>
              <input
                type="number"
                min={0}
                value={baseA}
                onChange={(e) => setBaseA(Number(e.target.value))}
                className="sk-input tabular w-full min-w-0 max-w-full px-2.5 py-2 text-[13px] font-semibold sm:px-3"
              />
            </label>
            <label className="flex min-w-0 flex-col gap-1">
              <span
                className="text-[10.5px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--muted)' }}
              >
                Total
              </span>
              <input
                type="number"
                min={0}
                value={baseT}
                onChange={(e) => setBaseT(Number(e.target.value))}
                className="sk-input tabular w-full min-w-0 max-w-full px-2.5 py-2 text-[13px] font-semibold sm:px-3"
              />
            </label>
            <label className="flex min-w-0 flex-col gap-1">
              <span
                className="text-[10.5px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--muted)' }}
              >
                Goal %
              </span>
              <input
                type="number"
                min={1}
                max={100}
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="sk-input tabular w-full min-w-0 max-w-full px-2.5 py-2 text-[13px] font-semibold sm:px-3"
                required
              />
            </label>
          </div>
          <p className="-mt-1.5 text-[11px]" style={{ color: 'var(--muted)' }}>
            Only classes not logged here.
          </p>

          {/* Component-driven date windows directly from INCLUDES (Class / Lab) */}
          {components.length > 0 && (
            <div
              className="flex min-w-0 flex-col gap-2 rounded-[11px] p-2.5"
              style={{ background: 'var(--surface-2)', border: '1.5px solid var(--border-soft)' }}
            >
              {components.includes('class') && (
                <div className="grid min-w-0 grid-cols-2 gap-2">
                  <label className="flex min-w-0 flex-col gap-1">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                      Class Start
                    </span>
                    <input
                      type="date"
                      value={classStartDate}
                      min={selectedSemester?.startDate || undefined}
                      max={classEndDate || selectedSemester?.endDate || undefined}
                      onChange={(e) => {
                        setClassStartDate(e.target.value);
                        setPendingDeleteIds(null);
                        setError(null);
                      }}
                      className="sk-input w-full min-w-0 max-w-full px-2 py-1.5 text-[12px] sm:px-2.5"
                    />
                  </label>
                  <label className="flex min-w-0 flex-col gap-1">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                      Class End
                    </span>
                    <input
                      type="date"
                      value={classEndDate}
                      min={classStartDate || selectedSemester?.startDate || undefined}
                      max={selectedSemester?.endDate || undefined}
                      onChange={(e) => {
                        setClassEndDate(e.target.value);
                        setPendingDeleteIds(null);
                        setError(null);
                      }}
                      className="sk-input w-full min-w-0 max-w-full px-2 py-1.5 text-[12px] sm:px-2.5"
                    />
                  </label>
                </div>
              )}

              {components.includes('lab') && (
                <div
                  className="grid min-w-0 grid-cols-2 gap-2"
                  style={
                    components.includes('class')
                      ? { borderTop: '1px dashed var(--border-soft)', paddingTop: 8 }
                      : undefined
                  }
                >
                  <label className="flex min-w-0 flex-col gap-1">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                      Lab Start
                    </span>
                    <input
                      type="date"
                      value={labStartDate}
                      min={selectedSemester?.startDate || undefined}
                      max={labEndDate || selectedSemester?.endDate || undefined}
                      onChange={(e) => {
                        setLabStartDate(e.target.value);
                        setPendingDeleteIds(null);
                        setError(null);
                      }}
                      className="sk-input w-full min-w-0 max-w-full px-2 py-1.5 text-[12px] sm:px-2.5"
                    />
                  </label>
                  <label className="flex min-w-0 flex-col gap-1">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                      Lab End
                    </span>
                    <input
                      type="date"
                      value={labEndDate}
                      min={labStartDate || selectedSemester?.startDate || undefined}
                      max={selectedSemester?.endDate || undefined}
                      onChange={(e) => {
                        setLabEndDate(e.target.value);
                        setPendingDeleteIds(null);
                        setError(null);
                      }}
                      className="sk-input w-full min-w-0 max-w-full px-2 py-1.5 text-[12px] sm:px-2.5"
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {pendingDeleteIds && pendingDeleteIds.length > 0 && (
            <div
              role="alert"
              className="rounded-[10px] px-3 py-2.5 text-[12px] font-medium"
              style={{
                background: 'var(--terra-bg)',
                color: 'var(--ink)',
                border: '1.5px solid var(--terra)',
              }}
            >
              This removes <b>{pendingDeleteIds.length}</b> marked{' '}
              {pendingDeleteIds.length === 1 ? 'record' : 'records'} outside the new range.
              Unlogged classes will simply stop appearing. <b>Tasks stay safe.</b>
            </div>
          )}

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
              className="sk-btn px-4 py-2 text-[12.5px]"
              style={
                pendingDeleteIds && pendingDeleteIds.length > 0
                  ? { background: 'var(--terra)', color: '#fff' }
                  : { background: 'var(--sage-bg)', color: 'var(--sage-d)' }
              }
            >
              {saving
                ? 'Saving…'
                : pendingDeleteIds && pendingDeleteIds.length > 0
                ? 'Confirm & Save'
                : editing
                ? 'Save Changes'
                : 'Create Subject'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
