import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check, Edit3, Plus, Trash2 } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import {
  CornerPlaneDoodle,
  InfoButton,
} from '../components/SketchbookPrimitives';
import { SubjectDialog } from '../components/SubjectDialog';
import { CalItemDialog } from '../components/CalItemDialog';
import { SemesterGateCard } from '../components/SemesterGateCard';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useSketchbookData } from '../contexts/SketchbookDataContext';
import {
  buildYearlyHeatmap,
  CalItem,
  computeSubjectStats,
  DashboardBreakdownRow,
  formatPct,
  formatTime12h,
  getSubjectComponents,
  groupSessionsByDate,
  HeatmapCell,
  HeatmapRangeMode,
  HeatmapState,
  isCalItemDoneOnDate,
  isCalItemSkippedOnDate,
  isDateOrDayHoliday,
  isSkippedRegularSession,
  isWithinSemester,
  isWithinSlotRange,
  matchSessionToSlot,
  partitionDashboardSubjectRows,
  SessionStatus,
  statusColor,
  statusTextColor,
  SubjectComponent,
  toIsoDate,
  toMonDayIndex,
} from '../lib/sketchbook';

const HEATMAP_STYLES: Record<HeatmapState, { bg: string; border: string; label: string; text: string }> = {
  holiday: { bg: 'var(--hm-holiday)', border: 'var(--hm-holiday-border)', label: 'Holiday', text: 'var(--holiday)' },
  complete: { bg: 'var(--hm-complete)', border: 'var(--border)', label: 'Done', text: 'var(--sage-d)' },
  partial: { bg: 'var(--hm-partial)', border: 'var(--border)', label: 'Partial', text: 'var(--honey-ink)' },
  missed: { bg: 'var(--hm-missed)', border: 'var(--border)', label: 'Pending', text: 'var(--terra)' },
  free: { bg: 'var(--hm-free)', border: 'var(--border-soft)', label: 'No classes', text: 'var(--muted)' },
  before: { bg: 'var(--hm-free)', border: 'var(--border-soft)', label: 'Inactive', text: 'var(--muted)' },
  outside: { bg: 'transparent', border: 'var(--border-soft)', label: 'Outside semester', text: 'var(--muted)' },
  future: { bg: 'transparent', border: 'var(--border-soft)', label: 'Upcoming', text: 'var(--muted)' },
};

const DAY_RAIL_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', ''];

