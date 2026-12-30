import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  waitForPendingWrites,
  where,
  writeBatch,
  deleteField,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import {
  buildRegularSessionKey,
  CalItem,
  CalItemKind,
  DAYS,
  isValidFirestoreId,
  MAX_CAL_SUBTITLE_LEN,
  MAX_CAL_TITLE_LEN,
  MAX_IMPORT_ITEMS,
  MAX_NOTE_LEN,
  MAX_ROOM_LEN,
  MAX_SEMESTER_NAME_LEN,
  MAX_SLOTS_PER_SUBJECT,
  MAX_SUBJECT_CODE_LEN,
  MAX_SUBJECT_NAME_LEN,
  MAX_TASK_DATE_LIST,
  ScheduleSlot,
  Semester,
  SemesterStatus,
  Session,
  SessionStatus,
  SessionType,
  Subject,
  SubjectComponent,
  toIsoDate,
  toMonDayIndex,
  parseIsoDate,
  WORKING_DAY_OVERRIDE_SUBTITLE,
} from '../lib/sketchbook';

export type SyncStatus = 'offline' | 'syncing' | 'unsynced' | 'synced';

interface SketchbookDataContextType {
  semesters: Semester[];
  activeSemesters: Semester[];
  allSubjects: Subject[];
  subjects: Subject[];
  allSessions: Session[];
  sessions: Session[];
  allCalItems: CalItem[];
  calItems: CalItem[];
  activeSemId: string;
  activeSemester: Semester | null;
  unassignedSubjectsCount: number;
  dataLoading: boolean;
  syncing: boolean;
  isOnline: boolean;
  syncStatus: SyncStatus;
  pendingCount: number;
  lastSyncedLabel: string;
  // Semester actions
  createSemester: (
    name: string,
    dates?: { startDate?: string; endDate?: string }
  ) => Promise<string | null>;
  updateSemester: (
    semId: string,
    patch: { name?: string; startDate?: string; endDate?: string }
  ) => Promise<void>;
  selectSemester: (semId: string) => Promise<void>;
  renameSemester: (semId: string, name: string) => Promise<void>;
  updateSemesterStatus: (semId: string, status: SemesterStatus) => Promise<void>;
  deleteSemesterPermanently: (semId: string) => Promise<void>;
  deleteUnassignedSubjects: () => Promise<void>;
  // Subject actions
  addSubject: (input: {
    name: string;
    code?: string;
    semId?: string;
    targetPercentage: number;
    baseA: number;
    baseT: number;
    schedule: ScheduleSlot[];
    components?: SubjectComponent[];
    separateOnDashboard?: boolean;
  }) => Promise<string | null>;
  updateSubject: (
    subjectId: string,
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
    }
  ) => Promise<void>;
  deleteSubject: (subjectId: string) => Promise<void>;
  // Session actions
  markRegularSession: (input: {
    subjectId: string;
    date: string;
    timeSlot: string;
    status: SessionStatus;
    component?: SubjectComponent;
    note?: string;
  }) => Promise<void>;
  addExtraSession: (input: {
    id?: string;
    subjectId: string;
    date: string;
    timeSlot: string;
    endTime?: string;
    room?: string;
    type?: SessionType;
    component?: SubjectComponent;
    status: SessionStatus;
    notify?: boolean;
    note?: string;
  }) => Promise<void>;
  updateSession: (
    sessionId: string,
    updates: {
      date?: string;
      timeSlot?: string;
      endTime?: string;
      room?: string;
      type?: SessionType;
      component?: SubjectComponent;
      status?: SessionStatus;
      notify?: boolean;
      note?: string;
    }
  ) => Promise<void>;
  deleteSession: (sessionId: string) => Promise<void>;
  addSlotToSubject: (subjectId: string, slot: ScheduleSlot) => Promise<void>;
  removeSlotFromSubject: (subjectId: string, day: number, startTime: string) => Promise<void>;
  saveDaySchedule: (day: number, slotsBySubjectId: Record<string, ScheduleSlot[]>) => Promise<void>;
  // Calendar Lab/Task/Holiday actions
  addCalItem: (input: {
    kind: CalItemKind;
    title: string;
    subtitle?: string;
    day: number;
    date?: string;
    timeSlot: string;
    notify?: boolean;
    isTemplate?: boolean;
  }) => Promise<void>;
  updateCalItem: (
    itemId: string,
    updates: {
      kind: CalItemKind;
      title: string;
      subtitle?: string;
      day: number;
      date?: string;
      timeSlot: string;
      notify?: boolean;
      isTemplate?: boolean;
    }
  ) => Promise<void>;
  toggleCalItemDone: (itemId: string, dateIso?: string) => Promise<void>;
  skipCalItemDate: (itemId: string, dateIso: string) => Promise<void>;
  deleteCalItem: (itemId: string) => Promise<void>;
  toggleHolidayDate: (dateIso: string) => Promise<void>;
  toggleHolidayDay: (dayIdx: number) => Promise<void>;
  // Sync & Backup
  syncNow: () => Promise<void>;
  fetchFullExportData: () => Promise<{
    semesters: Semester[];
    subjects: Subject[];
    sessions: Session[];
    calItems: CalItem[];
  }>;
  importBackupJson: (raw: unknown) => Promise<{
    semesters: number;
    subjects: number;
    sessions: number;
    calItems: number;
  }>;
}

const SketchbookDataContext = createContext<SketchbookDataContextType | undefined>(undefined);

function cleanSchedule(slots: ScheduleSlot[]): ScheduleSlot[] {
  return slots
    .slice(0, MAX_SLOTS_PER_SUBJECT)
    .filter(
      (s) =>
        typeof s.day === 'number' &&
        s.day >= 0 &&
        s.day <= 6 &&
        typeof s.startTime === 'string' &&
        s.startTime.trim().length > 0 &&
        typeof s.endTime === 'string' &&
        s.endTime.trim().length > 0
    )
    .map((s) => {
      const cleaned: ScheduleSlot = {
        day: Math.round(s.day),
        startTime: s.startTime.trim().slice(0, 10),
        endTime: s.endTime.trim().slice(0, 10),
      };
      const room = (s.room || '').trim().slice(0, MAX_ROOM_LEN);
      if (room) cleaned.room = room;
      if (s.type === 'lab' || s.type === 'class') cleaned.type = s.type;
      return cleaned;
    });
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function formatLastSyncLabel(iso: string): string {
  if (!iso) return 'Ready to sync';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function sanitizeIsoDateList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const val of raw) {
    if (typeof val !== 'string') continue;
    const trimmed = val.trim().slice(0, 20);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out.slice(-MAX_TASK_DATE_LIST);
}

function parseRestoredCreatedAt(raw: unknown): Timestamp | ReturnType<typeof serverTimestamp> {
  // Clamp slightly below local now so minor client clock skew never fails Firestore `createdAt <= request.time`
  const safeMax = Date.now() - 60_000;
  const parseMs = (val: unknown): number | null => {
    if (typeof val === 'string') {
      const ms = Date.parse(val);
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      return val;
    }
    return null;
  };
  const ms = parseMs(raw);
  if (ms !== null && ms <= safeMax) {
    return Timestamp.fromMillis(ms);
  }
  return serverTimestamp();
}

const SYNC_TIMEOUT_MS = 8000;

function lastModifiedStorageKey(uid: string): string {
  return `sam_last_modified_${uid}`;
}

function activeSemStorageKey(uid: string): string {
  return `sam_active_sem_${uid}`;
}

function readStoredString(key: string): string {
  try {
    return window.localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function writeStoredString(key: string, value: string): void {
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      window.setTimeout(() => reject(new Error('Sync timeout')), ms)
    ),
  ]);
}

