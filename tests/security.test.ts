import { describe, expect, it } from 'vitest';
import { evaluateSheetAccess, isPrivate } from '../src/lib/google/sheetSecurity';
import { isLocked, markUnlocked, saveAppLock } from '../src/lib/security/appLock';

const owner = 'chan@gmail.com';
const ownerPerm = { type: 'user', role: 'owner', emailAddress: 'Chan@gmail.com' };

describe('sheet access check', () => {
  it('is private when only the owner has access and made the last change', () => {
    const a = evaluateSheetAccess({ permissions: [ownerPerm], lastModifyingUser: { emailAddress: owner, me: true } }, owner);
    expect(isPrivate(a)).toBe(true);
  });

  it('flags link sharing, other people and domains', () => {
    const a = evaluateSheetAccess(
      {
        permissions: [ownerPerm, { type: 'anyone', role: 'reader' }, { type: 'user', role: 'writer', emailAddress: 'sis@gmail.com' }, { type: 'domain', role: 'reader', domain: 'corp.com' }],
        lastModifyingUser: { me: true }
      },
      owner
    );
    expect(a.anyoneWithLink).toBe(true);
    expect(a.others).toEqual([{ who: 'sis@gmail.com', role: 'writer' }, { who: 'corp.com', role: 'reader' }]);
    expect(isPrivate(a)).toBe(false);
  });

  it('flags a change made by another account', () => {
    const a = evaluateSheetAccess({ permissions: [ownerPerm], lastModifyingUser: { emailAddress: 'sis@gmail.com', me: false } }, owner);
    expect(a.modifiedByOther).toBe(true);
    expect(isPrivate(a)).toBe(false);
  });

  it('treats an unchecked sheet as not yet known to be private', () => {
    expect(isPrivate(null)).toBe(false);
  });
});

describe('app lock', () => {
  it('locks only when turned on, owned, and this tab has not signed in', () => {
    expect(isLocked(owner)).toBe(false);
    saveAppLock(true);
    expect(isLocked(null)).toBe(false);
    expect(isLocked(owner)).toBe(true);
    markUnlocked();
    expect(isLocked(owner)).toBe(false);
  });
});
