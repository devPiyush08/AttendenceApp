import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Archive,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  LogOut,
  MoreVertical,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Star,
  Upload,
  User,
} from 'lucide-react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { checkForUpdates, type RemoteVersionManifest } from '../lib/updater';
import { UpdateModal } from '../components/UpdateModal';
import { AppShell } from '../components/AppShell';
import { InfoButton } from '../components/SketchbookPrimitives';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { SemesterDialog } from '../components/SemesterDialog';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { useSketchbookData } from '../contexts/SketchbookDataContext';
import { isAndroidApp } from '../lib/platform';
import {
  checkNativeAlarmPermissions,
  type NativeAlarmPermissions,
  openNativeAlarmSettings,
} from '../lib/nativeAlarm';
import {
  getReminderMode,
  scheduleDailyReminder,
  setReminderMode,
  type ReminderMode,
} from '../lib/notifications';
import {
  buildSketchBackupJson,
  buildSketchExportCsv,
  downloadTextFile,
  formatTime12h,
  getDaysUntilBinExpiry,
  getInitials,
  MAX_SEMESTER_NAME_LEN,
  Semester,
  toIsoDate,
} from '../lib/sketchbook';

type ProfileSection =
  | 'menu'
  | 'personal'
  | 'backup'
  | 'sync'
  | 'appearance'
  | 'reminders'
  | 'semesters';

interface ProfileProps {
  onReplayIntro?: () => void;
}

