/**
 * Which Google account this browser's Career OS data belongs to.
 *
 * Local data lives in the browser, not in the Google account. On a shared or
 * family computer, signing in as a second person must never push the first
 * person's applications into the second person's sheet, so the first Google
 * account that connects "owns" the browser's workspace until it is cleared.
 */
const OWNER_KEY = 'career_os_v6_workspace_owner';

export function readWorkspaceOwner(): string | null {
  try {
    return localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
}

export function setWorkspaceOwner(email: string): void {
  try {
    localStorage.setItem(OWNER_KEY, email.trim().toLowerCase());
  } catch {
    /* ignore */
  }
}

export type OwnerCheck = { ok: true; firstTime: boolean } | { ok: false; owner: string };

/** Decide whether `email` may use this browser's workspace. Unknown email (Google did not say) is allowed. */
export function checkWorkspaceOwner(email: string | null | undefined): OwnerCheck {
  const owner = readWorkspaceOwner();
  if (!email) return { ok: true, firstTime: false };
  if (!owner) return { ok: true, firstTime: true };
  return owner === email.trim().toLowerCase() ? { ok: true, firstTime: false } : { ok: false, owner };
}

/** Removes every Career OS key from this browser (records, settings, audit, tokens, AI key). */
export function clearBrowserWorkspace(): number {
  let removed = 0;
  for (const store of [localStorage, sessionStorage]) {
    const keys: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith('career_os')) keys.push(k);
    }
    for (const k of keys) {
      store.removeItem(k);
      removed++;
    }
  }
  return removed;
}

/** Shows only the start of an address, e.g. "chan…@gmail.com", so a shared screen does not reveal it in full. */
export function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (!domain) return email;
  return `${user.slice(0, Math.min(3, user.length))}…@${domain}`;
}
