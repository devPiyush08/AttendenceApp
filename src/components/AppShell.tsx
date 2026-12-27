import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  CalendarDays,
  LayoutGrid,
  Moon,
  RefreshCw,
  Sun,
  User,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { useSketchbookData } from '../contexts/SketchbookDataContext';
import {
  buildRegularSessionKey,
  computeOverallStats,
  formatTime12h,
  getFirstName,
  getGreetingPhrase,
  getInitials,
  isCalItemDoneOnDate,
  isCalItemSkippedOnDate,
  isDateOrDayHoliday,
  toIsoDate,
  toMonDayIndex,
} from '../lib/sketchbook';
import { MascotMoodBadge } from './SketchbookPrimitives';

interface AppShellProps {
  title?: string;
  subtitle?: string;
  isDashboard?: boolean;
  headerRightExtra?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({
  title,
  subtitle,
  isDashboard = false,
  headerRightExtra,
  children,
}: AppShellProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, profile, defaultTarget } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const {
    subjects,
    sessions,
    calItems,
    activeSemester,
    syncing,
    pendingCount,
    lastSyncedLabel,
    syncNow,
  } = useSketchbookData();
  const [bellOpen, setBellOpen] = useState(false);

  const overall = useMemo(
    () => computeOverallStats(subjects, sessions, defaultTarget),
    [subjects, sessions, defaultTarget]
  );

  const todayIso = toIsoDate(new Date());
  const todayDayIdx = toMonDayIndex(new Date());

  const pendingItems = useMemo(() => {
    const items: { id: string; title: string; detail: string; kind: 'class' | 'task' | 'sync'; to: string }[] = [];
    const isHolidayToday = isDateOrDayHoliday(calItems, todayIso, todayDayIdx);
    const matchedSessionIds = new Set<string>();

    if (!isHolidayToday) {
      for (const subj of subjects) {
        const todaySlots = (subj.schedule || []).filter((sl) => sl.day === todayDayIdx);
        for (const slot of todaySlots) {
          const key = buildRegularSessionKey(subj.id, todayIso, slot.startTime);
          const sess = sessions.find((s) => s.id === key);
          if (sess) matchedSessionIds.add(sess.id);
          if (!sess || sess.status === 'U') {
            items.push({
              id: `cls_${key}`,
              title: `${subj.name} unmarked`,
              detail: `Today at ${formatTime12h(slot.startTime)}`,
              kind: 'class',
              to: '/subjects',
            });
          }
        }
      }
    }

    // Include unmarked extra / unscheduled classes logged for today (even on holidays)
    for (const sess of sessions) {
      if (sess.date !== todayIso || matchedSessionIds.has(sess.id) || sess.status !== 'U') continue;
      const subj = subjects.find((s) => s.id === sess.subjectId);
      items.push({
        id: `ext_${sess.id}`,
        title: `${subj?.name || 'Extra class'} unmarked`,
        detail: `${sess.type === 'extra' ? 'Extra class' : 'Class'} · ${formatTime12h(sess.timeSlot)}`,
        kind: 'class',
        to: '/calendar',
      });
    }

    for (const task of calItems) {
      if (
        task.kind === 'task' &&
        !isCalItemSkippedOnDate(task, todayIso) &&
        !isCalItemDoneOnDate(task, todayIso)
      ) {
        const isToday =
          (!task.isTemplate && task.date === todayIso) ||
          (Boolean(task.isTemplate) && task.day === todayDayIdx);
        if (isToday) {
          items.push({
            id: `task_${task.id}`,
            title: task.title,
            detail: `Task due · ${formatTime12h(task.timeSlot)}`,
            kind: 'task',
            to: '/calendar',
          });
        }
      }
    }

    if (pendingCount > 0) {
      items.push({
        id: 'sync_wait',
        title: `${pendingCount} ${pendingCount === 1 ? 'change' : 'changes'} waiting to sync`,
        detail: `Last synced ${lastSyncedLabel}`,
        kind: 'sync',
        to: '/profile',
      });
    }

    return items.slice(0, 8);
  }, [subjects, sessions, calItems, todayDayIdx, todayIso, pendingCount, lastSyncedLabel]);

