import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';

export interface RemoteVersionManifest {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  otaUrl?: string;
  otaVersion?: string;
  notes?: string;
}

export type UpdateCheckResult =
  | { kind: 'native'; manifest: RemoteVersionManifest }
  | { kind: 'ota-staged'; version: string }
  | { kind: 'none' };

/**
 * GitHub Releases `latest` manifest URL.
 * Can be overridden at build time via VITE_UPDATE_MANIFEST_URL.
 */
export const VERSION_MANIFEST_URL =
  import.meta.env.VITE_UPDATE_MANIFEST_URL ||
  'https://github.com/devPiyush08/AttendenceApp/releases/latest/download/version.json';

const OTA_VERSION_STORAGE_KEY = 'sam_ota_staged_version';

function getStoredOtaVersion(): string {
  try {
    return window.localStorage.getItem(OTA_VERSION_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function setStoredOtaVersion(version: string): void {
  try {
    window.localStorage.setItem(OTA_VERSION_STORAGE_KEY, version);
  } catch {
    // ignore storage errors
  }
}

/**
 * Marks the currently running web bundle as healthy so CapacitorUpdater
 * does not roll back on the next launch. No-op on web.
 */
export async function notifyUpdaterReady(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await CapacitorUpdater.notifyAppReady();
  } catch {
    // Never crash startup if the plugin is unavailable
  }
}

/**
 * Checks the remote GitHub Releases `version.json` manifest:
 * 1. If remote `versionCode` > installed native build, returns `{ kind: 'native', manifest }`
 *    so the UI can prompt the user to install the signed APK.
 * 2. Otherwise, if `otaUrl` is present for a newer web bundle, downloads it silently
 *    in the background and stages it for the next app launch/reload.
 *
 * Strictly a no-op on web or while offline.
 */
export async function checkForUpdates(): Promise<UpdateCheckResult> {
  if (!Capacitor.isNativePlatform()) return { kind: 'none' };
  if (typeof navigator !== 'undefined' && !navigator.onLine) return { kind: 'none' };

  try {
    const res = await fetch(VERSION_MANIFEST_URL, { cache: 'no-store' });
    if (!res.ok) return { kind: 'none' };

    const manifest = (await res.json()) as Partial<RemoteVersionManifest>;
    if (
      typeof manifest.versionCode !== 'number' ||
      !Number.isFinite(manifest.versionCode) ||
      typeof manifest.versionName !== 'string'
    ) {
      return { kind: 'none' };
    }

    const info = await App.getInfo();
    const installedVersionCode = Number.parseInt(info.build, 10) || 0;

    // Layer 2: Native APK update required (native/Java/plugin change)
    if (manifest.versionCode > installedVersionCode && typeof manifest.apkUrl === 'string' && manifest.apkUrl.trim()) {
      return {
        kind: 'native',
        manifest: {
          versionCode: manifest.versionCode,
          versionName: manifest.versionName,
          apkUrl: manifest.apkUrl.trim(),
          otaUrl: manifest.otaUrl,
          otaVersion: manifest.otaVersion,
          notes: manifest.notes,
        },
      };
    }

    // Layer 1: Silent OTA web bundle update
    if (typeof manifest.otaUrl === 'string' && manifest.otaUrl.trim()) {
      const targetOtaVersion =
        (typeof manifest.otaVersion === 'string' && manifest.otaVersion.trim()) ||
        `${manifest.versionName}-${manifest.versionCode}`;

      if (getStoredOtaVersion() === targetOtaVersion) {
        return { kind: 'none' };
      }

      const bundle = await CapacitorUpdater.download({
        url: manifest.otaUrl.trim(),
        version: targetOtaVersion,
      });

      await CapacitorUpdater.next({ id: bundle.id });
      setStoredOtaVersion(targetOtaVersion);

      return { kind: 'ota-staged', version: targetOtaVersion };
    }

    return { kind: 'none' };
  } catch {
    return { kind: 'none' };
  }
}

/** Opens the signed APK download URL in the system browser / downloader. */
export function openApkDownload(apkUrl: string): void {
  try {
    window.open(apkUrl, '_system', 'noopener,noreferrer');
  } catch {
    window.location.href = apkUrl;
  }
}
