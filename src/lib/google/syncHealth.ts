/**
 * What the user needs to know about Google Sheet sync, kept across reloads:
 * when it last worked, whether changes are waiting, and the last error.
 * Google browser sign-in lasts about an hour, so "waiting for sign-in" is a
 * normal state that the app must show instead of hiding.
 */
const KEY = 'career_os_v6_sync_health';

export interface SyncHealthRecord {
  lastOkAt: string | null;
  lastAttemptAt: string | null;
  lastError: string | null;
  /** Local changes made since the last successful sync. */
  pending: boolean;
}

export type SyncStatus = 'off' | 'syncing' | 'ok' | 'pending' | 'needs-signin' | 'error';

const EMPTY: SyncHealthRecord = { lastOkAt: null, lastAttemptAt: null, lastError: null, pending: false };

export function readSyncHealth(): SyncHealthRecord {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<SyncHealthRecord>) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

function save(patch: Partial<SyncHealthRecord>): SyncHealthRecord {
  const next = { ...readSyncHealth(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full: the in-memory value is still returned */
  }
  return next;
}

export const markSyncPending = () => save({ pending: true });
export const markSyncAttempt = () => save({ lastAttemptAt: new Date().toISOString() });
export const markSyncOk = () => save({ lastOkAt: new Date().toISOString(), lastError: null, pending: false });
export const markSyncError = (message: string) => save({ lastError: message });
export const clearSyncError = () => save({ lastError: null });
export const clearSyncHealth = () => save(EMPTY);

export function syncStatus(input: {
  connected: boolean;
  hasSheet: boolean;
  syncing: boolean;
  liveToken: boolean;
  health: SyncHealthRecord;
}): SyncStatus {
  if (!input.connected || !input.hasSheet) return 'off';
  if (input.syncing) return 'syncing';
  if (!input.liveToken) return 'needs-signin';
  if (input.health.lastError) return 'error';
  if (input.health.pending) return 'pending';
  return 'ok';
}
