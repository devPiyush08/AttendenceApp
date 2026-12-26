import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { App as CapApp } from '@capacitor/app';
import { enableNetwork } from 'firebase/firestore';
import { db } from './firebase';
import { isNativeApp } from './platform';
import { scheduleDailyReminder } from './notifications';

interface UseNativeLifecycleOptions {
  dailyReminder: boolean;
  reminderTime: string;
}

/**
 * Registers Capacitor native lifecycle listeners (no-op on web):
 * - appStateChange: reconnect Firestore network and refresh daily reminder when foregrounded.
 * - backButton: navigate React Router history inside the app; exit only on root/login routes.
 */
export function useNativeLifecycle({
  dailyReminder,
  reminderTime,
}: UseNativeLifecycleOptions): void {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!isNativeApp()) return;

    let disposed = false;
    const handles: Array<{ remove: () => Promise<void> }> = [];

    const setup = async () => {
      const stateHandle = await CapApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) return;
        enableNetwork(db).catch((err) => {
          console.warn('Firestore enableNetwork on resume failed:', err);
        });
        scheduleDailyReminder(reminderTime, dailyReminder).catch(() => {});
      });

      if (disposed) {
        await stateHandle.remove();
        return;
      }
      handles.push(stateHandle);

      const backHandle = await CapApp.addListener('backButton', ({ canGoBack }) => {
        const path = location.pathname;
        if (path === '/' || path === '/login') {
          CapApp.exitApp();
        } else if (canGoBack) {
          navigate(-1);
        } else {
          navigate('/', { replace: true });
        }
      });

      if (disposed) {
        await backHandle.remove();
        return;
      }
      handles.push(backHandle);
    };

    setup().catch((err) => console.warn('Native lifecycle setup failed:', err));

    return () => {
      disposed = true;
      handles.forEach((h) => {
        h.remove().catch(() => {});
      });
    };
  }, [navigate, location.pathname, dailyReminder, reminderTime]);
}
