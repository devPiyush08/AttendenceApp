import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import {
  User,
  signInWithPopup,
  signInWithCredential,
  GoogleAuthProvider,
  browserPopupRedirectResolver,
  signOut as firebaseSignOut,
  onAuthStateChanged,
} from 'firebase/auth';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { isNativeApp } from '../lib/platform';
import { cancelAllReminders, scheduleDailyReminder } from '../lib/notifications';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { useTheme, ThemeMode, THEME_STORAGE_KEY } from './ThemeContext';

const DEFAULT_TARGET_KEY = 'sam_default_target';

export interface UserProfile {
  fullName: string;
  institute: string;
  branch: string;
  defaultTarget: number;
  offlineMode: boolean;
  dailyReminder: boolean;
  reminderTime: string;
  reminderSetupDone: boolean;
  chimeEnabled: boolean;
  activeSemId: string;
  lastSyncedAt: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signingIn: boolean;
  authError: string | null;
  defaultTarget: number;
  profile: UserProfile;
  signInWithGoogle: () => void;
  signOut: () => Promise<void>;
  savePreferences: (
    prefs: Partial<UserProfile> & { theme?: ThemeMode }
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function formatAuthError(error: unknown): string | null {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return null;
  }
  if (code === 'auth/popup-blocked') {
    return 'Pop-up was blocked by your browser. Please allow pop-ups for this site and try again.';
  }
  if (code === 'auth/internal-error') {
    return 'Google sign-in could not connect. Allow pop-ups and third-party cookies (or pause ad-blockers) for this preview, then try again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error during sign-in. Check your internet connection and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This preview domain is not authorized in Firebase Authentication.';
  }
  return 'Sign-in failed. Please allow pop-ups and try again.';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const popupInFlightRef = useRef(false);
  const { theme, setTheme } = useTheme();
  const [defaultTarget, setDefaultTarget] = useState<number>(() => {
    try {
      const saved = window.localStorage.getItem(DEFAULT_TARGET_KEY);
      const parsed = saved ? Number(saved) : 75;
      if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 100) return Math.round(parsed);
    } catch {
      // Ignore storage error
    }
    return 75;
  });

  const [profile, setProfile] = useState<UserProfile>({
    fullName: '',
    institute: '',
    branch: '',
    defaultTarget,
    offlineMode: false,
    dailyReminder: false,
    reminderTime: '20:00',
    reminderSetupDone: false,
    chimeEnabled: false,
    activeSemId: '',
    lastSyncedAt: '',
  });