export default function Profile({ onReplayIntro }: ProfileProps) {
  const { user, profile, defaultTarget, savePreferences, signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();
  const {
    semesters,
    allSubjects,
    allSessions,
    allCalItems,
    activeSemId,
    activeSemester,
    unassignedSubjectsCount,
    pendingCount,
    syncing,
    lastSyncedLabel,
    syncNow,
    createSemester,
    updateSemester,
    selectSemester,
    renameSemester,
    updateSemesterStatus,
    deleteSemesterPermanently,
    deleteUnassignedSubjects,
    fetchSessionsForSemester,
    fetchFullExportData,
    importBackupJson,
  } = useSketchbookData();

  const [searchParams, setSearchParams] = useSearchParams();
  const initialSectionParam = searchParams.get('section') as ProfileSection | null;
  const validSections: ProfileSection[] = [
    'menu',
    'personal',
    'backup',
    'sync',
    'appearance',
    'reminders',
    'semesters',
  ];
  const [section, setSection] = useState<ProfileSection>(
    initialSectionParam && validSections.includes(initialSectionParam) ? initialSectionParam : 'menu'
  );
  const [androidPerms, setAndroidPerms] = useState<NativeAlarmPermissions | null>(null);

  useEffect(() => {
    if (!isAndroidApp() || section !== 'reminders') return;
    let active = true;
    const refresh = () => {
      checkNativeAlarmPermissions().then((p) => {
        if (active) setAndroidPerms(p);
      });
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [section]);
  const [fullName, setFullName] = useState(profile.fullName || user?.displayName || '');
  const [institute, setInstitute] = useState(profile.institute || '');
  const [branch, setBranch] = useState(profile.branch || '');
  const [targetVal, setTargetVal] = useState(String(defaultTarget));
  const [personalError, setPersonalError] = useState<string | null>(null);
  const [personalDirty, setPersonalDirty] = useState(false);
  const [savingPersonal, setSavingPersonal] = useState(false);

  const [reminderTimeInput, setReminderTimeInput] = useState(profile.reminderTime || '20:00');
  const [reminderMode, setReminderModeState] = useState<ReminderMode>(() => getReminderMode());
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  useEffect(() => {
    setReminderTimeInput(profile.reminderTime || '20:00');
  }, [profile.reminderTime]);

  // Hydrate Personal Info inputs once AuthContext finishes loading (fixes deep-link /profile?section=personal)
  useEffect(() => {
    if (personalDirty) return;
    setFullName(profile.fullName || user?.displayName || '');
    setInstitute(profile.institute || '');
    setBranch(profile.branch || '');
    setTargetVal(String(defaultTarget));
  }, [profile.fullName, profile.institute, profile.branch, defaultTarget, user?.displayName, personalDirty]);

  useEffect(() => {
    const param = searchParams.get('section') as ProfileSection | null;
    const next: ProfileSection =
      param && validSections.includes(param) ? param : 'menu';
    if (next !== section) {
      setSection(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const navigateSection = (next: ProfileSection) => {
    setSection(next);
    if (next === 'menu') {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ section: next }, { replace: true });
    }
  };

  const [openMenuSemId, setOpenMenuSemId] = useState<string | null>(null);
  const [newSemOpen, setNewSemOpen] = useState(false);
  const [newSemName, setNewSemName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [editingSemester, setEditingSemester] = useState<(typeof semesters)[number] | null>(null);
  const [editingSemSessions, setEditingSemSessions] = useState<typeof allSessions>([]);
  const [renameText, setRenameText] = useState('');

  useEffect(() => {
    if (!editingSemester) {
      setEditingSemSessions([]);
      return;
    }
    if (editingSemester.id === activeSemId) {
      setEditingSemSessions(allSessions);
      return;
    }
    let cancelled = false;
    fetchSessionsForSemester(editingSemester.id)
      .then((list) => {
        if (!cancelled) setEditingSemSessions(list);
      })
      .catch(() => {
        if (!cancelled) setEditingSemSessions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [editingSemester, activeSemId, allSessions, fetchSessionsForSemester]);
  const [confirmDeleteSem, setConfirmDeleteSem] = useState<Semester | null>(null);
  const [confirmCleanUnassigned, setConfirmCleanUnassigned] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<{
    data: unknown;
    semesters: number;
    subjects: number;
    sessions: number;
    calItems: number;
  } | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportingJson, setExportingJson] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const listedSems = semesters.filter((s) => s.status !== 'bin');
  const binnedSems = semesters.filter((s) => s.status === 'bin');

  const initials = getInitials(profile.fullName || user?.displayName || '', user?.email);

  const openPersonal = () => {
    setFullName(profile.fullName || user?.displayName || '');
    setInstitute(profile.institute || '');
    setBranch(profile.branch || '');
    setTargetVal(String(defaultTarget));
    setPersonalError(null);
    setPersonalDirty(false);
    navigateSection('personal');
  };

  const handleSavePersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedTarget = targetVal.trim() === '' ? NaN : Number(targetVal);
    if (!Number.isFinite(parsedTarget) || parsedTarget < 1 || parsedTarget > 100) {
      setPersonalError('Default attendance goal must be between 1 and 100.');
      return;
    }
    setPersonalError(null);
    setSavingPersonal(true);
    try {
      await savePreferences({
        fullName,
        institute,
        branch,
        defaultTarget: Math.round(parsedTarget),
      });
      setPersonalDirty(false);
      showToast({ message: 'Profile saved' });
    } catch {
      showToast({ message: 'Could not save profile. Please try again.' });
    } finally {
      setSavingPersonal(false);
    }
  };

  const handleExportCsv = async () => {
    if (exportingCsv) return;
    setExportingCsv(true);
    try {
      const full = await fetchFullExportData();
      const csv = buildSketchExportCsv(full.subjects, full.sessions, full.semesters);
      downloadTextFile(
        `attendance_${toIsoDate(new Date())}.csv`,
        csv,
        'text/csv;charset=utf-8'
      );
      showToast({ message: 'CSV exported (full active & archived history)' });
    } catch {
      showToast({ message: 'Could not export CSV. Please try again.' });
    } finally {
      setExportingCsv(false);
    }
  };

  const handleExportJson = async () => {
    if (exportingJson) return;
    setExportingJson(true);
    try {
      const full = await fetchFullExportData();
      const json = buildSketchBackupJson(full);
      downloadTextFile(
        `attendance_backup_${toIsoDate(new Date())}.json`,
        json,
        'application/json'
      );
      showToast({ message: 'JSON backup downloaded' });
    } catch {
      showToast({ message: 'Could not create backup. Please try again.' });
    } finally {
      setExportingJson(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Invalid JSON');
      }
      const obj = parsed as Record<string, unknown>;
      setPendingRestore({
        data: parsed,
        semesters: Array.isArray(obj.semesters) ? obj.semesters.length : 0,
        subjects: Array.isArray(obj.subjects) ? obj.subjects.length : 0,
        sessions: Array.isArray(obj.sessions) ? obj.sessions.length : 0,
        calItems: Array.isArray(obj.calItems) ? obj.calItems.length : 0,
      });
    } catch {
      showToast({ message: 'Invalid backup file. Please select a JSON export.' });
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setRestoring(true);
    try {
      const counts = await importBackupJson(pendingRestore.data);
      setPendingRestore(null);
      showToast({
        message: `Restored ${counts.subjects} subjects & ${counts.sessions} sessions`,
      });
    } catch {
      showToast({ message: 'Could not restore backup file.' });
    } finally {
      setRestoring(false);
    }
  };

  const _handleCreateSemester = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSemName.trim()) return;
    await createSemester(newSemName);
    setNewSemName('');
    setNewSemOpen(false);
    showToast({ message: 'Semester created' });
  };
  void _handleCreateSemester;

  return (
    <AppShell
      title="Profile"
      subtitle={
        section === 'menu'
          ? 'Account, semesters, backups & sync'
          : section === 'personal'
          ? 'Personal Info'
          : section === 'backup'
          ? 'Export & Backup'
          : section === 'sync'
          ? 'Sync'
          : section === 'appearance'
          ? 'Appearance'
          : section === 'reminders'
          ? 'Reminders'
          : 'Semesters'
      }
    >
      <div className="mx-auto flex max-w-[680px] flex-col gap-[15px]">
        {section !== 'menu' && (
          <button
            type="button"
            onClick={() => navigateSection('menu')}
            className="inline-flex w-fit cursor-pointer items-center gap-1 border-0 bg-transparent px-0 py-1 text-[13px] font-bold"
            style={{ color: 'var(--sage-d)' }}
          >
            <ChevronLeft className="h-4 w-4" />
            Back to Profile
          </button>
        )}

        {section === 'menu' && (
          <>
            {/* Hero Profile Card */}
            <section className="sk-card flex flex-wrap items-center gap-4">
              <div
                className="serif grid h-14 w-14 shrink-0 place-items-center rounded-full text-[22px] font-bold"
                style={{
                  background: 'var(--honey-bg)',
                  color: theme === 'dark' ? 'var(--honey-ink)' : '#2B2A24',
                  border: '2px solid var(--border)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                {initials}
              </div>
              <div className="min-w-[160px] flex-1">
                <h2 className="serif text-[20px] leading-tight">
                  {profile.fullName || user?.displayName || 'Student'}
                </h2>
                <p className="truncate text-[12.5px]" style={{ color: 'var(--muted)' }}>
                  {user?.email}
                </p>
                {(profile.institute || profile.branch) && (
                  <p className="mt-0.5 text-[11.5px] font-semibold" style={{ color: 'var(--sage-d)' }}>
                    {[profile.institute, profile.branch].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={signOut}
                className="sk-btn inline-flex items-center gap-1.5 px-3 py-2 text-[12px]"
                style={{ color: 'var(--terra)' }}
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </section>

            {/* Google-Style Hierarchical Menu */}
            <section className="sk-card flex flex-col">
              {[
                {
                  id: 'personal' as ProfileSection,
                  icon: <User className="h-[18px] w-[18px]" />,
                  title: 'Personal Info',
                  desc: `Name, institute, branch & ${defaultTarget}% target`,
                },
                {
                  id: 'backup' as ProfileSection,
                  icon: <Download className="h-[18px] w-[18px]" />,
                  title: 'Export & Backup',
                  desc: 'CSV report, JSON backup & restore',
                },
                {
                  id: 'sync' as ProfileSection,
                  icon: <RefreshCw className="h-[18px] w-[18px]" />,
                  title: 'Sync',
                  desc: `${pendingCount > 0 ? `${pendingCount} waiting` : 'All synced'} · Cloud & offline mode`,
                },
                {
                  id: 'appearance' as ProfileSection,
                  icon: <Palette className="h-[18px] w-[18px]" />,
                  title: 'Appearance',
                  desc: `${theme === 'dark' ? 'Twilight Dark' : 'Sketchbook Light'} · Sound & intro`,
                },
                {
                  id: 'reminders' as ProfileSection,
                  icon: <Bell className="h-[18px] w-[18px]" />,
                  title: 'Reminders',
                  desc: profile.dailyReminder
                    ? `Daily at ${formatTime12h(profile.reminderTime || '20:00')}`
                    : 'Off · Optional daily notification',
                },
                {
                  id: 'semesters' as ProfileSection,
                  icon: <Archive className="h-[18px] w-[18px]" />,
                  title: 'Semesters',
                  desc: activeSemester
                    ? `${activeSemester.name} · ${listedSems.length} total`
                    : 'No semesters yet — tap to add',
                },
              ].map((row, idx, arr) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => (row.id === 'personal' ? openPersonal() : navigateSection(row.id))}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 py-3.5 text-left transition-opacity hover:opacity-80"
                  style={{
                    borderTop: idx === 0 ? 'none' : '1px dashed var(--border-soft)',
                    paddingTop: idx === 0 ? 4 : 14,
                    paddingBottom: idx === arr.length - 1 ? 4 : 14,
                  }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[11px]"
                      style={{
                        background: 'var(--surface-2)',
                        border: '1.5px solid var(--border)',
                        color: 'var(--ink)',
                      }}
                    >
                      {row.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[14px] font-bold">{row.title}</div>
                      <div className="truncate text-[12px]" style={{ color: 'var(--muted)' }}>
                        {row.desc}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--muted)' }} />
                </button>
              ))}
            </section>
          </>
        )}

        {section === 'personal' && (
          <form onSubmit={handleSavePersonal} className="sk-card flex flex-col gap-3.5">
            <h2 className="serif text-[18px]">Personal Information</h2>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Full Name
              </span>
              <input
                type="text"
                value={fullName}
                onChange={(e) => {
                  setPersonalDirty(true);
                  setFullName(e.target.value);
                }}
                maxLength={100}
                className="sk-input px-3 py-2 text-[13px] font-medium"
                placeholder="Your name"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Institute / College
              </span>
              <input
                type="text"
                value={institute}
                onChange={(e) => {
                  setPersonalDirty(true);
                  setInstitute(e.target.value);
                }}
                maxLength={120}
                className="sk-input px-3 py-2 text-[13px]"
                placeholder="e.g. National Institute of Technology"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Branch / Major
              </span>
              <input
                type="text"
                value={branch}
                onChange={(e) => {
                  setPersonalDirty(true);
                  setBranch(e.target.value);
                }}
                maxLength={100}
                className="sk-input px-3 py-2 text-[13px]"
                placeholder="e.g. Computer Science"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Default Attendance Goal (%)
              </span>
              <input
                type="number"
                min={1}
                max={100}
                value={targetVal}
                onChange={(e) => {
                  setPersonalDirty(true);
                  setTargetVal(e.target.value);
                  if (personalError) setPersonalError(null);
                }}
                className="sk-input tabular w-32 px-3 py-2 text-[13px] font-bold"
                required
              />
              {personalError && (
                <span className="text-[11.5px] font-semibold" style={{ color: 'var(--terra)' }}>
                  {personalError}
                </span>
              )}
            </label>
            <div className="pt-1">
              <button
                type="submit"
                disabled={savingPersonal}
                className="sk-btn sk-btn-sage px-5 py-2.5 text-[13px]"
              >
                {savingPersonal ? 'Saving…' : 'Save Personal Info'}
              </button>
            </div>
          </form>
        )}

        {section === 'backup' && (
          <section className="sk-card flex flex-col">
            <h2 className="serif mb-2 text-[18px]">Export & Backup</h2>
            <div className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <div className="text-[13.5px] font-bold">Export CSV Report</div>
                <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                  Full spreadsheet report with Semester & Type columns (excludes binned semesters)
                </p>
              </div>
              <button
                type="button"
                disabled={exportingCsv}
                onClick={handleExportCsv}
                className="sk-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px]"
              >
                <Download className="h-3.5 w-3.5" />
                {exportingCsv ? 'Exporting…' : 'Export CSV'}
              </button>
            </div>

            <div
              className="flex flex-wrap items-center justify-between gap-3 py-3"
              style={{ borderTop: '1px dashed var(--border-soft)' }}
            >
              <div>
                <div className="text-[13.5px] font-bold">Download JSON Backup</div>
                <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                  Full snapshot across all semesters, labs & tasks
                </p>
              </div>
              <button
                type="button"
                disabled={exportingJson}
                onClick={handleExportJson}
                className="sk-btn sk-btn-sage inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px]"
              >
                <Download className="h-3.5 w-3.5" />
                {exportingJson ? 'Backing up…' : 'Backup JSON'}
              </button>
            </div>

            <div
              className="flex flex-wrap items-center justify-between gap-3 py-3"
              style={{ borderTop: '1px dashed var(--border-soft)' }}
            >
              <div>
                <div className="text-[13.5px] font-bold">Restore from JSON</div>
                <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                  Import a previously downloaded backup file
                </p>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="sk-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px]"
              >
                <Upload className="h-3.5 w-3.5" />
                Choose File
              </button>
            </div>
          </section>
        )}

        {section === 'sync' && (
          <section className="sk-card flex flex-col">
            <h2 className="serif mb-2 text-[18px]">Sync</h2>

            <div className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <div className="text-[13.5px] font-bold">Cloud Sync Status</div>
                <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                  {pendingCount > 0 ? `${pendingCount} changes waiting` : 'All caught up'} · Last synced {lastSyncedLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => syncNow()}
                disabled={syncing}
                className={`sk-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px] ${
                  syncing ? 'sk-spin' : ''
                }`}
                style={{ background: 'var(--honey)', color: '#2B2A24' }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {syncing ? 'Syncing…' : 'Sync Now'}
              </button>
            </div>

            <div
              className="flex flex-wrap items-center justify-between gap-3 py-3"
              style={{ borderTop: '1px dashed var(--border-soft)' }}
            >
              <div>
                <div className="text-[13.5px] font-bold">Local Offline Cache</div>
                <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                  Managed automatically in your browser and synced whenever you reconnect
                </p>
              </div>
              <span
                className="rounded-[8px] px-2.5 py-1 text-[11px] font-bold"
                style={{
                  background: 'var(--sage-bg)',
                  color: 'var(--sage-d)',
                  border: '1.2px solid var(--sage-d)',
                }}
              >
                Always On
              </span>
            </div>
          </section>
        )}

        {section === 'appearance' && (
          <section className="sk-card flex flex-col">
            <h2 className="serif mb-2 text-[18px]">Appearance</h2>

            <div className="flex items-center justify-between gap-3 py-3">
              <div>
                <div className="text-[13.5px] font-bold">Twilight Dark Mode</div>
                <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                  Switch between Sketchbook Light & Twilight Dark
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={theme === 'dark'}
                onClick={() => {
                  const next = theme === 'dark' ? 'light' : 'dark';
                  setTheme(next);
                  savePreferences({ theme: next });
                }}
                className={`sk-toggle ${theme === 'dark' ? '' : 'off'}`}
              />
            </div>

            <div
              className="flex items-center justify-between gap-3 py-3"
              style={{ borderTop: '1px dashed var(--border-soft)' }}
            >
              <div>
                <div className="text-[13.5px] font-bold">Intro Sound Chime</div>
                <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                  Soft chime when the mascot crosses 75%
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={profile.chimeEnabled}
                onClick={() => savePreferences({ chimeEnabled: !profile.chimeEnabled })}
                className={`sk-toggle ${profile.chimeEnabled ? '' : 'off'}`}
              />
            </div>

            {onReplayIntro && (
              <div
                className="flex items-center justify-between gap-3 py-3"
                style={{ borderTop: '1px dashed var(--border-soft)' }}
              >
                <div>
                  <div className="text-[13.5px] font-bold">Opening Animation</div>
                  <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                    Replay the 2D sketchbook intro anytime
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onReplayIntro}
                  className="sk-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px]"
                >
                  <Play className="h-3.5 w-3.5" />
                  Replay Intro
                </button>
              </div>
            )}
          </section>
        )}

        {section === 'reminders' && (
          <section className="sk-card flex flex-col gap-1">
            <div className="mb-1 flex items-center gap-2">
              <h2 className="serif text-[18px]">Reminders</h2>
              <InfoButton
                title="Reminder rules"
                text="Attendance and tasks can be updated before or after anytime — this is only a notification reminder. Holidays with nothing scheduled are skipped; holidays with anything scheduled still remind you."
                align="left"
              />
            </div>

            <div
              className="flex items-center justify-between gap-3 py-3"
              style={{ borderTop: '1px dashed var(--border-soft)' }}
            >
              <div>
                <div className="text-[13.5px] font-bold">Reminders</div>
                <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                  Master switch — turn off to cancel all scheduled alerts
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={profile.dailyReminder}
                onClick={() => {
                  const next = !profile.dailyReminder;
                  savePreferences({
                    dailyReminder: next,
                    reminderTime: reminderTimeInput || '20:00',
                    reminderSetupDone: true,
                  });
                  showToast({
                    message: next
                      ? `Reminders enabled · ${formatTime12h(reminderTimeInput || '20:00')}`
                      : 'All reminders turned off',
                  });
                }}
                className={`sk-toggle ${profile.dailyReminder ? '' : 'off'}`}
              />
            </div>

            {profile.dailyReminder && (
              <>
                <div
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                  style={{ borderTop: '1px dashed var(--border-soft)' }}
                >
                  <div>
                    <div className="text-[13.5px] font-bold">Select Reminder</div>
                    <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                      Quiet banner alert at your chosen time, or full-screen alarm with Open App, Snooze 30m &amp; Close.
                    </p>
                  </div>
                  <select
                    value={reminderMode}
                    onChange={async (e) => {
                      const val: ReminderMode =
                        e.target.value === 'alarm' ? 'alarm' : 'notification';
                      setReminderModeState(val);
                      setReminderMode(val);
                      if (profile.dailyReminder) {
                        await scheduleDailyReminder(
                          reminderTimeInput || '20:00',
                          true,
                          val
                        );
                      }
                      const label = val === 'alarm' ? 'Full-screen alarm' : 'Notification';
                      showToast({ message: `Reminder saved · ${label}` });
                    }}
                    className="sk-input px-3 py-1.5 text-[13px] font-bold"
                  >
                    <option value="notification">Notification</option>
                    <option value="alarm">Full-screen alarm</option>
                  </select>
                </div>

                <div
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                  style={{ borderTop: '1px dashed var(--border-soft)' }}
                >
                  <div>
                    <div className="text-[13.5px] font-bold">Reminder Time</div>
                    <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                      Updates automatically when changed
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      value={reminderTimeInput}
                      onChange={async (e) => {
                        const val = e.target.value || '20:00';
                        setReminderTimeInput(val);
                        await savePreferences({
                          reminderTime: val,
                          reminderSetupDone: true,
                        });
                        if (profile.dailyReminder) {
                          await scheduleDailyReminder(val, true, reminderMode);
                        }
                        showToast({
                          message: `Reminder updated to ${formatTime12h(val)}`,
                        });
                      }}
                      className="sk-input px-3 py-1.5 text-[13px] font-bold"
                    />
                    <span
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full"
                      style={{
                        background: 'var(--sage-bg)',
                        color: 'var(--sage-d)',
                        border: '1.2px solid var(--sage-d)',
                      }}
                      title="Saved"
                      aria-label="Saved"
                    >
                      <Check className="h-3.5 w-3.5" strokeWidth={2.8} />
                    </span>
                  </div>
                </div>
              </>
            )}

            {isAndroidApp() && androidPerms && (() => {
              const permItems = [
                {
                  key: 'notifications' as const,
                  label: 'Notifications',
                  ok: androidPerms.notifications,
                },
                {
                  key: 'exactAlarm' as const,
                  label: 'Exact Alarms',
                  ok: androidPerms.exactAlarm,
                },
                ...(reminderMode === 'alarm'
                  ? [
                      {
                        key: 'fullScreenIntent' as const,
                        label: 'Full-Screen Alarm',
                        ok: androidPerms.fullScreenIntent,
                      },
                    ]
                  : []),
              ];
              return (
                <div
                  className="flex flex-col pt-3"
                  style={{ borderTop: '1px dashed var(--border-soft)' }}
                >
                  <div
                    className="mb-1 text-[11px] font-bold uppercase tracking-wider"
                    style={{ color: 'var(--muted)' }}
                  >
                    Permissions
                  </div>
                  {permItems.map((perm, idx) => (
                    <div
                      key={perm.key}
                      className="flex items-center justify-between gap-2 py-2"
                      style={{
                        borderTop: idx === 0 ? 'none' : '1px dashed var(--border-soft)',
                      }}
                    >
                      <span className="text-[13px] font-semibold">{perm.label}</span>
                      {perm.ok ? (
                        <span className="sk-mini-tag sk-mini-P shrink-0">Allowed</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openNativeAlarmSettings(perm.key)}
                          className="sk-btn shrink-0 px-2.5 py-1 text-[11.5px]"
                          style={{ background: 'var(--honey-bg)', color: 'var(--honey-ink)' }}
                        >
                          Allow
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              );
            })()}

            {!Capacitor.isNativePlatform() && (
            <div
              className="flex flex-wrap items-center justify-between gap-3 py-3"
              style={{ borderTop: '1px dashed var(--border-soft)' }}
            >
              <div>
                <div className="text-[13.5px] font-bold">Browser Notifications</div>
                <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                  {notifPermission === 'granted'
                    ? 'Allowed — notifications can pop up while the app is open'
                    : notifPermission === 'denied'
                    ? 'Blocked in browser — in-app toast alerts will be used instead'
                    : notifPermission === 'unsupported'
                    ? 'Not available here — in-app toast alerts will be used instead'
                    : 'Allow notifications for native desktop/mobile alerts'}
                </p>
              </div>
              {notifPermission === 'default' && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      if (!('Notification' in window)) {
                        setNotifPermission('unsupported');
                        return;
                      }
                      const res = await Notification.requestPermission();
                      setNotifPermission(res);
                      showToast({
                        message:
                          res === 'granted'
                            ? 'Browser notifications enabled'
                            : 'Using in-app reminder alerts',
                      });
                    } catch {
                      setNotifPermission('unsupported');
                      showToast({ message: 'Using in-app reminder alerts' });
                    }
                  }}
                  className="sk-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px]"
                  style={{ background: 'var(--honey-bg)', color: 'var(--honey-ink)' }}
                >
                  <Bell className="h-3.5 w-3.5" />
                  Allow Alerts
                </button>
              )}
              {notifPermission === 'granted' && (
                <span
                  className="rounded-md px-2.5 py-1 text-[11px] font-bold"
                  style={{ background: 'var(--sage-bg)', color: 'var(--sage-d)' }}
                >
                  Enabled
                </span>
              )}
            </div>
            )}
          </section>
        )}

        {section === 'semesters' && (
          <section className="sk-card flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="serif text-[19px]">Semesters</h2>
                <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                  Tap any semester to select it
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewSemOpen(true)}
                className="sk-btn sk-btn-sage inline-flex items-center gap-1 px-3 py-2 text-[12px]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Semester
              </button>
            </div>

            {listedSems.length === 0 ? (
              <div className="py-4 text-center">
                <p className="text-[13px]" style={{ color: 'var(--muted)' }}>
                  No semesters yet. Add your first semester to start organizing subjects.
                </p>
                <button
                  type="button"
                  onClick={() => setNewSemOpen(true)}
                  className="sk-dashed-btn mt-3 w-full"
                >
                  + Add First Semester
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {listedSems.map((s) => {
                  const isSelected = s.id === activeSemId;
                  const subjectCount = allSubjects.filter((subj) => subj.semId === s.id).length;
                  const menuOpen = openMenuSemId === s.id;
                  return (
                    <div
                      key={s.id}
                      onClick={() => selectSemester(s.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          selectSemester(s.id);
                        }
                      }}
                      className="relative flex cursor-pointer items-center justify-between gap-3 rounded-[13px] px-3.5 py-3 transition-all"
                      style={{
                        background: isSelected ? 'var(--sage-bg)' : 'var(--surface-2)',
                        border: isSelected
                          ? '2px solid var(--border)'
                          : '1.5px solid var(--border-soft)',
                        boxShadow: isSelected ? 'var(--shadow-sm)' : 'none',
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="grid h-6 w-6 shrink-0 place-items-center rounded-full"
                          style={{
                            background: isSelected ? 'var(--sage)' : 'var(--surface)',
                            color: isSelected ? 'var(--cream)' : 'var(--ink)',
                            border: '1.5px solid var(--border)',
                          }}
                        >
                          {isSelected && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="serif truncate text-[15.5px] leading-tight">
                              {s.name}
                            </span>
                            {isSelected && (
                              <span
                                className="rounded-md px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wide"
                                style={{
                                  background: 'var(--sage)',
                                  color: 'var(--cream)',
                                }}
                              >
                                Selected
                              </span>
                            )}
                            {s.status === 'archived' && (
                              <span
                                className="rounded-md px-1.5 py-0.5 text-[9.5px] font-bold uppercase"
                                style={{
                                  background: 'var(--slate-bg)',
                                  color: 'var(--slate)',
                                  border: '1px solid var(--border-soft)',
                                }}
                              >
                                Archived
                              </span>
                            )}
                          </div>
                          <div className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                            {subjectCount} {subjectCount === 1 ? 'subject' : 'subjects'}
                          </div>
                        </div>
                      </div>

                      <div
                        className="relative shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setOpenMenuSemId(menuOpen ? null : s.id)}
                          aria-label={`Options for ${s.name}`}
                          className="grid h-8 w-8 cursor-pointer place-items-center rounded-[9px]"
                          style={{
                            background: 'var(--surface)',
                            border: '1.5px solid var(--border-soft)',
                            color: 'var(--ink)',
                          }}
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>

                        {menuOpen && (
                          <>
                            <div
                              className="fixed inset-0 z-20"
                              onClick={() => setOpenMenuSemId(null)}
                              aria-hidden="true"
                            />
                            <div
                              className="absolute right-0 top-10 z-30 flex w-[176px] flex-col gap-0.5 rounded-[12px] p-1.5"
                              style={{
                                background: 'var(--surface)',
                                border: '2px solid var(--border)',
                                boxShadow: 'var(--shadow)',
                              }}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuSemId(null);
                                  setEditingSemester(s);
                                }}
                                className="cursor-pointer rounded-[8px] px-2.5 py-2 text-left text-[12.5px] font-semibold hover:opacity-80"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuSemId(null);
                                  setRenamingId(s.id);
                                  setRenameText(s.name);
                                }}
                                className="cursor-pointer rounded-[8px] px-2.5 py-2 text-left text-[12.5px] font-semibold hover:opacity-80"
                              >
                                Rename
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuSemId(null);
                                  const nextStatus =
                                    s.status === 'archived' ? 'active' : 'archived';
                                  updateSemesterStatus(s.id, nextStatus);
                                  showToast({
                                    message:
                                      nextStatus === 'archived'
                                        ? 'Marked as archived'
                                        : 'Unarchived',
                                  });
                                }}
                                className="cursor-pointer rounded-[8px] px-2.5 py-2 text-left text-[12.5px] font-semibold hover:opacity-80"
                              >
                                {s.status === 'archived' ? 'Unarchive' : 'Archive'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuSemId(null);
                                  updateSemesterStatus(s.id, 'bin');
                                }}
                                className="cursor-pointer rounded-[8px] px-2.5 py-2 text-left text-[12.5px] font-semibold hover:opacity-80"
                                style={{ color: 'var(--terra)' }}
                              >
                                Move to Bin
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {binnedSems.length > 0 && (
              <div style={{ borderTop: '1px dashed var(--border-soft)', paddingTop: 12 }}>
                <h3 className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--terra)' }}>
                  Bin · 30-day retention ({binnedSems.length})
                </h3>
                <div className="mt-2 flex flex-col gap-2">
                  {binnedSems.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 rounded-[10px] px-3 py-2"
                      style={{ background: 'var(--terra-bg)', border: '1.5px solid var(--terra)' }}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold">{s.name}</div>
                        <div className="text-[10.5px]" style={{ color: 'var(--muted)' }}>
                          {getDaysUntilBinExpiry(s.deletedAt)} days left
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateSemesterStatus(s.id, 'active')}
                          className="sk-btn px-2.5 py-1 text-[11px]"
                        >
                          Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSem(s)}
                          className="sk-btn px-2.5 py-1 text-[11px] text-white"
                          style={{ background: 'var(--terra)' }}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {unassignedSubjectsCount > 0 && (
              <div style={{ borderTop: '1px dashed var(--border-soft)', paddingTop: 12 }}>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[11px] px-3 py-2.5" style={{ background: 'var(--surface-2)', border: '1.5px solid var(--border-soft)' }}>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-bold">
                      {unassignedSubjectsCount} old unassigned {unassignedSubjectsCount === 1 ? 'subject' : 'subjects'} hidden
                    </div>
                    <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      From before semesters were added. Clear them to clean up your account.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirmCleanUnassigned(true)}
                    className="sk-btn px-3 py-1.5 text-[11.5px] text-white"
                    style={{ background: 'var(--terra)' }}
                  >
                    Delete old
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {section === 'menu' && (
          <AboutSupportCard
            user={user}
            displayName={profile.fullName || user?.displayName || ''}
            showToast={showToast}
          />
        )}
      </div>

      {/* Add / Edit Semester Modal (with startDate/endDate defaults & range-shrink warning) */}
      <SemesterDialog
        open={newSemOpen || Boolean(editingSemester)}
        onOpenChange={(open) => {
          if (!open) {
            setNewSemOpen(false);
            setEditingSemester(null);
          }
        }}
        initialSemester={editingSemester}
        sessions={editingSemester ? editingSemSessions : allSessions}
        calItems={allCalItems}
        onSave={async (val, options) => {
          if (editingSemester) {
            await updateSemester(editingSemester.id, val, options);
          } else {
            await createSemester(val.name, {
              startDate: val.startDate,
              endDate: val.endDate,
            });
            showToast({ message: `Created "${val.name}"` });
          }
        }}
      />

      {/* Rename Semester Modal */}
      <Dialog open={Boolean(renamingId)} onOpenChange={(o) => !o && setRenamingId(null)}>
        <DialogContent className="sm:max-w-[380px]">
          <DialogHeader>
            <DialogTitle>Rename Semester</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!renamingId || !renameText.trim()) return;
              await renameSemester(renamingId, renameText);
              setRenamingId(null);
              showToast({ message: 'Semester renamed' });
            }}
            className="mt-3 flex flex-col gap-3"
          >
            <input
              type="text"
              value={renameText}
              onChange={(e) => setRenameText(e.target.value)}
              maxLength={MAX_SEMESTER_NAME_LEN}
              className="sk-input px-3 py-2 text-[13px]"
              required
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenamingId(null)}
                className="sk-btn px-4 py-2 text-[12.5px]"
              >
                Cancel
              </button>
              <button type="submit" className="sk-btn sk-btn-sage px-4 py-2 text-[12.5px]">
                Save
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Permanent Semester Delete Confirmation */}
      <Dialog
        open={Boolean(confirmDeleteSem)}
        onOpenChange={(o) => !o && setConfirmDeleteSem(null)}
      >
        <DialogContent className="sm:max-w-[380px]">
          <DialogHeader>
            <DialogTitle>Delete {confirmDeleteSem?.name} permanently?</DialogTitle>
            <DialogDescription>
              This cannot be undone. All subjects, attendance logs, and calendar items inside this semester will be removed.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteSem(null)}
              className="sk-btn px-4 py-2 text-[12.5px]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!confirmDeleteSem) return;
                const semId = confirmDeleteSem.id;
                setConfirmDeleteSem(null);
                await deleteSemesterPermanently(semId);
              }}
              className="sk-btn px-4 py-2 text-[12.5px] text-white"
              style={{ background: 'var(--terra)' }}
            >
              Delete Forever
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Old Unassigned Subjects Confirmation */}
      <Dialog open={confirmCleanUnassigned} onOpenChange={setConfirmCleanUnassigned}>
        <DialogContent className="sm:max-w-[380px]">
          <DialogHeader>
            <DialogTitle>
              Delete {unassignedSubjectsCount} old {unassignedSubjectsCount === 1 ? 'subject' : 'subjects'}?
            </DialogTitle>
            <DialogDescription>
              These hidden subjects and their logs are not linked to any semester. Deleting them cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmCleanUnassigned(false)}
              className="sk-btn px-4 py-2 text-[12.5px]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                setConfirmCleanUnassigned(false);
                await deleteUnassignedSubjects();
              }}
              className="sk-btn px-4 py-2 text-[12.5px] text-white"
              style={{ background: 'var(--terra)' }}
            >
              Delete Old Subjects
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* JSON Restore Preview Confirmation */}
      <Dialog
        open={Boolean(pendingRestore)}
        onOpenChange={(o) => !o && !restoring && setPendingRestore(null)}
      >
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Restore from backup?</DialogTitle>
            <DialogDescription>
              This will merge the records below into your account (existing IDs will be updated).
            </DialogDescription>
          </DialogHeader>
          {pendingRestore && (
            <div
              className="mt-3 grid grid-cols-2 gap-2 rounded-[12px] p-3 text-[12.5px]"
              style={{
                background: 'var(--surface-2)',
                border: '1.5px solid var(--border-soft)',
              }}
            >
              <div>
                <span style={{ color: 'var(--muted)' }}>Semesters:</span>{' '}
                <b className="tabular">{pendingRestore.semesters}</b>
              </div>
              <div>
                <span style={{ color: 'var(--muted)' }}>Subjects:</span>{' '}
                <b className="tabular">{pendingRestore.subjects}</b>
              </div>
              <div>
                <span style={{ color: 'var(--muted)' }}>Sessions:</span>{' '}
                <b className="tabular">{pendingRestore.sessions}</b>
              </div>
              <div>
                <span style={{ color: 'var(--muted)' }}>Calendar items:</span>{' '}
                <b className="tabular">{pendingRestore.calItems}</b>
              </div>
            </div>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              disabled={restoring}
              onClick={() => setPendingRestore(null)}
              className="sk-btn px-4 py-2 text-[12.5px]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={restoring}
              onClick={handleConfirmRestore}
              className="sk-btn sk-btn-sage px-4 py-2 text-[12.5px]"
            >
              {restoring ? 'Restoring…' : 'Restore Backup'}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

function AboutSupportCard({
  user,
  displayName,
  showToast,
}: {
  user: { uid: string; email?: string | null } | null;
  displayName: string;
  showToast: (opts: { message: string }) => void;
}) {
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState('');
  const [existingCreatedAt, setExistingCreatedAt] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [nativeUpdate, setNativeUpdate] = useState<RemoteVersionManifest | null>(null);

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem('openRateUsAfterLogin') === '1') {
        window.sessionStorage.removeItem('openRateUsAfterLogin');
        setFeedbackOpen(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!feedbackOpen || !user) return;
    let cancelled = false;
    getDoc(doc(db, 'reviews', user.uid))
      .then((snap) => {
        if (cancelled || !snap.exists()) return;
        const data = snap.data() as { rating?: number; message?: string; createdAt?: string };
        if (typeof data.rating === 'number' && data.rating >= 1 && data.rating <= 5) {
          setRating(data.rating);
        }
        if (typeof data.message === 'string') {
          setMessage(data.message);
        }
        if (typeof data.createdAt === 'string') {
          setExistingCreatedAt(data.createdAt);
        }
      })
      .catch(() => {
        // Ignore offline/read errors
      });
    return () => {
      cancelled = true;
    };
  }, [feedbackOpen, user]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    void CapApp.getInfo()
      .then((info) => {
        if (info.version) setAppVersion(info.version);
      })
      .catch(() => {});
  }, []);

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (rating < 1 || rating > 5) {
      showToast({ message: 'Please pick a star rating first' });
      return;
    }
    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      await setDoc(doc(db, 'reviews', user.uid), {
        rating,
        message: message.trim().slice(0, 500),
        uid: user.uid,
        displayName: displayName || user.email || 'Anonymous',
        createdAt: existingCreatedAt || nowIso,
        updatedAt: nowIso,
      });
      setExistingCreatedAt(existingCreatedAt || nowIso);
      setFeedbackOpen(false);
      showToast({ message: 'Thanks for your feedback!' });
    } catch {
      showToast({ message: 'Could not save feedback right now' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckUpdates = async () => {
    if (!Capacitor.isNativePlatform()) {
      showToast({ message: 'Up to date' });
      return;
    }
    setCheckingUpdate(true);
    try {
      const result = await checkForUpdates();
      if (result.kind === 'native') {
        setNativeUpdate(result.manifest);
      } else if (result.kind === 'ota-staged') {
        showToast({ message: `Update ${result.version} ready · restart to apply` });
      } else {
        showToast({ message: 'Up to date' });
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <>
      <section className="sk-card flex flex-col">
        <h2 className="serif mb-1 text-[17px]">About &amp; Support</h2>

        <div className="flex items-center justify-between gap-3 py-2.5">
          <div>
            <div className="text-[13.5px] font-bold">Rate us &amp; Feedback</div>
            <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
              Share a quick rating or suggestion
            </p>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackOpen(true)}
            className="sk-btn inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-[12px]"
          >
            <Star className="h-3.5 w-3.5" style={{ color: 'var(--honey)' }} />
            Rate us &amp; Feedback
          </button>
        </div>

        <div
          className="flex items-center justify-between gap-3 py-2.5"
          style={{ borderTop: '1px dashed var(--border-soft)' }}
        >
          <div>
            <div className="text-[13.5px] font-bold">Star on GitHub</div>
            <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
              devPiyush08/AttendenceApp
            </p>
          </div>
          <a
            href="https://github.com/devPiyush08/AttendenceApp"
            target="_blank"
            rel="noopener noreferrer"
            className="sk-btn inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-[12px] no-underline"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            GitHub
          </a>
        </div>

        <div
          className="flex items-center justify-between gap-3 py-2.5"
          style={{ borderTop: '1px dashed var(--border-soft)' }}
        >
          <div>
            <div className="text-[13.5px] font-bold">App Version</div>
            <p className="tabular text-[11.5px]" style={{ color: 'var(--muted)' }}>
              v{appVersion}
            </p>
          </div>
          <button
            type="button"
            disabled={checkingUpdate}
            onClick={handleCheckUpdates}
            className="sk-btn inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-[12px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? 'sk-spin' : ''}`} />
            {checkingUpdate ? 'Checking…' : 'Check for Updates'}
          </button>
        </div>
      </section>

      <Dialog open={feedbackOpen} onOpenChange={setFeedbackOpen}>
        <DialogContent className="sm:max-w-[380px]">
          <DialogHeader>
            <DialogTitle className="serif text-[19px]">Rate us &amp; Feedback</DialogTitle>
            <DialogDescription>
              Tap a star and optionally leave a short note.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitFeedback} className="mt-3 flex flex-col gap-3">
            <div className="flex items-center justify-center gap-2 py-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRating(n)}
                  aria-label={`Rate ${n} ${n === 1 ? 'star' : 'stars'}`}
                  className="cursor-pointer border-0 bg-transparent p-1 transition-transform active:scale-90"
                >
                  <Star
                    className="h-7 w-7"
                    style={{
                      color: n <= rating ? 'var(--honey)' : 'var(--border-soft)',
                      fill: n <= rating ? 'var(--honey)' : 'transparent',
                    }}
                  />
                </button>
              ))}
            </div>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Optional review or suggestion…"
              className="sk-input w-full resize-none px-3 py-2 text-[13px]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFeedbackOpen(false)}
                className="sk-btn px-4 py-2 text-[12.5px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || rating < 1}
                className="sk-btn sk-btn-sage px-4 py-2 text-[12.5px]"
              >
                {submitting ? 'Saving…' : 'Submit'}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <UpdateModal manifest={nativeUpdate} onDismiss={() => setNativeUpdate(null)} />
    </>
  );
}
