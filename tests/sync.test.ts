import { describe, expect, it } from 'vitest';
import { localWorkspace } from '../src/lib/storage/localWorkspace';
import { syncWithSheet } from '../src/lib/google/sync';
import { dataRows, installFakeSheets } from './fakeSheets';

const base = { status: 'Applied', appliedDate: '2026-11-01', applicationChannel: 'Direct', applicationMethod: 'Other', evidenceSource: 'Manual Input' };
const aiRow = (subject: string, company: string, status: string) =>
  ['', '2026-11-29', 'Email', `hr@${company.toLowerCase()}.com`, subject, company, '', status, '', '', `${subject} from ${company}`];

describe('Google Sheet sync', () => {
  it('writes every application and picks up an AI patrol row', async () => {
    const sheet = installFakeSheets();
    localWorkspace.createApplication({ ...base, company: 'Swire', jobTitle: 'FC' });
    localWorkspace.createApplication({ ...base, company: 'AIA', jobTitle: 'FP&A' });
    await syncWithSheet('S1');
    expect(dataRows(sheet, 'Tracker')).toHaveLength(2);
    sheet.tabs['Updates'].push(aiRow('Interview invitation', 'AIA', 'Interviewing'));
    const r = await syncWithSheet('S1');
    expect(r.newUpdates).toBe(1);
    expect(localWorkspace.loadAll('init').applications.find((a) => a.company === 'AIA')!.status).toBe('Interviewing');
  });

  it('keeps a row the AI patrol appends while Career OS is syncing', async () => {
    const sheet = installFakeSheets();
    localWorkspace.createApplication({ ...base, company: 'Swire', jobTitle: 'FC' });
    await syncWithSheet('S1');
    sheet.afterNextRead = () => sheet.tabs['Updates'].push(aiRow('Offer letter', 'Swire', 'Offer'));
    await syncWithSheet('S1');
    expect(dataRows(sheet, 'Updates').some((r) => r[4] === 'Offer letter')).toBe(true);
    expect(localWorkspace.loadAll('init').evidenceInbox.filter((e) => e.subjectOrTitle === 'Offer letter')).toHaveLength(1);
  });

  it('leaves the last good copy in the sheet when a write fails', async () => {
    const sheet = installFakeSheets();
    localWorkspace.createApplication({ ...base, company: 'Swire', jobTitle: 'FC' });
    localWorkspace.createApplication({ ...base, company: 'AIA', jobTitle: 'FP&A' });
    await syncWithSheet('S1');
    const before = JSON.stringify(sheet.tabs['_CareerOS']);
    sheet.failNextWrite = true;
    await expect(syncWithSheet('S1')).rejects.toThrow(/Quota/);
    expect(dataRows(sheet, 'Tracker')).toHaveLength(2);
    expect(JSON.stringify(sheet.tabs['_CareerOS'])).toBe(before);
  });

  it('blanks out rows left over from a longer previous write', async () => {
    const sheet = installFakeSheets();
    const a = localWorkspace.createApplication({ ...base, company: 'Swire', jobTitle: 'FC' });
    localWorkspace.createApplication({ ...base, company: 'AIA', jobTitle: 'FP&A' });
    await syncWithSheet('S1');
    localWorkspace.softDeleteApplication(a.id);
    await syncWithSheet('S1');
    expect(dataRows(sheet, 'Tracker').map((r) => r[1])).toEqual(['AIA']);
  });

  it('does not import the same ID-less sheet row twice', async () => {
    const sheet = installFakeSheets();
    localWorkspace.createApplication({ ...base, company: 'AIA', jobTitle: 'FP&A' });
    await syncWithSheet('S1');
    sheet.tabs['Updates'].push(aiRow('Interview invitation', 'AIA', 'Interviewing'));
    sheet.failNextWrite = true; // read succeeds, write fails: the row keeps its blank ID
    await expect(syncWithSheet('S1')).rejects.toThrow();
    await syncWithSheet('S1');
    expect(localWorkspace.loadAll('init').evidenceInbox).toHaveLength(1);
  });
});
