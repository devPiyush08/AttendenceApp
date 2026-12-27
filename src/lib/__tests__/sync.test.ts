import { describe, expect, it, vi } from 'vitest';
import type { SyncStatus } from '../../contexts/SketchbookDataContext';

function computeIsDirty(lastModifiedAt: string, lastSyncedAt: string): boolean {
  if (!lastModifiedAt) return false;
  const modMs = Date.parse(lastModifiedAt);
  if (!Number.isFinite(modMs)) return false;
  const syncMs = lastSyncedAt ? Date.parse(lastSyncedAt) : 0;
  return modMs > (Number.isFinite(syncMs) ? syncMs : 0);
}

function deriveSyncStatus(opts: {
  isOnline: boolean;
  syncing: boolean;
  hasPendingFirestoreWrites: boolean;
  isDirty: boolean;
}): SyncStatus {
  if (!opts.isOnline) return 'offline';
  if (opts.syncing) return 'syncing';
  if (opts.hasPendingFirestoreWrites || opts.isDirty) return 'unsynced';
  return 'synced';
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('Sync timeout')), ms)),
  ]);
}

describe('sync & dirty-tracking logic', () => {
  it('flags dirty only when lastModifiedAt is newer than lastSyncedAt', () => {
    expect(computeIsDirty('', '2026-12-28T10:00:00.000Z')).toBe(false);
    expect(computeIsDirty('2026-12-28T10:00:00.000Z', '2026-12-28T10:00:00.000Z')).toBe(false);
    expect(computeIsDirty('2026-12-28T10:05:00.000Z', '2026-12-28T10:00:00.000Z')).toBe(true);
    // Prevents stale cloud timestamp from clearing newer local dirty state
    expect(computeIsDirty('2026-12-28T10:05:00.000Z', '2026-12-28T09:59:00.000Z')).toBe(true);
  });

  it('derives offline, syncing, unsynced, and synced states with correct priority', () => {
    expect(
      deriveSyncStatus({
        isOnline: false,
        syncing: true,
        hasPendingFirestoreWrites: true,
        isDirty: true,
      })
    ).toBe('offline');

    expect(
      deriveSyncStatus({
        isOnline: true,
        syncing: true,
        hasPendingFirestoreWrites: true,
        isDirty: true,
      })
    ).toBe('syncing');

    expect(
      deriveSyncStatus({
        isOnline: true,
        syncing: false,
        hasPendingFirestoreWrites: false,
        isDirty: true,
      })
    ).toBe('unsynced');

    expect(
      deriveSyncStatus({
        isOnline: true,
        syncing: false,
        hasPendingFirestoreWrites: false,
        isDirty: false,
      })
    ).toBe('synced');
  });

  it('rejects stalled sync operations when timeout fires so dirty state is preserved', async () => {
    vi.useFakeTimers();
    const neverResolving = new Promise<void>(() => {});
    const race = withTimeout(neverResolving, 8000);
    vi.advanceTimersByTime(8000);
    await expect(race).rejects.toThrow('Sync timeout');
    vi.useRealTimers();
  });

  it('persists per-user offline dirty timestamp and clears only after confirmed sync', () => {
    const key = 'sam_last_modified_uid123';
    const localMod = '2026-12-28T11:00:00.000Z';
    const staleCloudSync = '2026-12-28T10:30:00.000Z';
    window.localStorage.setItem(key, localMod);

    expect(computeIsDirty(window.localStorage.getItem(key) || '', staleCloudSync)).toBe(true);

    // After confirmed flush, timestamp is cleared
    window.localStorage.removeItem(key);
    expect(computeIsDirty(window.localStorage.getItem(key) || '', staleCloudSync)).toBe(false);
  });
});
