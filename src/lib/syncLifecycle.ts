import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { App as CapApp } from '@capacitor/app';
import { enableNetwork } from 'firebase/firestore';
import { db } from './firebase';
import { isNativeApp } from './platform';
import { scheduleDailyReminder } from './notifications';
import { consumePendingAlarmAction } from './nativeAlarm';

interface UseNativeLifecycleOptions {
  dailyReminder: boolean;
  reminderTime: string;
}

/**
 * Registers Capacitor native lifecycle listeners ONCE on mount (no-op on web):
 * - appStateChange: reconnect Firestore network, refresh daily reminder, and handle pending alarm actions.
 * - backButton: navigate React Router history inside the app; exit only on root/login routes.
 */
export function useNativeLifecycle({
  dailyReminder,
  reminderTime,
}: UseNativeLifecycleOptions): void {
  const navigate = useNavigate();
  const location = useLocation();

  const pathnameRef = useRef(location.pathname);
  const reminderRef = useRef({ dailyReminder, reminderTime });
  const navigateRef = useRef(navigate);

  useEffect(() => {
    pathnameRef.current = location.pathname;
  }, [location.pathname]);

  useEffect(() => {
    reminderRef.current = { dailyReminder, reminderTime };
  }, [dailyReminder, reminderTime]);

  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  useEffect(() => {
    if (!isNativeApp()) return;

    let disposed = false;
    const handles: Array<{ remove: () => Promise<void> }> = [];

    const checkPendingAction = async () => {
      const sessionId = await consumePendingAlarmAction();
      if (sessionId) {
        navigateRef.current('/calendar');
      }
    };

    const setup = async () => {
      const stateHandle = await CapApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) return;
        enableNetwork(db).catch((err) => {
          console.warn('Firestore enableNetwork on resume failed:', err);
        });
        const { reminderTime: time, dailyReminder: enabled } = reminderRef.current;
        scheduleDailyReminder(time, enabled).catch(() => {});
        checkPendingAction().catch(() => {});
      });

      if (disposed) {
        await stateHandle.remove();
        return;
      }
      handles.push(stateHandle);

      const backHandle = await CapApp.addListener('backButton', ({ canGoBack }) => {
        const path = pathnameRef.current;
        if (path === '/' || path === '/login') {
          CapApp.exitApp();
        } else if (canGoBack) {
          navigateRef.current(-1);
        } else {
          navigateRef.current('/', { replace: true });
        }
      });

      if (disposed) {
        await backHandle.remove();
        return;
      }
      handles.push(backHandle);

      // Handle cold launch from AlarmActivity "Mark Present"
      checkPendingAction().catch(() => {});
    };

    setup().catch((err) => console.warn('Native lifecycle setup failed:', err));

    return () => {
      disposed = true;
      handles.forEach((h) => {
        h.remove().catch(() => {});
      });
    };
  }, []);
}
