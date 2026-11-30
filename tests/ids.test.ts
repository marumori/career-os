import { describe, expect, it } from 'vitest';
import { generateRecordId, isLegacyCounterId } from '../src/lib/ids/idGenerator';
import { localWorkspace } from '../src/lib/storage/localWorkspace';
import { Application } from '../src/types';

const base = {
  status: 'Applied',
  appliedDate: '2026-11-01',
  applicationChannel: 'Direct',
  applicationMethod: 'Other',
  evidenceSource: 'Manual Input'
};

describe('record IDs', () => {
  it('are random, not a per-device counter', () => {
    const ids = new Set(Array.from({ length: 2000 }, () => generateRecordId('APP')));
    expect(ids.size).toBe(2000);
    for (const id of ids) expect(id).toMatch(/^APP-[0-9A-HJKMNP-TV-Z]{8}$/);
    expect(isLegacyCounterId('APP-000001')).toBe(true);
    expect(isLegacyCounterId(generateRecordId('APP'))).toBe(false);
  });

  it('a second device no longer overwrites the first device’s application', () => {
    const laptop = localWorkspace.createApplication({ ...base, company: 'Swire', jobTitle: 'FC' });
    const fromSheet = localWorkspace.loadAll('init').applications;
    localStorage.clear(); // the phone
    localWorkspace.mergeFromRemote({ opportunities: [], applications: fromSheet, actions: [], settings: null });
    const phone = localWorkspace.createApplication({ ...base, company: 'HSBC', jobTitle: 'FC' });
    localWorkspace.mergeFromRemote({ opportunities: [], applications: fromSheet, actions: [], settings: null });
    const companies = localWorkspace.loadAll('init').applications.map((a) => a.company).sort();
    expect(phone.id).not.toBe(laptop.id);
    expect(companies).toEqual(['HSBC', 'Swire']);
  });

  it('re-keys an old clashing ID and its references instead of dropping a record', () => {
    const mine: Application = {
      ...base, id: 'APP-000001', company: 'HSBC', jobTitle: 'FC',
      lastActivityAt: '2026-11-02T00:00:00Z', createdAt: '2026-11-02T00:00:00Z', updatedAt: '2026-11-02T00:00:00Z', deletedAt: null
    };
    localStorage.setItem('career_os_v1_applications', JSON.stringify([mine]));
    localStorage.setItem('career_os_v1_actions', JSON.stringify([{ id: 'ACT-X', title: 'Chase', linkedRecordId: 'APP-000001', createdAt: 'a', updatedAt: 'a' }]));
    const theirs = { ...mine, company: 'Swire', createdAt: '2026-11-01T00:00:00Z' };
    const renamed = localWorkspace.resolveIdClashes({ applications: [theirs] });
    const newId = renamed['APP-000001'];
    expect(newId).toMatch(/^APP-/);
    localWorkspace.mergeFromRemote({ opportunities: [], applications: [theirs], actions: [], settings: null });
    const data = localWorkspace.loadAll('init');
    expect(data.applications.map((a) => a.company).sort()).toEqual(['HSBC', 'Swire']);
    expect(data.applications.find((a) => a.company === 'HSBC')!.id).toBe(newId);
    expect(data.actions[0].linkedRecordId).toBe(newId);
  });

  it('leaves the same record (same createdAt) alone', () => {
    const a = localWorkspace.createApplication({ ...base, company: 'AIA', jobTitle: 'FP&A' });
    expect(localWorkspace.resolveIdClashes({ applications: [{ ...a }] })).toEqual({});
  });
});
