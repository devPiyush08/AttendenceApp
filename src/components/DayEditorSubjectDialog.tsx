import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  addMinutesHHMM,
  DAYS,
  findSlotOutOfRangeMarkedSessions,
  formatShortDateRange,
  formatTime12h,
  generateCourseCode,
  getSubjectComponents,
  MAX_ROOM_LEN,
  MAX_SLOTS_PER_SUBJECT,
  MAX_SUBJECT_CODE_LEN,
  MAX_SUBJECT_NAME_LEN,
  resolveEffectiveSlotWindow,
  ScheduleSlot,
  Semester,
  Session,
  stopSlotFromDate,
  Subject,
  SubjectComponent,
  subjectHasBothComponents,
  toIsoDate,
} from '../lib/sketchbook';

interface DraftSlot {
  uid: string;
  subjectId: string;
  day: number;
  startTime: string;
  endTime: string;
  room: string;
  type: SubjectComponent;
  startDate: string;
  endDate: string;
  origStartTime?: string;
}

interface DayEditorSubjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  day: number;
  semesterName: string;
  semester?: Pick<Semester, 'startDate' | 'endDate'> | null;
  defaultTarget: number;
  subjects: Subject[];
  sessions?: Session[];
  focusSubjectId?: string | null;
  onSaveDaySchedule: (
    day: number,
    slotsBySubjectId: Record<string, ScheduleSlot[]>,
    options?: { deleteSessionIds?: string[] }
  ) => Promise<void>;
  onCreateSubject: (input: {
    name: string;
    code?: string;
    targetPercentage: number;
    baseA: number;
    baseT: number;
    schedule: ScheduleSlot[];
    components?: SubjectComponent[];
  }) => Promise<void>;
}

let draftSeq = 1;
const nextUid = () => `slot_${draftSeq++}`;

