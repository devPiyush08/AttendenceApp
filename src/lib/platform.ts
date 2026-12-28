import { Capacitor } from '@capacitor/core';

/** True when running inside a native Capacitor app shell (Android / iOS). */
export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

/** True when running inside the native Android Capacitor app. */
export const isAndroidApp = (): boolean => Capacitor.getPlatform() === 'android';

/**
 * Detects whether the app is running inside a native wrapper (Capacitor)
 * or as an installed standalone PWA rather than a standard web browser tab.
 */
export function isAppPlatform(): boolean {
  if (typeof window === 'undefined') return false;
  if (isNativeApp()) return true;
  if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
  if ((window.navigator as Navigator & { standalone?: boolean }).standalone === true) {
    return true;
  }
  return false;
}
