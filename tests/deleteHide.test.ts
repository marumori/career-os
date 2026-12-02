import { describe, expect, it } from 'vitest';
import { localWorkspace } from '../src/lib/storage/localWorkspace';
import { trashCareerOsFiles } from '../src/lib/google/deleteEverything';
import { isHidden, setHidden } from '../src/components/PrivacyShield';

const base = { status: 'Applied', appliedDate: '2026-11-01', applicationChannel: 'Direct', applicationMethod: 'Other', evidenceSource: 'Manual Input' };

describe('bulk delete undo', () => {
  it('brings deleted applications back', () => {
    const a = localWorkspace.createApplication({ ...base, company: 'AIA', jobTitle: 'FP&A' } as never);
    const b = localWorkspace.createApplication({ ...base, company: 'Swire', jobTitle: 'FC' } as never);
    localWorkspace.softDeleteApplication(a.id);
    localWorkspace.softDeleteApplication(b.id);
    localWorkspace.undeleteRecords('applications', [a.id, b.id]);
    const apps = localWorkspace.loadAll().applications;
    expect(apps.filter((x) => !x.deletedAt)).toHaveLength(2);
  });
});

describe('delete everything in Google', () => {
  it('trashes the Sheet and the Career OS folders, nothing else', async () => {
    sessionStorage.setItem('career_os_v5_google_token', JSON.stringify({ accessToken: 't', expiresAt: Date.now() + 3600e3, scope: 'drive.file' }));
    const calls: { url: string; method: string; body?: string }[] = [];
    (globalThis as { fetch: unknown }).fetch = async (url: string, init?: { method?: string; body?: string }) => {
      calls.push({ url, method: init?.method ?? 'GET', body: init?.body });
      if (!init?.method) {
        const name = decodeURIComponent(url).includes('Career OS Backups') ? 'B1' : 'C1';
        return { ok: true, status: 200, json: async () => ({ files: [{ id: name }] }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    };
    const r = await trashCareerOsFiles('SHEET', ['B1']);
    expect(r.failed).toEqual([]);
    expect(r.trashed.sort()).toEqual(['B1', 'C1', 'SHEET']);
    const patches = calls.filter((c) => c.method === 'PATCH');
    expect(patches).toHaveLength(3);
    expect(patches.every((c) => c.body === JSON.stringify({ trashed: true }))).toBe(true);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });
});

describe('privacy screen', () => {
  it('stays hidden in this tab until shown again', () => {
    expect(isHidden()).toBe(false);
    setHidden(true);
    expect(isHidden()).toBe(true);
    setHidden(false);
    expect(isHidden()).toBe(false);
  });
});