export function SketchbookDataProvider({ children }: { children: React.ReactNode }) {
  const { user, profile, savePreferences } = useAuth();
  const { showToast } = useToast();

  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [allSubjects, setAllSubjects] = useState<Subject[]>([]);
  const [allSessions, setAllSessions] = useState<Session[]>([]);
  const [allCalItems, setAllCalItems] = useState<CalItem[]>([]);
  const [loadedFlags, setLoadedFlags] = useState({
    semesters: false,
    subjects: false,
    sessions: false,
    calItems: false,
  });
  const [localPending, setLocalPending] = useState(0);
  const [lastModifiedAt, setLastModifiedAt] = useState<string>('');
  const [cachedActiveSemId, setCachedActiveSemId] = useState<string>('');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [writeFlags, setWriteFlags] = useState({
    semesters: false,
    subjects: false,
    sessions: false,
    calItems: false,
  });
  const [syncing, setSyncing] = useState(false);
  const syncInFlightRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Hydrate per-user persisted dirty timestamp and activeSemId immediately on user switch
  useEffect(() => {
    if (!user) {
      setLastModifiedAt('');
      setCachedActiveSemId('');
      return;
    }
    setLastModifiedAt(readStoredString(lastModifiedStorageKey(user.uid)));
    setCachedActiveSemId(readStoredString(activeSemStorageKey(user.uid)));
  }, [user]);

  // Keep local cached activeSemId in sync once profile arrives from Firestore
  useEffect(() => {
    if (!user || !profile.activeSemId) return;
    setCachedActiveSemId(profile.activeSemId);
    writeStoredString(activeSemStorageKey(user.uid), profile.activeSemId);
  }, [user, profile.activeSemId]);

  useEffect(() => {
    if (!user) {
      setSemesters([]);
      setAllSubjects([]);
      setAllSessions([]);
      setAllCalItems([]);
      setLoadedFlags({ semesters: false, subjects: false, sessions: false, calItems: false });
      setLocalPending(0);
      return;
    }

    const uid = user.uid;

    const semQ = query(
      collection(db, 'users', uid, 'semesters'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const subjQ = query(
      collection(db, 'users', uid, 'subjects'),
      where('ownerId', '==', uid),
      limit(150)
    );
    const calQ = query(
      collection(db, 'users', uid, 'calItems'),
      where('ownerId', '==', uid),
      limit(500)
    );

    const unsubSem = onSnapshot(
      semQ,
      { includeMetadataChanges: true },
      (snap) => {
        const list: Semester[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Semester, 'id'>),
        }));
        list.sort((a, b) => a.name.localeCompare(b.name));
        setSemesters(list);
        setWriteFlags((p) => ({ ...p, semesters: snap.metadata.hasPendingWrites }));
        setLoadedFlags((p) => ({ ...p, semesters: true }));
      },
      (err) => {
        console.error('Error loading semesters:', err);
        setLoadedFlags((p) => ({ ...p, semesters: true }));
      }
    );

    const unsubSubj = onSnapshot(
      subjQ,
      { includeMetadataChanges: true },
      (snap) => {
        const list: Subject[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Subject, 'id'>),
        }));
        list.sort((a, b) => a.name.localeCompare(b.name));
        setAllSubjects(list);
        setWriteFlags((p) => ({ ...p, subjects: snap.metadata.hasPendingWrites }));
        setLoadedFlags((p) => ({ ...p, subjects: true }));
      },
      (err) => {
        console.error('Error loading subjects:', err);
        setLoadedFlags((p) => ({ ...p, subjects: true }));
      }
    );

    const unsubCal = onSnapshot(
      calQ,
      { includeMetadataChanges: true },
      (snap) => {
        const list: CalItem[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CalItem, 'id'>),
        }));
        list.sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));
        setAllCalItems(list);
        setWriteFlags((p) => ({ ...p, calItems: snap.metadata.hasPendingWrites }));
        setLoadedFlags((p) => ({ ...p, calItems: true }));
      },
      (err) => {
        console.error('Error loading calendar items:', err);
        setLoadedFlags((p) => ({ ...p, calItems: true }));
      }
    );

    return () => {
      unsubSem();
      unsubSubj();
      unsubCal();
    };
  }, [user]);

  const activeSemesters = useMemo(
    () => semesters.filter((s) => s.status !== 'bin'),
    [semesters]
  );

  // Pick the selected semester from profile (or instant localStorage cache), else first available semester
  const activeSemId = useMemo(() => {
    const preferred = profile.activeSemId || cachedActiveSemId;
    if (preferred && activeSemesters.some((s) => s.id === preferred)) {
      return preferred;
    }
    return activeSemesters[0]?.id ?? '';
  }, [profile.activeSemId, cachedActiveSemId, activeSemesters]);

  // Scope the live sessions listener strictly to the active semester (keeps limit(1000) safe per semester).
  // Full multi-semester history is fetched on demand via fetchFullExportData() for CSV/JSON exports.
  useEffect(() => {
    if (!user) {
      setAllSessions([]);
      return;
    }
    if (!activeSemId) {
      setAllSessions([]);
      setWriteFlags((p) => ({ ...p, sessions: false }));
      if (loadedFlags.semesters) {
        setLoadedFlags((p) => (p.sessions ? p : { ...p, sessions: true }));
      }
      return;
    }

    const uid = user.uid;
    const sessQ = query(
      collection(db, 'users', uid, 'sessions'),
      where('ownerId', '==', uid),
      where('semId', '==', activeSemId),
      limit(1000)
    );

    const unsubSess = onSnapshot(
      sessQ,
      { includeMetadataChanges: true },
      (snap) => {
        const list: Session[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Session, 'id'>),
        }));
        list.sort((a, b) =>
          a.date === b.date
            ? a.timeSlot.localeCompare(b.timeSlot)
            : b.date.localeCompare(a.date)
        );
        setAllSessions(list);
        setWriteFlags((p) => ({ ...p, sessions: snap.metadata.hasPendingWrites }));
        setLoadedFlags((p) => ({ ...p, sessions: true }));
      },
      (err) => {
        console.error('Error loading sessions:', err);
        setLoadedFlags((p) => ({ ...p, sessions: true }));
      }
    );

    return () => {
      unsubSess();
    };
  }, [user, activeSemId, loadedFlags.semesters]);

  const activeSemester = useMemo(
    () => semesters.find((s) => s.id === activeSemId) ?? null,
    [semesters, activeSemId]
  );

  // Strictly scope data to the active semester.
  // If no active semester exists, return empty arrays so fresh accounts (and accounts with old unscoped data) start blank until a semester is created.
  const subjects = useMemo(() => {
    if (!activeSemId) return [];
    return allSubjects.filter((s) => s.semId === activeSemId);
  }, [allSubjects, activeSemId]);

  const unassignedSubjectsCount = useMemo(
    () => allSubjects.filter((s) => !s.semId).length,
    [allSubjects]
  );

  const visibleSubjectIds = useMemo(() => new Set(subjects.map((s) => s.id)), [subjects]);

  const sessions = useMemo(
    () => allSessions.filter((s) => visibleSubjectIds.has(s.subjectId)),
    [allSessions, visibleSubjectIds]
  );

  const calItems = useMemo(() => {
    if (!activeSemId) return [];
    return allCalItems.filter((c) => c.semId === activeSemId);
  }, [allCalItems, activeSemId]);

  const hasPendingFirestoreWrites =
    writeFlags.semesters || writeFlags.subjects || writeFlags.sessions || writeFlags.calItems;

  const isDirty = useMemo(() => {
    if (!lastModifiedAt) return false;
    const modMs = Date.parse(lastModifiedAt);
    if (!Number.isFinite(modMs)) return false;
    const syncMs = profile.lastSyncedAt ? Date.parse(profile.lastSyncedAt) : 0;
    return modMs > (Number.isFinite(syncMs) ? syncMs : 0);
  }, [lastModifiedAt, profile.lastSyncedAt]);

  const pendingCount = hasPendingFirestoreWrites
    ? Math.max(1, localPending)
    : isDirty
    ? Math.max(1, localPending)
    : 0;

  const syncStatus: SyncStatus = !isOnline
    ? 'offline'
    : syncing
    ? 'syncing'
    : hasPendingFirestoreWrites || isDirty
    ? 'unsynced'
    : 'synced';

  const dataLoading = Boolean(
    user &&
      (!loadedFlags.semesters ||
        !loadedFlags.subjects ||
        !loadedFlags.sessions ||
        !loadedFlags.calItems)
  );

  const bumpPending = useCallback(() => {
    const nowIso = new Date().toISOString();
    setLocalPending((n) => n + 1);
    setLastModifiedAt(nowIso);
    if (user) {
      writeStoredString(lastModifiedStorageKey(user.uid), nowIso);
    }
  }, [user]);

  const createSemester = useCallback(
    async (
      rawName: string,
      dates?: { startDate?: string; endDate?: string }
    ): Promise<string | null> => {
      if (!user) return null;
      const name = rawName.trim().slice(0, MAX_SEMESTER_NAME_LEN);
      if (!name) return null;
      const startDate = dates?.startDate?.trim() || undefined;
      const endDate = dates?.endDate?.trim() || undefined;
      const id = makeDocId('sem');
      const optimisticSem: Semester = {
        id,
        ownerId: user.uid,
        name,
        status: 'active',
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
      };
      setSemesters((prev) =>
        [...prev.filter((s) => s.id !== id), optimisticSem].sort((a, b) =>
          a.name.localeCompare(b.name)
        )
      );
      setCachedActiveSemId(id);
      writeStoredString(activeSemStorageKey(user.uid), id);
      bumpPending();

      const payload: Record<string, unknown> = {
        ownerId: user.uid,
        name,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (startDate) payload.startDate = startDate;
      if (endDate) payload.endDate = endDate;

      setDoc(doc(db, 'users', user.uid, 'semesters', id), payload).catch((err) => {
        console.error('Background createSemester failed:', err);
        showToast({ message: `Could not sync semester "${name}" yet` });
      });
      savePreferences({ activeSemId: id }).catch((err) => {
        console.error('Background activeSemId preference failed:', err);
      });
      return id;
    },
    [user, bumpPending, savePreferences, showToast]
  );

  const updateSemester = useCallback(
    async (
      semId: string,
      patch: { name?: string; startDate?: string; endDate?: string }
    ) => {
      if (!user) return;
      const prevSem = semesters.find((s) => s.id === semId);
      if (!prevSem) return;

      const nextName =
        patch.name !== undefined
          ? patch.name.trim().slice(0, MAX_SEMESTER_NAME_LEN)
          : prevSem.name;
      if (!nextName) return;

      const nextStart =
        patch.startDate !== undefined ? patch.startDate.trim() || undefined : prevSem.startDate;
      const nextEnd =
        patch.endDate !== undefined ? patch.endDate.trim() || undefined : prevSem.endDate;

      const optimistic: Semester = {
        ...prevSem,
        name: nextName,
        startDate: nextStart,
        endDate: nextEnd,
      };
      setSemesters((prev) =>
        prev
          .map((s) => (s.id === semId ? optimistic : s))
          .sort((a, b) => a.name.localeCompare(b.name))
      );

      const payload: Record<string, unknown> = {
        name: nextName,
        updatedAt: serverTimestamp(),
      };
      if (patch.startDate !== undefined) {
        payload.startDate = nextStart || deleteField();
      }
      if (patch.endDate !== undefined) {
        payload.endDate = nextEnd || deleteField();
      }

      try {
        await updateDoc(doc(db, 'users', user.uid, 'semesters', semId), payload);
        bumpPending();
        showToast({ message: `Saved "${nextName}"` });
      } catch (err) {
        setSemesters((prev) =>
          prev
            .map((s) => (s.id === semId ? prevSem : s))
            .sort((a, b) => a.name.localeCompare(b.name))
        );
        showToast({ message: `Could not update "${nextName}". Please try again.` });
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/semesters/${semId}`);
      }
    },
    [user, semesters, bumpPending, showToast]
  );

  const selectSemester = useCallback(
    async (semId: string) => {
      setCachedActiveSemId(semId);
      if (user) {
        writeStoredString(activeSemStorageKey(user.uid), semId);
      }
      bumpPending();
      savePreferences({ activeSemId: semId }).catch((err) => {
        console.error('Background selectSemester failed:', err);
      });
    },
    [user, bumpPending, savePreferences]
  );

  const renameSemester = useCallback(
    async (semId: string, rawName: string) => {
      if (!user) return;
      const name = rawName.trim().slice(0, MAX_SEMESTER_NAME_LEN);
      if (!name) return;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'semesters', semId), {
          name,
          updatedAt: serverTimestamp(),
        });
        bumpPending();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/semesters/${semId}`);
      }
    },
    [user, bumpPending]
  );

  const updateSemesterStatus = useCallback(
    async (semId: string, status: SemesterStatus) => {
      if (!user) return;
      const uid = user.uid;
      const prevSem = semesters.find((s) => s.id === semId);
      const prevStatus: SemesterStatus = prevSem?.status || 'active';
      try {
        const payload: Record<string, unknown> = {
          status,
          updatedAt: serverTimestamp(),
        };
        if (status === 'bin') {
          payload.deletedAt = new Date().toISOString();
        } else {
          payload.deletedAt = deleteField();
        }
        await updateDoc(doc(db, 'users', uid, 'semesters', semId), payload);
        bumpPending();
        if (status === 'bin') {
          showToast({
            message: `Moved "${prevSem?.name || 'Semester'}" to 30-day Bin`,
            actionLabel: 'Undo',
            onAction: async () => {
              try {
                await updateDoc(doc(db, 'users', uid, 'semesters', semId), {
                  status: prevStatus === 'bin' ? 'active' : prevStatus,
                  deletedAt: deleteField(),
                  updatedAt: serverTimestamp(),
                });
              } catch (undoErr) {
                console.error('Undo bin failed:', undoErr);
              }
            },
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/semesters/${semId}`);
      }
    },
    [user, semesters, bumpPending, showToast]
  );

  const deleteSemesterPermanently = useCallback(
    async (semId: string) => {
      if (!user) return;
      const uid = user.uid;
      try {
        const [subjSnap, sessSnap, calSnap] = await Promise.all([
          getDocs(query(collection(db, 'users', uid, 'subjects'), where('ownerId', '==', uid))),
          getDocs(query(collection(db, 'users', uid, 'sessions'), where('ownerId', '==', uid))),
          getDocs(query(collection(db, 'users', uid, 'calItems'), where('ownerId', '==', uid))),
        ]);

        const matchingSubjects = subjSnap.docs.filter((d) => d.data().semId === semId);
        const semSubjectIds = new Set(matchingSubjects.map((d) => d.id));

        const histRefs: ReturnType<typeof doc>[] = [];
        for (const subjDoc of matchingSubjects) {
          const histSnap = await getDocs(
            query(
              collection(db, 'users', uid, 'subjects', subjDoc.id, 'history'),
              where('ownerId', '==', uid)
            )
          );
          for (const hd of histSnap.docs) histRefs.push(hd.ref);
        }

        const matchingSessRefs = sessSnap.docs
          .filter((d) => d.data().semId === semId || semSubjectIds.has(d.data().subjectId))
          .map((d) => d.ref);
        const matchingCalRefs = calSnap.docs
          .filter((d) => d.data().semId === semId)
          .map((d) => d.ref);

        const refs = [
          ...histRefs,
          ...matchingSessRefs,
          ...matchingCalRefs,
          ...matchingSubjects.map((d) => d.ref),
          doc(db, 'users', uid, 'semesters', semId),
        ];

        for (let i = 0; i < refs.length; i += 400) {
          const batch = writeBatch(db);
          refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
          await batch.commit();
        }
        bumpPending();
        showToast({ message: 'Semester and all linked records deleted permanently' });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}/semesters/${semId}`);
      }
    },
    [user, bumpPending, showToast]
  );

  const deleteUnassignedSubjects = useCallback(async () => {
    if (!user) return;
    const uid = user.uid;
    const legacySubjects = allSubjects.filter((s) => !s.semId);
    if (legacySubjects.length === 0) return;
    try {
      const legacyIds = new Set(legacySubjects.map((s) => s.id));
      const sessSnap = await getDocs(
        query(collection(db, 'users', uid, 'sessions'), where('ownerId', '==', uid))
      );
      const refs = [
        ...sessSnap.docs.filter((d) => legacyIds.has(d.data().subjectId)).map((d) => d.ref),
        ...legacySubjects.map((s) => doc(db, 'users', uid, 'subjects', s.id)),
      ];
      for (let i = 0; i < refs.length; i += 400) {
        const batch = writeBatch(db);
        refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
        await batch.commit();
      }
      showToast({ message: `Removed ${legacySubjects.length} old unassigned subjects` });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}/subjects`);
    }
  }, [user, allSubjects, showToast]);

  const addSubject = useCallback(
    async (input: {
      name: string;
      code?: string;
      semId?: string;
      targetPercentage: number;
      baseA: number;
      baseT: number;
      schedule: ScheduleSlot[];
      components?: SubjectComponent[];
      separateOnDashboard?: boolean;
    }): Promise<string | null> => {
      if (!user) return null;
      const name = input.name.trim().slice(0, MAX_SUBJECT_NAME_LEN);
      if (!name) return null;
      const code = (input.code || '').trim().toUpperCase().slice(0, MAX_SUBJECT_CODE_LEN);
      const baseT = Math.max(0, Math.floor(input.baseT || 0));
      const baseA = Math.max(0, Math.min(baseT, Math.floor(input.baseA || 0)));
      const targetPercentage = Math.max(1, Math.min(100, Math.round(Number(input.targetPercentage) || 75)));
      const schedule = cleanSchedule(input.schedule);
      const components =
        Array.isArray(input.components) && input.components.length > 0
          ? Array.from(new Set(input.components.filter((c): c is SubjectComponent => c === 'class' || c === 'lab')))
          : undefined;
      const separateOnDashboard = input.separateOnDashboard ? true : undefined;
      const id = makeDocId('subj');
      const chosenSemId = input.semId || activeSemId;
      if (!chosenSemId || !isValidFirestoreId(chosenSemId)) {
        showToast({ message: 'Please create or select a semester first' });
        return null;
      }

      const docData: Record<string, unknown> = {
        ownerId: user.uid,
        name,
        baseA,
        baseT,
        totalClasses: baseT,
        presentCount: baseA,
        excusedCount: 0,
        targetPercentage,
        schedule,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (chosenSemId && isValidFirestoreId(chosenSemId)) docData.semId = chosenSemId;
      if (code) docData.code = code;
      if (components && components.length > 0) docData.components = components;
      if (separateOnDashboard) docData.separateOnDashboard = true;

      const optimisticSubj: Subject = {
        id,
        ownerId: user.uid,
        name,
        ...(code ? { code } : {}),
        semId: chosenSemId,
        baseA,
        baseT,
        totalClasses: baseT,
        presentCount: baseA,
        excusedCount: 0,
        targetPercentage,
        schedule,
        ...(components && components.length > 0 ? { components } : {}),
        ...(separateOnDashboard ? { separateOnDashboard: true } : {}),
      };
      setAllSubjects((prev) =>
        [...prev.filter((s) => s.id !== id), optimisticSubj].sort((a, b) =>
          a.name.localeCompare(b.name)
        )
      );
      bumpPending();
      const semName = semesters.find((s) => s.id === chosenSemId)?.name;
      showToast({
        message: semName ? `Added "${name}" to ${semName}` : `Added "${name}"`,
      });

      setDoc(doc(db, 'users', user.uid, 'subjects', id), docData).catch((err) => {
        console.error('Background addSubject failed:', err);
        showToast({ message: `Could not sync "${name}" yet · will retry` });
      });
      return id;
    },
    [user, activeSemId, semesters, bumpPending, showToast]
  );

  const updateSubject = useCallback(
    async (
      subjectId: string,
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
      }
    ) => {
      if (!user) return;
      const name = input.name.trim().slice(0, MAX_SUBJECT_NAME_LEN);
      if (!name) return;
      const code = (input.code || '').trim().toUpperCase().slice(0, MAX_SUBJECT_CODE_LEN);
      const baseT = Math.max(0, Math.floor(input.baseT || 0));
      const baseA = Math.max(0, Math.min(baseT, Math.floor(input.baseA || 0)));
      const targetPercentage = Math.max(1, Math.min(100, Math.round(Number(input.targetPercentage) || 75)));
      const schedule = cleanSchedule(input.schedule);

      const updates: Record<string, unknown> = {
        name,
        code: code || deleteField(),
        baseA,
        baseT,
        targetPercentage,
        schedule,
        updatedAt: serverTimestamp(),
      };
      if (input.components !== undefined) {
        const cleanedComps = Array.from(
          new Set(input.components.filter((c): c is SubjectComponent => c === 'class' || c === 'lab'))
        );
        updates.components = cleanedComps.length > 0 ? cleanedComps : ['class'];
      }
      if (input.separateOnDashboard !== undefined) {
        updates.separateOnDashboard = input.separateOnDashboard ? true : false;
      }
      if (input.semId !== undefined) {
        updates.semId =
          input.semId && isValidFirestoreId(input.semId) ? input.semId : deleteField();
      }

      const prevSubject = allSubjects.find((s) => s.id === subjectId);
      const cleanedComps =
        input.components !== undefined
          ? Array.from(
              new Set(
                input.components.filter(
                  (c): c is SubjectComponent => c === 'class' || c === 'lab'
                )
              )
            )
          : undefined;
      const nextComps =
        cleanedComps !== undefined
          ? cleanedComps.length > 0
            ? cleanedComps
            : (['class'] as SubjectComponent[])
          : prevSubject?.components;

      if (prevSubject) {
        const optimisticSubj: Subject = {
          ...prevSubject,
          name,
          code: code || undefined,
          baseA,
          baseT,
          targetPercentage,
          schedule,
          ...(nextComps !== undefined ? { components: nextComps } : {}),
          ...(input.separateOnDashboard !== undefined
            ? { separateOnDashboard: Boolean(input.separateOnDashboard) }
            : {}),
          ...(input.semId !== undefined
            ? { semId: input.semId && isValidFirestoreId(input.semId) ? input.semId : undefined }
            : {}),
        };
        setAllSubjects((prev) =>
          prev
            .map((s) => (s.id === subjectId ? optimisticSubj : s))
            .sort((a, b) => a.name.localeCompare(b.name))
        );
      }

      try {
        await updateDoc(doc(db, 'users', user.uid, 'subjects', subjectId), updates);
        bumpPending();
        showToast({ message: `Saved "${name}"` });
      } catch (err) {
        if (prevSubject) {
          setAllSubjects((prev) =>
            prev
              .map((s) => (s.id === subjectId ? prevSubject : s))
              .sort((a, b) => a.name.localeCompare(b.name))
          );
        }
        showToast({ message: `Could not save "${name}". Please try again.` });
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `users/${user.uid}/subjects/${subjectId}`
        );
      }
    },
    [user, allSubjects, bumpPending, showToast]
  );

  const deleteSubject = useCallback(
    async (subjectId: string) => {
      if (!user) return;
      const uid = user.uid;
      try {
        let matchingSessRefs;
        try {
          const targetedSnap = await getDocs(
            query(
              collection(db, 'users', uid, 'sessions'),
              where('ownerId', '==', uid),
              where('subjectId', '==', subjectId)
            )
          );
          matchingSessRefs = targetedSnap.docs.map((d) => d.ref);
        } catch (queryErr) {
          // Fallback only if Firestore requires a composite index that hasn't been deployed
          const errMsg = queryErr instanceof Error ? queryErr.message.toLowerCase() : '';
          if (!errMsg.includes('index')) throw queryErr;
          const sessSnap = await getDocs(
            query(collection(db, 'users', uid, 'sessions'), where('ownerId', '==', uid))
          );
          matchingSessRefs = sessSnap.docs
            .filter((d) => d.data().subjectId === subjectId)
            .map((d) => d.ref);
        }
        const histSnap = await getDocs(
          query(
            collection(db, 'users', uid, 'subjects', subjectId, 'history'),
            where('ownerId', '==', uid)
          )
        );
        const refs = [
          ...matchingSessRefs,
          ...histSnap.docs.map((d) => d.ref),
          doc(db, 'users', uid, 'subjects', subjectId),
        ];

        for (let i = 0; i < refs.length; i += 400) {
          const batch = writeBatch(db);
          refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
          await batch.commit();
        }
        bumpPending();
      } catch (err) {
        console.error('Error deleting subject:', err);
        showToast({ message: 'Could not delete subject. Please try again.' });
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}/subjects/${subjectId}`);
      }
    },
    [user, bumpPending, showToast]
  );

  const markRegularSession = useCallback(
    async (input: {
      subjectId: string;
      date: string;
      timeSlot: string;
      status: SessionStatus;
      component?: SubjectComponent;
      note?: string;
    }) => {
      if (!user) return;
      const uid = user.uid;
      const sessionId = buildRegularSessionKey(input.subjectId, input.date, input.timeSlot);
      const existing = allSessions.find((s) => s.id === sessionId);
      const prevStatus: SessionStatus | null = existing ? existing.status : null;
      const note = (input.note || '').trim().slice(0, MAX_NOTE_LEN);
      const dayIdx = toMonDayIndex(parseIsoDate(input.date));
      const cleanSlot = input.timeSlot.trim().slice(0, 10);
      const comp = input.component;

      const optimisticSess: Session = existing
        ? {
            ...existing,
            status: input.status,
            ...(comp ? { component: comp } : {}),
            ...(input.note !== undefined ? { note: note || undefined } : {}),
          }
        : {
            id: sessionId,
            ownerId: uid,
            subjectId: input.subjectId,
            ...(activeSemId ? { semId: activeSemId } : {}),
            date: input.date,
            day: dayIdx,
            timeSlot: cleanSlot,
            type: 'regular',
            ...(comp ? { component: comp } : {}),
            status: input.status,
            ...(note ? { note } : {}),
          };
      setAllSessions((prev) => [...prev.filter((s) => s.id !== sessionId), optimisticSess]);
      bumpPending();

      if (existing) {
        updateDoc(doc(db, 'users', uid, 'sessions', sessionId), {
          status: input.status,
          ...(comp ? { component: comp } : {}),
          ...(input.note !== undefined ? { note: note || deleteField() } : {}),
          updatedAt: serverTimestamp(),
        }).catch((err) => {
          console.error('Background markRegularSession update failed:', err);
        });
      } else {
        const data: Record<string, unknown> = {
          ownerId: uid,
          subjectId: input.subjectId,
          date: input.date,
          day: dayIdx,
          timeSlot: cleanSlot,
          type: 'regular',
          status: input.status,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (activeSemId) data.semId = activeSemId;
        if (comp) data.component = comp;
        if (note) data.note = note;
        setDoc(doc(db, 'users', uid, 'sessions', sessionId), data).catch((err) => {
          console.error('Background markRegularSession create failed:', err);
        });
      }

      const subj = allSubjects.find((s) => s.id === input.subjectId);
      const statusLabel =
        input.status === 'P'
          ? 'Present'
          : input.status === 'A'
          ? 'Absent'
          : input.status === 'C'
          ? 'Cancelled'
          : 'Pending';

      showToast({
        message: `Marked ${subj?.code || subj?.name || 'class'} · ${statusLabel}`,
        actionLabel: 'Undo',
        onAction: async () => {
          if (prevStatus === null) {
            setAllSessions((prev) => prev.filter((s) => s.id !== sessionId));
            bumpPending();
            deleteDoc(doc(db, 'users', uid, 'sessions', sessionId)).catch((undoErr) => {
              console.error('Undo failed:', undoErr);
            });
          } else {
            setAllSessions((prev) =>
              prev.map((s) => (s.id === sessionId ? { ...s, status: prevStatus } : s))
            );
            bumpPending();
            updateDoc(doc(db, 'users', uid, 'sessions', sessionId), {
              status: prevStatus,
              updatedAt: serverTimestamp(),
            }).catch((undoErr) => {
              console.error('Undo failed:', undoErr);
            });
          }
        },
      });
    },
    [user, allSessions, allSubjects, activeSemId, bumpPending, showToast]
  );

  const addExtraSession = useCallback(
    async (input: {
      id?: string;
      subjectId: string;
      date: string;
      timeSlot: string;
      endTime?: string;
      room?: string;
      type?: SessionType;
      component?: SubjectComponent;
      status: SessionStatus;
      notify?: boolean;
      note?: string;
    }) => {
      if (!user) return;
      const uid = user.uid;
      const cleanTimeSlot = input.timeSlot.trim().slice(0, 10) || '10:00';
      const detKey =
        input.type === 'regular'
          ? buildRegularSessionKey(input.subjectId, input.date, cleanTimeSlot)
          : '';
      const id =
        input.id && isValidFirestoreId(input.id)
          ? input.id
          : detKey && !allSessions.some((s) => s.id === detKey)
          ? detKey
          : makeDocId(input.type === 'regular' ? 'reg' : 'ext');
      const note = (input.note || '').trim().slice(0, MAX_NOTE_LEN);
      const endTime = (input.endTime || '').trim().slice(0, 10);
      const room = (input.room || '').trim().slice(0, MAX_ROOM_LEN);
      const dayIdx = toMonDayIndex(parseIsoDate(input.date));

      const data: Record<string, unknown> = {
        ownerId: uid,
        subjectId: input.subjectId,
        date: input.date,
        day: dayIdx,
        timeSlot: cleanTimeSlot,
        type: input.type || 'extra',
        status: input.status,
        notify: Boolean(input.notify),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (activeSemId) data.semId = activeSemId;
      if (input.component) data.component = input.component;
      if (endTime) data.endTime = endTime;
      if (room) data.room = room;
      if (note) data.note = note;

      const optimisticSess: Session = {
        id,
        ownerId: uid,
        subjectId: input.subjectId,
        ...(activeSemId ? { semId: activeSemId } : {}),
        date: input.date,
        day: dayIdx,
        timeSlot: cleanTimeSlot,
        ...(endTime ? { endTime } : {}),
        ...(room ? { room } : {}),
        type: input.type || 'extra',
        ...(input.component ? { component: input.component } : {}),
        status: input.status,
        notify: Boolean(input.notify),
        ...(note ? { note } : {}),
      };
      const prevSession = allSessions.find((s) => s.id === id);
      setAllSessions((prev) => [...prev.filter((s) => s.id !== id), optimisticSess]);
      bumpPending();
      showToast({ message: input.type === 'regular' ? 'Session logged' : 'Extra class added' });

      try {
        await setDoc(doc(db, 'users', uid, 'sessions', id), data);
      } catch (err) {
        console.error('addExtraSession failed:', err);
        setAllSessions((prev) =>
          prevSession
            ? prev.map((s) => (s.id === id ? prevSession : s))
            : prev.filter((s) => s.id !== id)
        );
        const code = (err as { code?: string })?.code;
        showToast({
          message:
            code === 'permission-denied'
              ? 'Permission denied while saving session. Check sync or rules.'
              : 'Could not save session. Please try again.',
        });
      }
    },
    [user, allSessions, activeSemId, bumpPending, showToast]
  );

  const updateSession = useCallback(
    async (
      sessionId: string,
      updates: {
        date?: string;
        timeSlot?: string;
        endTime?: string;
        room?: string;
        type?: SessionType;
        component?: SubjectComponent;
        status?: SessionStatus;
        notify?: boolean;
        note?: string;
      }
    ) => {
      if (!user) return;
      const uid = user.uid;
      const existing = allSessions.find((s) => s.id === sessionId);
      const prevStatus = existing?.status;
      const isRegularLocked = existing?.type === 'regular' || sessionId.startsWith('reg_');
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      // Lock date and type on regular sessions so deterministic reg_{subjectId}_{date}_{originalTime} keys stay linked to their slot.
      // Allow timeSlot to be updated so single-day reschedules persist without duplicating cards.
      if (!isRegularLocked) {
        if (updates.date) {
          payload.date = updates.date.slice(0, 20);
          payload.day = toMonDayIndex(parseIsoDate(updates.date));
        }
        if (updates.type) payload.type = updates.type;
      }
      if (updates.timeSlot) {
        payload.timeSlot = updates.timeSlot.trim().slice(0, 10);
      }
      if (updates.endTime !== undefined) {
        const trimmedEnd = updates.endTime.trim().slice(0, 10);
        payload.endTime = trimmedEnd || deleteField();
      }
      if (updates.room !== undefined) {
        const trimmedRoom = updates.room.trim().slice(0, MAX_ROOM_LEN);
        payload.room = trimmedRoom || deleteField();
      }
      if (updates.status) payload.status = updates.status;
      if (updates.component === 'class' || updates.component === 'lab') {
        payload.component = updates.component;
      }
      if (typeof updates.notify === 'boolean') payload.notify = updates.notify;
      if (updates.note !== undefined) {
        const trimmed = updates.note.trim().slice(0, MAX_NOTE_LEN);
        payload.note = trimmed || deleteField();
      }
      if (existing) {
        const optimisticSess: Session = {
          ...existing,
          ...(!isRegularLocked && updates.date
            ? {
                date: updates.date.slice(0, 20),
                day: toMonDayIndex(parseIsoDate(updates.date)),
              }
            : {}),
          ...(!isRegularLocked && updates.type ? { type: updates.type } : {}),
          ...(updates.timeSlot ? { timeSlot: updates.timeSlot.trim().slice(0, 10) } : {}),
          ...(updates.endTime !== undefined
            ? { endTime: updates.endTime.trim().slice(0, 10) || undefined }
            : {}),
          ...(updates.room !== undefined
            ? { room: updates.room.trim().slice(0, MAX_ROOM_LEN) || undefined }
            : {}),
          ...(updates.status ? { status: updates.status } : {}),
          ...(updates.component === 'class' || updates.component === 'lab'
            ? { component: updates.component }
            : {}),
          ...(typeof updates.notify === 'boolean' ? { notify: updates.notify } : {}),
          ...(updates.note !== undefined
            ? { note: updates.note.trim().slice(0, MAX_NOTE_LEN) || undefined }
            : {}),
        };
        setAllSessions((prev) =>
          prev.map((s) => (s.id === sessionId ? optimisticSess : s))
        );
      }

      try {
        await updateDoc(doc(db, 'users', uid, 'sessions', sessionId), payload);
        bumpPending();
        if (updates.status && prevStatus && updates.status !== prevStatus) {
          showToast({
            message: `Updated to ${
              updates.status === 'P'
                ? 'Present'
                : updates.status === 'A'
                ? 'Absent'
                : updates.status === 'C'
                ? 'Cancelled'
                : 'Pending'
            }`,
            actionLabel: 'Undo',
            onAction: async () => {
              try {
                setAllSessions((prev) =>
                  prev.map((s) => (s.id === sessionId ? { ...s, status: prevStatus } : s))
                );
                await updateDoc(doc(db, 'users', uid, 'sessions', sessionId), {
                  status: prevStatus,
                  updatedAt: serverTimestamp(),
                });
                bumpPending();
              } catch (undoErr) {
                console.error('Undo session update failed:', undoErr);
                showToast({ message: 'Could not undo change. Please try again.' });
              }
            },
          });
        }
      } catch (err) {
        if (existing) {
          setAllSessions((prev) =>
            prev.map((s) => (s.id === sessionId ? existing : s))
          );
        }
        showToast({ message: 'Could not update session. Please try again.' });
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/sessions/${sessionId}`);
      }
    },
    [user, allSessions, bumpPending, showToast]
  );

  const reportWriteError = useCallback(
    (err: unknown, operationType: OperationType, path: string | null) => {
      if (user && !user.emailVerified) {
        showToast({ message: 'Please verify your email address to save changes.' });
      }
      handleFirestoreError(err, operationType, path);
    },
    [user, showToast]
  );

  const deleteSession = useCallback(
    async (sessionId: string) => {
      if (!user) return;
      const uid = user.uid;
      const existing = allSessions.find((s) => s.id === sessionId);
      try {
        await deleteDoc(doc(db, 'users', uid, 'sessions', sessionId));
        bumpPending();
        if (existing) {
          const restorePayload: Record<string, unknown> = {
            ownerId: uid,
            subjectId: existing.subjectId,
            semId: existing.semId,
            date: existing.date,
            timeSlot: existing.timeSlot,
            type: existing.type,
            status: existing.status,
            createdAt: parseRestoredCreatedAt(existing.createdAt),
            updatedAt: serverTimestamp(),
          };
          if (existing.endTime) restorePayload.endTime = existing.endTime;
          if (existing.room) restorePayload.room = existing.room;
          if (existing.note) restorePayload.note = existing.note;
          if (typeof existing.notify === 'boolean') restorePayload.notify = existing.notify;

          showToast({
            message: 'Session removed',
            actionLabel: 'Undo',
            onAction: async () => {
              try {
                await setDoc(doc(db, 'users', uid, 'sessions', sessionId), restorePayload);
                bumpPending();
              } catch (undoErr) {
                console.error('Undo session delete failed:', undoErr);
                showToast({ message: 'Could not restore session. Please try again.' });
              }
            },
          });
        } else {
          showToast({ message: 'Session removed' });
        }
      } catch (err) {
        reportWriteError(err, OperationType.DELETE, `users/${uid}/sessions/${sessionId}`);
      }
    },
    [user, allSessions, bumpPending, showToast, reportWriteError]
  );

  const addSlotToSubject = useCallback(
    async (subjectId: string, slot: ScheduleSlot) => {
      if (!user) return;
      const subj = allSubjects.find((s) => s.id === subjectId);
      if (!subj) return;
      const existingSlots = subj.schedule || [];
      if (existingSlots.length >= MAX_SLOTS_PER_SUBJECT) {
        showToast({ message: `Max ${MAX_SLOTS_PER_SUBJECT} weekly slots per subject` });
        return;
      }
      const nextSchedule = cleanSchedule([...existingSlots, slot]);
      try {
        await updateDoc(doc(db, 'users', user.uid, 'subjects', subjectId), {
          schedule: nextSchedule,
          updatedAt: serverTimestamp(),
        });
        bumpPending();
        showToast({ message: `Added weekly slot to ${subj.name}` });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/subjects/${subjectId}`);
      }
    },
    [user, allSubjects, bumpPending, showToast]
  );

  const removeSlotFromSubject = useCallback(
    async (subjectId: string, day: number, startTime: string) => {
      if (!user) return;
      const uid = user.uid;
      const subj = allSubjects.find((s) => s.id === subjectId);
      if (!subj) return;
      const prevSchedule = cleanSchedule(subj.schedule || []);
      const nextSchedule = (subj.schedule || []).filter(
        (sl) => !(sl.day === day && sl.startTime === startTime)
      );
      try {
        await updateDoc(doc(db, 'users', uid, 'subjects', subjectId), {
          schedule: cleanSchedule(nextSchedule),
          updatedAt: serverTimestamp(),
        });
        bumpPending();
        showToast({
          message: `Removed ${DAYS[day]} slot from ${subj.name}`,
          actionLabel: 'Undo',
          onAction: async () => {
            try {
              await updateDoc(doc(db, 'users', uid, 'subjects', subjectId), {
                schedule: prevSchedule,
                updatedAt: serverTimestamp(),
              });
              bumpPending();
            } catch (undoErr) {
              console.error('Undo slot remove failed:', undoErr);
              showToast({ message: 'Could not restore slot. Please try again.' });
            }
          },
        });
      } catch (err) {
        reportWriteError(err, OperationType.UPDATE, `users/${uid}/subjects/${subjectId}`);
      }
    },
    [user, allSubjects, bumpPending, showToast, reportWriteError]
  );

  const saveDaySchedule = useCallback(
    async (day: number, slotsBySubjectId: Record<string, ScheduleSlot[]>) => {
      if (!user) return;
      const uid = user.uid;
      const batch = writeBatch(db);
      let changedCount = 0;

      for (const subj of subjects) {
        const otherDays = (subj.schedule || []).filter((sl) => sl.day !== day);
        const prevDay = (subj.schedule || [])
          .filter((sl) => sl.day === day)
          .sort((a, b) => a.startTime.localeCompare(b.startTime));
        const nextDay = cleanSchedule(
          (slotsBySubjectId[subj.id] || []).map((sl) => ({ ...sl, day }))
        ).sort((a, b) => a.startTime.localeCompare(b.startTime));

        const prevKey = JSON.stringify(
          prevDay.map((s) => [s.startTime, s.endTime, s.room || '', s.type || ''])
        );
        const nextKey = JSON.stringify(
          nextDay.map((s) => [s.startTime, s.endTime, s.room || '', s.type || ''])
        );
        if (prevKey === nextKey) continue;

        const merged = cleanSchedule([...otherDays, ...nextDay]);
        const updatePayload: Record<string, unknown> = {
          schedule: merged,
          updatedAt: serverTimestamp(),
        };
        if (merged.length > 0) {
          const seenTypes = new Set<SubjectComponent>();
          for (const sl of merged) {
            if (sl.type === 'lab') seenTypes.add('lab');
            else if (sl.type === 'class') seenTypes.add('class');
          }
          if (seenTypes.size > 0) {
            const ordered: SubjectComponent[] = [];
            if (seenTypes.has('class')) ordered.push('class');
            if (seenTypes.has('lab')) ordered.push('lab');
            updatePayload.components = ordered;
          }
        }
        batch.update(doc(db, 'users', uid, 'subjects', subj.id), updatePayload);
        changedCount += 1;
      }

      if (changedCount === 0) return;

      try {
        await batch.commit();
        bumpPending();
        showToast({
          message: `Updated ${DAYS[day]} schedule (${changedCount} ${
            changedCount === 1 ? 'subject' : 'subjects'
          })`,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/subjects`);
      }
    },
    [user, subjects, bumpPending, showToast]
  );

  const addCalItem = useCallback(
    async (input: {
      kind: CalItemKind;
      title: string;
      subtitle?: string;
      day: number;
      date?: string;
      timeSlot: string;
      notify?: boolean;
      isTemplate?: boolean;
    }) => {
      if (!user) return;
      const uid = user.uid;
      const id = makeDocId(input.kind);
      const title = input.title.trim().slice(0, MAX_CAL_TITLE_LEN);
      if (!title) return;
      const subtitle = (input.subtitle || '').trim().slice(0, MAX_CAL_SUBTITLE_LEN);

      const data: Record<string, unknown> = {
        ownerId: uid,
        day: Math.max(0, Math.min(6, Math.round(input.day))),
        timeSlot: input.timeSlot.trim().slice(0, 10) || '14:00',
        kind: input.kind,
        title,
        done: false,
        notify: Boolean(input.notify),
        isTemplate: Boolean(input.isTemplate),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (activeSemId) data.semId = activeSemId;
      if (input.date) data.date = input.date.slice(0, 20);
      if (subtitle) data.subtitle = subtitle;

      const optimisticItem: CalItem = {
        id,
        ownerId: uid,
        ...(activeSemId ? { semId: activeSemId } : {}),
        day: Math.max(0, Math.min(6, Math.round(input.day))),
        ...(input.date ? { date: input.date.slice(0, 20) } : {}),
        timeSlot: input.timeSlot.trim().slice(0, 10) || '14:00',
        kind: input.kind,
        title,
        ...(subtitle ? { subtitle } : {}),
        done: false,
        notify: Boolean(input.notify),
        isTemplate: Boolean(input.isTemplate),
      };
      setAllCalItems((prev) =>
        [...prev.filter((c) => c.id !== id), optimisticItem].sort((a, b) =>
          a.timeSlot.localeCompare(b.timeSlot)
        )
      );
      bumpPending();
      showToast({
        message:
          input.kind === 'lab'
            ? 'Lab added'
            : input.kind === 'holiday'
            ? 'Marked as holiday'
            : 'Task added',
      });

      setDoc(doc(db, 'users', uid, 'calItems', id), data).catch((err) => {
        console.error('Background addCalItem failed:', err);
      });
    },
    [user, activeSemId, bumpPending, showToast]
  );

  const updateCalItem = useCallback(
    async (
      itemId: string,
      updates: {
        kind: CalItemKind;
        title: string;
        subtitle?: string;
        day: number;
        date?: string;
        timeSlot: string;
        notify?: boolean;
        isTemplate?: boolean;
      }
    ) => {
      if (!user) return;
      const uid = user.uid;
      const title = updates.title.trim().slice(0, MAX_CAL_TITLE_LEN);
      if (!title) return;
      const subtitle = (updates.subtitle || '').trim().slice(0, MAX_CAL_SUBTITLE_LEN);
      const isTemplate = Boolean(updates.isTemplate);

      const payload: Record<string, unknown> = {
        kind: updates.kind,
        title,
        subtitle: subtitle || deleteField(),
        day: Math.max(0, Math.min(6, Math.round(updates.day))),
        date: isTemplate || !updates.date ? deleteField() : updates.date.slice(0, 20),
        timeSlot: updates.timeSlot.trim().slice(0, 10) || '14:00',
        notify: Boolean(updates.notify),
        isTemplate,
        updatedAt: serverTimestamp(),
      };

      setAllCalItems((prev) =>
        prev
          .map((c) =>
            c.id === itemId
              ? {
                  ...c,
                  kind: updates.kind,
                  title,
                  subtitle: subtitle || undefined,
                  day: Math.max(0, Math.min(6, Math.round(updates.day))),
                  date: isTemplate || !updates.date ? undefined : updates.date.slice(0, 20),
                  timeSlot: updates.timeSlot.trim().slice(0, 10) || '14:00',
                  notify: Boolean(updates.notify),
                  isTemplate,
                }
              : c
          )
          .sort((a, b) => a.timeSlot.localeCompare(b.timeSlot))
      );
      bumpPending();
      showToast({ message: updates.kind === 'lab' ? 'Lab updated' : 'Task updated' });

      updateDoc(doc(db, 'users', uid, 'calItems', itemId), payload).catch((err) => {
        console.error('Background updateCalItem failed:', err);
      });
    },
    [user, bumpPending, showToast]
  );

  const toggleHolidayDate = useCallback(
    async (dateIso: string) => {
      if (!user) return;
      if (!activeSemId) {
        showToast({ message: 'Create a semester first to mark holidays' });
        return;
      }
      const dayIdx = toMonDayIndex(parseIsoDate(dateIso));
      const explicitHoliday = calItems.find(
        (c) =>
          c.kind === 'holiday' &&
          !c.isTemplate &&
          c.date === dateIso &&
          c.subtitle !== WORKING_DAY_OVERRIDE_SUBTITLE
      );
      const workingOverride = calItems.find(
        (c) =>
          c.kind === 'holiday' &&
          !c.isTemplate &&
          c.date === dateIso &&
          c.subtitle === WORKING_DAY_OVERRIDE_SUBTITLE
      );
      const weeklyTemplate = calItems.find(
        (c) => c.kind === 'holiday' && Boolean(c.isTemplate) && c.day === dayIdx
      );

      // Clear explicit single-date holiday
      if (explicitHoliday) {
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'calItems', explicitHoliday.id));
          bumpPending();
          showToast({ message: 'Holiday removed' });
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/calItems/${explicitHoliday.id}`);
        }
        return;
      }

      // If this date already has a working-day override on a weekly holiday, clear it to restore the holiday
      if (workingOverride) {
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'calItems', workingOverride.id));
          bumpPending();
          showToast({ message: `Restored ${DAYS[dayIdx]} holiday` });
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/calItems/${workingOverride.id}`);
        }
        return;
      }

      // If this weekday is a recurring weekly holiday, add a single-date working-day override instead
      if (weeklyTemplate) {
        try {
          const id = makeDocId('work');
          await setDoc(doc(db, 'users', user.uid, 'calItems', id), {
            ownerId: user.uid,
            semId: activeSemId,
            day: dayIdx,
            date: dateIso.slice(0, 20),
            timeSlot: '00:00',
            kind: 'holiday',
            title: 'Working Day',
            subtitle: WORKING_DAY_OVERRIDE_SUBTITLE,
            done: false,
            notify: false,
            isTemplate: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          bumpPending();
          showToast({ message: `Marked ${DAYS[dayIdx]} as working day (this date only)` });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/calItems`);
        }
        return;
      }

      await addCalItem({
        kind: 'holiday',
        title: 'Holiday',
        day: dayIdx,
        date: dateIso,
        timeSlot: '00:00',
        isTemplate: false,
        notify: false,
      });
    },
    [user, activeSemId, calItems, bumpPending, addCalItem, showToast]
  );

  const toggleHolidayDay = useCallback(
    async (dayIdx: number) => {
      if (!user) return;
      const uid = user.uid;
      if (!activeSemId) {
        showToast({ message: 'Create a semester first to mark weekly holidays' });
        return;
      }
      const existing = calItems.find(
        (c) => c.kind === 'holiday' && c.isTemplate && c.day === dayIdx
      );
      if (existing) {
        const orphanedOverrides = calItems.filter(
          (c) =>
            c.kind === 'holiday' &&
            !c.isTemplate &&
            c.day === dayIdx &&
            c.subtitle === WORKING_DAY_OVERRIDE_SUBTITLE
        );
        const idsToDelete = [existing.id, ...orphanedOverrides.map((o) => o.id)];
        try {
          for (let i = 0; i < idsToDelete.length; i += 400) {
            const batch = writeBatch(db);
            for (const id of idsToDelete.slice(i, i + 400)) {
              batch.delete(doc(db, 'users', uid, 'calItems', id));
            }
            await batch.commit();
          }
          bumpPending();
          showToast({ message: `Cleared weekly holiday for ${DAYS[dayIdx]}` });
        } catch (err) {
          reportWriteError(err, OperationType.DELETE, `users/${uid}/calItems/${existing.id}`);
        }
      } else {
        await addCalItem({
          kind: 'holiday',
          title: `Every ${DAYS[dayIdx]} Holiday`,
          day: dayIdx,
          timeSlot: '00:00',
          isTemplate: true,
          notify: false,
        });
      }
    },
    [user, activeSemId, calItems, bumpPending, addCalItem, showToast, reportWriteError]
  );

  const toggleCalItemDone = useCallback(
    async (itemId: string, dateIso?: string) => {
      if (!user) return;
      const item = allCalItems.find((c) => c.id === itemId);
      if (!item) return;
      try {
        if (item.isTemplate) {
          const targetDate = (dateIso || toIsoDate(new Date())).slice(0, 20);
          const current = Array.isArray(item.completedDates) ? item.completedDates : [];
          const exists = current.includes(targetDate);
          const next = exists
            ? current.filter((d) => d !== targetDate)
            : [...current, targetDate].slice(-MAX_TASK_DATE_LIST);
          await updateDoc(doc(db, 'users', user.uid, 'calItems', itemId), {
            completedDates: next,
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(doc(db, 'users', user.uid, 'calItems', itemId), {
            done: !item.done,
            updatedAt: serverTimestamp(),
          });
        }
        bumpPending();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/calItems/${itemId}`);
      }
    },
    [user, allCalItems, bumpPending]
  );

  const skipCalItemDate = useCallback(
    async (itemId: string, dateIso: string) => {
      if (!user) return;
      const uid = user.uid;
      const item = allCalItems.find((c) => c.id === itemId);
      if (!item || !item.isTemplate) return;
      const targetDate = dateIso.slice(0, 20);
      const prevSkipped = Array.isArray(item.skippedDates) ? item.skippedDates : [];
      if (prevSkipped.includes(targetDate)) return;
      const nextSkipped = [...prevSkipped, targetDate].slice(-MAX_TASK_DATE_LIST);
      try {
        await updateDoc(doc(db, 'users', uid, 'calItems', itemId), {
          skippedDates: nextSkipped,
          updatedAt: serverTimestamp(),
        });
        bumpPending();
        showToast({
          message: `Removed "${item.title}" for this date only`,
          actionLabel: 'Undo',
          onAction: async () => {
            try {
              await updateDoc(doc(db, 'users', uid, 'calItems', itemId), {
                skippedDates: prevSkipped,
                updatedAt: serverTimestamp(),
              });
            } catch (undoErr) {
              console.error('Undo skip date failed:', undoErr);
            }
          },
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/calItems/${itemId}`);
      }
    },
    [user, allCalItems, bumpPending, showToast]
  );

  const deleteCalItem = useCallback(
    async (itemId: string) => {
      if (!user) return;
      const uid = user.uid;
      const existing = allCalItems.find((c) => c.id === itemId);
      try {
        await deleteDoc(doc(db, 'users', uid, 'calItems', itemId));
        bumpPending();
        if (existing) {
          const restorePayload: Record<string, unknown> = {
            ownerId: uid,
            semId: existing.semId,
            kind: existing.kind,
            title: existing.title,
            day: existing.day,
            timeSlot: existing.timeSlot,
            isTemplate: Boolean(existing.isTemplate),
            notify: Boolean(existing.notify),
            done: Boolean(existing.done),
            completedDates: sanitizeIsoDateList(existing.completedDates),
            skippedDates: sanitizeIsoDateList(existing.skippedDates),
            createdAt: parseRestoredCreatedAt(existing.createdAt),
            updatedAt: serverTimestamp(),
          };
          if (existing.subtitle) restorePayload.subtitle = existing.subtitle;
          if (existing.date) restorePayload.date = existing.date;

          showToast({
            message: 'Removed from calendar',
            actionLabel: 'Undo',
            onAction: async () => {
              try {
                await setDoc(doc(db, 'users', uid, 'calItems', itemId), restorePayload);
                bumpPending();
              } catch (undoErr) {
                console.error('Undo calendar item delete failed:', undoErr);
                showToast({ message: 'Could not restore item. Please try again.' });
              }
            },
          });
        } else {
          showToast({ message: 'Removed from calendar' });
        }
      } catch (err) {
        reportWriteError(err, OperationType.DELETE, `users/${uid}/calItems/${itemId}`);
      }
    },
    [user, allCalItems, bumpPending, showToast, reportWriteError]
  );

  const runSync = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!user || syncInFlightRef.current) return;

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (mountedRef.current) setIsOnline(false);
        if (!opts?.silent && mountedRef.current) {
          showToast({ message: "You're offline · changes saved locally" });
        }
        return;
      }

      syncInFlightRef.current = true;
      if (mountedRef.current) setSyncing(true);

      try {
        // Confirm all queued Firestore writes reached the server before marking synced
        await withTimeout(waitForPendingWrites(db), SYNC_TIMEOUT_MS);
        const nowIso = new Date().toISOString();
        await withTimeout(savePreferences({ lastSyncedAt: nowIso }), SYNC_TIMEOUT_MS);

        if (mountedRef.current) {
          setLocalPending(0);
          setLastModifiedAt('');
          writeStoredString(lastModifiedStorageKey(user.uid), '');
          if (!opts?.silent) {
            showToast({ message: 'All changes synced to cloud' });
          }
        }
      } catch (err) {
        console.warn('Sync failed or timed out:', err);
        if (!opts?.silent && mountedRef.current) {
          showToast({
            message:
              typeof navigator !== 'undefined' && !navigator.onLine
                ? "You're offline · changes saved locally"
                : 'Sync timed out · will retry when online',
          });
        }
      } finally {
        syncInFlightRef.current = false;
        if (mountedRef.current) setSyncing(false);
      }
    },
    [user, savePreferences, showToast]
  );

  const syncNow = useCallback(async () => {
    await runSync({ silent: false });
  }, [runSync]);

  // Debounced auto-sync when authenticated, online, and changes are pending
  const autoSyncTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (autoSyncTimerRef.current !== null) {
      window.clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = null;
    }

    const canAutoSync =
      Boolean(user) &&
      isOnline &&
      typeof navigator !== 'undefined' &&
      navigator.onLine &&
      (isDirty || hasPendingFirestoreWrites || localPending > 0);

    if (!canAutoSync || syncInFlightRef.current) return;

    autoSyncTimerRef.current = window.setTimeout(() => {
      autoSyncTimerRef.current = null;
      if (
        !syncInFlightRef.current &&
        typeof navigator !== 'undefined' &&
        navigator.onLine
      ) {
        runSync({ silent: true }).catch(() => {});
      }
    }, 800);

    return () => {
      if (autoSyncTimerRef.current !== null) {
        window.clearTimeout(autoSyncTimerRef.current);
        autoSyncTimerRef.current = null;
      }
    };
  }, [user, isOnline, isDirty, hasPendingFirestoreWrites, localPending, runSync]);

  // Track online/offline transitions and auto-sync queued writes on reconnect or resume
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (user && !syncInFlightRef.current) {
        runSync({ silent: true }).catch(() => {});
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    const handleVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        user &&
        typeof navigator !== 'undefined' &&
        navigator.onLine &&
        (isDirty || hasPendingFirestoreWrites || localPending > 0) &&
        !syncInFlightRef.current
      ) {
        runSync({ silent: true }).catch(() => {});
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user, isDirty, hasPendingFirestoreWrites, localPending, runSync]);

  const fetchFullExportData = useCallback(async () => {
    if (!user) {
      return { semesters: [], subjects: [], sessions: [], calItems: [] };
    }
    const uid = user.uid;
    const [semSnap, subjSnap, sessSnap, calSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'semesters'), where('ownerId', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'subjects'), where('ownerId', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'sessions'), where('ownerId', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'calItems'), where('ownerId', '==', uid))),
    ]);

    return {
      semesters: semSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Semester, 'id'>) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      subjects: subjSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Subject, 'id'>) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      sessions: sessSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Session, 'id'>) }))
        .sort((a, b) =>
          a.date === b.date
            ? a.timeSlot.localeCompare(b.timeSlot)
            : b.date.localeCompare(a.date)
        ),
      calItems: calSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<CalItem, 'id'>) }))
        .sort((a, b) => a.timeSlot.localeCompare(b.timeSlot)),
    };
  }, [user]);

  const importBackupJson = useCallback(
    async (raw: unknown) => {
      if (!user) throw new Error('Please sign in first.');
      if (!raw || typeof raw !== 'object') throw new Error('Invalid backup file.');
      const obj = raw as Record<string, unknown>;
      const uid = user.uid;

      const semsIn = Array.isArray(obj.semesters) ? obj.semesters.slice(0, 50) : [];
      const subjsIn = Array.isArray(obj.subjects) ? obj.subjects.slice(0, 150) : [];
      const sessIn = Array.isArray(obj.sessions) ? obj.sessions.slice(0, MAX_IMPORT_ITEMS) : [];
      const calIn = Array.isArray(obj.calItems) ? obj.calItems.slice(0, 200) : [];

      const ops: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];
      let writtenSemesters = 0;
      let writtenSubjects = 0;
      let writtenSessions = 0;
      let writtenCalItems = 0;

      for (const s of semsIn) {
        if (!s || typeof s !== 'object') continue;
        const r = s as Record<string, unknown>;
        const id = isValidFirestoreId(String(r.id || '')) ? String(r.id) : makeDocId('sem');
        const name = String(r.name || '').trim().slice(0, MAX_SEMESTER_NAME_LEN);
        if (!name) continue;
        const status: SemesterStatus =
          r.status === 'archived' || r.status === 'bin' ? r.status : 'active';
        ops.push({
          ref: doc(db, 'users', uid, 'semesters', id),
          data: {
            ownerId: uid,
            name,
            status,
            ...(status === 'bin' && typeof r.deletedAt === 'string'
              ? { deletedAt: r.deletedAt.slice(0, 50) }
              : {}),
            createdAt: parseRestoredCreatedAt(r.createdAt),
            updatedAt: serverTimestamp(),
          },
        });
        writtenSemesters++;
      }

      for (const s of subjsIn) {
        if (!s || typeof s !== 'object') continue;
        const r = s as Record<string, unknown>;
        const id = isValidFirestoreId(String(r.id || '')) ? String(r.id) : makeDocId('subj');
        const name = String(r.name || '').trim().slice(0, MAX_SUBJECT_NAME_LEN);
        if (!name) continue;
        const baseT = Math.max(0, Math.floor(Number(r.baseT ?? r.totalClasses ?? 0) || 0));
        const baseA = Math.max(
          0,
          Math.min(baseT, Math.floor(Number(r.baseA ?? r.presentCount ?? 0) || 0))
        );
        const rawTarget = Number(r.targetPercentage);
        const target =
          Number.isFinite(rawTarget) && rawTarget >= 1 && rawTarget <= 100
            ? Math.round(rawTarget)
            : 75;
        const schedule = Array.isArray(r.schedule) ? cleanSchedule(r.schedule as ScheduleSlot[]) : [];
        const code = typeof r.code === 'string' ? r.code.trim().slice(0, MAX_SUBJECT_CODE_LEN) : '';
        const semId =
          typeof r.semId === 'string' && isValidFirestoreId(r.semId) ? r.semId : undefined;
        ops.push({
          ref: doc(db, 'users', uid, 'subjects', id),
          data: {
            ownerId: uid,
            ...(semId ? { semId } : {}),
            name,
            ...(code ? { code } : {}),
            baseA,
            baseT,
            totalClasses: baseT,
            presentCount: baseA,
            excusedCount: Math.max(0, Math.floor(Number(r.excusedCount ?? 0) || 0)),
            targetPercentage: target,
            schedule,
            createdAt: parseRestoredCreatedAt(r.createdAt),
            updatedAt: serverTimestamp(),
          },
        });
        writtenSubjects++;
      }

      for (const s of sessIn) {
        if (!s || typeof s !== 'object') continue;
        const r = s as Record<string, unknown>;
        const id = isValidFirestoreId(String(r.id || '')) ? String(r.id) : makeDocId('sess');
        const subjectId = String(r.subjectId || '');
        if (!isValidFirestoreId(subjectId)) continue;
        const date = String(r.date || '').trim().slice(0, 20);
        if (!date) continue;
        const status: SessionStatus =
          r.status === 'P' || r.status === 'A' || r.status === 'C' || r.status === 'U'
            ? r.status
            : 'U';
        const type: SessionType = r.type === 'extra' ? 'extra' : 'regular';
        const day = Math.max(0, Math.min(6, Math.round(Number(r.day ?? toMonDayIndex(parseIsoDate(date))) || 0)));
        const timeSlot = String(r.timeSlot || '09:00').trim().slice(0, 10) || '09:00';
        const endTime = typeof r.endTime === 'string' ? r.endTime.trim().slice(0, 10) : '';
        const room = typeof r.room === 'string' ? r.room.trim().slice(0, MAX_ROOM_LEN) : '';
        const note = typeof r.note === 'string' ? r.note.trim().slice(0, MAX_NOTE_LEN) : '';
        const semId =
          typeof r.semId === 'string' && isValidFirestoreId(r.semId) ? r.semId : undefined;
        ops.push({
          ref: doc(db, 'users', uid, 'sessions', id),
          data: {
            ownerId: uid,
            ...(semId ? { semId } : {}),
            subjectId,
            date,
            day,
            timeSlot,
            ...(endTime ? { endTime } : {}),
            ...(room ? { room } : {}),
            type,
            status,
            notify: Boolean(r.notify),
            ...(note ? { note } : {}),
            createdAt: parseRestoredCreatedAt(r.createdAt),
            updatedAt: serverTimestamp(),
          },
        });
        writtenSessions++;
      }

      for (const c of calIn) {
        if (!c || typeof c !== 'object') continue;
        const r = c as Record<string, unknown>;
        const id = isValidFirestoreId(String(r.id || '')) ? String(r.id) : makeDocId('cal');
        const title = String(r.title || '').trim().slice(0, MAX_CAL_TITLE_LEN);
        if (!title) continue;
        const kind: CalItemKind =
          r.kind === 'lab' ? 'lab' : r.kind === 'holiday' ? 'holiday' : 'task';
        const day = Math.max(0, Math.min(6, Math.round(Number(r.day ?? 0) || 0)));
        const timeSlot = String(r.timeSlot || '14:00').trim().slice(0, 10) || '14:00';
        const subtitle =
          typeof r.subtitle === 'string' ? r.subtitle.trim().slice(0, MAX_CAL_SUBTITLE_LEN) : '';
        const date = typeof r.date === 'string' ? r.date.trim().slice(0, 20) : '';
        const semId =
          typeof r.semId === 'string' && isValidFirestoreId(r.semId) ? r.semId : undefined;
        const completedDates = sanitizeIsoDateList(r.completedDates);
        const skippedDates = sanitizeIsoDateList(r.skippedDates);
        ops.push({
          ref: doc(db, 'users', uid, 'calItems', id),
          data: {
            ownerId: uid,
            ...(semId ? { semId } : {}),
            day,
            ...(date ? { date } : {}),
            timeSlot,
            kind,
            title,
            ...(subtitle ? { subtitle } : {}),
            done: Boolean(r.done),
            ...(completedDates.length > 0 ? { completedDates } : {}),
            ...(skippedDates.length > 0 ? { skippedDates } : {}),
            notify: Boolean(r.notify),
            isTemplate: Boolean(r.isTemplate),
            createdAt: parseRestoredCreatedAt(r.createdAt),
            updatedAt: serverTimestamp(),
          },
        });
        writtenCalItems++;
      }

      for (let i = 0; i < ops.length; i += 400) {
        const batch = writeBatch(db);
        ops.slice(i, i + 400).forEach((op) => batch.set(op.ref, op.data));
        await batch.commit();
      }

      setLocalPending(0);
      await savePreferences({ lastSyncedAt: new Date().toISOString() });

      return {
        semesters: writtenSemesters,
        subjects: writtenSubjects,
        sessions: writtenSessions,
        calItems: writtenCalItems,
      };
    },
    [user, savePreferences]
  );

  const lastSyncedLabel = useMemo(
    () => formatLastSyncLabel(profile.lastSyncedAt),
    [profile.lastSyncedAt]
  );

  return (
    <SketchbookDataContext.Provider
      value={{
        semesters,
        activeSemesters,
        allSubjects,
        subjects,
        allSessions,
        sessions,
        allCalItems,
        calItems,
        activeSemId,
        activeSemester,
        unassignedSubjectsCount,
        dataLoading,
        syncing,
        isOnline,
        syncStatus,
        pendingCount,
        lastSyncedLabel,
        createSemester,
        updateSemester,
        selectSemester,
        renameSemester,
        updateSemesterStatus,
        deleteSemesterPermanently,
        deleteUnassignedSubjects,
        addSubject,
        updateSubject,
        deleteSubject,
        markRegularSession,
        addExtraSession,
        updateSession,
        deleteSession,
        addSlotToSubject,
        removeSlotFromSubject,
        saveDaySchedule,
        addCalItem,
        updateCalItem,
        toggleCalItemDone,
        skipCalItemDate,
        deleteCalItem,
        toggleHolidayDate,
        toggleHolidayDay,
        syncNow,
        fetchFullExportData,
        importBackupJson,
      }}
    >
      {children}
    </SketchbookDataContext.Provider>
  );
}

export function useSketchbookData() {
  const ctx = useContext(SketchbookDataContext);
  if (!ctx) throw new Error('useSketchbookData must be used within SketchbookDataProvider');
  return ctx;
}
