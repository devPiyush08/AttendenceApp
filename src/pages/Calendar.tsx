import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Bell, ChevronDown, ChevronLeft, ChevronRight, Edit3, Sun, Trash2 } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { InfoButton, spawnSparkles, StickerTag } from '../components/SketchbookPrimitives';
import { SessionDialog } from '../components/SessionDialog';
import { CalItemDialog } from '../components/CalItemDialog';
import { DayEditorSubjectDialog } from '../components/DayEditorSubjectDialog';
import { MonthPickerPopover } from '../components/MonthPickerPopover';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useSketchbookData } from '../contexts/SketchbookDataContext';
import {
  formatMonthHeading,
  getWeekDays,
  parseIsoDate,
  shiftWeek,
  toIsoDate,
  toMonDayIndex,
} from '../lib/calendarDate';
import {
  buildRegularSessionKey,
  CalItem,
  computeSubjectStats,
  DAYS,
  formatDayDateLabel,
  formatPct,
  formatTime12h,
  isCalItemDoneOnDate,
  isCalItemSkippedOnDate,
  isDateOrDayHoliday,
  isWorkingDayOverride,
  MAX_SEMESTER_NAME_LEN,
  normalizeCourseCode,
  Session,
  SessionStatus,
  statusTextColor,
  WORKING_DAY_OVERRIDE_SUBTITLE,
} from '../lib/sketchbook';

type TimelineEntry =
  | {
      kind: 'regular';
      id: string;
      timeSlot: string;
      endTime?: string;
      subjectId: string;
      subjectName: string;
      subjectCode?: string;
      room?: string;
      status: SessionStatus;
      notify?: boolean;
      session?: Session;
      isUnscheduled?: boolean;
    }
  | {
      kind: 'extra';
      id: string;
      timeSlot: string;
      endTime?: string;
      subjectId: string;
      subjectName: string;
      subjectCode?: string;
      status: SessionStatus;
      notify?: boolean;
      session: Session;
    }
  | {
      kind: 'lab' | 'task';
      id: string;
      timeSlot: string;
      item: CalItem;
    };

