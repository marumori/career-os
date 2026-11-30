import { describe, expect, it } from 'vitest';
import { localWorkspace, readRecoveryIssues } from '../src/lib/storage/localWorkspace';
import { syncWithSheet } from '../src/lib/google/sync';
import { dataRows, installFakeSheets } from './fakeSheets';

const base = { status: 'Applied', appliedDate: '2026-11-01', applicationChannel: 'Direct', applicationMethod: 'Other', evidenceSource: 'Manual Input' };
const APPS = 'career_os_v1_applications';
const keys = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!);

describe('unreadable data and restore', () => {
  it('sets damaged data aside once and says which part is affected', () => {
    localWorkspace.createApplication({ ...base, company: 'Swire', jobTitle: 'FC' });
    localStorage.setItem(APPS, '[{"id":"APP-1",'); // cut off mid-write
    expect(localWorkspace.loadAll().applications).toEqual([]);
    localWorkspace.loadAll();
    const issues = readRecoveryIssues();
    expect(issues).toHaveLength(1);
    expect(issues[0].area).toBe('applications');
    expect(localStorage.getItem(issues[0].quarantineKey)).toBe('[{"id":"APP-1",');
    expect(keys().filter((k) => k.startsWith('career_os_quarantine_'))).toHaveLength(1);
  });

  it('a list holding the wrong thing does not break the app', () => {
    localStorage.setItem(APPS, '{"oops":true}');
    expect(localWorkspace.loadAll().applications).toEqual([]);
    expect(readRecoveryIssues()[0].area).toBe('applications');
    localStorage.setItem('career_os_v1_actions', '[null, 3, {"id":"ACT-1","title":"x"}]');
    expect(localWorkspace.loadAll().actions.map((a) => a.id)).toEqual(['ACT-1']);
  });

  it('gets damaged applications back from the Google Sheet', async () => {
    const sheet = installFakeSheets();
    localWorkspace.createApplication({ ...base, company: 'Swire', jobTitle: 'FC' });
    localWorkspace.createApplication({ ...base, company: 'AIA', jobTitle: 'FP&A' });
    await syncWithSheet('S1');
    localStorage.setItem(APPS, 'garbage');
    localWorkspace.loadAll();
    await syncWithSheet('S1');
    expect(localWorkspace.loadAll().applications.map((a) => a.company).sort()).toEqual(['AIA', 'Swire']);
    expect(dataRows(sheet, 'Tracker')).toHaveLength(2);
    expect(readRecoveryIssues()).toEqual([]);
  });

  it('restores a backup file and keeps the current data aside', () => {
    localWorkspace.createApplication({ ...base, company: 'Swire', jobTitle: 'FC' });
    const backup = localWorkspace.exportSnapshot();
    localWorkspace.createApplication({ ...base, company: 'AIA', jobTitle: 'FP&A' });
    expect(localWorkspace.previewSnapshot(backup).counts.applications).toBe(1);
    localWorkspace.restoreSnapshot(backup);
    expect(localWorkspace.loadAll().applications.map((a) => a.company)).toEqual(['Swire']);
    expect(keys().some((k) => k.includes('pre_restore'))).toBe(true);
  });

  it('refuses a file that is not a backup', () => {
    expect(() => localWorkspace.previewSnapshot('hello')).toThrow(/not a Career OS backup/);
    expect(() => localWorkspace.previewSnapshot('{"applications":"x"}')).toThrow(/damaged/);
    expect(() => localWorkspace.previewSnapshot('{"foo":1}')).toThrow(/not a Career OS backup/);
  });
});