  useEffect(() => {
    let active = true;

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!active) return;
      setUser(currentUser);
      setAuthError(null);

      try {
        if (currentUser) {
          const userRef = doc(db, 'users', currentUser.uid);
          const userSnap = await getDoc(userRef);
          if (!active) return;

          if (!userSnap.exists()) {
            const initialName = (currentUser.displayName || '').slice(0, 100);
            await setDoc(userRef, {
              email: currentUser.email ?? '',
              ...(initialName ? { fullName: initialName } : {}),
              defaultTarget: 75,
              theme: 'light',
              offlineMode: false,
              dailyReminder: false,
              reminderTime: '20:00',
              reminderSetupDone: false,
              chimeEnabled: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            setProfile((prev) => ({
              ...prev,
              fullName: initialName,
              defaultTarget: 75,
            }));
          } else {
            const data = userSnap.data();
            const nextTarget =
              typeof data.defaultTarget === 'number' &&
              Number.isFinite(data.defaultTarget) &&
              data.defaultTarget >= 1 &&
              data.defaultTarget <= 100
                ? Math.round(data.defaultTarget)
                : 75;

            setDefaultTarget(nextTarget);
            try {
              window.localStorage.setItem(DEFAULT_TARGET_KEY, String(nextTarget));
            } catch {
              // ignore
            }

            const nextReminderTime =
              typeof data.reminderTime === 'string' && data.reminderTime.trim()
                ? data.reminderTime
                : '20:00';
            const nextDailyReminder = Boolean(data.dailyReminder);

            setProfile({
              fullName:
                typeof data.fullName === 'string' && data.fullName.trim()
                  ? data.fullName
                  : currentUser.displayName || '',
              institute: typeof data.institute === 'string' ? data.institute : '',
              branch: typeof data.branch === 'string' ? data.branch : '',
              defaultTarget: nextTarget,
              offlineMode: Boolean(data.offlineMode),
              dailyReminder: nextDailyReminder,
              reminderTime: nextReminderTime,
              reminderSetupDone: Boolean(data.reminderSetupDone),
              chimeEnabled: Boolean(data.chimeEnabled),
              activeSemId: typeof data.activeSemId === 'string' ? data.activeSemId : '',
              lastSyncedAt: typeof data.lastSyncedAt === 'string' ? data.lastSyncedAt : '',
            });

            // Schedule daily reminder immediately after profile hydration on native apps
            if (isNativeApp()) {
              scheduleDailyReminder(nextReminderTime, nextDailyReminder).catch(() => {});
            }

            // Only apply Firestore theme if the user has no explicit local preference saved
            if (data.theme === 'dark' || data.theme === 'light') {
              let hasLocalTheme = false;
              try {
                const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
                hasLocalTheme = saved === 'light' || saved === 'dark';
              } catch {
                // Ignore storage errors
              }
              if (!hasLocalTheme) {
                setTheme(data.theme);
              }
            }
          }
        }
      } catch (error) {
        console.error('Error syncing user profile:', error);
      } finally {
        if (active) setLoading(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [setTheme]);

  // Call signInWithPopup synchronously on web inside the user click gesture.
  // On native Capacitor apps, use @capacitor-firebase/authentication and bridge
  // the returned ID token into Firebase JS Auth via signInWithCredential.
  const signInWithGoogle = useCallback(() => {
    if (popupInFlightRef.current) return;
    popupInFlightRef.current = true;
    setSigningIn(true);
    setAuthError(null);

    if (isNativeApp()) {
      FirebaseAuthentication.signInWithGoogle()
        .then(async (result) => {
          const idToken = result.credential?.idToken;
          if (!idToken) {
            throw new Error('Missing Google ID token from native sign-in.');
          }
          const credential = GoogleAuthProvider.credential(idToken);
          await signInWithCredential(auth, credential);
        })
        .catch((error: unknown) => {
          const msg = formatAuthError(error);
          if (msg) setAuthError(msg);
          console.error('Error signing in with Google (native)', error);
        })
        .finally(() => {
          popupInFlightRef.current = false;
          setSigningIn(false);
        });
      return;
    }

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    signInWithPopup(auth, provider, browserPopupRedirectResolver)
      .catch((error: unknown) => {
        const msg = formatAuthError(error);
        if (msg) setAuthError(msg);
        console.error('Error signing in with Google', error);
      })
      .finally(() => {
        popupInFlightRef.current = false;
        setSigningIn(false);
      });
  }, []);

  const signOut = useCallback(async () => {
    try {
      if (isNativeApp()) {
        await cancelAllReminders();
        await FirebaseAuthentication.signOut();
      }
      await firebaseSignOut(auth);
    } catch (error) {
      console.error('Error signing out', error);
    }
  }, []);

  const savePreferences = useCallback(
    async (prefs: Partial<UserProfile> & { theme?: ThemeMode }) => {
      const prevProfile = profile;
      const prevDefaultTarget = defaultTarget;
      const prevTheme = theme;
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      const patch: Partial<UserProfile> = {};

      if (typeof prefs.fullName === 'string') {
        const val = prefs.fullName.trim().slice(0, 100);
        patch.fullName = val;
        updates.fullName = val;
      }
      if (typeof prefs.institute === 'string') {
        const val = prefs.institute.trim().slice(0, 120);
        patch.institute = val;
        updates.institute = val;
      }
      if (typeof prefs.branch === 'string') {
        const val = prefs.branch.trim().slice(0, 100);
        patch.branch = val;
        updates.branch = val;
      }
      if (typeof prefs.defaultTarget === 'number' && Number.isFinite(prefs.defaultTarget)) {
        const clamped = Math.max(1, Math.min(100, Math.round(prefs.defaultTarget)));
        patch.defaultTarget = clamped;
        updates.defaultTarget = clamped;
        setDefaultTarget(clamped);
        try {
          window.localStorage.setItem(DEFAULT_TARGET_KEY, String(clamped));
        } catch {
          // ignore
        }
      }
      if (typeof prefs.offlineMode === 'boolean') {
        patch.offlineMode = prefs.offlineMode;
        updates.offlineMode = prefs.offlineMode;
      }
      if (typeof prefs.dailyReminder === 'boolean') {
        patch.dailyReminder = prefs.dailyReminder;
        updates.dailyReminder = prefs.dailyReminder;
        const nextTime =
          typeof prefs.reminderTime === 'string' && prefs.reminderTime.trim()
            ? prefs.reminderTime.trim()
            : prevProfile.reminderTime;
        scheduleDailyReminder(nextTime, prefs.dailyReminder).catch(() => {});
      } else if (typeof prefs.reminderTime === 'string' && prefs.reminderTime.trim()) {
        scheduleDailyReminder(prefs.reminderTime.trim(), prevProfile.dailyReminder).catch(() => {});
      }
      if (typeof prefs.reminderTime === 'string') {
        const val = prefs.reminderTime.trim().slice(0, 10) || '20:00';
        patch.reminderTime = val;
        updates.reminderTime = val;
      }
      if (typeof prefs.reminderSetupDone === 'boolean') {
        patch.reminderSetupDone = prefs.reminderSetupDone;
        updates.reminderSetupDone = prefs.reminderSetupDone;
      }
      if (typeof prefs.chimeEnabled === 'boolean') {
        patch.chimeEnabled = prefs.chimeEnabled;
        updates.chimeEnabled = prefs.chimeEnabled;
      }
      if (typeof prefs.activeSemId === 'string') {
        const val = prefs.activeSemId.slice(0, 128);
        patch.activeSemId = val;
        updates.activeSemId = val;
      }
      if (typeof prefs.lastSyncedAt === 'string') {
        const val = prefs.lastSyncedAt.slice(0, 60);
        patch.lastSyncedAt = val;
        updates.lastSyncedAt = val;
      }
      if (prefs.theme) {
        setTheme(prefs.theme);
        updates.theme = prefs.theme;
      }

      if (Object.keys(patch).length > 0) {
        setProfile((prev) => ({ ...prev, ...patch }));
      }

      if (!user) return;
      try {
        await updateDoc(doc(db, 'users', user.uid), updates);
      } catch (error) {
        // Roll back optimistic state, localStorage, and theme when Firestore rejects/fails
        setProfile(prevProfile);
        if (typeof prefs.defaultTarget === 'number') {
          setDefaultTarget(prevDefaultTarget);
          try {
            window.localStorage.setItem(DEFAULT_TARGET_KEY, String(prevDefaultTarget));
          } catch {
            // ignore
          }
        }
        if (prefs.theme) {
          setTheme(prevTheme);
        }
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user, profile, defaultTarget, theme, setTheme]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signingIn,
        authError,
        defaultTarget,
        profile,
        signInWithGoogle,
        signOut,
        savePreferences,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
