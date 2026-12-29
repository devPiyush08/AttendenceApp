import React, { useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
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
  computeOverallStats,
  getFirstName,
  getGreetingPhrase,
  getInitials,
  isDateOrDayHoliday,
  toIsoDate,
  toMonDayIndex,
} from '../lib/sketchbook';
import { isNativeApp } from '../lib/platform';
import { MascotMoodBadge } from './SketchbookPrimitives';

interface AppShellProps {
  title?: string;
  subtitle?: string;
  isDashboard?: boolean;
  headerLeft?: React.ReactNode;
  headerRightExtra?: React.ReactNode;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({
  title,
  subtitle: _subtitle,
  isDashboard = false,
  headerLeft,
  headerRightExtra,
  headerActions,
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
    activeSemesters,
    activeSemId,
    selectSemester,
    syncing,
    syncStatus,
    pendingCount,
    syncNow,
  } = useSketchbookData();

  const overall = useMemo(
    () => computeOverallStats(subjects, sessions, defaultTarget),
    [subjects, sessions, defaultTarget]
  );

  const todayIso = toIsoDate(new Date());
  const todayDayIdx = toMonDayIndex(new Date());

  // Foreground daily reminder notification check (skips holidays with zero scheduled items)
  useEffect(() => {
    if (isNativeApp() || !profile.dailyReminder) return;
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

  const syncSubText =
    syncStatus === 'offline'
      ? 'Offline'
      : syncStatus === 'syncing'
      ? 'Syncing…'
      : syncStatus === 'unsynced'
      ? pendingCount > 0
        ? `${pendingCount} waiting`
        : 'Unsynced'
      : 'Synced';

  const syncBtnStyle: React.CSSProperties =
    syncStatus === 'offline'
      ? {
          background: 'var(--slate-bg)',
          color: 'var(--slate)',
          border: '2px solid var(--border)',
        }
      : syncStatus === 'synced'
      ? {
          background: 'var(--sage-bg)',
          color: 'var(--sage-d)',
          border: '2px solid var(--sage-d)',
        }
      : {
          background: 'var(--honey)',
          color: '#2B2A24',
          border: '2px solid var(--border)',
        };

  return (
    <div className="flex min-h-screen w-full max-w-full overflow-x-clip" style={{ color: 'var(--ink)' }}>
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

        {/* Floating Round Sync Button */}
        <button
          type="button"
          onClick={() => syncNow()}
          title={syncSubText}
          aria-label={`Sync status: ${syncSubText}`}
          className={`my-2 grid h-12 w-12 cursor-pointer place-items-center rounded-full transition-colors active:translate-x-[1px] active:translate-y-[1px] ${
            syncing ? 'sk-spin' : ''
          }`}
          style={{
            ...syncBtnStyle,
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
          {syncStatus === 'offline'
            ? 'Offline'
            : syncStatus === 'syncing'
            ? 'Sync…'
            : pendingCount > 0
            ? `${pendingCount} wait`
            : 'Synced'}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="relative mx-auto flex w-full max-w-[1140px] flex-col gap-2 px-3 pb-2.5 pt-3.5 sm:px-4 md:flex-row md:items-center md:justify-between md:gap-3 md:px-8 md:pb-2.5 md:pt-4">
          <div className="flex w-full items-center justify-between gap-2 md:w-auto md:flex-1 md:items-center">
            <div className="min-w-0">
              {headerLeft ? (
                headerLeft
              ) : isDashboard ? (
                <>
                  <h1 className="cursive text-[28px] leading-[1.1] md:truncate md:text-[34px] md:leading-[1.06]">
                    <span>{getGreetingPhrase()},</span>{' '}
                    <span className="inline-flex items-baseline gap-2 whitespace-nowrap">
                      <span>{firstName}</span>
                      <span
                        className="hidden font-sans text-[11.5px] font-medium tracking-normal max-[380px]:inline"
                        style={{ color: 'var(--muted)' }}
                      >
                        {new Date().toLocaleDateString('en-US', {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    </span>
                  </h1>
                  <p className="mt-0.5 block truncate text-[11.5px] font-medium max-[380px]:hidden" style={{ color: 'var(--muted)' }}>
                    {new Date().toLocaleDateString('en-US', {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </p>
                </>
              ) : (
                <>
                  <h1 className="serif whitespace-nowrap text-[18px] leading-[1.12] sm:text-[21px] md:text-[24px]">{title}</h1>
                  <p className="mt-0.5 truncate text-[11px] font-medium sm:text-[11.5px]" style={{ color: 'var(--muted)' }}>
                    {new Date().toLocaleDateString('en-US', {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </p>
                </>
              )}
            </div>

            {/* Compact mobile-only utility group aligned directly opposite the greeting */}
            <div className="flex shrink-0 items-center gap-1 pt-0.5 sm:gap-1.5 md:hidden">
              {headerActions}
              {activeSemesters.length > 0 && (
                <select
                  value={activeSemId}
                  onChange={(e) => selectSemester(e.target.value)}
                  aria-label="Semester"
                  className="sk-input max-w-[78px] cursor-pointer truncate px-1 py-1 text-[11px] font-bold sm:max-w-[104px] sm:px-1.5 sm:text-[11.5px]"
                  style={{
                    background: 'var(--sage-bg)',
                    color: 'var(--sage-d)',
                    border: '1.6px solid var(--border)',
                    boxShadow: 'var(--shadow-sm)',
                  }}
                >
                  {activeSemesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                className="grid h-7 w-7 cursor-pointer place-items-center rounded-full transition-transform active:translate-x-[1px] active:translate-y-[1px] sm:h-8 sm:w-8"
                style={{
                  background: 'var(--surface)',
                  border: '1.8px solid var(--border)',
                  boxShadow: 'var(--shadow-sm)',
                  color: 'var(--ink)',
                }}
              >
                {theme === 'dark' ? (
                  <Sun className="h-[14px] w-[14px] sm:h-[15px] sm:w-[15px]" />
                ) : (
                  <Moon className="h-[14px] w-[14px] sm:h-[15px] sm:w-[15px]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => navigate('/profile')}
                aria-label="Open profile settings"
                className="serif grid h-7 w-7 cursor-pointer place-items-center rounded-full text-[11px] font-bold transition-transform active:translate-x-[1px] active:translate-y-[1px] sm:h-8 sm:w-8 sm:text-[12px]"
                style={{
                  background: 'var(--honey-bg)',
                  color: theme === 'dark' ? 'var(--honey-ink)' : '#2B2A24',
                  border: '1.8px solid var(--border)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                {initials}
              </button>
            </div>
          </div>

          <div className="flex w-full items-center justify-between gap-2 empty:hidden md:w-auto md:shrink-0 md:justify-end">
            <div className="flex min-w-0 items-center gap-1.5">
              {headerRightExtra}
            </div>
            <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
              <MascotMoodBadge
                percentage={overall.percentage}
                hasData={overall.hasData}
                target={defaultTarget}
              />

              {headerActions && (
                <div className="hidden shrink-0 items-center gap-1.5 md:flex">
                  {headerActions}
                </div>
              )}

              {activeSemesters.length > 0 && (
                <select
                  value={activeSemId}
                  onChange={(e) => selectSemester(e.target.value)}
                  aria-label="Semester"
                  className="sk-input hidden max-w-[170px] cursor-pointer truncate px-2.5 py-1.5 text-[12.5px] font-bold md:block"
                  style={{
                    background: 'var(--sage-bg)',
                    color: 'var(--sage-d)',
                    border: '1.8px solid var(--border)',
                    boxShadow: 'var(--shadow-sm)',
                  }}
                >
                  {activeSemesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                className="hidden h-9 w-9 cursor-pointer place-items-center rounded-full transition-transform active:translate-x-[1px] active:translate-y-[1px] md:grid"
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

              <button
                type="button"
                onClick={() => navigate('/profile')}
                aria-label="Open profile settings"
                className="serif hidden h-9 w-9 cursor-pointer place-items-center rounded-full text-[13px] font-bold transition-transform active:translate-x-[1px] active:translate-y-[1px] md:grid"
                style={{
                  background: 'var(--honey-bg)',
                  color: theme === 'dark' ? 'var(--honey-ink)' : '#2B2A24',
                  border: '2px solid var(--border)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                {initials}
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-[1140px] flex-1 px-3 pb-0 pt-2 sm:px-4 md:px-8 md:pb-12">
          {children}
          <div
            aria-hidden="true"
            className="w-full shrink-0 md:hidden"
            style={{ height: 'calc(128px + env(safe-area-inset-bottom, 0px))' }}
          />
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
            aria-label={`Sync status: ${syncSubText}`}
            className={`absolute -top-[22px] left-1/2 grid h-[56px] w-[56px] -translate-x-1/2 cursor-pointer place-items-center rounded-full transition-colors active:translate-y-[1px] ${
              syncing ? 'sk-spin' : ''
            }`}
            style={{
              ...syncBtnStyle,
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