  // Foreground daily reminder notification check (skips holidays with zero scheduled items)
  useEffect(() => {
    if (!profile.dailyReminder) return;
    const targetTime = profile.reminderTime || '20:00';
    const storageKey = `sam_reminded_${todayIso}_${targetTime}`;

    const checkReminder = () => {
      try {
        if (window.localStorage.getItem(storageKey) === '1') return;
      } catch {
        // ignore storage errors
      }
      const now = new Date();
      const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      if (nowHHMM !== targetTime) return;

      const isHoliday = isDateOrDayHoliday(calItems, todayIso, todayDayIdx);
      const hasRegularSlots = subjects.some((s) =>
        (s.schedule || []).some((sl) => sl.day === todayDayIdx)
      );
      const hasExtraToday = sessions.some((s) => s.date === todayIso);
      const hasCalItemsToday = calItems.some(
        (c) =>
          c.kind !== 'holiday' &&
          (c.date === todayIso || (c.isTemplate && c.day === todayDayIdx))
      );
      const hasAnythingScheduled = hasRegularSlots || hasExtraToday || hasCalItemsToday;

      // Holiday rule: skip if nothing scheduled; notify if anything is scheduled even on a holiday
      if (isHoliday && !hasAnythingScheduled) return;

      try {
        window.localStorage.setItem(storageKey, '1');
      } catch {
        // ignore
      }

      const body = hasAnythingScheduled
        ? 'Quick reminder to update today’s attendance and task progress.'
        : 'Daily check-in: review your attendance notebook.';

      showToast({ message: body });

      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification('Smart Attendance Reminder', { body });
        } catch {
          // ignore if blocked inside iframe
        }
      }
    };