export default function Dashboard() {
  const navigate = useNavigate();
  const { profile, defaultTarget, savePreferences } = useAuth();
  const { showToast } = useToast();
  const {
    activeSemesters,
    activeSemId,
    activeSemester,
    subjects,
    sessions,
    calItems,
    dataLoading,
    selectSemester,
    createSemester,
    addSubject,
    addCalItem,
    updateCalItem,
    deleteCalItem,
    skipCalItemDate,
    toggleCalItemDone,
  } = useSketchbookData();

  const [hoveredCell, setHoveredCell] = useState<{
    cell: HeatmapCell;
    left: number;
    top: number;
  } | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<CalItem | null>(null);
  const [setupTime, setSetupTime] = useState(profile.reminderTime || '20:00');
  const [savingSetup, setSavingSetup] = useState(false);
  const [heatmapRange, setHeatmapRange] = useState<HeatmapRangeMode>('current');
  const heatCardRef = useRef<HTMLElement | null>(null);
  const heatScrollRef = useRef<HTMLDivElement | null>(null);

  const [today, setToday] = useState(() => new Date());
  const todayIso = toIsoDate(today);
  const todayIdx = toMonDayIndex(today);
  const todayInSemester = isWithinSemester(todayIso, activeSemester);
  const isHolidayToday = useMemo(
    () => todayInSemester && isDateOrDayHoliday(calItems, todayIso, todayIdx),
    [todayInSemester, calItems, todayIso, todayIdx]
  );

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

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(hover: none), (pointer: coarse)');
    const sync = () => setIsTouchDevice(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    if (!isTouchDevice || !hoveredCell) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (heatCardRef.current && !heatCardRef.current.contains(e.target as Node)) {
        setHoveredCell(null);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isTouchDevice, hoveredCell]);

  const subjectStats = useMemo(
    () =>
      subjects.map((subj) => ({
        subject: subj,
        stats: computeSubjectStats(subj, sessions, todayIso, activeSemester),
      })),
    [subjects, sessions, todayIso, activeSemester]
  );

  const todaysClasses = useMemo(() => {
    if (!todayInSemester) return [];
    const rows: {
      key: string;
      subjectId: string;
      name: string;
      code?: string;
      timeSlot: string;
      room?: string;
      status: SessionStatus;
      currentPct: number;
      hasData: boolean;
      target: number;
      ifGoPct: number;
      ifSkipPct: number;
      isExtra: boolean;
      isRegular: boolean;
      component: SubjectComponent;
    }[] = [];

    const daySessions = groupSessionsByDate(sessions).get(todayIso) ?? [];
    const matchedIds = new Set<string>();
    if (!isHolidayToday) {
      for (const { subject, stats } of subjectStats) {
        const defaultComp: SubjectComponent = getSubjectComponents(subject, sessions)[0] || 'class';
        const slots = (subject.schedule || []).filter((sl) => sl.day === todayIdx);
        for (let slIdx = 0; slIdx < slots.length; slIdx++) {
          const sl = slots[slIdx];
          if (!isWithinSlotRange(todayIso, sl, activeSemester, subject)) continue;
          const sess = matchSessionToSlot(subject.id, todayIso, sl, daySessions, matchedIds);
          if (sess && isSkippedRegularSession(sess)) continue;
          const key = sess ? sess.id : `${subject.id}_${todayIso}_${sl.startTime}_${slIdx}`;
          const status: SessionStatus = sess ? sess.status : 'U';
          const comp: SubjectComponent =
            sess?.component || (sl.type === 'lab' || sl.type === 'class' ? sl.type : defaultComp);
          const ifGoPct = ((stats.attended + 1) / (stats.total + 1)) * 100;
          const ifSkipPct = (stats.attended / (stats.total + 1)) * 100;
          rows.push({
            key,
            subjectId: subject.id,
            name: subject.name,
            code: subject.code,
            timeSlot: sess?.timeSlot || sl.startTime,
            room: sess?.room !== undefined ? sess.room : sl.room,
            status,
            currentPct: stats.percentage,
            hasData: stats.hasData,
            target: stats.target,
            ifGoPct,
            ifSkipPct,
            isExtra: false,
            isRegular: true,
            component: comp,
          });
        }
      }
    }

    const unmatchedToday = daySessions.filter(
      (s) =>
        !matchedIds.has(s.id) &&
        !isSkippedRegularSession(s) &&
        (!isHolidayToday || s.status !== 'U' || s.type === 'extra')
    );
    for (const ex of unmatchedToday) {
      const match = subjectStats.find((x) => x.subject.id === ex.subjectId);
      if (!match) continue;
      const { subject, stats } = match;
      rows.push({
        key: ex.id,
        subjectId: subject.id,
        name: subject.name,
        code: subject.code,
        timeSlot: ex.timeSlot,
        room: ex.room,
        status: ex.status,
        currentPct: stats.percentage,
        hasData: stats.hasData,
        target: stats.target,
        ifGoPct: ((stats.attended + 1) / (stats.total + 1)) * 100,
        ifSkipPct: (stats.attended / (stats.total + 1)) * 100,
        isExtra: ex.type === 'extra',
        isRegular: false,
        component: ex.component === 'lab' ? 'lab' : 'class',
      });
    }

    return rows.sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));
  }, [todayInSemester, isHolidayToday, activeSemester, subjectStats, sessions, todayIdx, todayIso]);

  const { todaysRows: todaysSubjects, otherRows: otherSubjects } = useMemo(
    () =>
      partitionDashboardSubjectRows(
        subjects,
        sessions,
        todaysClasses,
        todayIso,
        activeSemester
      ),
    [subjects, sessions, todaysClasses, todayIso, activeSemester]
  );

  const insights = useMemo(() => {
    const classesMarked = todaysClasses.filter((r) => r.status !== 'U').length;

    // Strictly match buildHeatmapCellForDate: only kind === 'task' counts toward Overview & Heatmap totals
    const todayTasks = calItems
      .filter(
        (item) =>
          item.kind === 'task' &&
          !isCalItemSkippedOnDate(item, todayIso) &&
          ((!item.isTemplate && item.date === todayIso) ||
            (Boolean(item.isTemplate) && item.day === todayIdx))
      )
      .sort((a, b) => (a.timeSlot || '').localeCompare(b.timeSlot || ''));
    const tasksTotal = todayTasks.length;
    const tasksDone = todayTasks.filter((t) => isCalItemDoneOnDate(t, todayIso)).length;

    const totalExpected = todaysClasses.length + tasksTotal;
    const totalDone = classesMarked + tasksDone;
    const todayPct = totalExpected > 0 ? (totalDone / totalExpected) * 100 : 100;

    return {
      isHolidayToday,
      classesMarked,
      todayTasks,
      tasksTotal,
      tasksDone,
      totalExpected,
      totalDone,
      todayPct,
    };
  }, [isHolidayToday, calItems, todaysClasses, todayIso, todayIdx]);

  const heatmap = useMemo(
    () =>
      buildYearlyHeatmap(
        subjects,
        sessions,
        calItems,
        activeSemester?.createdAt,
        heatmapRange,
        activeSemester
      ),
    [subjects, sessions, calItems, activeSemester, heatmapRange]
  );

  // Scroll smoothly to current month on the right on mobile
  useEffect(() => {
    const sc = heatScrollRef.current;
    if (sc && heatmapRange === 'current') sc.scrollLeft = sc.scrollWidth;
    setHoveredCell(null);
  }, [heatmapRange, activeSemId]);

  const showCellTooltip = (el: HTMLElement, cell: HeatmapCell) => {
    const card = heatCardRef.current;
    if (!card) return;
    const cardRect = card.getBoundingClientRect();
    const cellRect = el.getBoundingClientRect();
    const rawCenter = cellRect.left - cardRect.left + cellRect.width / 2;
    const halfWidth = 104;
    const clampedLeft = Math.max(halfWidth + 8, Math.min(cardRect.width - halfWidth - 8, rawCenter));
    const topRel = cellRect.top - cardRect.top;
    setHoveredCell({
      cell,
      left: clampedLeft,
      top: topRel - 8,
    });
  };

  const hasSemester = activeSemesters.length > 0;
  const hasSubject = subjects.length > 0;
  const reminderSetupDone = Boolean(profile.reminderSetupDone);
  const showSetupSteps = !hasSemester || !hasSubject || !reminderSetupDone;

  const todayDisplay = today.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const handleEnableReminder = async () => {
    setSavingSetup(true);
    try {
      let granted = false;
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
        try {
          const perm = await Notification.requestPermission();
          granted = perm === 'granted';
        } catch {
          granted = false;
        }
      }
      await savePreferences({
        dailyReminder: true,
        reminderTime: setupTime || '20:00',
        reminderSetupDone: true,
      });
      showToast({
        message: granted
          ? `Reminder set · ${formatTime12h(setupTime || '20:00')}`
          : `Alert set · ${formatTime12h(setupTime || '20:00')}`,
      });
    } finally {
      setSavingSetup(false);
    }
  };

  const handleSkipReminder = async () => {
    setSavingSetup(true);
    try {
      await savePreferences({
        dailyReminder: false,
        reminderSetupDone: true,
      });
    } finally {
      setSavingSetup(false);
    }
  };

  const overviewOutsideOnly = !todayInSemester && insights.tasksTotal === 0;
  const overviewPct = overviewOutsideOnly ? 0 : insights.todayPct;

  const todayRingColor = overviewOutsideOnly
    ? 'var(--border-soft)'
    : insights.isHolidayToday && insights.totalExpected === 0
    ? 'var(--holiday)'
    : insights.totalExpected === 0 || insights.totalDone >= insights.totalExpected
    ? 'var(--sage)'
    : insights.totalDone > 0
    ? 'var(--honey)'
    : 'var(--terra)';

  const renderSubjectRow = (
    item: DashboardBreakdownRow,
    isTodayBox: boolean,
    idx: number
  ) => {
    const { key, subject, stats, component, badge } = item;
    const isBelow = stats.hasData && stats.percentage < stats.target;
    const chipLabel = !stats.hasData
      ? 'No logs'
      : isBelow
      ? !Number.isFinite(stats.needMoreCount)
        ? 'Unreachable'
        : `Need ${stats.needMoreCount}`
      : `+${stats.canSkipCount} skip`;

    return (
      <button
        key={key}
        type="button"
        onClick={() =>
          navigate(`/subject/${subject.id}`, {
            state: {
              from: 'dashboard',
              returnTo: '/',
              returnLabel: 'Back to Dashboard',
              initialTab: component,
            },
          })
        }
        className="flex cursor-pointer flex-col gap-2 py-2.5 text-left transition-opacity hover:opacity-80 sm:grid sm:grid-cols-[minmax(112px,1.35fr)_1fr_50px_68px] sm:items-center sm:gap-2.5"
        style={{ borderTop: idx === 0 ? 'none' : '1px dashed var(--border-soft)' }}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {isTodayBox && (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{
                background: isBelow ? 'var(--terra)' : 'var(--sage)',
                border: '1px solid var(--border)',
              }}
              aria-hidden="true"
            />
          )}
          <span className="serif min-w-0 flex-1 text-[15px] font-bold leading-snug break-words">
            {subject.name}
          </span>
          {badge && (
            <span
              className="shrink-0 rounded px-1 py-0.5 text-[8.5px] font-extrabold uppercase leading-none"
              style={{
                background: badge === 'LAB' ? 'var(--honey-bg)' : 'var(--sage-bg)',
                color: badge === 'LAB' ? 'var(--honey-ink)' : 'var(--sage-d)',
                border: `1px solid ${badge === 'LAB' ? 'var(--honey)' : 'var(--sage-d)'}`,
              }}
            >
              {badge}
            </span>
          )}
        </div>

        <div className="flex min-w-0 items-center gap-2 sm:contents">
          <div
            className="relative h-[11px] min-w-0 flex-1 rounded-full sm:flex-none"
            style={{
              background: 'var(--track)',
              border: '1.2px solid var(--border)',
            }}
          >
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${stats.hasData ? Math.min(100, stats.percentage) : 0}%`,
                background: statusColor(stats.percentage, stats.target),
              }}
            />
            <div
              className="absolute -bottom-[3px] -top-[3px] w-[2px] rounded-full"
              style={{
                left: `${Math.min(100, Math.max(0, stats.target))}%`,
                background: 'var(--ink)',
              }}
            />
          </div>

          <b
            className="serif tabular shrink-0 text-right text-[14.5px]"
            style={{
              color: stats.hasData ? statusTextColor(stats.percentage, stats.target) : 'var(--muted)',
            }}
          >
            {stats.hasData ? `${formatPct(stats.percentage)}%` : '—'}
          </b>

          <span
            className="tabular shrink-0 rounded-[6px] px-2 py-0.5 text-center text-[11.5px] font-bold"
            style={{
              background: !stats.hasData
                ? 'var(--surface-2)'
                : isBelow
                ? 'var(--terra-bg)'
                : stats.canSkipCount === 0
                ? 'var(--honey-bg)'
                : 'var(--sage-bg)',
              color: !stats.hasData
                ? 'var(--muted)'
                : isBelow
                ? 'var(--terra)'
                : stats.canSkipCount === 0
                ? 'var(--honey-ink)'
                : 'var(--sage-d)',
              border: '1.2px solid var(--border)',
            }}
          >
            {chipLabel}
          </span>
        </div>
      </button>
    );
  };

  return (
    <AppShell isDashboard subtitle={todayDisplay}>

      {/* Compact 3-Step Indicator */}
      {!dataLoading && showSetupSteps && (
        <div
          className="mb-3 flex flex-wrap items-center gap-2 rounded-[12px] px-3.5 py-2 text-[12px] font-bold"
          style={{
            background: 'var(--surface)',
            border: '1.8px solid var(--border)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          {[
            { label: '1. Semester', done: hasSemester },
            { label: '2. Subject', done: hasSubject },
            { label: '3. Reminders', done: reminderSetupDone },
          ].map((step, i) => (
            <React.Fragment key={step.label}>
              <span
                className="inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1"
                style={{
                  background: step.done ? 'var(--sage-bg)' : 'var(--surface-2)',
                  color: step.done ? 'var(--sage-d)' : 'var(--muted)',
                  border: step.done ? '1.5px solid var(--sage-d)' : '1.5px solid var(--border-soft)',
                }}
              >
                {step.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                {step.label}
              </span>
              {i < 2 && <span style={{ color: 'var(--muted)' }}>→</span>}
            </React.Fragment>
          ))}
        </div>
      )}

      {dataLoading ? (
        <div className="sk-card py-16 text-center">
          <div
            className="mx-auto h-9 w-9 animate-spin rounded-full border-[3px]"
            style={{ borderColor: 'var(--border-soft)', borderTopColor: 'var(--sage-d)' }}
          />
        </div>
      ) : !hasSemester ? (
        <SemesterGateCard onCreateSemester={createSemester} />
      ) : !hasSubject ? (
        <div className="sk-card relative mx-auto mt-2 max-w-[480px] py-12 text-center">
          <CornerPlaneDoodle />
          <h2 className="serif text-[24px]">Add your first subject</h2>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="sk-btn sk-btn-sage mt-5 inline-flex items-center gap-2 px-6 py-3 text-[14.5px]"
          >
            <Plus className="h-4 w-4" />
            Add Subject
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {/* Step 3: Optional Reminder Setup */}
          {!reminderSetupDone && (
            <section
              className="sk-card flex flex-wrap items-center justify-between gap-2.5 py-2.5"
              style={{
                background: 'var(--honey-bg)',
                border: '1.8px solid var(--border)',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4" style={{ color: 'var(--honey-ink)' }} />
                <span className="serif text-[15.5px] font-bold" style={{ color: 'var(--ink)' }}>
                  Daily reminder
                </span>
                <InfoButton
                  title="Reminders"
                  text="Optional notification at your set time. Quiet on empty holidays; still alerts if anything is scheduled."
                  align="left"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="time"
                  value={setupTime}
                  onChange={(e) => setSetupTime(e.target.value)}
                  className="sk-input px-2.5 py-1 text-[12.5px] font-bold"
                />
                <button
                  type="button"
                  disabled={savingSetup}
                  onClick={handleEnableReminder}
                  className="sk-btn sk-btn-sage px-3.5 py-1.5 text-[12px]"
                >
                  Enable
                </button>
                <button
                  type="button"
                  disabled={savingSetup}
                  onClick={handleSkipReminder}
                  className="sk-btn px-3 py-1.5 text-[12px]"
                  style={{ background: 'var(--surface)', color: 'var(--muted)' }}
                >
                  Skip
                </button>
              </div>
            </section>
          )}

          {/* Row 1: Overview (Ring + ONLY 2 Tabs: Marked & Tasks) + Today's Tasks */}
          <div className="grid grid-cols-1 gap-2.5 md:gap-3 lg:grid-cols-[0.95fr_1.05fr]">
            <section className="sk-card relative flex flex-col p-3 md:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <h2 className="serif text-[17px] font-bold md:text-[19px]">Overview</h2>
                  <InfoButton
                    title="Overview"
                    text="Today's completion ring combining scheduled classes and tasks, matching the Activity heatmap."
                    align="left"
                  />
                </div>
                {!todayInSemester && (
                  <span
                    className="rounded-md px-2 py-0.5 text-[10px] font-bold"
                    style={{
                      background: 'var(--surface-2)',
                      color: 'var(--honey-ink)',
                      border: '1px dashed var(--border-soft)',
                    }}
                  >
                    Outside semester range
                  </span>
                )}
              </div>

              {/* Horizontal circular gauge + stacked MARKED / UNMARKED bars across all screen sizes */}
              <div className="mt-2.5 flex flex-1 items-center gap-3.5 sm:gap-5 md:pt-1">
                <div className="relative grid h-20 w-20 shrink-0 place-items-center sm:h-24 sm:w-24 md:h-[112px] md:w-[112px]">
                  <svg className="h-full w-full" viewBox="0 0 116 116" aria-hidden="true">
                    <circle
                      cx={58}
                      cy={58}
                      r={48}
                      fill="var(--surface-2)"
                      stroke="var(--track)"
                      strokeWidth={12}
                    />
                    <circle
                      cx={58}
                      cy={58}
                      r={48}
                      fill="none"
                      stroke={todayRingColor}
                      strokeWidth={12}
                      strokeLinecap="round"
                      strokeDasharray={(2 * Math.PI * 48).toFixed(1)}
                      strokeDashoffset={(
                        2 * Math.PI * 48 * (1 - Math.min(100, overviewPct) / 100)
                      ).toFixed(1)}
                      transform="rotate(-90 58 58)"
                      style={{ transition: 'stroke-dashoffset 0.4s ease, stroke 0.25s ease' }}
                    />
                    <circle
                      cx={58}
                      cy={58}
                      r={54}
                      fill="none"
                      stroke="var(--border)"
                      strokeWidth={1.3}
                      strokeDasharray="3 3"
                      opacity={0.38}
                    />
                  </svg>
                  <div className="absolute text-center">
                    <b className="serif tabular block text-[17px] font-bold leading-none sm:text-[20px] md:text-[24px]">
                      {overviewOutsideOnly
                        ? '—'
                        : insights.isHolidayToday && insights.totalExpected === 0
                        ? 'Hol'
                        : insights.totalExpected === 0
                        ? 'Free'
                        : `${insights.totalDone}/${insights.totalExpected}`}
                    </b>
                    <span className="mt-0.5 block text-[10px] font-bold sm:text-[11px]" style={{ color: 'var(--muted)' }}>
                      {overviewOutsideOnly
                        ? 'outside'
                        : insights.totalExpected === 0
                        ? 'today'
                        : 'done'}
                    </span>
                  </div>
                </div>

                {/* Two stacked tinted horizontal bars: MARKED & UNMARKED */}
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('/subjects')}
                    className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left transition-transform hover:-translate-y-0.5 active:translate-y-[1px] sm:px-3.5 sm:py-2.5"
                    style={{
                      background: 'var(--sage-bg)',
                      border: '1.5px solid var(--border)',
                      boxShadow: 'var(--shadow-sm)',
                    }}
                  >
                    <span className="text-[11px] font-extrabold uppercase tracking-wide sm:text-[12px]" style={{ color: 'var(--sage-d)' }}>
                      Marked
                    </span>
                    <b className="serif tabular text-[16px] font-bold leading-none sm:text-[19px]" style={{ color: 'var(--sage-d)' }}>
                      {overviewOutsideOnly
                        ? '—'
                        : `${insights.totalDone}/${insights.totalExpected}`}
                    </b>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('/calendar')}
                    className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left transition-transform hover:-translate-y-0.5 active:translate-y-[1px] sm:px-3.5 sm:py-2.5"
                    style={{
                      background: 'var(--honey-bg)',
                      border: '1.5px solid var(--border)',
                      boxShadow: 'var(--shadow-sm)',
                    }}
                  >
                    <span className="text-[11px] font-extrabold uppercase tracking-wide sm:text-[12px]" style={{ color: 'var(--honey-ink)' }}>
                      Unmarked
                    </span>
                    <b className="serif tabular text-[16px] font-bold leading-none sm:text-[19px]" style={{ color: 'var(--honey-ink)' }}>
                      {overviewOutsideOnly
                        ? '—'
                        : `${Math.max(0, insights.totalExpected - insights.totalDone)}/${insights.totalExpected}`}
                    </b>
                  </button>
                </div>
              </div>
            </section>

            {/* Today's Tasks ONLY */}
            <section id="todays-tasks" className="sk-card relative flex flex-col p-3 md:p-4">
              <div className="mb-2.5 flex items-center justify-between gap-2 whitespace-nowrap">
                <div className="flex min-w-0 items-center gap-1.5">
                  <h2 className="serif truncate text-[17px] font-bold md:text-[19px]">Today&apos;s Tasks</h2>
                  {insights.tasksTotal > 0 && (
                    <span
                      className="tabular shrink-0 text-[12px] font-bold"
                      style={{ color: 'var(--muted)' }}
                    >
                      {insights.tasksDone}/{insights.tasksTotal}
                    </span>
                  )}
                  <InfoButton
                    title="Today's Tasks"
                    text="Check off today's tasks or add one here."
                    align="left"
                  />
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  {insights.todayTasks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTaskOpen(true)}
                      className="cursor-pointer border-0 bg-transparent text-[12px] font-bold"
                      style={{ color: 'var(--honey-ink)' }}
                    >
                      + Add
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate(`/calendar?date=${todayIso}`)}
                    className="cursor-pointer border-0 bg-transparent text-[12.5px] font-bold"
                    style={{ color: 'var(--sage-d)' }}
                  >
                    Calendar →
                  </button>
                </div>
              </div>

              {insights.todayTasks.length === 0 ? (
                <div className="flex flex-1 flex-wrap items-center justify-between gap-2 py-4">
                  <p className="text-[14px] font-semibold" style={{ color: 'var(--muted)' }}>
                    No tasks scheduled today
                  </p>
                  <button
                    type="button"
                    onClick={() => setTaskOpen(true)}
                    className="sk-btn px-3.5 py-1.5 text-[12.5px]"
                    style={{ background: 'var(--surface-2)' }}
                  >
                    + Add task
                  </button>
                </div>
              ) : (
                <div className="flex flex-1 flex-col justify-center gap-2">
                  {insights.todayTasks.map((task) => {
                    const isTaskDone = isCalItemDoneOnDate(task, todayIso);
                    return (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-2 rounded-[11px] px-3 py-2.5"
                      style={{
                        background: 'var(--surface-2)',
                        border: '1.6px solid var(--border)',
                        boxShadow: 'var(--shadow-sm)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => toggleCalItemDone(task.id, todayIso)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                      >
                        <span
                          className="grid h-[21px] w-[21px] shrink-0 place-items-center rounded-[6px] text-[12px] font-bold text-white"
                          style={{
                            background: isTaskDone ? 'var(--sage-d)' : 'var(--surface)',
                            border: isTaskDone
                              ? '1.8px solid var(--sage-d)'
                              : '1.8px solid var(--border)',
                          }}
                        >
                          {isTaskDone ? '✓' : ''}
                        </span>
                        <span className="flex min-w-0 flex-1 items-center gap-1.5">
                          <span
                            className={`serif truncate text-[15px] font-bold ${
                              isTaskDone ? 'line-through opacity-55' : ''
                            }`}
                          >
                            {task.title}
                          </span>
                          {task.kind === 'lab' && (
                            <span
                              className="shrink-0 rounded-[5px] px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase leading-none"
                              style={{
                                background: 'var(--honey-bg)',
                                color: 'var(--honey-ink)',
                                border: '1px solid var(--border-soft)',
                              }}
                            >
                              Lab
                            </span>
                          )}
                        </span>
                      </button>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span
                          className="tabular text-[11.5px] font-bold"
                          style={{ color: 'var(--muted)' }}
                        >
                          {formatTime12h(task.timeSlot)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTask(task);
                            setTaskOpen(true);
                          }}
                          aria-label={`Edit ${task.title}`}
                          className="cursor-pointer rounded-md border-0 bg-transparent p-1 transition-opacity hover:opacity-75"
                          style={{ color: 'var(--muted)' }}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (task.isTemplate) {
                              skipCalItemDate(task.id, todayIso);
                            } else {
                              deleteCalItem(task.id);
                            }
                          }}
                          aria-label={`Delete ${task.title}`}
                          className="cursor-pointer rounded-md border-0 bg-transparent p-1 transition-opacity hover:opacity-75"
                          style={{ color: 'var(--terra)' }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Row 2: SUBJECTS BREAKDOWN (Above Activity) */}
          <section className="sk-card p-3 md:p-4">
            <div className="mb-2 flex items-center justify-between gap-2 md:mb-2.5">
              <div className="flex items-center gap-1.5">
                <h2 className="serif text-[17px] font-bold md:text-[19px]">Subjects</h2>
                <InfoButton
                  title="Subjects Breakdown"
                  text="All subjects in this semester, prioritized with today's subjects first. Black tick marks your target %."
                  align="left"
                />
              </div>
              <span className="tabular text-[13px] font-bold" style={{ color: 'var(--muted)' }}>
                {subjects.length} total
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 md:gap-3">
              <div
                className="rounded-[12px] p-3.5"
                style={{
                  background: 'var(--surface-2)',
                  border: '1.8px solid var(--border)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                <div className="mb-1.5 flex items-center justify-between">
                  <span
                    className="text-[12px] font-extrabold uppercase tracking-wider"
                    style={{ color: todayInSemester ? 'var(--sage-d)' : 'var(--muted)' }}
                  >
                    {todayInSemester ? `Today (${todaysSubjects.length})` : 'Today (—)'}
                  </span>
                </div>
                {!todayInSemester ? (
                  <div className="py-3 text-center">
                    <b className="serif block text-[18px]" style={{ color: 'var(--muted)' }}>
                      —
                    </b>
                    <span className="text-[12px] font-semibold" style={{ color: 'var(--honey-ink)' }}>
                      Outside semester range
                    </span>
                  </div>
                ) : todaysSubjects.length === 0 ? (
                  <p className="py-3 text-center text-[13.5px]" style={{ color: 'var(--muted)' }}>
                    None today
                  </p>
                ) : (
                  <div className="flex flex-col">
                    {todaysSubjects.map((item, idx) => renderSubjectRow(item, true, idx))}
                  </div>
                )}
              </div>

              <div
                className="rounded-[12px] p-3.5"
                style={{
                  background: 'var(--surface)',
                  border: '1.8px solid var(--border-soft)',
                }}
              >
                <div className="mb-1.5 flex items-center justify-between">
                  <span
                    className="text-[12px] font-extrabold uppercase tracking-wider"
                    style={{ color: 'var(--muted)' }}
                  >
                    Other ({otherSubjects.length})
                  </span>
                </div>
                {otherSubjects.length === 0 ? (
                  <p className="py-3 text-center text-[13.5px]" style={{ color: 'var(--muted)' }}>
                    All scheduled today
                  </p>
                ) : (
                  <div className="flex flex-col">
                    {otherSubjects.map((item, idx) => renderSubjectRow(item, false, idx))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Row 3: Consistent Full-Year LeetCode Activity Heatmap */}
          <section
            ref={heatCardRef}
            className="sk-card relative p-4"
            onMouseLeave={() => setHoveredCell(null)}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="serif text-[18px] font-bold">Activity</h2>
                <InfoButton
                  title="Activity Map"
                  text="LeetCode-style monthly Mon–Sun clusters for the full year (future dates omitted). Green = Done, Yellow = Partial, Red = Pending, Blue = Holiday, Neutral = No classes. Hover for quick stats; click any square to open that exact date in Calendar."
                  align="left"
                />
                {heatmap.streak > 0 && (
                  <span
                    className="inline-flex items-center rounded-[7px] px-2 py-0.5 text-[11px] font-bold"
                    style={{
                      background: 'var(--sage-bg)',
                      color: 'var(--sage-d)',
                      border: '1.2px solid var(--border)',
                    }}
                  >
                    {heatmapRange === 'current'
                      ? `${heatmap.streak}d streak`
                      : `${heatmapRange} Streak: ${heatmap.streak}d`}
                  </span>
                )}
                {activeSemester && (
                  <span
                    className="rounded-[7px] px-2 py-0.5 text-[10.5px] font-bold"
                    style={{
                      background: 'var(--surface-2)',
                      color: 'var(--muted)',
                      border: '1px solid var(--border-soft)',
                    }}
                    title="Activity reflects the currently active semester"
                  >
                    Active sem: {activeSemester.name}
                  </span>
                )}
                <span className="tabular text-[11.5px] font-semibold" style={{ color: 'var(--muted)' }}>
                  {heatmap.completeDays} done
                  {heatmap.holidayDays > 0 ? ` · ${heatmap.holidayDays} hol` : ''}
                </span>
              </div>

              <select
                value={heatmapRange === 'current' ? 'current' : String(heatmapRange)}
                onChange={(e) => {
                  const val = e.target.value;
                  setHeatmapRange(val === 'current' ? 'current' : Number(val));
                }}
                aria-label="Activity year range"
                className="sk-input cursor-pointer px-2.5 py-1 text-[12px] font-bold"
                style={{
                  background: 'var(--surface-2)',
                  border: '1.5px solid var(--border)',
                }}
              >
                <option value="current">Last 1 Year</option>
                {heatmap.availableYears.map((yr) => (
                  <option key={yr} value={String(yr)}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>

            {/* LeetCode-style Separated Month Clusters (zero boxes for future dates; pixel-identical squares on desktop, smooth scroll on mobile) */}
            <div
              ref={heatScrollRef}
              onScroll={() => setHoveredCell(null)}
              onMouseLeave={() => setHoveredCell(null)}
              className="w-full overflow-x-auto pb-1 pt-1 lg:overflow-x-visible"
            >
              <div className="flex min-w-max items-stretch lg:w-full lg:min-w-0">
                {/* Day Labels Rail (Mon / Wed / Fri) aligned strictly with the 7-row squares */}
                <div
                  className="sticky left-0 z-10 flex w-[30px] shrink-0 flex-col gap-[5px] pr-1.5"
                  style={{ background: 'var(--surface)' }}
                  aria-hidden="true"
                >
                  <div className="grid flex-1 grid-rows-7 gap-[3px]">
                    {DAY_RAIL_LABELS.map((lbl, i) => (
                      <span
                        key={i}
                        className="flex items-center justify-end text-[9.5px] font-bold leading-none"
                        style={{
                          color: i === todayIdx && lbl ? 'var(--ink)' : 'var(--muted)',
                        }}
                      >
                        {lbl}
                      </span>
                    ))}
                  </div>
                  {/* Spacer matching month label row height so Mon/Wed/Fri align perfectly */}
                  <span className="h-[14px]" aria-hidden="true" />
                </div>

                {/* Separated Month Clusters */}
                <div className="hm-month-row flex-1">
                  {heatmap.months.map((month, mIdx) => {
                    const spansMultipleYears =
                      heatmap.months.length > 1 &&
                      heatmap.months[0].year !== heatmap.months[heatmap.months.length - 1].year;
                    const showYearSuffix =
                      spansMultipleYears &&
                      (mIdx === 0 || month.year !== heatmap.months[mIdx - 1].year);
                    return (
                      <div
                        key={month.key}
                        className="hm-month-cluster"
                        style={{ '--m-cols': month.weeks.length } as React.CSSProperties}
                      >
                        <div className="hm-month-grid">
                          {month.weeks.map((week, wIdx) => (
                            <div key={wIdx} className="flex flex-col gap-[3px]">
                              {week.map((cell, dIdx) => {
                                if (!cell) {
                                  return (
                                    <span
                                      key={`pad_${month.key}_${wIdx}_${dIdx}`}
                                      className="aspect-square w-full"
                                      aria-hidden="true"
                                    />
                                  );
                                }
                                const st = HEATMAP_STYLES[cell.state];
                                const isHovered = hoveredCell?.cell.date === cell.date;
                                return (
                                  <button
                                    key={cell.date}
                                    type="button"
                                    onClick={(e) => {
                                      if (isTouchDevice && hoveredCell?.cell.date !== cell.date) {
                                        showCellTooltip(e.currentTarget, cell);
                                        return;
                                      }
                                      navigate(`/calendar?date=${cell.date}`);
                                    }}
                                    onMouseEnter={(e) => {
                                      if (!isTouchDevice) showCellTooltip(e.currentTarget, cell);
                                    }}
                                    onFocus={(e) => showCellTooltip(e.currentTarget, cell)}
                                    aria-label={`${cell.label}: ${st.label}${cell.isToday ? ' (Today)' : ''}. Open in Calendar`}
                                    className="relative aspect-square w-full cursor-pointer rounded-[2.5px] border-0 p-0"
                                    style={{
                                      background: st.bg,
                                      border: cell.isToday
                                        ? '1.5px solid var(--ink)'
                                        : isHovered
                                        ? '1.5px solid var(--ink)'
                                        : `1px solid ${st.border}`,
                                      boxShadow: cell.isToday
                                        ? '0 0 0 1.5px var(--surface), 0 0 0 2.8px var(--honey)'
                                        : 'none',
                                      zIndex: isHovered ? 5 : cell.isToday ? 2 : 1,
                                    }}
                                  />
                                );
                              })}
                            </div>
                          ))}
                        </div>
                        <span
                          className="h-[14px] whitespace-nowrap text-center text-[10.5px] font-bold leading-[14px]"
                          style={{ color: 'var(--muted)' }}
                        >
                          {showYearSuffix ? `${month.label} '${String(month.year).slice(-2)}` : month.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Compact Legend Row */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div
                className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold"
                style={{ color: 'var(--muted)' }}
              >
                <span className="inline-flex items-center gap-1">
                  <span className="h-[10px] w-[10px] rounded-[2.5px]" style={{ background: 'var(--hm-complete)', border: '1.2px solid var(--border)' }} />
                  Done
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-[10px] w-[10px] rounded-[2.5px]" style={{ background: 'var(--hm-partial)', border: '1.2px solid var(--border)' }} />
                  Partial
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-[10px] w-[10px] rounded-[2.5px]" style={{ background: 'var(--hm-missed)', border: '1.2px solid var(--border)' }} />
                  Pending
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-[10px] w-[10px] rounded-[2.5px]" style={{ background: 'var(--hm-holiday)', border: '1.2px solid var(--hm-holiday-border)' }} />
                  Holiday
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-[10px] w-[10px] rounded-[2.5px]" style={{ background: 'var(--hm-free)', border: '1.2px solid var(--border-soft)' }} />
                  No classes
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="h-[10px] w-[10px] rounded-[2.5px]"
                    style={{
                      background: 'transparent',
                      border: '1.5px solid var(--ink)',
                      boxShadow: '0 0 0 1.4px var(--surface), 0 0 0 2.6px var(--honey)',
                    }}
                  />
                  Today
                </span>
              </div>
              <span className="text-[10.5px] font-semibold" style={{ color: 'var(--muted)' }}>
                {isTouchDevice
                  ? 'Tap for summary · Tap again to open'
                  : 'Hover for summary · Click to open date'}
              </span>
            </div>

            {/* Dynamic Floating Hover Tooltip (strictly above cell, zero pointer collision on desktop) */}
            {hoveredCell && (() => {
              const c = hoveredCell.cell;
              const st = HEATMAP_STYLES[c.state];
              return (
                <div
                  role="tooltip"
                  className={`${
                    isTouchDevice ? 'pointer-events-auto' : 'pointer-events-none'
                  } select-none absolute z-30 w-[208px] rounded-[11px] px-3 py-2 text-[11.5px]`}
                  style={{
                    left: hoveredCell.left,
                    top: hoveredCell.top,
                    transform: 'translate(-50%, -100%)',
                    background: 'var(--surface)',
                    border: '1.8px solid var(--border)',
                    boxShadow: 'var(--shadow)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold leading-tight">
                      {c.label}
                      {c.isToday ? ' · Today' : ''}
                    </span>
                    <span
                      className="shrink-0 rounded-[5px] px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase leading-none"
                      style={{
                        background: c.state === 'future' || c.state === 'before' || c.state === 'free'
                          ? 'var(--surface-2)'
                          : c.state === 'holiday'
                          ? 'var(--holiday-bg)'
                          : c.state === 'complete'
                          ? 'var(--sage-bg)'
                          : c.state === 'partial'
                          ? 'var(--honey-bg)'
                          : 'var(--terra-bg)',
                        color: st.text,
                      }}
                    >
                      {c.isHoliday && c.state !== 'holiday' ? `Holiday · ${st.label}` : st.label}
                    </span>
                  </div>

                  {c.isFuture ? (
                    <p className="mt-1 text-[10.5px]" style={{ color: 'var(--muted)' }}>
                      {c.isHoliday ? 'Scheduled holiday' : 'Upcoming date'}
                    </p>
                  ) : c.state === 'before' ? (
                    <p className="mt-1 text-[10.5px]" style={{ color: 'var(--muted)' }}>
                      Before semester started
                    </p>
                  ) : c.totalExpected === 0 && c.labsCount === 0 ? (
                    <p className="mt-1 text-[10.5px]" style={{ color: 'var(--muted)' }}>
                      {c.isHoliday ? 'Holiday · no items scheduled' : 'No classes or tasks'}
                    </p>
                  ) : (
                    <div className="tabular mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] font-semibold" style={{ color: 'var(--muted)' }}>
                      {c.totalExpected > 0 && (
                        <span>
                          <b style={{ color: 'var(--ink)' }}>{c.updatedCount}/{c.totalExpected}</b> done
                        </span>
                      )}
                      {(c.p > 0 || c.a > 0 || c.c > 0) && (
                        <span>
                          {c.p}P · {c.a}A · {c.c}C
                        </span>
                      )}
                      {c.tasksTotal > 0 && (
                        <span>
                          {c.tasksDone}/{c.tasksTotal} tasks
                        </span>
                      )}
                      {c.labsCount > 0 && (
                        <span>
                          {c.labsCount} {c.labsCount === 1 ? 'lab' : 'labs'}
                        </span>
                      )}
                    </div>
                  )}

                  {isTouchDevice ? (
                    <button
                      type="button"
                      onClick={() => navigate(`/calendar?date=${c.date}`)}
                      className="mt-1.5 flex w-full cursor-pointer items-center justify-between border-0 bg-transparent px-0 pt-1 text-left text-[10.5px] font-bold"
                      style={{
                        borderTop: '1px dashed var(--border-soft)',
                        color: 'var(--sage-d)',
                      }}
                    >
                      <span>Open date</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  ) : (
                    <div
                      className="mt-1.5 pt-1 text-[10px] font-bold"
                      style={{
                        borderTop: '1px dashed var(--border-soft)',
                        color: 'var(--sage-d)',
                      }}
                    >
                      Click to open in Calendar →
                    </div>
                  )}
                </div>
              );
            })()}
          </section>
        </div>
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

      <CalItemDialog
        open={taskOpen}
        onOpenChange={(open) => {
          setTaskOpen(open);
          if (!open) setEditingTask(null);
        }}
        defaultDay={todayIdx}
        defaultDate={todayIso}
        isTemplateDefault={false}
        editing={editingTask}
        onSave={async (input) => {
          if (editingTask) {
            await updateCalItem(editingTask.id, input);
          } else {
            await addCalItem(input);
          }
        }}
      />
    </AppShell>
  );
}