export function DayEditorSubjectDialog({
  open,
  onOpenChange,
  day,
  semesterName,
  semester,
  defaultTarget,
  subjects,
  sessions = [],
  focusSubjectId,
  onSaveDaySchedule,
  onCreateSubject,
}: DayEditorSubjectDialogProps) {
  const [tab, setTab] = useState<'existing' | 'new'>(subjects.length > 0 ? 'existing' : 'new');
  // Draft slots by subject for the selected day
  const [draftBySubj, setDraftBySubj] = useState<Record<string, DraftSlot[]>>({});
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null);
  const [slotDeleteTarget, setSlotDeleteTarget] = useState<{
    subjectId: string;
    subjectName: string;
    uid: string;
    type: SubjectComponent;
    startDate: string;
    endDate: string;
    origStartTime?: string;
  } | null>(null);
  const [stopFromDate, setStopFromDate] = useState<string>('');

  // New subject fields (full properties + independent per-day slots)
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [baseA, setBaseA] = useState(0);
  const [baseT, setBaseT] = useState(0);
  const [target, setTarget] = useState(defaultTarget);
  const [newComponents, setNewComponents] = useState<SubjectComponent[]>(['class']);
  const [newSlots, setNewSlots] = useState<ScheduleSlot[]>([]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wasOpenRef = useRef(false);
  const focusRowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open && focusSubjectId && tab === 'existing') {
      const timer = window.setTimeout(() => {
        focusRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [open, focusSubjectId, tab]);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setError(null);
      setPendingDeleteIds(null);
      setTab(subjects.length > 0 ? 'existing' : 'new');
      const initial: Record<string, DraftSlot[]> = {};
      for (const s of subjects) {
        const comps = getSubjectComponents(s);
        const defaultType: SubjectComponent = comps[0] || 'class';
        const daySlots = (s.schedule || [])
          .filter((sl) => sl.day === day)
          .sort((a, b) => a.startTime.localeCompare(b.startTime))
          .map((sl) => ({
            uid: nextUid(),
            subjectId: s.id,
            day,
            startTime: sl.startTime,
            endTime: sl.endTime,
            room: sl.room || '',
            type: (sl.type === 'lab' || sl.type === 'class' ? sl.type : defaultType) as SubjectComponent,
            startDate: sl.startDate || semester?.startDate || '',
            endDate: sl.endDate || semester?.endDate || '',
            origStartTime: sl.startTime,
          }));
        if (daySlots.length > 0) initial[s.id] = daySlots;
      }
      setDraftBySubj(initial);
      setName('');
      setCode('');
      setBaseA(0);
      setBaseT(0);
      setTarget(defaultTarget);
      setNewComponents(['class']);
      setNewSlots([
        {
          day,
          startTime: '09:00',
          endTime: '10:00',
          room: '',
          type: 'class',
          startDate: semester?.startDate || undefined,
          endDate: semester?.endDate || undefined,
        },
      ]);
    }
    wasOpenRef.current = open;
  }, [open, day, subjects, defaultTarget, semester?.startDate, semester?.endDate]);

  const subjectById = useMemo(() => {
    const m = new Map<string, Subject>();
    for (const s of subjects) m.set(s.id, s);
    return m;
  }, [subjects]);

  // Flat list of all active slots on this day in the Existing tab
  const allDayDraftSlots = useMemo(() => {
    const out: DraftSlot[] = [];
    for (const arr of Object.values(draftBySubj) as DraftSlot[][]) {
      for (const sl of arr) out.push(sl);
    }
    return out;
  }, [draftBySubj]);

  const toggleSubjectSelection = (subjectId: string) => {
    setDraftBySubj((prev) => {
      const next = { ...prev };
      if (next[subjectId]?.length) {
        delete next[subjectId];
      } else {
        const occupied = Object.values(prev) as DraftSlot[][];
        const usedStarts = new Set(occupied.flat().map((s) => s.startTime));
        const candidates = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00'];
        const start = candidates.find((c) => !usedStarts.has(c)) || '09:00';
        const subj = subjectById.get(subjectId);
        const defaultType: SubjectComponent = getSubjectComponents(subj)[0] || 'class';
        next[subjectId] = [
          {
            uid: nextUid(),
            subjectId,
            day,
            startTime: start,
            endTime: addMinutesHHMM(start, 60),
            room: '',
            type: defaultType,
            startDate: semester?.startDate || '',
            endDate: semester?.endDate || '',
          },
        ];
      }
      return next;
    });
  };

  const addAnotherSlotForSubject = (subjectId: string) => {
    setDraftBySubj((prev) => {
      const existing = prev[subjectId] || [];
      const last = existing[existing.length - 1];
      const usedStarts = new Set((Object.values(prev) as DraftSlot[][]).flat().map((s) => s.startTime));
      const hourlyCandidates = Array.from({ length: 15 }, (_, i) => `${String(8 + i).padStart(2, '0')}:00`);
      const preferred = last ? addMinutesHHMM(last.endTime || last.startTime, 0) : '';
      const nextStart =
        preferred && preferred >= '08:00' && preferred <= '22:00' && !usedStarts.has(preferred)
          ? preferred
          : hourlyCandidates.find((c) => !usedStarts.has(c)) || '22:00';
      const rawEnd = addMinutesHHMM(nextStart, 60);
      const nextEnd = nextStart >= '23:00' || rawEnd <= nextStart ? '23:59' : rawEnd;
      return {
        ...prev,
        [subjectId]: [
          ...existing,
          {
            uid: nextUid(),
            subjectId,
            day,
            startTime: nextStart,
            endTime: nextEnd,
            room: last?.room || '',
            type: last?.type || getSubjectComponents(subjectById.get(subjectId))[0] || 'class',
            startDate: last?.startDate || semester?.startDate || '',
            endDate: last?.endDate || semester?.endDate || '',
          },
        ],
      };
    });
  };

  const updateDraftSlot = (
    subjectId: string,
    uid: string,
    patch: Partial<Pick<DraftSlot, 'startTime' | 'endTime' | 'room' | 'type' | 'startDate' | 'endDate'>>
  ) => {
    setPendingDeleteIds(null);
    setDraftBySubj((prev) => ({
      ...prev,
      [subjectId]: (prev[subjectId] || []).map((sl) =>
        sl.uid === uid ? { ...sl, ...patch } : sl
      ),
    }));
  };

  const removeDraftSlot = (subjectId: string, uid: string) => {
    const slot = (draftBySubj[subjectId] || []).find((sl) => sl.uid === uid);
    if (slot && slot.origStartTime) {
      const subj = subjectById.get(subjectId);
      const eff = resolveEffectiveSlotWindow(
        { type: slot.type, startDate: slot.startDate, endDate: slot.endDate },
        subj,
        semester
      );
      const todayIso = toIsoDate(new Date());
      let defaultStop = todayIso;
      if (eff.startDate && defaultStop < eff.startDate) defaultStop = eff.startDate;
      if (eff.endDate && defaultStop > eff.endDate) defaultStop = eff.endDate;
      setStopFromDate(defaultStop);
      setSlotDeleteTarget({
        subjectId,
        subjectName: subj?.name || 'this slot',
        uid,
        type: slot.type,
        startDate: slot.startDate,
        endDate: slot.endDate,
        origStartTime: slot.origStartTime,
      });
      return;
    }
    setDraftBySubj((prev) => {
      const nextArr = (prev[subjectId] || []).filter((sl) => sl.uid !== uid);
      const next = { ...prev };
      if (nextArr.length === 0) delete next[subjectId];
      else next[subjectId] = nextArr;
      return next;
    });
  };

  const confirmDeleteSlotPermanently = () => {
    if (!slotDeleteTarget) return;
    const { subjectId, uid } = slotDeleteTarget;
    setSlotDeleteTarget(null);
    setDraftBySubj((prev) => {
      const nextArr = (prev[subjectId] || []).filter((sl) => sl.uid !== uid);
      const next = { ...prev };
      if (nextArr.length === 0) delete next[subjectId];
      else next[subjectId] = nextArr;
      return next;
    });
  };

  const confirmStopSlotFromDate = () => {
    if (!slotDeleteTarget) return;
    const { subjectId, uid, type, startDate, endDate } = slotDeleteTarget;
    const subj = subjectById.get(subjectId);
    const chosenDate = stopFromDate || toIsoDate(new Date());
    const result = stopSlotFromDate(
      { type, startDate: startDate || undefined, endDate: endDate || undefined },
      chosenDate,
      semester,
      subj
    );
    setSlotDeleteTarget(null);
    if (result.action === 'remove') {
      setDraftBySubj((prev) => {
        const nextArr = (prev[subjectId] || []).filter((sl) => sl.uid !== uid);
        const next = { ...prev };
        if (nextArr.length === 0) delete next[subjectId];
        else next[subjectId] = nextArr;
        return next;
      });
      return;
    }
    updateDraftSlot(subjectId, uid, { endDate: result.endDate });
  };

  const addNewSubjectSlot = () => {
    if (newSlots.length >= MAX_SLOTS_PER_SUBJECT) return;
    const defaultType: SubjectComponent = newComponents[0] || 'class';
    setNewSlots((prev) => [...prev, { day, startTime: '11:00', endTime: '12:00', room: '', type: defaultType }]);
  };

  const updateNewSubjectSlot = (idx: number, patch: Partial<ScheduleSlot>) => {
    setNewSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const removeNewSubjectSlot = (idx: number) => {
    setNewSlots((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (tab === 'existing') {
      // Check exact duplicate start times on the same subject & day
      for (const [sid, list] of Object.entries(draftBySubj) as [string, DraftSlot[]][]) {
        const seen = new Set<string>();
        for (const sl of list) {
          if (seen.has(sl.startTime)) {
            setError(
              `${subjectById.get(sid)?.name || 'Subject'} has two slots starting at ${formatTime12h(sl.startTime)}. Pick different times.`
            );
            return;
          }
          seen.add(sl.startTime);
          if (sl.endTime <= sl.startTime) {
            setError(
              `End time must be after start time for ${subjectById.get(sid)?.name || 'subject'}.`
            );
            return;
          }
          if (sl.startDate && sl.endDate && sl.endDate < sl.startDate) {
            setError(
              `End date must be on or after start date for ${subjectById.get(sid)?.name || 'subject'}.`
            );
            return;
          }
        }
      }

      // Check for persisted marked records outside shortened slot date ranges
      const outOfRangeIds = new Set<string>();
      for (const [sid, list] of Object.entries(draftBySubj) as [string, DraftSlot[]][]) {
        for (const sl of list) {
          if (!sl.origStartTime) continue;
          const marked = findSlotOutOfRangeMarkedSessions(
            sid,
            day,
            sl.origStartTime,
            sessions,
            {
              startDate: sl.startDate.trim() || undefined,
              endDate: sl.endDate.trim() || undefined,
            },
            semester
          );
          for (const m of marked) outOfRangeIds.add(m.id);
        }
      }

      if (outOfRangeIds.size > 0 && !pendingDeleteIds) {
        setPendingDeleteIds(Array.from(outOfRangeIds));
        return;
      }

      const payload: Record<string, ScheduleSlot[]> = {};
      for (const [sid, list] of Object.entries(draftBySubj) as [string, DraftSlot[]][]) {
        const subj = subjectById.get(sid);
        const onlyType = getSubjectComponents(subj)[0] || 'class';
        const hasBoth = subjectHasBothComponents(subj);
        payload[sid] = list.map((sl) => {
          const cleanStart = sl.startDate.trim();
          const cleanEnd = sl.endDate.trim();
          return {
            day,
            startTime: sl.startTime || '09:00',
            endTime: sl.endTime || '10:00',
            type: hasBoth ? sl.type : onlyType,
            ...(sl.room.trim() ? { room: sl.room.trim().slice(0, MAX_ROOM_LEN) } : {}),
            ...(cleanStart ? { startDate: cleanStart } : {}),
            ...(cleanEnd ? { endDate: cleanEnd } : {}),
          };
        });
      }

      setSaving(true);
      try {
        await onSaveDaySchedule(day, payload, {
          deleteSessionIds: pendingDeleteIds || undefined,
        });
        onOpenChange(false);
      } finally {
        setSaving(false);
      }
      return;
    }

    // Create New tab
    if (!name.trim()) {
      setError('Please enter a subject name.');
      return;
    }
    if (newComponents.length === 0) {
      setError('Select at least one type: Class or Lab.');
      return;
    }
    const normalizedCode = code.trim()
      ? code.trim().toUpperCase().slice(0, MAX_SUBJECT_CODE_LEN)
      : generateCourseCode(name.trim(), subjects);
    if (baseA > baseT) {
      setError('Attended classes cannot exceed total classes.');
      return;
    }
    for (const sl of newSlots) {
      if (sl.endTime <= sl.startTime) {
        setError(`End time must be after start time on ${DAYS[sl.day]}.`);
        return;
      }
    }

    if (!Number.isFinite(target) || target < 1 || target > 100) {
      setError('Goal percentage must be between 1 and 100.');
      return;
    }

    setSaving(true);
    try {
      await onCreateSubject({
        name: name.trim().slice(0, MAX_SUBJECT_NAME_LEN),
        code: normalizedCode || undefined,
        targetPercentage: Math.max(1, Math.min(100, Math.round(target))),
        baseA: Math.max(0, Math.floor(baseA)),
        baseT: Math.max(0, Math.floor(baseT)),
        components: newComponents,
        schedule: newSlots.map((sl) => ({
          day: sl.day,
          startTime: sl.startTime || '09:00',
          endTime: sl.endTime || '10:00',
          type:
            newComponents.includes('class') && newComponents.includes('lab')
              ? sl.type || 'class'
              : newComponents[0],
          ...(sl.room?.trim() ? { room: sl.room.trim().slice(0, MAX_ROOM_LEN) } : {}),
        })),
      });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle>Manage Subjects · Every {DAYS[day]}</DialogTitle>
          <DialogDescription>
            Set weekly classes for every {DAYS[day]}.
          </DialogDescription>
        </DialogHeader>

        <div
          className="mt-2 flex rounded-[11px] p-[3px]"
          style={{ background: 'var(--surface-2)', border: '1.5px solid var(--border)' }}
        >
          <button
            type="button"
            onClick={() => {
              setTab('existing');
              setError(null);
            }}
            className="flex-1 cursor-pointer rounded-[8px] py-1.5 text-[12px] font-bold transition-all"
            style={{
              background: tab === 'existing' ? 'var(--surface)' : 'transparent',
              color: tab === 'existing' ? 'var(--ink)' : 'var(--muted)',
              border: tab === 'existing' ? '1.5px solid var(--border)' : '1.5px solid transparent',
            }}
          >
            Select / Edit ({allDayDraftSlots.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('new');
              setError(null);
            }}
            className="flex-1 cursor-pointer rounded-[8px] py-1.5 text-[12px] font-bold transition-all"
            style={{
              background: tab === 'new' ? 'var(--surface)' : 'transparent',
              color: tab === 'new' ? 'var(--ink)' : 'var(--muted)',
              border: tab === 'new' ? '1.5px solid var(--border)' : '1.5px solid transparent',
            }}
          >
            Create New
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-3">
          {tab === 'existing' ? (
            subjects.length === 0 ? (
              <div
                className="rounded-[11px] px-3 py-5 text-center text-[12.5px]"
                style={{ background: 'var(--surface-2)', color: 'var(--muted)' }}
              >
                No subjects in {semesterName} yet. Switch to <strong>Create New</strong> to add one.
              </div>
            ) : (
              <>
                <div className="flex max-h-[310px] flex-col gap-2 overflow-y-auto pr-1">
                  {subjects.map((subj) => {
                    const subjSlots = draftBySubj[subj.id] || [];
                    const checked = subjSlots.length > 0;
                    const otherDaysCount = (subj.schedule || []).filter((s) => s.day !== day).length;
                    const canAddMore = subjSlots.length + otherDaysCount < MAX_SLOTS_PER_SUBJECT;

                    return (
                      <div
                        key={subj.id}
                        ref={focusSubjectId === subj.id ? focusRowRef : undefined}
                        className="rounded-[12px] p-2.5"
                        style={{
                          background: checked ? 'var(--surface-2)' : 'var(--surface)',
                          border:
                            focusSubjectId === subj.id
                              ? '2px solid var(--sage-d)'
                              : checked
                              ? '1.6px solid var(--border)'
                              : '1.5px solid var(--border-soft)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => toggleSubjectSelection(subj.id)}
                            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                          >
                            <span
                              className="grid h-[19px] w-[19px] shrink-0 place-items-center rounded-[5px] text-[11px] font-bold text-white"
                              style={{
                                background: checked ? 'var(--sage-d)' : 'var(--surface)',
                                border: checked
                                  ? '1.8px solid var(--sage-d)'
                                  : '1.8px solid var(--border)',
                              }}
                            >
                              {checked ? '✓' : ''}
                            </span>
                            <div className="min-w-0">
                              <span className="serif block truncate text-[14px] font-bold">
                                {subj.name}
                              </span>
                              <span className="block text-[10.5px]" style={{ color: 'var(--muted)' }}>
                                {subj.code ? `${subj.code} · ` : ''}
                                Goal {subj.targetPercentage}%
                                {otherDaysCount > 0 ? ` · ${otherDaysCount} other day slot${otherDaysCount === 1 ? '' : 's'}` : ''}
                              </span>
                            </div>
                          </button>

                          {checked && (
                            <button
                              type="button"
                              disabled={!canAddMore}
                              onClick={() => addAnotherSlotForSubject(subj.id)}
                              className="sk-btn inline-flex shrink-0 items-center gap-1 px-2 py-1 text-[10.5px] disabled:opacity-40"
                            >
                              <Plus className="h-3 w-3" /> Time
                            </button>
                          )}
                        </div>

                        {checked && (
                          <div className="mt-2.5 flex flex-col gap-2">
                            {subjSlots.map((sl) => (
                              <div
                                key={sl.uid}
                                className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-1.5 rounded-[10px] p-2"
                                style={{
                                  background: 'var(--surface)',
                                  border: '1.2px solid var(--border-soft)',
                                }}
                              >
                                <input
                                  type="time"
                                  value={sl.startTime}
                                  onChange={(e) =>
                                    updateDraftSlot(subj.id, sl.uid, { startTime: e.target.value })
                                  }
                                  className="sk-input w-full min-w-0 max-w-full px-1.5 py-1 text-[12px] sm:px-2"
                                  aria-label={`${subj.name} start time`}
                                  required
                                />
                                <input
                                  type="time"
                                  value={sl.endTime}
                                  onChange={(e) =>
                                    updateDraftSlot(subj.id, sl.uid, { endTime: e.target.value })
                                  }
                                  className="sk-input w-full min-w-0 max-w-full px-1.5 py-1 text-[12px] sm:px-2"
                                  aria-label={`${subj.name} end time`}
                                  required
                                />
                                <button
                                  type="button"
                                  onClick={() => removeDraftSlot(subj.id, sl.uid)}
                                  aria-label={`Remove ${subj.name} slot`}
                                  className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-lg"
                                  style={{ color: 'var(--terra)' }}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                                <div
                                  className={`col-span-3 grid min-w-0 gap-1.5 ${
                                    subjectHasBothComponents(subj)
                                      ? 'grid-cols-[minmax(0,1fr)_92px]'
                                      : 'grid-cols-1'
                                  }`}
                                >
                                  <input
                                    type="text"
                                    value={sl.room}
                                    onChange={(e) =>
                                      updateDraftSlot(subj.id, sl.uid, { room: e.target.value })
                                    }
                                    maxLength={MAX_ROOM_LEN}
                                    placeholder="Room (optional)"
                                    className="sk-input w-full min-w-0 max-w-full px-2.5 py-1 text-[11.5px]"
                                  />
                                  {subjectHasBothComponents(subj) && (
                                    <select
                                      value={sl.type}
                                      onChange={(e) =>
                                        updateDraftSlot(subj.id, sl.uid, {
                                          type: e.target.value as SubjectComponent,
                                        })
                                      }
                                      aria-label={`${subj.name} session type`}
                                      className="sk-input w-full min-w-0 max-w-full px-2 py-1 text-[11.5px] font-bold"
                                    >
                                      <option value="class">Class</option>
                                      <option value="lab">Lab</option>
                                    </select>
                                  )}
                                </div>
                                <label className="col-span-3 grid min-w-0 grid-cols-2 gap-1.5 pt-0.5 sm:col-span-3">
                                  <input
                                    type="date"
                                    value={sl.startDate}
                                    min={semester?.startDate || undefined}
                                    max={sl.endDate || semester?.endDate || undefined}
                                    onChange={(e) =>
                                      updateDraftSlot(subj.id, sl.uid, { startDate: e.target.value })
                                    }
                                    aria-label={`${subj.name} slot start date`}
                                    className="sk-input w-full min-w-0 max-w-full px-1.5 py-1 text-[11px] sm:px-2"
                                  />
                                  <input
                                    type="date"
                                    value={sl.endDate}
                                    min={sl.startDate || semester?.startDate || undefined}
                                    max={semester?.endDate || undefined}
                                    onChange={(e) =>
                                      updateDraftSlot(subj.id, sl.uid, { endDate: e.target.value })
                                    }
                                    aria-label={`${subj.name} slot end date`}
                                    className="sk-input w-full min-w-0 max-w-full px-1.5 py-1 text-[11px] sm:px-2"
                                  />
                                  <span
                                    className="col-span-2 text-[10px] font-semibold"
                                    style={{ color: 'var(--muted)' }}
                                  >
                                    Active:{' '}
                                    {formatShortDateRange(
                                      resolveEffectiveSlotWindow(
                                        {
                                          type: sl.type,
                                          startDate: sl.startDate || undefined,
                                          endDate: sl.endDate || undefined,
                                        },
                                        subj,
                                        semester
                                      )
                                    ) || 'Full semester'}
                                  </span>
                                </label>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )
          ) : (
            <div className="flex max-h-[340px] flex-col gap-3 overflow-y-auto pr-1">
              <div className="grid grid-cols-[1fr_110px] gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                    Subject Name
                  </span>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={MAX_SUBJECT_NAME_LEN}
                    placeholder="e.g. Algorithms"
                    className="sk-input px-3 py-2 text-[13px] font-medium"
                    required
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                    Code (auto)
                  </span>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    maxLength={MAX_SUBJECT_CODE_LEN}
                    placeholder="Auto"
                    className="sk-input px-3 py-2 text-[13px] font-semibold uppercase"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(['class', 'lab'] as SubjectComponent[]).map((comp) => {
                  const active = newComponents.includes(comp);
                  const isLab = comp === 'lab';
                  return (
                    <button
                      key={comp}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setError(null);
                        setNewComponents((prev) =>
                          prev.includes(comp)
                            ? prev.filter((c) => c !== comp)
                            : [...prev, comp]
                        );
                      }}
                      className="cursor-pointer rounded-full px-3 py-1 text-[11.5px] font-bold transition-all"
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
                            ? '1.6px solid var(--honey)'
                            : '1.6px solid var(--sage-d)'
                          : '1.5px dashed var(--border-soft)',
                      }}
                    >
                      {active ? '✓ ' : ''}
                      {isLab ? 'Lab' : 'Class'}
                    </button>
                  );
                })}
              </div>

              <div className="grid min-w-0 grid-cols-3 gap-2">
                <label className="flex min-w-0 flex-col gap-1">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                    Attended
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={baseA}
                    onChange={(e) => setBaseA(Number(e.target.value))}
                    className="sk-input tabular w-full min-w-0 max-w-full px-2.5 py-2 text-[13px] font-semibold"
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                    Total
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={baseT}
                    onChange={(e) => setBaseT(Number(e.target.value))}
                    className="sk-input tabular w-full min-w-0 max-w-full px-2.5 py-2 text-[13px] font-semibold"
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                    Goal %
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={target}
                    onChange={(e) => setTarget(Number(e.target.value))}
                    className="sk-input tabular w-full min-w-0 max-w-full px-2.5 py-2 text-[13px] font-semibold"
                  />
                </label>
              </div>
              <p className="-mt-1.5 text-[11px]" style={{ color: 'var(--muted)' }}>
                Only classes not logged here.
              </p>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                    Weekly Slots ({newSlots.length}/{MAX_SLOTS_PER_SUBJECT})
                  </span>
                  <button
                    type="button"
                    onClick={addNewSubjectSlot}
                    disabled={newSlots.length >= MAX_SLOTS_PER_SUBJECT}
                    className="sk-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Slot
                  </button>
                </div>

                {newSlots.map((slot, idx) => {
                  const hasBoth =
                    newComponents.includes('class') && newComponents.includes('lab');
                  return (
                    <div
                      key={idx}
                      className="flex min-w-0 flex-col gap-1.5 rounded-[11px] p-2"
                      style={{
                        background: 'var(--surface-2)',
                        border: '1.5px solid var(--border-soft)',
                      }}
                    >
                      <div
                        className={`grid min-w-0 items-center gap-1.5 ${
                          hasBoth
                            ? 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]'
                            : 'grid-cols-[minmax(0,1fr)_auto]'
                        }`}
                      >
                        <select
                          value={slot.day}
                          onChange={(e) =>
                            updateNewSubjectSlot(idx, { day: Number(e.target.value) })
                          }
                          className="sk-input w-full min-w-0 max-w-full px-2 py-1 text-[12px] font-bold"
                        >
                          {DAYS.map((d, di) => (
                            <option key={d} value={di}>
                              {d}
                            </option>
                          ))}
                        </select>
                        {hasBoth && (
                          <select
                            value={slot.type || 'class'}
                            onChange={(e) =>
                              updateNewSubjectSlot(idx, {
                                type: e.target.value as SubjectComponent,
                              })
                            }
                            aria-label="Slot type"
                            className="sk-input w-full min-w-0 max-w-full px-2 py-1 text-[12px] font-bold"
                          >
                            <option value="class">Class</option>
                            <option value="lab">Lab</option>
                          </select>
                        )}
                        <button
                          type="button"
                          onClick={() => removeNewSubjectSlot(idx)}
                          aria-label="Remove slot"
                          className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-lg"
                          style={{ color: 'var(--terra)' }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="grid min-w-0 grid-cols-2 gap-1.5">
                        <input
                          type="time"
                          value={slot.startTime}
                          onChange={(e) =>
                            updateNewSubjectSlot(idx, { startTime: e.target.value })
                          }
                          className="sk-input w-full min-w-0 max-w-full px-2 py-1 text-[12px]"
                          aria-label="Start time"
                          required
                        />
                        <input
                          type="time"
                          value={slot.endTime}
                          onChange={(e) =>
                            updateNewSubjectSlot(idx, { endTime: e.target.value })
                          }
                          className="sk-input w-full min-w-0 max-w-full px-2 py-1 text-[12px]"
                          aria-label="End time"
                          required
                        />
                      </div>
                      <input
                        type="text"
                        value={slot.room || ''}
                        onChange={(e) => updateNewSubjectSlot(idx, { room: e.target.value })}
                        maxLength={MAX_ROOM_LEN}
                        placeholder="Room (optional)"
                        className="sk-input w-full min-w-0 max-w-full px-2.5 py-1 text-[11.5px]"
                      />
                    </div>
                  );
                })}
              </div>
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
              disabled={saving || (tab === 'existing' && subjects.length === 0)}
              className="sk-btn px-4 py-2 text-[12.5px] disabled:opacity-50"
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
                : tab === 'existing'
                ? `Save ${DAYS[day]} Schedule`
                : 'Create Subject'}
            </button>
          </div>
        </form>
      </DialogContent>

      <Dialog
        open={Boolean(slotDeleteTarget)}
        onOpenChange={(o) => !o && setSlotDeleteTarget(null)}
      >
        <DialogContent centeredOnMobile className="sm:max-w-[360px]">
          <DialogHeader>
            <DialogTitle>Remove {slotDeleteTarget?.subjectName}?</DialogTitle>
            <DialogDescription>
              Pick a stop date to keep earlier history &amp; heatmap intact.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-2 flex flex-col gap-2.5">
            <label className="flex flex-col gap-1">
              <span
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--muted)' }}
              >
                Stop from date
              </span>
              <input
                type="date"
                value={stopFromDate}
                min={
                  slotDeleteTarget
                    ? resolveEffectiveSlotWindow(
                        {
                          type: slotDeleteTarget.type,
                          startDate: slotDeleteTarget.startDate || undefined,
                          endDate: slotDeleteTarget.endDate || undefined,
                        },
                        subjectById.get(slotDeleteTarget.subjectId),
                        semester
                      ).startDate
                    : undefined
                }
                max={
                  slotDeleteTarget
                    ? resolveEffectiveSlotWindow(
                        {
                          type: slotDeleteTarget.type,
                          startDate: slotDeleteTarget.startDate || undefined,
                          endDate: slotDeleteTarget.endDate || undefined,
                        },
                        subjectById.get(slotDeleteTarget.subjectId),
                        semester
                      ).endDate
                    : undefined
                }
                onChange={(e) => setStopFromDate(e.target.value)}
                className="sk-input px-3 py-2 text-[13px]"
              />
            </label>
            <button
              type="button"
              onClick={confirmStopSlotFromDate}
              className="sk-btn w-full py-2.5 text-[12.5px]"
              style={{ background: 'var(--honey-bg)', color: 'var(--honey-ink)' }}
            >
              Stop from date
            </button>
            <button
              type="button"
              onClick={confirmDeleteSlotPermanently}
              className="sk-btn w-full py-2.5 text-[12.5px] text-white"
              style={{ background: 'var(--terra)' }}
            >
              Delete permanently
            </button>
            <button
              type="button"
              onClick={() => setSlotDeleteTarget(null)}
              className="sk-btn w-full py-2 text-[12.5px]"
            >
              Close
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}
