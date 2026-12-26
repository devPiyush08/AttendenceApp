import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import {
  PlainMathLine,
  SketchRing,
  spawnSparkles,
  StickerTag,
} from '../components/SketchbookPrimitives';
import { SubjectDialog } from '../components/SubjectDialog';
import { SessionDialog } from '../components/SessionDialog';
import { SemesterGateCard } from '../components/SemesterGateCard';
import { useAuth } from '../contexts/AuthContext';
import { useSketchbookData } from '../contexts/SketchbookDataContext';
import {
  buildRegularSessionKey,
  computeSubjectStats,
  DAYS,
  formatPct,
  formatTime12h,
  SessionStatus,
  toIsoDate,
  toMonDayIndex,
} from '../lib/sketchbook';

type SortOption =
  | 'created_desc'
  | 'created_asc'
  | 'today'
  | 'pct_asc'
  | 'alpha_asc'
  | 'alpha_desc';

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'created_desc', label: 'Date created (Newest)' },
  { value: 'created_asc', label: 'Date created (Oldest)' },
  { value: 'today', label: 'Today first' },
  { value: 'pct_asc', label: 'Attendance (Lowest first)' },
  { value: 'alpha_asc', label: 'Name (A–Z)' },
  { value: 'alpha_desc', label: 'Name (Z–A)' },
];

function getCurrentTimeHHMM(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(Math.floor(now.getMinutes() / 5) * 5).padStart(2, '0');
  return `${hh}:${mm}`;
}

function toMillis(val: unknown): number {
  if (!val) return 0;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? 0 : val.getTime();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof val === 'object') {
    const obj = val as { toDate?: () => Date; seconds?: number };
    if (typeof obj.toDate === 'function') {
      const d = obj.toDate();
      return d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : 0;
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      return obj.seconds * 1000;
    }
  }
  return 0;
}

