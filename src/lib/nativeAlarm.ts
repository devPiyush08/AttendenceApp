import { registerPlugin } from '@capacitor/core';
import { isAndroidApp } from './platform';

export interface NativeAlarmScheduleOptions {
  id: number;
  title: string;
  body: string;
  triggerAt?: number;
  repeatDaily?: boolean;
  hour?: number;
  minute?: number;
  theme?: 'light' | 'dark';
  sessionId?: string;
}

export interface NativeAlarmPermissions {
  notifications: boolean;
  exactAlarm: boolean;
  fullScreenIntent: boolean;
}

export interface NativeAlarmPluginInterface {
  scheduleAlarm(options: NativeAlarmScheduleOptions): Promise<void>;
  cancelAlarm(options: { id: number }): Promise<void>;
  cancelAllAlarms(): Promise<void>;
  setTheme(options: { theme: 'light' | 'dark' }): Promise<void>;
  checkPermissions(): Promise<NativeAlarmPermissions>;
  openSettings(options: { target: 'notifications' | 'exactAlarm' | 'fullScreenIntent' }): Promise<void>;
  consumePendingAction(): Promise<{ sessionId: string }>;
}

const NativeAlarm = registerPlugin<NativeAlarmPluginInterface>('NativeAlarm');

export function getNativeTheme(): 'light' | 'dark' {
  try {
    return window.localStorage.getItem('sam_sketch_theme') === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export async function syncNativeAlarmTheme(theme: 'light' | 'dark'): Promise<void> {
  if (!isAndroidApp()) return;
  try {
    await NativeAlarm.setTheme({ theme });
  } catch {
    // Plugin unavailable in non-native environments
  }
}

export async function checkNativeAlarmPermissions(): Promise<NativeAlarmPermissions> {
  if (!isAndroidApp()) {
    return { notifications: true, exactAlarm: true, fullScreenIntent: true };
  }
  try {
    return await NativeAlarm.checkPermissions();
  } catch {
    return { notifications: false, exactAlarm: false, fullScreenIntent: false };
  }
}

export async function openNativeAlarmSettings(
  target: 'notifications' | 'exactAlarm' | 'fullScreenIntent'
): Promise<void> {
  if (!isAndroidApp()) return;
  try {
    await NativeAlarm.openSettings({ target });
  } catch {
    // ignore
  }
}

export async function consumePendingAlarmAction(): Promise<string> {
  if (!isAndroidApp()) return '';
  try {
    const res = await NativeAlarm.consumePendingAction();
    return res?.sessionId || '';
  } catch {
    return '';
  }
}

export { NativeAlarm };
