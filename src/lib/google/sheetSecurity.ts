import { getValidAccessToken } from './oauth';

/**
 * Checks that the user's Career OS Sheet is private to them (confidentiality)
 * and that nobody else has edited it (integrity). Uses only the Drive metadata
 * of the Sheet Career OS created, which the drive.file scope allows.
 */
export interface SheetAccess {
  checkedAt: string;
  /** People, groups or domains other than the owner who can open the Sheet. */
  others: { who: string; role: string }[];
  /** Anyone with the link can open it. */
  anyoneWithLink: boolean;
  /** Who last changed the Sheet, if Google says. */
  lastModifiedBy: string | null;
  /** The last change was made by someone other than the owner. */
  modifiedByOther: boolean;
}

interface DrivePermission {
  type?: string;
  role?: string;
  emailAddress?: string;
  domain?: string;
}

interface DriveFileMeta {
  permissions?: DrivePermission[];
  lastModifyingUser?: { emailAddress?: string; me?: boolean };
}

const KEY = 'career_os_v7_sheet_access';
/** Re-check at most this often during background syncs. */
export const ACCESS_CHECK_EVERY_MS = 6 * 3600_000;

export function evaluateSheetAccess(meta: DriveFileMeta, ownerEmail: string | null, now = new Date()): SheetAccess {
  const owner = (ownerEmail ?? '').trim().toLowerCase();
  const others: SheetAccess['others'] = [];
  let anyoneWithLink = false;
  for (const p of meta.permissions ?? []) {
    if (p.role === 'owner') continue;
    const email = (p.emailAddress ?? '').toLowerCase();
    if (p.type === 'anyone') {
      anyoneWithLink = true;
      continue;
    }
    if (p.type === 'user' && email && email === owner) continue;
    others.push({ who: p.emailAddress || p.domain || p.type || 'unknown', role: p.role ?? 'reader' });
  }
  const lastBy = meta.lastModifyingUser?.emailAddress?.toLowerCase() ?? null;
  const modifiedByOther = meta.lastModifyingUser?.me === false || Boolean(lastBy && owner && lastBy !== owner);
  return { checkedAt: now.toISOString(), others, anyoneWithLink, lastModifiedBy: lastBy, modifiedByOther };
}

export function isPrivate(a: SheetAccess | null): boolean {
  return Boolean(a) && !a!.anyoneWithLink && a!.others.length === 0 && !a!.modifiedByOther;
}

export function readSheetAccess(): SheetAccess | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as SheetAccess) : null;
  } catch {
    return null;
  }
}

function saveSheetAccess(a: SheetAccess): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(a));
    window.dispatchEvent(new CustomEvent('career-os:sheet-access'));
  } catch {
    /* ignore */
  }
}

export async function checkSheetAccess(spreadsheetId: string, ownerEmail: string | null): Promise<SheetAccess> {
  const token = await getValidAccessToken();
  const fields = 'permissions(type,role,emailAddress,domain),lastModifyingUser(emailAddress,me)';
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}?fields=${encodeURIComponent(fields)}&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) throw new Error(`Drive metadata ${res.status}`);
  const access = evaluateSheetAccess((await res.json()) as DriveFileMeta, ownerEmail);
  saveSheetAccess(access);
  return access;
}

/** Background check: only when the last one is older than ACCESS_CHECK_EVERY_MS. Never throws. */
export async function maybeCheckSheetAccess(spreadsheetId: string, ownerEmail: string | null): Promise<SheetAccess | null> {
  const last = readSheetAccess();
  if (last && Date.now() - Date.parse(last.checkedAt) < ACCESS_CHECK_EVERY_MS) return last;
  try {
    return await checkSheetAccess(spreadsheetId, ownerEmail);
  } catch {
    return last;
  }
}
