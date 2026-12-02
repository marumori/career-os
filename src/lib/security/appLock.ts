/**
 * Optional app lock: when on, this browser shows nothing until the workspace
 * owner signs in to Google in this tab. The unlock lasts until the tab closes.
 */
const LOCK_KEY = 'career_os_v7_require_signin';
const UNLOCKED_KEY = 'career_os_v7_unlocked';

export function readAppLock(): boolean {
  try {
    return localStorage.getItem(LOCK_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveAppLock(on: boolean): void {
  try {
    if (on) localStorage.setItem(LOCK_KEY, '1');
    else localStorage.removeItem(LOCK_KEY);
    window.dispatchEvent(new CustomEvent('career-os:app-lock'));
  } catch {
    /* ignore */
  }
}

export function isUnlocked(): boolean {
  try {
    return sessionStorage.getItem(UNLOCKED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markUnlocked(): void {
  try {
    sessionStorage.setItem(UNLOCKED_KEY, '1');
    window.dispatchEvent(new CustomEvent('career-os:app-lock'));
  } catch {
    /* ignore */
  }
}

/** Locked = the lock is on, a Google account owns this workspace, and this tab has not signed in yet. */
export function isLocked(owner: string | null): boolean {
  return readAppLock() && Boolean(owner) && !isUnlocked();
}
