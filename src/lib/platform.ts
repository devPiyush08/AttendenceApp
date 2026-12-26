/**
 * Detects whether the app is running inside a native wrapper (e.g. Capacitor,
 * Cordova, WebView) or as an installed standalone PWA rather than a standard
 * web browser tab.
 */
export function isAppPlatform(): boolean {
  if (typeof window === 'undefined') return false;

  const w = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
    cordova?: unknown;
  };

  if (w.Capacitor?.isNativePlatform?.()) return true;
  if (w.cordova) return true;

  if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
  if ((window.navigator as Navigator & { standalone?: boolean }).standalone === true) {
    return true;
  }

  return false;
}