    checkReminder();
    const id = window.setInterval(checkReminder, 30000);
    return () => window.clearInterval(id);
  }, [profile.dailyReminder, profile.reminderTime, todayIso, todayDayIdx, subjects, sessions, calItems, showToast]);

  const firstName = getFirstName(profile.fullName || user?.displayName || '', user?.email);
  const initials = getInitials(profile.fullName || user?.displayName || '', user?.email);

  const navItems = [
    { label: 'Home', desktopLabel: 'Dashboard', to: '/', icon: LayoutGrid },
    { label: 'Subjects', desktopLabel: 'Subjects', to: '/subjects', icon: BookOpen },
    { label: 'Calendar', desktopLabel: 'Calendar', to: '/calendar', icon: CalendarDays },
    { label: 'Profile', desktopLabel: 'Profile', to: '/profile', icon: User },
  ];

  const isActive = (to: string) => {
    if (to === '/') return location.pathname === '/';
    if (to === '/subjects') {
      return location.pathname.startsWith('/subjects') || location.pathname.startsWith('/subject/');
    }
    return location.pathname.startsWith(to);
  };

  const syncSubText = syncing
    ? 'Syncing…'
    : pendingCount > 0
    ? `${pendingCount} waiting`
    : 'Synced';

  return (
    <div className="flex min-h-screen w-full" style={{ color: 'var(--ink)' }}>
      {/* Desktop Left Rail (78px matching Doodle Sketchbook template) */}
      <aside
        className="sticky top-0 z-20 hidden h-screen w-[78px] shrink-0 flex-col items-center gap-1.5 py-4 md:flex"
        style={{
          background: 'var(--surface)',
          borderRight: '2px solid var(--border)',
        }}
      >
        <button
          type="button"
          onClick={() => navigate('/')}
          aria-label="Smart Attendance Home"
          className="mb-3 grid h-10 w-10 cursor-pointer place-items-center rounded-[12px] text-white transition-transform active:translate-x-[1px] active:translate-y-[1px]"
          style={{
            background: 'var(--sage)',
            border: '2px solid var(--border)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 11l3 3L22 4" />
            <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
          </svg>
        </button>

        {navItems.slice(0, 2).map((item) => {
          const active = isActive(item.to);
          const Icon = item.icon;
          return (
            <button
              key={item.to}
              type="button"
              onClick={() => navigate(item.to)}
              className="flex w-[60px] cursor-pointer flex-col items-center gap-[3px] rounded-[13px] px-0 pb-1.5 pt-2 text-[10px] font-bold transition-all"
              style={{
                background: active ? 'var(--sage-bg)' : 'transparent',
                color: active ? 'var(--sage-d)' : 'var(--muted)',
                border: active ? '1.5px solid var(--border)' : '1.5px solid transparent',
                boxShadow: active ? 'var(--shadow-sm)' : 'none',
              }}
            >
              <Icon className="h-5 w-5" strokeWidth={2.1} />
              <span>{item.desktopLabel}</span>
            </button>
          );
        })}

        {/* Floating Round Honey Sync Button */}
        <button
          type="button"
          onClick={() => syncNow()}
          title={syncSubText}
          aria-label="Sync attendance now"
          className={`my-2 grid h-12 w-12 cursor-pointer place-items-center rounded-full transition-transform active:translate-x-[1px] active:translate-y-[1px] ${
            syncing ? 'sk-spin' : ''
          }`}
          style={{
            background: 'var(--honey)',
            color: '#2B2A24',
            border: '2px solid var(--border)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <RefreshCw className="h-[21px] w-[21px]" strokeWidth={2.3} />
        </button>

        {navItems.slice(2).map((item) => {
          const active = isActive(item.to);
          const Icon = item.icon;
          return (
            <button
              key={item.to}
              type="button"
              onClick={() => navigate(item.to)}
              className="flex w-[60px] cursor-pointer flex-col items-center gap-[3px] rounded-[13px] px-0 pb-1.5 pt-2 text-[10px] font-bold transition-all"
              style={{
                background: active ? 'var(--sage-bg)' : 'transparent',
                color: active ? 'var(--sage-d)' : 'var(--muted)',
                border: active ? '1.5px solid var(--border)' : '1.5px solid transparent',
                boxShadow: active ? 'var(--shadow-sm)' : 'none',
              }}
            >
              <Icon className="h-5 w-5" strokeWidth={2.1} />
              <span>{item.desktopLabel}</span>
            </button>
          );
        })}

        <div
          className="mt-auto text-center text-[9.5px] font-bold leading-tight"
          style={{ color: 'var(--muted)' }}
        >
          {pendingCount > 0 ? `${pendingCount} wait` : 'Synced'}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="relative mx-auto flex w-full max-w-[1140px] flex-col gap-2.5 px-4 pb-3 pt-4 md:flex-row md:items-center md:justify-between md:gap-3 md:px-8 md:pb-2.5 md:pt-4">
          <div className="min-w-0">
            {isDashboard ? (
              <h1 className="cursive text-[28px] leading-[1.12] md:truncate md:text-[34px] md:leading-[1.06]">
                {getGreetingPhrase()}, {firstName}
              </h1>
            ) : (
              <h1 className="serif truncate text-[21px] leading-[1.12] md:text-[24px]">{title}</h1>
            )}
            <p className="mt-0.5 truncate text-[11.5px]" style={{ color: 'var(--muted)' }}>
              {subtitle ||
                `${activeSemester ? `${activeSemester.name} · ` : ''}Last synced ${lastSyncedLabel}`}
            </p>
          </div>

          <div className="flex w-full items-center justify-between gap-2 md:w-auto md:shrink-0 md:justify-end">
            <div className="flex min-w-0 items-center gap-2">
              {headerRightExtra}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <MascotMoodBadge
                percentage={overall.percentage}
                hasData={overall.hasData}
                target={defaultTarget}
              />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="grid h-9 w-9 cursor-pointer place-items-center rounded-full transition-transform active:translate-x-[1px] active:translate-y-[1px]"
              style={{
                background: 'var(--surface)',
                border: '2px solid var(--border)',
                boxShadow: 'var(--shadow-sm)',
                color: 'var(--ink)',
              }}
            >
              {theme === 'dark' ? (
                <Sun className="h-[17px] w-[17px]" />
              ) : (
                <Moon className="h-[17px] w-[17px]" />
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setBellOpen((o) => !o)}
                aria-label="Reminders and notifications"
                className="relative grid h-9 w-9 cursor-pointer place-items-center rounded-full transition-transform active:translate-x-[1px] active:translate-y-[1px]"
                style={{
                  background: 'var(--surface)',
                  border: '2px solid var(--border)',
                  boxShadow: 'var(--shadow-sm)',
                  color: 'var(--ink)',
                }}
              >
                <Bell className="h-[17px] w-[17px]" />
                {pendingItems.length > 0 && (
                  <span
                    className="absolute right-[6px] top-[6px] h-[7px] w-[7px] rounded-full"
                    style={{
                      background: 'var(--terra)',
                      border: '1px solid var(--surface)',
                    }}
                  />
                )}
              </button>

              {bellOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setBellOpen(false)}
                    aria-hidden="true"
                  />
                  <div
                    className="absolute right-0 top-12 z-40 w-[275px] rounded-[14px] p-3"
                    style={{
                      background: 'var(--surface)',
                      border: '2px solid var(--border)',
                      boxShadow: 'var(--shadow)',
                    }}
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="serif text-[14px]">Reminders</span>
                      <span className="text-[11px] font-bold" style={{ color: 'var(--muted)' }}>
                        {pendingItems.length} open
                      </span>
                    </div>
                    {pendingItems.length === 0 ? (
                      <p className="py-3 text-center text-[12px]" style={{ color: 'var(--muted)' }}>
                        All caught up! Nothing pending today.
                      </p>
                    ) : (
                      <div className="flex flex-col">
                        {pendingItems.map((item, idx) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setBellOpen(false);
                              navigate(item.to);
                            }}
                            className="flex cursor-pointer items-start gap-2.5 py-2 text-left transition-opacity hover:opacity-80"
                            style={{
                              borderTop: idx === 0 ? 'none' : '1px dashed var(--border-soft)',
                            }}
                          >
                            <span
                              className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                              style={{
                                background:
                                  item.kind === 'class'
                                    ? 'var(--terra)'
                                    : item.kind === 'task'
                                    ? 'var(--honey)'
                                    : 'var(--sage)',
                              }}
                            />
                            <div className="min-w-0">
                              <div className="truncate text-[12.5px] font-bold">{item.title}</div>
                              <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                                {item.detail}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigate('/profile')}
              aria-label="Open profile settings"
              className="serif grid h-9 w-9 cursor-pointer place-items-center rounded-full text-[13px] font-bold transition-transform active:translate-x-[1px] active:translate-y-[1px]"
              style={{
                background: 'var(--honey-bg)',
                color: '#2B2A24',
                border: '2px solid var(--border)',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              {initials}
            </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1140px] flex-1 px-4 pb-28 pt-2 md:px-8 md:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Nav with Raised Floating Center Honey Sync Button */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-30 grid h-[70px] grid-cols-[1fr_1fr_78px_1fr_1fr] items-center pb-1 md:hidden"
        style={{
          background: 'var(--surface)',
          borderTop: '2px solid var(--border)',
        }}
        aria-label="Main navigation"
      >
        {navItems.slice(0, 2).map((item) => {
          const active = isActive(item.to);
          const Icon = item.icon;
          return (
            <button
              key={item.to}
              type="button"
              onClick={() => navigate(item.to)}
              className="flex cursor-pointer flex-col items-center gap-0.5 py-1.5 text-[10px] font-bold"
              style={{ color: active ? 'var(--sage-d)' : 'var(--muted)' }}
            >
              <Icon className="h-5 w-5" strokeWidth={2.2} />
              <span>{item.label}</span>
            </button>
          );
        })}

        <div className="relative h-full">
          <button
            type="button"
            onClick={() => syncNow()}
            aria-label="Sync now"
            className={`absolute -top-[22px] left-1/2 grid h-[56px] w-[56px] -translate-x-1/2 cursor-pointer place-items-center rounded-full transition-transform active:translate-y-[1px] ${
              syncing ? 'sk-spin' : ''
            }`}
            style={{
              background: 'var(--honey)',
              color: '#2B2A24',
              border: '2px solid var(--border)',
              boxShadow: 'var(--shadow)',
            }}
          >
            <RefreshCw className="h-[22px] w-[22px]" strokeWidth={2.3} />
          </button>
          <span
            className="absolute bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap text-[9.5px] font-bold"
            style={{ color: 'var(--muted)' }}
          >
            {syncSubText}
          </span>
        </div>

        {navItems.slice(2).map((item) => {
          const active = isActive(item.to);
          const Icon = item.icon;
          return (
            <button
              key={item.to}
              type="button"
              onClick={() => navigate(item.to)}
              className="flex cursor-pointer flex-col items-center gap-0.5 py-1.5 text-[10px] font-bold"
              style={{ color: active ? 'var(--sage-d)' : 'var(--muted)' }}
            >
              <Icon className="h-5 w-5" strokeWidth={2.2} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
