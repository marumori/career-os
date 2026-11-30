import { describe, expect, it } from 'vitest';
import { markSyncError, markSyncOk, markSyncPending, readSyncHealth, syncStatus } from '../src/lib/google/syncHealth';

const s = (over: Partial<Parameters<typeof syncStatus>[0]>) =>
  syncStatus({ connected: true, hasSheet: true, syncing: false, liveToken: true, health: readSyncHealth(), ...over });

describe('sync health', () => {
  it('says sign-in is needed once the hour-long Google token lapses', () => {
    markSyncOk();
    expect(s({})).toBe('ok');
    expect(s({ liveToken: false })).toBe('needs-signin');
  });
  it('remembers unsynced changes and errors until a good sync', () => {
    markSyncPending();
    expect(s({})).toBe('pending');
    markSyncError('Quota exceeded');
    expect(s({ health: readSyncHealth() })).toBe('error');
    markSyncOk();
    expect(readSyncHealth()).toMatchObject({ pending: false, lastError: null });
  });
  it('is off without Google', () => {
    expect(s({ connected: false })).toBe('off');
  });
});