export default function Subjects() {
  const navigate = useNavigate();
  const { defaultTarget } = useAuth();
  const {
    activeSemesters,
    activeSemId,
    subjects,
    sessions,
    dataLoading,
    selectSemester,
    createSemester,
    addSubject,
    markRegularSession,
    addExtraSession,
    updateSession,
  } = useSketchbookData();

  const [today, setToday] = useState(() => new Date());
  const todayIso = toIsoDate(today);
  const todayDayIdx = toMonDayIndex(today);

  useEffect(() => {
    const syncToday = () => {
      const now = new Date();
      setToday((prev) => (toIsoDate(prev) === toIsoDate(now) ? prev : now));
    };
    const nextMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 0, 0, 1);
    const delay = Math.max(1000, nextMidnight.getTime() - Date.now());
    const timer = window.setTimeout(syncToday, delay);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') syncToday();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [today]);
  const [sortBy, setSortBy] = useState<SortOption>('created_desc');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement | null>(null);
  const [selectedSlotBySubject, setSelectedSlotBySubject] = useState<Record<string, string>>({});
  const [addOpen, setAddOpen] = useState(false);
  const [logDialog, setLogDialog] = useState<{
    subjectId: string;
    status: SessionStatus;
    timeSlot: string;
  } | null>(null);

  useEffect(() => {
    if (!filterOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFilterOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [filterOpen]);

  const monthHeading = useMemo(
    () => today.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    [today]
  );
  const todayLabel = useMemo(
    () =>
      today.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
    [today]
  );
  const todayShortLabel = useMemo(
    () =>
      today.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }),
    [today]
  );

  const cards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = subjects
      .filter((subject) => {
        if (!q) return true;
        return (
          subject.name.toLowerCase().includes(q) ||
          (subject.code || '').toLowerCase().includes(q)
        );
      })
      .map((subject) => {
        const stats = computeSubjectStats(subject, sessions);
        const daySlots = (subject.schedule || [])
          .filter((sl) => sl.day === todayDayIdx)
          .sort((a, b) => a.startTime.localeCompare(b.startTime));
        const allDayNames = Array.from(
          new Set<number>((subject.schedule || []).map((sl) => sl.day))
        )
          .sort((a, b) => a - b)
          .map((d) => DAYS[d]);
        const createdMs = toMillis(subject.createdAt);
        return { subject, stats, daySlots, allDayNames, createdMs };
      });

    list.sort((a, b) => {
      if (sortBy === 'today') {
        const aToday = a.daySlots.length > 0 ? 0 : 1;
        const bToday = b.daySlots.length > 0 ? 0 : 1;
        if (aToday !== bToday) return aToday - bToday;
        if (aToday === 0 && bToday === 0) {
          const timeCmp = a.daySlots[0].startTime.localeCompare(b.daySlots[0].startTime);
          if (timeCmp !== 0) return timeCmp;
        }
        return a.subject.name.localeCompare(b.subject.name);
      }
      if (sortBy === 'pct_asc') {
        if (a.stats.hasData !== b.stats.hasData) return a.stats.hasData ? -1 : 1;
        if (a.stats.hasData && b.stats.hasData && a.stats.percentage !== b.stats.percentage) {
          return a.stats.percentage - b.stats.percentage;
        }
        return a.subject.name.localeCompare(b.subject.name);
      }
      if (sortBy === 'alpha_asc') {
        return a.subject.name.localeCompare(b.subject.name);
      }
      if (sortBy === 'alpha_desc') {
        return b.subject.name.localeCompare(a.subject.name);
      }
      if (sortBy === 'created_asc') {
        if (a.createdMs !== b.createdMs) return a.createdMs - b.createdMs;
        return a.subject.name.localeCompare(b.subject.name);
      }
      // created_desc (default)
      if (a.createdMs !== b.createdMs) return b.createdMs - a.createdMs;
      return a.subject.name.localeCompare(b.subject.name);
    });

    return list;
  }, [subjects, sessions, todayDayIdx, sortBy, searchQuery]);

  const scheduledTodayCount = useMemo(
    () =>
      subjects.filter((s) => (s.schedule || []).some((sl) => sl.day === todayDayIdx)).length,
    [subjects, todayDayIdx]
  );

  const handleMark = async (
    e: React.MouseEvent<HTMLButtonElement>,
    subjectId: string,
    timeSlot: string,
    status: SessionStatus,
    currentStatus: SessionStatus,
    hasScheduledOrLogged: boolean,
    isRegularSlot: boolean,
    existingSessionId?: string
  ) => {
    e.stopPropagation();
    if (!hasScheduledOrLogged) {
      setLogDialog({
        subjectId,
        status,
        timeSlot: getCurrentTimeHHMM(),
      });
      return;
    }
    const nextStatus: SessionStatus = currentStatus === status ? 'U' : status;
    if (nextStatus === 'P') {
      spawnSparkles(e.currentTarget);
    }
    if (!isRegularSlot && existingSessionId) {
      await updateSession(existingSessionId, { status: nextStatus });
    } else {
      await markRegularSession({
        subjectId,
        date: todayIso,
        timeSlot,
        status: nextStatus,
      });
    }
  };

  return (
    <AppShell
      title="Subjects"
      subtitle={todayLabel}
      headerRightExtra={
        activeSemesters.length > 0 ? (
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="sk-btn sk-btn-sage inline-flex items-center gap-1.5 px-3 py-2 text-[12px]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Add Subject</span>
            <span className="sm:hidden">Add</span>
          </button>
        ) : undefined
      }
    >
      {/* Big Bold Month Heading + Current Date + Semester Switcher */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="serif text-[25px] font-bold leading-none tracking-tight sm:text-[29px]">
            {monthHeading}
          </h2>
          <span
            className="rounded-[9px] px-2.5 py-1 text-[11.5px] font-bold"
            style={{
              background: 'var(--honey-bg)',
              color: 'var(--honey-ink)',
              border: '1.5px solid var(--border)',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            Today · {todayShortLabel}
          </span>
        </div>

        {activeSemesters.length > 0 && (
          <div className="flex items-center gap-2">
            <span
              className="hidden text-[11px] font-bold uppercase tracking-wider sm:inline"
              style={{ color: 'var(--muted)' }}
            >
              Semester
            </span>
            <select
              value={activeSemId}
              onChange={(e) => selectSemester(e.target.value)}
              aria-label="Current semester"
              className="sk-input max-w-[210px] px-3 py-1.5 text-[12.5px] font-bold"
              style={{ background: 'var(--sage-bg)', color: 'var(--sage-d)' }}
            >
              {activeSemesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {dataLoading ? (
        <div className="sk-card py-14 text-center">
          <div
            className="mx-auto h-8 w-8 animate-spin rounded-full border-[3px]"
            style={{ borderColor: 'var(--border-soft)', borderTopColor: 'var(--sage-d)' }}
          />
          <p className="mt-3 text-[13px]" style={{ color: 'var(--muted)' }}>
            Loading subjects…
          </p>
        </div>
      ) : activeSemesters.length === 0 ? (
        <SemesterGateCard onCreateSemester={createSemester} />
      ) : (
        <>

      {/* Search Bar + Filter Dropdown Icon */}
      {subjects.length > 0 && (
        <div className="mb-4 flex items-center gap-2.5">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
              style={{ color: 'var(--muted)' }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search subjects by name or code…"
              aria-label="Search subjects"
              className="sk-input w-full py-2.5 pl-10 pr-9 text-[13.5px] font-semibold"
              style={{
                background: 'var(--surface)',
                boxShadow: 'var(--shadow-sm)',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 grid h-6 w-6 -translate-y-1/2 cursor-pointer place-items-center rounded-full"
                style={{ color: 'var(--muted)' }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div ref={filterRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setFilterOpen((v) => !v)}
              aria-label="Sort and filter subjects"
              aria-expanded={filterOpen}
              title={SORT_OPTIONS.find((o) => o.value === sortBy)?.label}
              className="sk-btn relative grid h-[42px] w-[42px] place-items-center"
              style={{
                background: filterOpen ? 'var(--ink)' : 'var(--surface)',
                color: filterOpen ? 'var(--surface)' : 'var(--ink)',
              }}
            >
              <SlidersHorizontal className="h-4 w-4" />
              {sortBy !== 'created_desc' && (
                <span
                  className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full"
                  style={{
                    background: 'var(--honey)',
                    border: '1.5px solid var(--border)',
                  }}
                />
              )}
            </button>

            {filterOpen && (
              <div
                className="absolute right-0 top-[calc(100%+8px)] z-30 w-[220px] rounded-[13px] p-1.5"
                style={{
                  background: 'var(--surface)',
                  border: '1.8px solid var(--border)',
                  boxShadow: 'var(--shadow-md)',
                }}
              >
                <div
                  className="px-2.5 pb-1 pt-1.5 text-[10.5px] font-extrabold uppercase tracking-wider"
                  style={{ color: 'var(--muted)' }}
                >
                  Sort by
                </div>
                {SORT_OPTIONS.map((opt) => {
                  const active = sortBy === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setSortBy(opt.value);
                        setFilterOpen(false);
                      }}
                      className="flex w-full cursor-pointer items-center justify-between rounded-[9px] px-2.5 py-2 text-left text-[12.5px] font-bold transition-colors"
                      style={{
                        background: active ? 'var(--sage-bg)' : 'transparent',
                        color: active ? 'var(--sage-d)' : 'var(--ink)',
                      }}
                    >
                      <span>{opt.label}</span>
                      {active && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.8} />}
                    </button>
                  );
                })}
                <div
                  className="mt-1 flex items-center justify-between px-2.5 pb-1 pt-1.5 text-[11px] font-semibold"
                  style={{
                    borderTop: '1px dashed var(--border-soft)',
                    color: 'var(--muted)',
                  }}
                >
                  <span>{subjects.length} total</span>
                  <span>{scheduledTodayCount} today</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {subjects.length === 0 ? (
        <div className="sk-card py-12 text-center">
          <span
            className="inline-block rounded-full px-3 py-1 text-[11px] font-bold"
            style={{
              background: 'var(--sage-bg)',
              color: 'var(--sage-d)',
              border: '1.5px solid var(--sage-d)',
            }}
          >
            Current semester: {activeSemesters.find((s) => s.id === activeSemId)?.name}
          </span>
          <h2 className="serif mt-3 text-[20px]">No subjects in this semester yet</h2>
          <p className="mt-1.5 text-[13px]" style={{ color: 'var(--muted)' }}>
            Add your courses inside this semester to start tracking attendance.
          </p>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="sk-btn sk-btn-sage mt-5 inline-flex items-center gap-1.5 px-5 py-2.5 text-[13px]"
          >
            <Plus className="h-4 w-4" />
            Add First Subject
          </button>
        </div>
      ) : cards.length === 0 ? (
        <div className="sk-card py-10 text-center">
          <p className="serif text-[18px]">No subjects match &ldquo;{searchQuery.trim()}&rdquo;</p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="sk-dashed-btn mt-4"
          >
            Clear search
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-x-3.5 gap-y-5 md:grid-cols-2">
          {cards.map(({ subject, stats, daySlots, allDayNames }) => {
            const isTodayScheduled = daySlots.length > 0;
            const hasNoDays = allDayNames.length === 0;
            const activeSlot =
              daySlots.find((s) => s.startTime === selectedSlotBySubject[subject.id]) ||
              daySlots[0];
            const slotSession = activeSlot
              ? sessions.find(
                  (s) => s.id === buildRegularSessionKey(subject.id, todayIso, activeSlot.startTime)
                )
              : undefined;
            const fallbackDateSession = !activeSlot
              ? sessions.find((s) => s.subjectId === subject.id && s.date === todayIso)
              : undefined;
            const regularKeysToday = new Set(
              daySlots.map((sl) => buildRegularSessionKey(subject.id, todayIso, sl.startTime))
            );
            const extraSessionsToday = activeSlot
              ? sessions.filter(
                  (s) =>
                    s.subjectId === subject.id &&
                    s.date === todayIso &&
                    !regularKeysToday.has(s.id)
                )
              : [];
            const resolvedSession = slotSession || fallbackDateSession;
            const activeTime = activeSlot?.startTime || resolvedSession?.timeSlot || '';
            const currentStatus: SessionStatus = resolvedSession ? resolvedSession.status : 'U';
            const showSticker = Boolean(activeSlot || resolvedSession);
            const hasScheduledOrLogged = Boolean(activeSlot || resolvedSession);

            return (
              <article
                key={subject.id}
                onClick={() => navigate(`/subject/${subject.id}`)}
                className={`sk-card relative mt-1.5 flex cursor-pointer flex-col gap-3 transition-transform hover:-translate-y-0.5 ${
                  showSticker && hasNoDays ? 'pt-7' : ''
                }`}
              >
                {(showSticker || hasNoDays) && (
                  <div className="sk-sticker-stack">
                    {showSticker && <StickerTag status={currentStatus} />}
                    {hasNoDays && <span className="sk-sticker-hang">No days assigned</span>}
                  </div>
                )}

                <div className="flex items-center gap-3.5">
                  <SketchRing
                    percentage={stats.hasData ? stats.percentage : 0}
                    size={74}
                    strokeWidth={8}
                    label={stats.hasData ? `${formatPct(stats.percentage)}%` : '—'}
                    target={stats.target}
                  />
                  <div className="min-w-0 flex-1 pr-6">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="serif truncate text-[17px] leading-tight">{subject.name}</h2>
                      {subject.code && (
                        <span
                          className="rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase"
                          style={{
                            background: 'var(--surface-2)',
                            color: 'var(--muted)',
                            border: '1px solid var(--border-soft)',
                          }}
                        >
                          {subject.code}
                        </span>
                      )}
                      {isTodayScheduled && (
                        <span
                          className="rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase"
                          style={{
                            background: 'var(--sage-bg)',
                            color: 'var(--sage-d)',
                            border: '1px solid var(--sage-d)',
                          }}
                        >
                          Today
                        </span>
                      )}
                      {extraSessionsToday.length > 0 && (
                        <span
                          className="rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                          style={{
                            background: 'var(--honey-bg)',
                            color: 'var(--honey-ink)',
                            border: '1px solid var(--honey)',
                          }}
                        >
                          +{extraSessionsToday.length} extra today
                        </span>
                      )}
                    </div>
                    <div className="tabular mt-0.5 text-[12px]" style={{ color: 'var(--muted)' }}>
                      {stats.attended}/{stats.total} attended · Goal {stats.target}%
                    </div>
                    <div className="mt-1 text-[12.5px] font-bold">
                      <PlainMathLine
                        attended={stats.attended}
                        total={stats.total}
                        target={stats.target}
                      />
                    </div>
                  </div>
                </div>

                {/* Inline time-slot pills for today's lectures, or scheduled days hint */}
                {daySlots.length > 0 ? (
                  <div
                    className="flex flex-wrap gap-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {daySlots.map((sl, slIdx) => {
                      const isSel = sl.startTime === activeTime;
                      const slSess = sessions.find(
                        (s) =>
                          s.id ===
                          buildRegularSessionKey(subject.id, todayIso, sl.startTime)
                      );
                      const slSt: SessionStatus = slSess ? slSess.status : 'U';
                      const dotCol =
                        slSt === 'P'
                          ? 'var(--sage)'
                          : slSt === 'A'
                          ? 'var(--terra)'
                          : slSt === 'C'
                          ? 'var(--slate)'
                          : 'var(--honey)';

                      const timeLabel = sl.endTime
                        ? `${formatTime12h(sl.startTime)}–${formatTime12h(sl.endTime)}`
                        : formatTime12h(sl.startTime);

                      return (
                        <button
                          key={`${sl.startTime}_${sl.endTime}_${slIdx}`}
                          type="button"
                          title={sl.room ? `${timeLabel} · ${sl.room}` : timeLabel}
                          onClick={() =>
                            setSelectedSlotBySubject((prev) => ({
                              ...prev,
                              [subject.id]: sl.startTime,
                            }))
                          }
                          className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold"
                          style={{
                            background: isSel ? 'var(--ink)' : 'var(--surface-2)',
                            color: isSel ? 'var(--surface)' : 'var(--muted)',
                            border: isSel
                              ? '1.5px solid var(--border)'
                              : '1.5px solid var(--border-soft)',
                            boxShadow: isSel ? 'var(--shadow-sm)' : 'none',
                          }}
                        >
                          <span
                            className="h-[7px] w-[7px] shrink-0 rounded-full"
                            style={{ background: dotCol }}
                          />
                          <span className="truncate">
                            {formatTime12h(sl.startTime)}
                            {sl.room ? ` · ${sl.room}` : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : allDayNames.length > 0 ? (
                  <div className="text-[11.5px] font-semibold" style={{ color: 'var(--muted)' }}>
                    Scheduled: {allDayNames.join(' · ')}
                  </div>
                ) : null}

                {/* 3-Status Quick Mark Buttons */}
                <div
                  className="mt-auto grid grid-cols-3 gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={(e) =>
                      handleMark(
                        e,
                        subject.id,
                        activeTime,
                        'P',
                        currentStatus,
                        hasScheduledOrLogged,
                        Boolean(activeSlot),
                        resolvedSession?.id
                      )
                    }
                    title={resolvedSession && currentStatus === 'P' ? 'Click again to clear' : 'Mark Present'}
                    className={`sk-btn sk-btn-p h-[38px] text-[12.5px] ${
                      resolvedSession && currentStatus === 'P' ? 'sk-btn-active' : ''
                    }`}
                  >
                    ✓ Present
                  </button>
                  <button
                    type="button"
                    onClick={(e) =>
                      handleMark(
                        e,
                        subject.id,
                        activeTime,
                        'A',
                        currentStatus,
                        hasScheduledOrLogged,
                        Boolean(activeSlot),
                        resolvedSession?.id
                      )
                    }
                    title={resolvedSession && currentStatus === 'A' ? 'Click again to clear' : 'Mark Absent'}
                    className={`sk-btn sk-btn-a h-[38px] text-[12.5px] ${
                      resolvedSession && currentStatus === 'A' ? 'sk-btn-active' : ''
                    }`}
                  >
                    ✗ Absent
                  </button>
                  <button
                    type="button"
                    onClick={(e) =>
                      handleMark(
                        e,
                        subject.id,
                        activeTime,
                        'C',
                        currentStatus,
                        hasScheduledOrLogged,
                        Boolean(activeSlot),
                        resolvedSession?.id
                      )
                    }
                    title={resolvedSession && currentStatus === 'C' ? 'Click again to clear' : 'Mark Cancelled'}
                    className={`sk-btn sk-btn-c h-[38px] text-[12.5px] ${
                      resolvedSession && currentStatus === 'C' ? 'sk-btn-active' : ''
                    }`}
                  >
                    ⊘ Cancelled
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
        </>
      )}

      <SubjectDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        defaultTarget={defaultTarget}
        semesters={activeSemesters}
        defaultSemId={activeSemId}
        existingSubjects={subjects}
        onCreateSemester={createSemester}
        onSave={async (input) => {
          await addSubject(input);
          if (input.semId && input.semId !== activeSemId) {
            await selectSemester(input.semId);
          }
        }}
      />

      <SessionDialog
        open={Boolean(logDialog)}
        onOpenChange={(open) => {
          if (!open) setLogDialog(null);
        }}
        subjects={subjects}
        defaultSubjectId={logDialog?.subjectId}
        defaultDate={todayIso}
        defaultTimeSlot={logDialog?.timeSlot}
        defaultStatus={logDialog?.status}
        defaultType="extra"
        onSave={async (input) => {
          await addExtraSession({
            subjectId: input.subjectId,
            date: input.date,
            timeSlot: input.timeSlot,
            endTime: input.endTime,
            room: input.room,
            type: input.type,
            status: input.status,
            note: input.note,
            notify: input.notify,
          });
        }}
      />
    </AppShell>
  );
}
