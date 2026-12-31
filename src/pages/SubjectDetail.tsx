import React, { useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Edit3, Plus, Trash2 } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import {
  PlainMathLine,
  spawnSparkles,
} from '../components/SketchbookPrimitives';
import { SubjectDialog } from '../components/SubjectDialog';
import { SessionDialog } from '../components/SessionDialog';
import { detectConflicts } from '../lib/conflictDetection';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { useAuth } from '../contexts/AuthContext';
import { useSketchbookData } from '../contexts/SketchbookDataContext';
import {
  buildRegularSessionKey,
  canSkip,
  computeSubjectStatsByComponent,
  DAYS,
  formatPct,
  formatShortDate,
  formatShortDateRange,
  formatTime12h,
  getSubjectComponents,
  needMore,
  ProjectedSession,
  projectSessionsForDateRange,
  resolveSubjectComponentWindow,
  Session,
  SessionStatus,
  statusTextColor,
  SubjectComponent,
  subjectHasBothComponents,
  toIsoDate,
} from '../lib/sketchbook';

const HISTORY_PAGE_SIZE = 12;

export default function SubjectDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const locState = location.state as {
    from?: string;
    returnTo?: string;
    returnLabel?: string;
    initialTab?: 'class' | 'lab' | 'combined';
  } | null;
  const safeReturnTo =
    typeof locState?.returnTo === 'string' && locState.returnTo.startsWith('/')
      ? locState.returnTo
      : null;
  const backTo = safeReturnTo || '/subjects';
  const backLabel =
    locState?.from === 'calendar'
      ? locState.returnLabel || 'Back to Calendar'
      : locState?.from === 'dashboard'
      ? locState.returnLabel || 'Back to Dashboard'
      : 'Back to Subjects';
  const { defaultTarget } = useAuth();
  const {
    activeSemesters,
    activeSemId,
    activeSemester,
    subjects,
    sessions,
    calItems,
    dataLoading,
    createSemester,
    updateSubject,
    deleteSubject,
    markRegularSession,
    addExtraSession,
    updateSession,
    deleteSession,
    skipRegularSessionOnDate,
    removeSlotFromSubject,
  } = useSketchbookData();

  // Keep all hooks unconditionally at the top of the component
  const [simAttend, setSimAttend] = useState(0);
  const [simMiss, setSimMiss] = useState(0);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [sessionDialogOpen, setSessionDialogOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<Session | null>(null);
  const [editingSlotDefaults, setEditingSlotDefaults] = useState<{
    date: string;
    timeSlot: string;
    endTime?: string;
    room?: string;
    component: SubjectComponent;
  } | null>(null);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'U' | 'P' | 'A' | 'C'>('all');
  const [componentTab, setComponentTab] = useState<'class' | 'lab' | 'combined'>(
    locState?.initialTab === 'class' || locState?.initialTab === 'lab'
      ? locState.initialTab
      : 'combined'
  );
  const [visibleCount, setVisibleCount] = useState(HISTORY_PAGE_SIZE);
  const [deleteTarget, setDeleteTarget] = useState<ProjectedSession | null>(null);
  const [deleting, setDeleting] = useState(false);

  const todayIso = toIsoDate(new Date());
  const subject = useMemo(() => subjects.find((s) => s.id === id) ?? null, [subjects, id]);
  const hasBothComponents = subjectHasBothComponents(subject, sessions);
  const activeComponentTab = hasBothComponents ? componentTab : 'combined';

  const subjectSessions = useMemo<ProjectedSession[]>(() => {
    if (!subject) return [];
    const projected = projectSessionsForDateRange([subject], sessions, {
      semester: activeSemester,
      calItems,
      todayIso,
    });
    return projected.filter(
      (s) =>
        activeComponentTab === 'combined' || (s.component || 'class') === activeComponentTab
    );
  }, [subject, sessions, activeSemester, calItems, todayIso, activeComponentTab]);

  const filterCounts = useMemo(() => {
    let u = 0;
    let p = 0;
    let a = 0;
    let c = 0;
    let persisted = 0;
    for (const s of subjectSessions) {
      if (!s.isVirtual) persisted++;
      if (s.status === 'P') p++;
      else if (s.status === 'A') a++;
      else if (s.status === 'C') c++;
      else u++;
    }
    return { all: subjectSessions.length, U: u, P: p, A: a, C: c, persisted };
  }, [subjectSessions]);

  const filteredSessions = useMemo(
    () =>
      subjectSessions.filter((s) => {
        if (historyFilter === 'all') return true;
        return s.status === historyFilter;
      }),
    [subjectSessions, historyFilter]
  );

  const visibleSessions = useMemo(
    () => filteredSessions.slice(0, visibleCount),
    [filteredSessions, visibleCount]
  );

  const remainingSessions = Math.max(0, filteredSessions.length - visibleSessions.length);

  const clashBySessionId = useMemo(() => {
    if (!subject || visibleSessions.length === 0) return new Map<string, string>();
    const visibleDates = visibleSessions.map((s) => s.date);
    const minDate = visibleDates.reduce((a, b) => (a < b ? a : b));
    const maxDate = visibleDates.reduce((a, b) => (a > b ? a : b));
    const allProjected = projectSessionsForDateRange(subjects, sessions, {
      semester: activeSemester,
      calItems,
      startDate: minDate,
      endDate: maxDate,
      todayIso,
    });
    const byDate = new Map<string, ProjectedSession[]>();
    for (const s of allProjected) {
      const list = byDate.get(s.date) ?? [];
      list.push(s);
      byDate.set(s.date, list);
    }
    const result = new Map<string, string>();
    for (const items of byDate.values()) {
      if (items.length < 2) continue;
      const map = detectConflicts(
        items.map((item) => ({
          id: item.id,
          day: item.day,
          startTime: item.timeSlot,
          endTime: item.endTime,
        }))
      );
      for (const [key, badge] of map.entries()) {
        result.set(key, badge);
      }
    }
    return result;
  }, [subject, visibleSessions, subjects, sessions, activeSemester, calItems, todayIso]);

  const groupedSessions = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; items: ProjectedSession[]; p: number; a: number; c: number }
    >();
    for (const sess of visibleSessions) {
      const key = sess.date.slice(0, 7);
      let group = map.get(key);
      if (!group) {
        const [y, m] = key.split('-').map(Number);
        const dt = new Date(y || 2026, (m || 1) - 1, 1);
        group = {
          key,
          label: dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
          items: [],
          p: 0,
          a: 0,
          c: 0,
        };
        map.set(key, group);
      }
      group.items.push(sess);
      if (sess.status === 'P') group.p++;
      else if (sess.status === 'A') group.a++;
      else if (sess.status === 'C') group.c++;
    }
    return Array.from(map.values());
  }, [visibleSessions]);

  const activeRangeLabel = useMemo(() => {
    if (!subject) return '';
    return formatShortDateRange(
      resolveSubjectComponentWindow(subject, activeComponentTab, activeSemester)
    );
  }, [subject, activeComponentTab, activeSemester]);

  const stats = useMemo(
    () =>
      subject
        ? computeSubjectStatsByComponent(
            subject,
            sessions,
            activeComponentTab,
            todayIso,
            activeSemester
          )
        : null,
    [subject, sessions, activeComponentTab, todayIso, activeSemester]
  );

  const simResult = useMemo(() => {
    if (!stats) return null;
    const nextA = stats.attended + simAttend;
    const nextT = stats.total + simAttend + simMiss;
    const nextPct = nextT > 0 ? (nextA / nextT) * 100 : 100;
    const safe = nextT === 0 || nextPct >= stats.target;
    return {
      nextA,
      nextT,
      nextPct,
      safe,
      skip: canSkip(nextA, nextT, stats.target),
      need: needMore(nextA, nextT, stats.target),
    };
  }, [stats, simAttend, simMiss]);

  if (dataLoading) {
    return (
      <AppShell title="Subject" subtitle="Loading…">
        <div className="sk-card py-14 text-center">
          <div
            className="mx-auto h-8 w-8 animate-spin rounded-full border-[3px]"
            style={{ borderColor: 'var(--border-soft)', borderTopColor: 'var(--sage-d)' }}
          />
        </div>
      </AppShell>
    );
  }

  if (!subject || !stats || !simResult) {
    return (
      <AppShell title="Subject not found">
        <div className="sk-card py-12 text-center">
          <p className="serif text-[19px]">We couldn’t find that subject.</p>
          <button
            type="button"
            onClick={() => navigate(backTo)}
            className="sk-btn sk-btn-sage mt-4 px-5 py-2 text-[13px]"
          >
            {backLabel}
          </button>
        </div>
      </AppShell>
    );
  }

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await deleteSubject(subject.id);
      navigate(backTo, { replace: true });
    } finally {
      setDeleting(false);
    }
  };

  const handleInlineStatus = async (
    e: React.MouseEvent<HTMLButtonElement>,
    sess: ProjectedSession,
    next: SessionStatus
  ) => {
    const nextStatus: SessionStatus = sess.status === next ? 'U' : next;
    if (nextStatus === 'P') spawnSparkles(e.currentTarget);
    if (sess.isVirtual) {
      await markRegularSession({
        subjectId: sess.subjectId,
        date: sess.date,
        timeSlot: sess.slotStartTime || sess.timeSlot,
        status: nextStatus,
        component: sess.component,
      });
    } else {
      await updateSession(sess.id, { status: nextStatus });
    }
  };

  return (
    <AppShell
      title=""
      headerLeft={
        <button
          type="button"
          onClick={() => navigate(backTo)}
          className="inline-flex cursor-pointer items-center gap-1.5 border-0 bg-transparent px-0 py-1 text-[13.5px] font-bold transition-transform active:translate-y-[1px]"
          style={{ color: 'var(--sage-d)' }}
        >
          <ArrowLeft className="h-4 w-4" />
          {backLabel}
        </button>
      }
    >
      {/* Header Row 2: Subject name + subtitle on left, Edit & Delete icon buttons on right */}
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="serif truncate text-[23px] font-bold leading-tight tracking-tight sm:text-[26px]">
            {subject.name}
          </h1>
          <p className="tabular mt-0.5 text-[12px] font-semibold" style={{ color: 'var(--muted)' }}>
            {subject.code ? `${subject.code} · ` : ''}Target {stats.target}% · {stats.attended}/{stats.total} counted
          </p>
          {activeRangeLabel && (
            <p className="tabular mt-0.5 text-[11px] font-bold" style={{ color: 'var(--honey-ink)' }}>
              {activeComponentTab === 'class'
                ? 'Class: '
                : activeComponentTab === 'lab'
                ? 'Lab: '
                : ''}
              {activeRangeLabel}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            aria-label="Edit subject"
            className="sk-btn grid h-9 w-9 shrink-0 place-items-center rounded-full active:translate-y-[1px]"
          >
            <Edit3 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            aria-label="Delete subject"
            className="sk-btn grid h-9 w-9 shrink-0 place-items-center rounded-full active:translate-y-[1px]"
            style={{ color: 'var(--terra)' }}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-[15px]">
        {/* 3-way segmented toggle + Dashboard split toggle (only when subject has both Class & Lab) */}
        {hasBothComponents && (
          <div className="flex flex-col gap-2">
            <div
              className="relative grid grid-cols-3 rounded-[12px] p-[3px]"
              style={{
                background: 'var(--surface-2)',
                border: '1.5px solid var(--border)',
              }}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-[3px] top-[3px] w-[calc(33.333%-2px)] rounded-[9px] transition-transform duration-200 ease-out"
                style={{
                  left: 3,
                  transform:
                    componentTab === 'class'
                      ? 'translateX(0%)'
                      : componentTab === 'lab'
                      ? 'translateX(100%)'
                      : 'translateX(200%)',
                  background: 'var(--surface)',
                  border: '1.5px solid var(--border)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              />
              {(
                [
                  { key: 'class', label: 'Class' },
                  { key: 'lab', label: 'Lab' },
                  { key: 'combined', label: 'Combined' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setComponentTab(opt.key);
                    setVisibleCount(HISTORY_PAGE_SIZE);
                  }}
                  className="relative z-10 cursor-pointer rounded-[9px] border-0 bg-transparent py-2 text-[12.5px] font-bold transition-colors active:translate-y-[1px]"
                  style={{
                    color: componentTab === opt.key ? 'var(--ink)' : 'var(--muted)',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div
              className="flex items-center justify-between gap-2 rounded-[11px] px-3 py-2"
              style={{
                background: 'var(--surface)',
                border: '1.5px solid var(--border-soft)',
              }}
            >
              <div className="min-w-0">
                <span className="block text-[12px] font-bold">
                  Count separately on Dashboard
                </span>
                <span className="block text-[10.5px]" style={{ color: 'var(--muted)' }}>
                  {subject.separateOnDashboard
                    ? 'Dashboard shows separate Class & Lab bars'
                    : 'Off — Dashboard shows Combined %'}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(subject.separateOnDashboard)}
                onClick={async () => {
                  await updateSubject(subject.id, {
                    name: subject.name,
                    code: subject.code,
                    semId: subject.semId,
                    targetPercentage: subject.targetPercentage,
                    baseA: subject.baseA ?? subject.presentCount ?? 0,
                    baseT: subject.baseT ?? subject.totalClasses ?? 0,
                    schedule: subject.schedule || [],
                    components: getSubjectComponents(subject, sessions),
                    separateOnDashboard: !subject.separateOnDashboard,
                  });
                }}
                className={`sk-toggle ${subject.separateOnDashboard ? '' : 'off'}`}
              />
            </div>
          </div>
        )}

        {/* Hero Card */}
        <section className="sk-card relative p-4 sm:p-5">
          <div className="flex items-center gap-4 sm:gap-5">
            <div
              className="flex min-w-[84px] shrink-0 flex-col items-center justify-center rounded-[13px] px-3 py-2.5 text-center"
              style={{
                background: 'var(--surface-2)',
                border: '1.8px solid var(--border)',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <b
                className="serif tabular text-[24px] font-bold leading-none sm:text-[26px]"
                style={{
                  color: stats.hasData
                    ? statusTextColor(stats.percentage, stats.target)
                    : 'var(--muted)',
                }}
              >
                {stats.hasData ? `${formatPct(stats.percentage)}%` : '—'}
              </b>
              <span
                className="tabular mt-1 text-[11px] font-bold"
                style={{ color: 'var(--muted)' }}
              >
                {stats.attended}/{stats.total}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="serif text-[17px] leading-snug sm:text-[20px]">
                <PlainMathLine
                  attended={stats.attended}
                  total={stats.total}
                  target={stats.target}
                />
              </div>
              <p className="tabular mt-1 text-[12px]" style={{ color: 'var(--muted)' }}>
                Cancelled: <b>{stats.cancelled}</b>
                {filterCounts.U > 0 ? (
                  <>
                    {' '}· Pending: <b>{filterCounts.U}</b>
                  </>
                ) : null}
              </p>
              <p className="tabular mt-0.5 text-[11.5px]" style={{ color: 'var(--muted)' }}>
                Prior baseline: {stats.baseA}/{stats.baseT}
              </p>
            </div>
          </div>
        </section>

        {/* Dual-Slider What-If Calculator */}
        <section className="sk-card">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="serif text-[17px]">What-If Calculator</h2>
            {(simAttend > 0 || simMiss > 0) && (
              <button
                type="button"
                onClick={() => {
                  setSimAttend(0);
                  setSimMiss(0);
                }}
                className="cursor-pointer border-0 bg-transparent text-[11.5px] font-bold"
                style={{ color: 'var(--sage-d)' }}
              >
                Reset
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between text-[12.5px] font-bold">
                <span>Attend next</span>
                <span className="tabular" style={{ color: 'var(--sage-d)' }}>
                  +{simAttend} {simAttend === 1 ? 'class' : 'classes'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                value={simAttend}
                onChange={(e) => setSimAttend(Number(e.target.value))}
                className="sim-slider mt-1.5"
                aria-label="Attend next classes"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[12.5px] font-bold">
                <span>Miss next</span>
                <span className="tabular" style={{ color: 'var(--terra)' }}>
                  +{simMiss} {simMiss === 1 ? 'class' : 'classes'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                value={simMiss}
                onChange={(e) => setSimMiss(Number(e.target.value))}
                className="sim-slider mt-1.5"
                aria-label="Miss next classes"
              />
            </div>
          </div>

          <div
            className="mt-3 flex items-center justify-between gap-3 rounded-[12px] px-3.5 py-3 text-[13px]"
            style={{
              background: 'var(--surface-2)',
              border: '1.5px dashed var(--border)',
            }}
          >
            <div className="min-w-0 flex-1">
              <div className="font-bold">
                Projected: <span className="tabular">{simResult.nextA}/{simResult.nextT}</span>
              </div>
              <div className="text-[12px]" style={{ color: 'var(--muted)' }}>
                {simResult.nextT === 0
                  ? 'No counted classes yet.'
                  : simResult.safe
                  ? simResult.skip > 0
                    ? `Safe! You can still skip ${simResult.skip} more.`
                    : Math.abs(simResult.nextPct - stats.target) < 1e-9
                    ? `Right at your ${stats.target}% goal.`
                    : `Above your ${stats.target}% goal · missing 1 drops below ${stats.target}%.`
                  : !Number.isFinite(simResult.need)
                  ? 'Unreachable at 100% target.'
                  : `Below goal — need ${simResult.need} straight classes.`}
              </div>
            </div>
            <b
              className="serif tabular shrink-0 text-[24px]"
              style={{
                color:
                  simResult.nextT === 0
                    ? 'var(--muted)'
                    : statusTextColor(simResult.nextPct, stats.target),
              }}
            >
              {simResult.nextT === 0 ? '—' : `${formatPct(simResult.nextPct)}%`}
            </b>
          </div>
        </section>

        {/* Session History (Synced with Calendar) */}
        <section className="sk-card">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="serif text-[17px]">Session History</h2>
              <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                Synced live with Calendar & Subjects
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingSession(null);
                setEditingSlotDefaults(null);
                setSessionDialogOpen(true);
              }}
              className="sk-btn sk-btn-sage inline-flex shrink-0 items-center gap-1 whitespace-nowrap px-3 py-1.5 text-[12px] active:translate-y-[1px]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add session
            </button>
          </div>

          {subjectSessions.length === 0 ? (
            <p className="py-6 text-center text-[13px]" style={{ color: 'var(--muted)' }}>
              No individual sessions logged yet. Mark a class in Subjects or add one here.
            </p>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {(
                  [
                    { key: 'all', label: `All (${filterCounts.all})` },
                    { key: 'U', label: `Pending (${filterCounts.U})` },
                    { key: 'P', label: `Present (${filterCounts.P})` },
                    { key: 'A', label: `Absent (${filterCounts.A})` },
                    { key: 'C', label: `Cancelled (${filterCounts.C})` },
                  ] as const
                ).map((chip) => {
                  const active = historyFilter === chip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => {
                        setHistoryFilter(chip.key);
                        setVisibleCount(HISTORY_PAGE_SIZE);
                      }}
                      className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-bold transition-all"
                      style={{
                        background: active ? 'var(--ink)' : 'var(--surface-2)',
                        color: active ? 'var(--surface)' : 'var(--muted)',
                        border: active
                          ? '1.5px solid var(--border)'
                          : '1.5px solid var(--border-soft)',
                      }}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              {groupedSessions.length === 0 ? (
                <p className="py-5 text-center text-[12.5px]" style={{ color: 'var(--muted)' }}>
                  No matching sessions for this filter.
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  {groupedSessions.map((group) => (
                    <div key={group.key}>
                      <div
                        className="mb-1 flex items-center justify-between gap-2 pb-1"
                        style={{ borderBottom: '1.5px solid var(--border-soft)' }}
                      >
                        <span className="serif text-[13.5px] font-bold">{group.label}</span>
                        <span
                          className="tabular text-[11px] font-bold"
                          style={{ color: 'var(--muted)' }}
                        >
                          {group.p}P · {group.a}A · {group.c}C
                        </span>
                      </div>
                      <div className="flex flex-col">
                        {group.items.map((sess, idx) => {
                          const matchingSlot =
                            !sess.endTime || !sess.room
                              ? (subject.schedule || []).find(
                                  (sl) =>
                                    sl.day === sess.day && sl.startTime === sess.timeSlot
                                )
                              : undefined;
                          const displayEndTime = sess.endTime || matchingSlot?.endTime;
                          const displayRoom = sess.room || matchingSlot?.room;
                          return (
                          <div
                            key={sess.id}
                            className="flex flex-wrap items-center justify-between gap-2.5 py-2.5 text-[12.5px]"
                            style={{
                              borderTop: idx === 0 ? 'none' : '1px dashed var(--border-soft)',
                            }}
                          >
                            <div className="min-w-[140px] flex-1">
                              <div className="flex flex-wrap items-center gap-1.5 font-bold">
                                <span>
                                  {DAYS[sess.day]}, {formatShortDate(sess.date)}
                                </span>
                                <span className="font-medium break-words" style={{ color: 'var(--muted)' }}>
                                  ·{' '}
                                  {displayEndTime
                                    ? `${formatTime12h(sess.timeSlot)} – ${formatTime12h(displayEndTime)}`
                                    : formatTime12h(sess.timeSlot)}
                                  {displayRoom ? ` · ${displayRoom}` : ''}
                                </span>
                                {clashBySessionId.get(sess.id) && (
                                  <span
                                    className="sk-mini-tag sk-mini-A tabular"
                                    title={`Time conflict ${clashBySessionId.get(sess.id)}`}
                                    aria-label={`Clash ${clashBySessionId.get(sess.id)}`}
                                  >
                                    {clashBySessionId.get(sess.id)}
                                  </span>
                                )}
                                {sess.type === 'extra' && (
                                  <span
                                    className="rounded px-1.5 py-0.5 text-[9.5px] font-bold uppercase"
                                    style={{ background: 'var(--terra-bg)', color: 'var(--terra)' }}
                                  >
                                    Extra
                                  </span>
                                )}
                                {(hasBothComponents || sess.component === 'lab') && (
                                  <span
                                    className={`sk-sticker-hang ${
                                      sess.component === 'lab'
                                        ? 'sk-sticker-hang-lab'
                                        : 'sk-sticker-hang-class'
                                    }`}
                                    style={{ transform: 'none', boxShadow: 'none' }}
                                  >
                                    {sess.component === 'lab' ? 'Lab' : 'Class'}
                                  </span>
                                )}
                              </div>
                              {sess.note && (
                                <p className="mt-0.5 text-[11.5px]" style={{ color: 'var(--muted)' }}>
                                  {sess.note}
                                </p>
                              )}
                            </div>

                            <div className="flex shrink-0 flex-nowrap items-center gap-1">
                              {(['P', 'A', 'C'] as SessionStatus[]).map((st) => {
                                const hasStatus = sess.status === 'P' || sess.status === 'A' || sess.status === 'C';
                                const isActive = sess.status === st;
                                return (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={(e) => handleInlineStatus(e, sess, st)}
                                    className={`sk-btn h-7 w-7 shrink-0 text-[11px] transition-opacity ${
                                      st === 'P' ? 'sk-btn-p' : st === 'A' ? 'sk-btn-a' : 'sk-btn-c'
                                    } ${isActive ? 'sk-btn-active' : hasStatus ? 'opacity-40 hover:opacity-100' : ''}`}
                                    title={
                                      isActive
                                        ? 'Click again to reset to Pending'
                                        : st === 'P'
                                        ? 'Present'
                                        : st === 'A'
                                        ? 'Absent'
                                        : 'Cancelled'
                                    }
                                  >
                                    {st}
                                  </button>
                                );
                              })}
                              <button
                                type="button"
                                onClick={() => {
                                  if (sess.isVirtual) {
                                    setEditingSession(null);
                                    setEditingSlotDefaults({
                                      date: sess.date,
                                      timeSlot: sess.slotStartTime || sess.timeSlot,
                                      endTime: displayEndTime,
                                      room: displayRoom,
                                      component: sess.component || 'class',
                                    });
                                  } else {
                                    setEditingSlotDefaults(null);
                                    setEditingSession(sess);
                                  }
                                  setSessionDialogOpen(true);
                                }}
                                aria-label="Edit session"
                                className="sk-btn grid h-7 w-7 shrink-0 place-items-center"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (sess.type !== 'regular') {
                                    deleteSession(sess.id);
                                  } else {
                                    setDeleteTarget(sess);
                                  }
                                }}
                                aria-label={
                                  sess.type !== 'regular'
                                    ? 'Delete extra session'
                                    : 'Remove regular session'
                                }
                                className="sk-btn grid h-7 w-7 shrink-0 place-items-center"
                                style={{ color: 'var(--terra)' }}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  {(remainingSessions > 0 || visibleCount > HISTORY_PAGE_SIZE) && (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {remainingSessions > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setVisibleCount((prev) => prev + HISTORY_PAGE_SIZE)
                          }
                          className="sk-btn px-4 py-1.5 text-[12px]"
                          style={{ background: 'var(--surface-2)' }}
                        >
                          Show more ({remainingSessions} left)
                        </button>
                      )}
                      {visibleCount > HISTORY_PAGE_SIZE && (
                        <button
                          type="button"
                          onClick={() => setVisibleCount(HISTORY_PAGE_SIZE)}
                          className="sk-btn px-4 py-1.5 text-[12px]"
                          style={{ background: 'var(--surface)', color: 'var(--muted)' }}
                        >
                          Show less
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <SubjectDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        defaultTarget={defaultTarget}
        semesters={activeSemesters}
        defaultSemId={subject.semId || activeSemId}
        existingSubjects={subjects}
        sessions={sessions}
        onCreateSemester={createSemester}
        editing={subject}
        onSave={async (input, options) => {
          await updateSubject(subject.id, input, options);
        }}
      />

      <SessionDialog
        open={sessionDialogOpen}
        mode={editingSession || editingSlotDefaults ? 'edit' : 'add'}
        onOpenChange={(open) => {
          setSessionDialogOpen(open);
          if (!open) {
            setEditingSession(null);
            setEditingSlotDefaults(null);
          }
        }}
        subjects={subjects}
        sessions={sessions}
        defaultSubjectId={subject.id}
        defaultDate={editingSlotDefaults?.date}
        defaultTimeSlot={editingSlotDefaults?.timeSlot}
        defaultEndTime={editingSlotDefaults?.endTime}
        defaultRoom={editingSlotDefaults?.room}
        defaultType="regular"
        defaultComponent={
          editingSlotDefaults?.component || (activeComponentTab === 'lab' ? 'lab' : 'class')
        }
        defaultStatus="U"
        editing={editingSession}
        semester={activeSemester}
        onSave={async (input) => {
          if (input.sessionId) {
            await updateSession(input.sessionId, {
              date: input.date,
              timeSlot: input.timeSlot,
              endTime: input.endTime,
              room: input.room,
              type: input.type,
              component: input.component,
              status: input.status,
              notify: input.notify,
              note: input.note,
            });
          } else {
            const overrideId = editingSlotDefaults
              ? buildRegularSessionKey(
                  input.subjectId,
                  input.date,
                  input.originalTimeSlot || input.timeSlot
                )
              : undefined;
            await addExtraSession({
              id: overrideId,
              subjectId: input.subjectId,
              date: input.date,
              timeSlot: input.timeSlot,
              endTime: input.endTime,
              room: input.room,
              type: editingSlotDefaults ? 'regular' : input.type,
              component: input.component,
              status: input.status,
              notify: input.notify,
              note: input.note,
            });
          }
        }}
      />

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent centeredOnMobile className="sm:max-w-[380px]">
          <DialogHeader>
            <DialogTitle>Remove {subject.name}?</DialogTitle>
            <DialogDescription>
              {deleteTarget
                ? `Choose whether to skip this class on ${DAYS[deleteTarget.day]}, ${formatShortDate(deleteTarget.date)} only or remove it from your weekly timetable.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="mt-3 flex flex-col gap-2">
            <button
              type="button"
              onClick={async () => {
                if (!deleteTarget) return;
                const t = deleteTarget;
                setDeleteTarget(null);
                await skipRegularSessionOnDate({
                  subjectId: t.subjectId,
                  date: t.date,
                  timeSlot: t.slotStartTime || t.timeSlot,
                  component: t.component,
                  existingSessionId: t.isVirtual ? undefined : t.id,
                });
              }}
              className="sk-btn w-full py-2.5 text-[12.5px]"
              style={{ background: 'var(--honey-bg)', color: 'var(--honey-ink)' }}
            >
              Remove only for this date
            </button>
            {deleteTarget && (
              <button
                type="button"
                onClick={async () => {
                  const t = deleteTarget;
                  setDeleteTarget(null);
                  await removeSlotFromSubject(
                    t.subjectId,
                    t.day,
                    t.slotStartTime || t.timeSlot
                  );
                }}
                className="sk-btn w-full py-2.5 text-[12.5px] text-white"
                style={{ background: 'var(--terra)' }}
              >
                Remove from weekly timetable
              </button>
            )}
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="sk-btn w-full py-2 text-[12.5px]"
            >
              Cancel
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="sm:max-w-[380px]">
          <DialogHeader>
            <DialogTitle>Delete {subject.name}?</DialogTitle>
            <DialogDescription>
              This removes the subject and all of its logged sessions permanently.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteOpen(false)}
              className="sk-btn px-4 py-2 text-[12.5px]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="sk-btn px-4 py-2 text-[12.5px] text-white"
              style={{ background: 'var(--terra)' }}
            >
              {deleting ? 'Deleting…' : 'Delete Subject'}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