export default function Calendar() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { defaultTarget } = useAuth();
  const { showToast } = useToast();
  const {
    activeSemesters,
    activeSemId,
    subjects,
    sessions,
    calItems,
    activeSemester,
    dataLoading,
    selectSemester,
    createSemester,
    addSubject,
    removeSlotFromSubject,
    saveDaySchedule,
    markRegularSession,
    addExtraSession,
    updateSession,
    deleteSession,
    addCalItem,
    updateCalItem,
    toggleCalItemDone,
    skipCalItemDate,
    deleteCalItem,
    toggleHolidayDate,
    toggleHolidayDay,
  } = useSketchbookData();

  const [mode, setMode] = useState<'date' | 'day'>('date');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [selectedDay, setSelectedDay] = useState<number>(() => toMonDayIndex(new Date()));
  const [extraOpen, setExtraOpen] = useState(false);
  const [calDialogOpen, setCalDialogOpen] = useState(false);
  const [editingCalItem, setEditingCalItem] = useState<CalItem | null>(null);
  const [daySubjectOpen, setDaySubjectOpen] = useState(false);
  const [quickSemName, setQuickSemName] = useState('');
  const [creatingSem, setCreatingSem] = useState(false);

  // Restore exact Date or Day Editor view when opening Calendar via query params
  useEffect(() => {
    const modeParam = searchParams.get('mode');
    const dayParam = searchParams.get('day');
    if (modeParam === 'day' && dayParam !== null) {
      const parsedDay = Number(dayParam);
      if (Number.isInteger(parsedDay) && parsedDay >= 0 && parsedDay <= 6) {
        setMode('day');
        setSelectedDay(parsedDay);
        return;
      }
    }
    const dateParam = searchParams.get('date');
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      const parsed = parseIsoDate(dateParam);
      if (!Number.isNaN(parsed.getTime())) {
        setMode('date');
        setAnchorDate(parsed);
        setSelectedDay(toMonDayIndex(parsed));
      }
    }
  }, [searchParams]);

  const [today, setToday] = useState(() => new Date());
  const todayIso = toIsoDate(today);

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

  const [pickerOpen, setPickerOpen] = useState(false);
  const monthTriggerRef = useRef<HTMLButtonElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const weekDates = useMemo(() => getWeekDays(anchorDate), [anchorDate]);
  const selectedDateObj = weekDates[selectedDay];
  const selectedDateIso = toIsoDate(selectedDateObj);
  const monthHeading = useMemo(() => formatMonthHeading(weekDates), [weekDates]);
  const isCurrentWeek = useMemo(
    () => weekDates.some((d) => toIsoDate(d) === todayIso),
    [weekDates, todayIso]
  );

  const handleSelectPickerDate = (date: Date) => {
    setAnchorDate(date);
    setSelectedDay(toMonDayIndex(date));
  };

  const handleWeekTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (mode !== 'date' || e.touches.length !== 1) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleWeekTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (mode !== 'date' || !touchStartRef.current || e.changedTouches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const deltaX = e.changedTouches[0].clientX - touchStartRef.current.x;
    const deltaY = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) >= 44) {
      setAnchorDate((d) => shiftWeek(d, deltaX < 0 ? 1 : -1));
    }
  };

  const openSubjectFromCalendar = (subjectId: string) => {
    navigate(`/subject/${subjectId}`, {
      state: {
        from: 'calendar',
        returnTo:
          mode === 'date'
            ? `/calendar?date=${selectedDateIso}`
            : `/calendar?mode=day&day=${selectedDay}`,
        returnLabel: 'Back to Calendar',
      },
    });
  };

  const statsBySubjectId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeSubjectStats>>();
    for (const s of subjects) {
      map.set(s.id, computeSubjectStats(s, sessions));
    }
    return map;
  }, [subjects, sessions]);

  const isDateHolidayExplicit = useMemo(
    () =>
      calItems.some(
        (c) =>
          c.kind === 'holiday' &&
          !c.isTemplate &&
          c.date === selectedDateIso &&
          c.subtitle !== WORKING_DAY_OVERRIDE_SUBTITLE
      ),
    [calItems, selectedDateIso]
  );

  const isWorkingOverride = useMemo(
    () => mode === 'date' && isWorkingDayOverride(calItems, selectedDateIso),
    [calItems, mode, selectedDateIso]
  );

  const isDayHolidayTemplate = useMemo(
    () =>
      calItems.some(
        (c) => c.kind === 'holiday' && Boolean(c.isTemplate) && c.day === selectedDay
      ),
    [calItems, selectedDay]
  );

  const isHolidaySelected = useMemo(
    () =>
      mode === 'date'
        ? isDateOrDayHoliday(calItems, selectedDateIso, selectedDay)
        : isDayHolidayTemplate,
    [calItems, mode, selectedDateIso, selectedDay, isDayHolidayTemplate]
  );

  const dayIndicators = useMemo(
    () =>
      DAYS.map((_, idx) => {
        const dateIso = toIsoDate(weekDates[idx]);
        const isHol =
          mode === 'date'
            ? isDateOrDayHoliday(calItems, dateIso, idx)
            : calItems.some(
                (c) => c.kind === 'holiday' && Boolean(c.isTemplate) && c.day === idx
              );
        let classCount = 0;
        let unmarkedCount = 0;
        const matchedIds = new Set<string>();

        for (const subj of subjects) {
          const slots = (subj.schedule || []).filter((sl) => sl.day === idx);
          for (const sl of slots) {
            classCount++;
            if (mode === 'date') {
              const regKey = buildRegularSessionKey(subj.id, dateIso, sl.startTime);
              const sess = sessions.find((s) => s.id === regKey);
              if (sess) matchedIds.add(sess.id);
              if (!isHol && (!sess || sess.status === 'U')) unmarkedCount++;
            }
          }
        }

        if (mode === 'date') {
          const unmatched = sessions.filter(
            (s) => s.date === dateIso && !matchedIds.has(s.id)
          );
          classCount += unmatched.length;
          if (!isHol) {
            unmarkedCount += unmatched.filter((s) => s.status === 'U').length;
          }
        }

        const hasTaskOrLab = calItems.some(
          (c) =>
            c.kind !== 'holiday' &&
            (mode === 'day'
              ? Boolean(c.isTemplate) && c.day === idx
              : ((Boolean(c.isTemplate) && c.day === idx && !isCalItemSkippedOnDate(c, dateIso)) ||
                  (!c.isTemplate && c.date === dateIso)))
        );

        return {
          hasClass: classCount > 0,
          hasTaskOrLab,
          hasUnmarked: unmarkedCount > 0,
        };
      }),
    [weekDates, subjects, sessions, calItems, mode]
  );

  const entries = useMemo<TimelineEntry[]>(() => {
    const list: TimelineEntry[] = [];
    const matchedSessionIds = new Set<string>();

    for (const subj of subjects) {
      const slots = (subj.schedule || []).filter((sl) => sl.day === selectedDay);
      slots.forEach((sl, slIdx) => {
        const regKey = buildRegularSessionKey(subj.id, selectedDateIso, sl.startTime);
        const sess =
          mode === 'date' ? sessions.find((s) => s.id === regKey) : undefined;
        if (sess) matchedSessionIds.add(sess.id);
        list.push({
          kind: 'regular',
          id: `${subj.id}_${sl.startTime}_${sl.endTime}_${slIdx}`,
          timeSlot: sl.startTime,
          endTime: sl.endTime,
          subjectId: subj.id,
          subjectName: subj.name,
          subjectCode: normalizeCourseCode(subj.code) || undefined,
          room: sl.room,
          status: sess ? sess.status : 'U',
          notify: sess?.notify,
          session: sess,
          isUnscheduled: false,
        });
      });
    }

    if (mode === 'date') {
      const unmatched = sessions.filter(
        (s) => s.date === selectedDateIso && !matchedSessionIds.has(s.id)
      );
      for (const s of unmatched) {
        const subj = subjects.find((x) => x.id === s.subjectId);
        if (s.type === 'extra') {
          list.push({
            kind: 'extra',
            id: s.id,
            timeSlot: s.timeSlot,
            endTime: s.endTime,
            subjectId: s.subjectId,
            subjectName: subj?.name || 'Extra class',
            subjectCode: subj ? normalizeCourseCode(subj.code) || undefined : undefined,
            status: s.status,
            notify: s.notify,
            session: s,
          });
        } else {
          list.push({
            kind: 'regular',
            id: s.id,
            timeSlot: s.timeSlot,
            endTime: s.endTime,
            subjectId: s.subjectId,
            subjectName: subj?.name || 'Regular class',
            subjectCode: subj ? normalizeCourseCode(subj.code) || undefined : undefined,
            status: s.status,
            notify: s.notify,
            session: s,
            isUnscheduled: true,
          });
        }
      }
    }

    const dayItems = calItems.filter(
      (c) =>
        c.kind !== 'holiday' &&
        (mode === 'day'
          ? Boolean(c.isTemplate) && c.day === selectedDay
          : (Boolean(c.isTemplate) && c.day === selectedDay && !isCalItemSkippedOnDate(c, selectedDateIso)) ||
            (!c.isTemplate && c.date === selectedDateIso))
    );
    for (const item of dayItems) {
      list.push({
        kind: item.kind === 'lab' ? 'lab' : 'task',
        id: item.id,
        timeSlot: item.timeSlot,
        item,
      });
    }

    return list.sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));
  }, [subjects, sessions, calItems, mode, selectedDay, selectedDateIso]);

  const handleMarkEntry = async (
    e: React.MouseEvent<HTMLButtonElement>,
    entry: Extract<TimelineEntry, { kind: 'regular' | 'extra' }>,
    status: SessionStatus
  ) => {
    e.stopPropagation();
    const nextStatus: SessionStatus = entry.status === status ? 'U' : status;
    if (nextStatus === 'P') spawnSparkles(e.currentTarget);
    if (entry.kind === 'extra') {
      await updateSession(entry.session.id, { status: nextStatus });
    } else if (entry.isUnscheduled && entry.session) {
      await updateSession(entry.session.id, { status: nextStatus });
    } else {
      await markRegularSession({
        subjectId: entry.subjectId,
        date: selectedDateIso,
        timeSlot: entry.timeSlot,
        status: nextStatus,
      });
    }
  };

  const requireSemester = (): boolean => {
    if (!activeSemester) {
      showToast({ message: 'Create a semester first before adding classes or tasks' });
      return false;
    }
    return true;
  };

  const handleQuickCreateSemester = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickSemName.trim()) return;
    setCreatingSem(true);
    try {
      await createSemester(quickSemName.trim());
      setQuickSemName('');
      showToast({ message: 'Semester created — you can add subjects & tasks now' });
    } finally {
      setCreatingSem(false);
    }
  };

  return (
    <AppShell
      title="Calendar"
      subtitle={
        mode === 'date'
          ? formatDayDateLabel(selectedDateIso)
          : `Weekly template · Every ${DAYS[selectedDay]}`
      }
    >
      {/* Big Bold Month Heading (clickable Quick Jump in Date mode) + Current Semester Switcher */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex flex-wrap items-center gap-2.5">
          {mode === 'date' ? (
            <>
              <button
                ref={monthTriggerRef}
                type="button"
                onClick={() => setPickerOpen((o) => !o)}
                aria-expanded={pickerOpen}
                aria-haspopup="dialog"
                className="group inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] py-0.5 pr-1 text-left transition-colors hover:opacity-85"
              >
                <h2 className="serif text-[25px] font-bold leading-none tracking-tight sm:text-[29px]">
                  {monthHeading}
                </h2>
                <ChevronDown
                  className="h-5 w-5 shrink-0 transition-transform duration-150"
                  style={{
                    color: 'var(--muted)',
                    transform: pickerOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                  }}
                />
              </button>
              <MonthPickerPopover
                open={pickerOpen}
                selectedDate={selectedDateObj}
                today={today}
                onSelectDate={handleSelectPickerDate}
                onClose={() => setPickerOpen(false)}
                anchorRef={monthTriggerRef}
              />
            </>
          ) : (
            <h2 className="serif text-[25px] font-bold leading-none tracking-tight sm:text-[29px]">
              {monthHeading}
            </h2>
          )}
          {mode === 'date' && !isCurrentWeek && (
            <button
              type="button"
              onClick={() => handleSelectPickerDate(new Date())}
              className="sk-btn px-2.5 py-1 text-[11px]"
              style={{ background: 'var(--honey-bg)', color: 'var(--honey-ink)' }}
            >
              ↩ Jump to Today
            </button>
          )}
        </div>
      </div>

      {/* Gentle Inline Semester Banner when none exist (never hides calendar!) */}
      {!dataLoading && !activeSemester && (
        <form
          onSubmit={handleQuickCreateSemester}
          className="sk-card mb-3 flex flex-wrap items-center justify-between gap-2.5 py-3"
          style={{ background: 'var(--honey-bg)', borderColor: 'var(--border)' }}
        >
          <div className="flex min-w-[180px] flex-1 items-center gap-1.5">
            <span className="text-[13px] font-bold" style={{ color: 'var(--honey-ink)' }}>
              Create a semester first
            </span>
            <InfoButton
              title="Why a semester?"
              text="Subjects, extra classes, holidays, and attendance stats are scoped inside a semester. Calendar stays visible anytime."
              align="left"
            />
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
            <input
              type="text"
              value={quickSemName}
              onChange={(e) => setQuickSemName(e.target.value)}
              maxLength={MAX_SEMESTER_NAME_LEN}
              placeholder="e.g. Sem 5 · Fall 2026"
              className="sk-input min-w-[160px] flex-1 px-3 py-1.5 text-[12.5px]"
              required
            />
            <button
              type="submit"
              disabled={creatingSem}
              className="sk-btn sk-btn-sage shrink-0 px-3.5 py-1.5 text-[12px]"
            >
              {creatingSem ? 'Creating…' : 'Create'}
            </button>
          </div>
        </form>
      )}

      {/* Segmented Mode Bar: Date Editor / Day Editor with smooth sliding active pill */}
      <div
        className="relative mb-3 grid grid-cols-2 rounded-[12px] p-[3px]"
        style={{
          background: 'var(--surface-2)',
          border: '1.5px solid var(--border)',
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-[3px] top-[3px] w-[calc(50%-3px)] rounded-[9px] transition-transform duration-200 ease-out"
          style={{
            left: 3,
            transform: mode === 'date' ? 'translateX(0%)' : 'translateX(100%)',
            background: 'var(--surface)',
            border: '1.5px solid var(--border)',
            boxShadow: 'var(--shadow-sm)',
          }}
        />
        <button
          type="button"
          onClick={() => setMode('date')}
          className="relative z-10 cursor-pointer rounded-[9px] border-0 bg-transparent py-2 text-[12.5px] font-bold transition-colors active:translate-y-[1px]"
          style={{
            color: mode === 'date' ? 'var(--ink)' : 'var(--muted)',
          }}
        >
          Date Editor
        </button>
        <button
          type="button"
          onClick={() => setMode('day')}
          className="relative z-10 cursor-pointer rounded-[9px] border-0 bg-transparent py-2 text-[12.5px] font-bold transition-colors active:translate-y-[1px]"
          style={{
            color: mode === 'day' ? 'var(--ink)' : 'var(--muted)',
          }}
        >
          Day Editor
        </button>
      </div>

      {/* Week Navigation + Uniform Equal-Width 7-Day Strip (swipeable on mobile, arrows on md+) */}
      <div className="mb-3 flex items-center gap-1.5 overflow-hidden">
        {mode === 'date' && (
          <button
            type="button"
            onClick={() => setAnchorDate((d) => shiftWeek(d, -1))}
            aria-label="Previous week"
            className="sk-btn hidden h-[58px] w-8 shrink-0 place-items-center active:translate-y-[1px] md:grid"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}

        <div
          key={mode === 'date' ? toIsoDate(weekDates[0]) : 'day-editor'}
          className="grid flex-1 grid-cols-7 gap-1.5 pb-1 pt-1 transition-all duration-200 ease-out"
          onTouchStart={handleWeekTouchStart}
          onTouchEnd={handleWeekTouchEnd}
        >
          {DAYS.map((label, idx) => {
            const active = selectedDay === idx;
            const dateIso = toIsoDate(weekDates[idx]);
            const dayIsHoliday =
              mode === 'date'
                ? isDateOrDayHoliday(calItems, dateIso, idx)
                : calItems.some(
                    (c) => c.kind === 'holiday' && Boolean(c.isTemplate) && c.day === idx
                  );
            const dayIsToday = mode === 'date' && dateIso === todayIso;
            const dots = dayIndicators[idx];
            const pillBg = active
              ? dayIsToday
                ? 'var(--honey)'
                : 'var(--ink)'
              : dayIsToday
              ? 'var(--honey-bg)'
              : 'var(--surface)';
            const pillLabelColor = active
              ? dayIsToday
                ? '#2B2A24'
                : 'var(--surface-2)'
              : dayIsToday
              ? 'var(--ink)'
              : 'var(--muted)';
            const pillDateColor = active
              ? dayIsToday
                ? '#2B2A24'
                : 'var(--surface)'
              : 'var(--ink)';
            const pillBorder = dayIsToday
              ? active
                ? '2px solid var(--border)'
                : '2px solid var(--honey)'
              : '1.5px solid var(--border)';
            const dotTone = active
              ? dayIsToday
                ? '#2B2A24'
                : 'var(--surface)'
              : 'var(--muted)';
            return (
              <button
                key={label}
                type="button"
                onClick={() => setSelectedDay(idx)}
                aria-current={dayIsToday ? 'date' : undefined}
                title={dayIsToday ? (dayIsHoliday ? 'Today · Holiday' : 'Today') : dayIsHoliday ? 'Holiday' : undefined}
                className="flex h-[58px] min-w-0 cursor-pointer flex-col items-center justify-center rounded-[11px] px-0.5 py-1 text-center text-[10px] font-bold transition-all active:translate-y-[1px] md:rounded-[12px] md:px-1 md:text-[10.5px]"
                style={{
                  background: pillBg,
                  color: pillLabelColor,
                  border: pillBorder,
                  boxShadow: active ? 'var(--shadow-sm)' : 'none',
                }}
              >
                <span className="block truncate leading-tight">{label}</span>
                {mode === 'date' && (
                  <b
                    className="serif mt-0.5 block text-[13.5px] leading-tight md:text-[14.5px]"
                    style={{ color: pillDateColor }}
                  >
                    {weekDates[idx].getDate()}
                  </b>
                )}
                {dayIsHoliday ? (
                  <span
                    className="sk-holiday-tag mt-1 inline-block max-w-full truncate rounded-[4px] px-1 py-[1px] text-[8px] font-extrabold uppercase leading-none tracking-wide sm:px-1.5 sm:text-[9px]"
                    style={{
                      background: 'var(--holiday-bg)',
                      color: 'var(--holiday)',
                      border: '1px solid var(--holiday)',
                    }}
                  >
                    <span className="sm:hidden">HOL</span>
                    <span className="hidden sm:inline">Holiday</span>
                  </span>
                ) : (
                  <span className="mt-1 flex h-[10px] items-center justify-center gap-1" aria-hidden="true">
                    {dots?.hasClass && (
                      <span
                        className="h-[5px] w-[5px] rounded-full"
                        style={{ background: dotTone }}
                      />
                    )}
                    {dots?.hasTaskOrLab && (
                      <span
                        className="h-[5px] w-[5px] rounded-full"
                        style={{
                          background: 'transparent',
                          border: `1.5px solid ${dotTone}`,
                        }}
                      />
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {mode === 'date' && (
          <button
            type="button"
            onClick={() => setAnchorDate((d) => shiftWeek(d, 1))}
            aria-label="Next week"
            className="sk-btn hidden h-[58px] w-8 shrink-0 place-items-center active:translate-y-[1px] md:grid"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Compact Single-Line Action Bar: two add buttons + holiday toggle */}
      <div className="mb-3 grid grid-cols-3 gap-1.5 sm:gap-2">
        {mode === 'day' ? (
          <button
            type="button"
            onClick={() => {
              if (!requireSemester()) return;
              setDaySubjectOpen(true);
            }}
            className="sk-dashed-btn whitespace-nowrap px-2 py-2 text-[11px] sm:text-xs"
          >
            <span className="sm:hidden">+ Subjects</span>
            <span className="hidden sm:inline">+ / Manage Subjects</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (!requireSemester()) return;
              if (subjects.length === 0) {
                showToast({ message: 'Add a subject first before logging an extra class' });
                return;
              }
              setExtraOpen(true);
            }}
            className="sk-dashed-btn whitespace-nowrap px-2 py-2 text-[11px] sm:text-xs"
          >
            <span className="sm:hidden">+ Class</span>
            <span className="hidden sm:inline">+ Extra class</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (!requireSemester()) return;
            setEditingCalItem(null);
            setCalDialogOpen(true);
          }}
          className="sk-dashed-btn whitespace-nowrap px-2 py-2 text-[11px] sm:text-xs"
        >
          <span className="sm:hidden">+ Task</span>
          <span className="hidden sm:inline">+ Task / Lab</span>
        </button>
        <button
          type="button"
          onClick={() => {
            if (!requireSemester()) return;
            if (mode === 'date') toggleHolidayDate(selectedDateIso);
            else toggleHolidayDay(selectedDay);
          }}
          className="sk-btn inline-flex min-w-0 items-center justify-center gap-1 whitespace-nowrap px-2 py-2 text-[11px] sm:text-xs"
          style={{
            background: isHolidaySelected ? 'var(--holiday-bg)' : 'var(--surface)',
            color: 'var(--holiday)',
            borderColor: 'var(--holiday)',
          }}
        >
          <Sun className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
          <span className="sm:hidden">
            {mode === 'date'
              ? isDateHolidayExplicit
                ? 'Clear'
                : isWorkingOverride
                ? 'Reset'
                : isDayHolidayTemplate
                ? 'Work'
                : 'Holiday'
              : isDayHolidayTemplate
              ? 'Clear'
              : 'Holiday'}
          </span>
          <span className="hidden sm:inline">
            {mode === 'date'
              ? isDateHolidayExplicit
                ? 'Clear Hol'
                : isWorkingOverride
                ? 'Reset Day'
                : isDayHolidayTemplate
                ? 'Work today'
                : 'Mark Holiday'
              : isDayHolidayTemplate
              ? 'Clear Hol'
              : 'Mark Holiday'}
          </span>
        </button>
      </div>

      {/* Vertical Timeline */}
      {dataLoading ? (
        <div className="sk-card py-14 text-center">
          <div
            className="mx-auto h-8 w-8 animate-spin rounded-full border-[3px]"
            style={{ borderColor: 'var(--border-soft)', borderTopColor: 'var(--sage-d)' }}
          />
          <p className="mt-3 text-[13px]" style={{ color: 'var(--muted)' }}>
            Loading calendar…
          </p>
        </div>
      ) : entries.length === 0 ? null : (
        <div className="relative pb-28 pl-6">
          <div
            className="absolute bottom-28 left-[5px] top-3 w-[2px]"
            style={{ background: 'var(--border-soft)' }}
            aria-hidden="true"
          />

          {entries.map((entry) => (
              <div
                key={entry.id}
                className="relative grid grid-cols-[54px_1fr] gap-2 py-2.5 sm:grid-cols-[58px_1fr] sm:gap-2.5 sm:py-3"
              >
                <span
                  className="absolute -left-[22px] top-[30px] h-[11px] w-[11px] rounded-full"
                  style={{
                    background: 'var(--surface-2)',
                    border: '2px solid var(--border)',
                  }}
                  aria-hidden="true"
                />
                <div
                  className="tabular pt-2.5 text-[11.5px] font-bold"
                  style={{ color: 'var(--muted)' }}
                >
                  {formatTime12h(entry.timeSlot).replace(' ', '\n').split('\n')[0]}
                  <span className="block text-[9.5px] opacity-80">
                    {formatTime12h(entry.timeSlot).split(' ')[1]}
                  </span>
                </div>

                {entry.kind === 'regular' || entry.kind === 'extra' ? (
                  (() => {
                    const stats = statsBySubjectId.get(entry.subjectId);
                    const hasPct = Boolean(stats && stats.hasData);
                    const pctLabel = hasPct && stats ? `${formatPct(stats.percentage)}%` : '—';
                    const pctColor =
                      hasPct && stats
                        ? statusTextColor(stats.percentage, stats.target)
                        : 'var(--muted)';

                    return (
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => openSubjectFromCalendar(entry.subjectId)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openSubjectFromCalendar(entry.subjectId);
                          }
                        }}
                        className={`relative cursor-pointer rounded-[12px] p-2.5 transition-transform hover:-translate-y-0.5 sm:p-3.5 ${
                          mode === 'date' ? 'pt-5 sm:pt-6' : 'pt-4 sm:pt-5'
                        }`}
                        style={{
                          background: 'var(--surface)',
                          border: '1.8px solid var(--border)',
                          boxShadow: 'var(--shadow-sm)',
                        }}
                      >
                        <div className="sk-sticker-stack">
                          {mode === 'date' && <StickerTag status={entry.status} />}
                          <span className="sk-sticker-hang">
                            {entry.kind === 'extra' ? 'Extra' : 'Class'}
                          </span>
                        </div>

                        <div className="min-w-0 pr-8 sm:pr-16">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="serif min-w-0 break-words text-[15px] font-bold hover:underline">
                              {entry.subjectName}
                            </span>
                            {entry.subjectCode && (
                              <span
                                className="rounded-md px-1.5 py-0.5 text-[9.5px] font-bold uppercase"
                                style={{
                                  background: 'var(--surface-2)',
                                  color: 'var(--muted)',
                                  border: '1px solid var(--border-soft)',
                                }}
                              >
                                {entry.subjectCode}
                              </span>
                            )}
                            <span
                              className="tabular rounded-[6px] px-1.5 py-0.5 text-[11px] font-extrabold"
                              style={{
                                background: 'var(--surface-2)',
                                color: pctColor,
                                border: '1.2px solid var(--border-soft)',
                              }}
                              title="Current attendance percentage"
                            >
                              {pctLabel}
                            </span>
                            {entry.notify && (
                              <Bell
                                className="h-3.5 w-3.5"
                                style={{ color: 'var(--honey)' }}
                                aria-label="Reminder enabled"
                              />
                            )}
                          </div>
                          <p className="mt-0.5 text-[11.5px]" style={{ color: 'var(--muted)' }}>
                            {entry.endTime
                              ? `${formatTime12h(entry.timeSlot)} – ${formatTime12h(entry.endTime)}`
                              : formatTime12h(entry.timeSlot)}
                            {entry.session?.room || (entry.kind === 'regular' ? entry.room : '')
                              ? ` · ${entry.session?.room || (entry.kind === 'regular' ? entry.room : '')}`
                              : ''}
                            {stats ? ` · ${stats.attended}/${stats.total}` : ''}
                            {entry.session?.note ? ` · ${entry.session.note}` : ''}
                          </p>
                        </div>

                        {mode === 'date' ? (
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              {(['P', 'A', 'C'] as SessionStatus[]).map((st) => {
                                const hasStatus =
                                  entry.status === 'P' ||
                                  entry.status === 'A' ||
                                  entry.status === 'C';
                                const isActive = entry.status === st;
                                return (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={(e) => handleMarkEntry(e, entry, st)}
                                    title={
                                      isActive
                                        ? 'Click again to clear'
                                        : st === 'P'
                                        ? 'Mark Present'
                                        : st === 'A'
                                        ? 'Mark Absent'
                                        : 'Mark Cancelled'
                                    }
                                    className={`sk-btn px-2.5 py-1 text-[11px] transition-opacity ${
                                      st === 'P' ? 'sk-btn-p' : st === 'A' ? 'sk-btn-a' : 'sk-btn-c'
                                    } ${isActive ? 'sk-btn-active' : hasStatus ? 'opacity-40 hover:opacity-100' : ''}`}
                                  >
                                    {st === 'P' ? '✓ P' : st === 'A' ? '✗ A' : '⊘ C'}
                                  </button>
                                );
                              })}
                            </div>
                            {(entry.kind === 'extra' || (entry.isUnscheduled && entry.session)) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (entry.session) deleteSession(entry.session.id);
                                }}
                                aria-label={entry.kind === 'extra' ? 'Delete extra class' : 'Delete logged class'}
                                className="cursor-pointer border-0 bg-transparent p-1"
                                style={{ color: 'var(--terra)' }}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeSlotFromSubject(entry.subjectId, selectedDay, entry.timeSlot);
                            }}
                            aria-label={`Remove ${entry.subjectName} from ${DAYS[selectedDay]}`}
                            className="absolute right-2.5 top-2.5 cursor-pointer border-0 bg-transparent p-1"
                            style={{ color: 'var(--terra)' }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })()
                ) : (() => {
                  const isItemDone = isCalItemDoneOnDate(entry.item, selectedDateIso);
                  return (
                  <div
                    className="relative flex items-start justify-between gap-2 rounded-[12px] p-2.5 pt-4 sm:p-3.5 sm:pt-4"
                    style={{
                      background: 'var(--surface)',
                      border: '1.8px solid var(--border)',
                      boxShadow: 'var(--shadow-sm)',
                    }}
                  >
                    <div className="sk-sticker-stack">
                      <span className="sk-sticker-hang">
                        {entry.kind === 'lab' ? 'Lab' : 'Task'}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 pr-2 pt-1.5 sm:pr-12 sm:pt-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {entry.kind === 'task' && (
                          <button
                            type="button"
                            onClick={() => toggleCalItemDone(entry.item.id, selectedDateIso)}
                            aria-label="Toggle task done"
                            className="grid h-[18px] w-[18px] shrink-0 cursor-pointer place-items-center rounded-[5px] text-[11px] font-bold text-white"
                            style={{
                              background: isItemDone ? 'var(--sage-d)' : 'transparent',
                              border: isItemDone
                                ? '1.8px solid var(--sage-d)'
                                : '1.8px solid var(--border)',
                            }}
                          >
                            {isItemDone ? '✓' : ''}
                          </button>
                        )}
                        <span
                          className={`serif text-[14.5px] ${
                            isItemDone ? 'line-through opacity-60' : ''
                          }`}
                        >
                          {entry.item.title}
                        </span>
                        {entry.item.notify && (
                          <Bell
                            className="h-3.5 w-3.5"
                            style={{ color: 'var(--honey)' }}
                            aria-label="Reminder enabled"
                          />
                        )}
                      </div>
                      {entry.item.subtitle && (
                        <p className="mt-0.5 text-[11.5px]" style={{ color: 'var(--muted)' }}>
                          {entry.item.subtitle}
                        </p>
                      )}
                      {entry.item.isTemplate && (
                        <p className="mt-0.5 text-[10.5px]" style={{ color: 'var(--muted)' }}>
                          Every {DAYS[entry.item.day]}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCalItem(entry.item);
                          setCalDialogOpen(true);
                        }}
                        aria-label={`Edit ${entry.item.title}`}
                        className="cursor-pointer border-0 bg-transparent p-1"
                        style={{ color: 'var(--muted)' }}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (mode === 'date' && entry.item.isTemplate) {
                            skipCalItemDate(entry.item.id, selectedDateIso);
                          } else {
                            deleteCalItem(entry.item.id);
                          }
                        }}
                        aria-label={
                          mode === 'date' && entry.item.isTemplate
                            ? 'Remove for this date only'
                            : 'Remove item'
                        }
                        title={
                          mode === 'date' && entry.item.isTemplate
                            ? 'Remove for this date only'
                            : 'Delete'
                        }
                        className="cursor-pointer border-0 bg-transparent p-1"
                        style={{ color: 'var(--terra)' }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  );
                })()}
              </div>
          ))}
        </div>
      )}

      <SessionDialog
        open={extraOpen}
        onOpenChange={setExtraOpen}
        subjects={subjects}
        defaultDate={selectedDateIso}
        defaultType="extra"
        lockType="extra"
        defaultStatus="U"
        onSave={async (input) => {
          await addExtraSession({
            subjectId: input.subjectId,
            date: input.date,
            timeSlot: input.timeSlot,
            endTime: input.endTime,
            room: input.room,
            type: 'extra',
            status: input.status,
            notify: input.notify,
            note: input.note,
          });
          if (input.date && input.date !== selectedDateIso) {
            const parsed = parseIsoDate(input.date);
            if (!Number.isNaN(parsed.getTime())) {
              setAnchorDate(parsed);
              setSelectedDay(toMonDayIndex(parsed));
            }
          }
        }}
      />

      <CalItemDialog
        open={calDialogOpen}
        onOpenChange={(open) => {
          setCalDialogOpen(open);
          if (!open) setEditingCalItem(null);
        }}
        defaultDay={selectedDay}
        defaultDate={selectedDateIso}
        isTemplateDefault={mode === 'day'}
        editing={editingCalItem}
        onSave={async (input) => {
          if (editingCalItem) {
            await updateCalItem(editingCalItem.id, input);
          } else {
            await addCalItem(input);
          }
        }}
      />

      <DayEditorSubjectDialog
        open={daySubjectOpen}
        onOpenChange={setDaySubjectOpen}
        day={selectedDay}
        semesterName={activeSemester?.name || 'current semester'}
        defaultTarget={defaultTarget}
        subjects={subjects}
        onSaveDaySchedule={saveDaySchedule}
        onCreateSubject={async (input) => {
          await addSubject({
            ...input,
            semId: activeSemId,
          });
        }}
      />
    </AppShell>
  );
}
