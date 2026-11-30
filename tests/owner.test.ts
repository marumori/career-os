import { describe, expect, it } from 'vitest';
import { checkWorkspaceOwner, clearBrowserWorkspace, maskEmail, setWorkspaceOwner } from '../src/lib/storage/workspaceOwner';

describe('workspace owner', () => {
  it('lets the first account in, then only that account', () => {
    expect(checkWorkspaceOwner('Chan@Gmail.com')).toEqual({ ok: true, firstTime: true });
    setWorkspaceOwner('Chan@Gmail.com');
    expect(checkWorkspaceOwner('chan@gmail.com')).toEqual({ ok: true, firstTime: false });
    expect(checkWorkspaceOwner('sister@gmail.com')).toEqual({ ok: false, owner: 'chan@gmail.com' });
  });
  it('clears every Career OS key and nothing else', () => {
    localStorage.setItem('career_os_v1_applications', '[]');
    sessionStorage.setItem('career_os_v5_google_token', '{}');
    localStorage.setItem('other_app', 'keep');
    expect(clearBrowserWorkspace()).toBe(2);
    expect(localStorage.getItem('other_app')).toBe('keep');
  });
  it('masks addresses', () => {
    expect(maskEmail('chantaiman@gmail.com')).toBe('cha…@gmail.com');
  });
});
