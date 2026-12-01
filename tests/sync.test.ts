import { describe, expect, it } from 'vitest';
import { localWorkspace } from '../src/lib/storage/localWorkspace';
import { syncWithSheet } from '../src/lib/google/sync';
import { saveAutoApplyUpdates } from '../src/lib/updates/updates';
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
    // Auto-apply is off by default: the update waits for the user.
    const data = localWorkspace.loadAll('init');
    expect(data.applications.find((a) => a.company === 'AIA')!.status).toBe('Applied');
    expect(data.evidenceInbox[0]).toMatchObject({ status: 'Matched', suggestedStatus: 'Interviewing' });
  });

  it('applies a clear match automatically only when the user turned that on', async () => {
    const sheet = installFakeSheets();
    saveAutoApplyUpdates(true);
    localWorkspace.createApplication({ ...base, company: 'AIA', jobTitle: 'FP&A' });
    await syncWithSheet('S1');
    sheet.tabs['Updates'].push(aiRow('Interview invitation', 'AIA', 'Interviewing'));
    await syncWithSheet('S1');
    expect(localWorkspace.loadAll('init').applications[0].status).toBe('Interviewing');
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

  it('carries the To Apply score both ways', async () => {
    const sheet = installFakeSheets();
    localWorkspace.createOpportunity({ company: 'Initech', jobTitle: 'Project Manager', opportunityType: 'Permanent', jobSource: 'LinkedIn', location: 'Hong Kong', status: 'Evaluating', score: 4, scoreReason: 'Core match, pay unknown' });
    await syncWithSheet('S1');
    const header = sheet.tabs['To Apply'][0];
    const row = dataRows(sheet, 'To Apply')[0];
    expect(row[header.indexOf('Score')]).toBe('4');
    expect(row[header.indexOf('Score Reason')]).toBe('Core match, pay unknown');
    // The AI patrol scores a row it added.
    sheet.tabs['To Apply'].push(['', '', 'Operations Lead', 'Globex', 'Hong Kong', '78', '', '', '', '', '', '5', 'Core skills match, pay above gate']);
    await syncWithSheet('S1');
    const globex = localWorkspace.loadAll('init').opportunities.find((o) => o.company === 'Globex')!;
    expect(globex).toMatchObject({ score: 5, scoreReason: 'Core skills match, pay above gate' });
  });
  it('carries bonus / commission on both Tracker and To Apply', async () => {
    const sheet = installFakeSheets();
    const job = localWorkspace.createOpportunity({ company: 'Initech', jobTitle: 'Analyst', opportunityType: 'Permanent', jobSource: 'LinkedIn', location: '', status: 'Evaluating', variablePay: '10% bonus' });
    localWorkspace.createApplication({ company: 'Initech', jobTitle: 'Analyst', status: 'Applied', appliedDate: '2026-11-03', applicationChannel: 'Direct', applicationMethod: 'Other', evidenceSource: 'Manual Input', linkedOpportunityId: job.id });
    await syncWithSheet('S1');
    const th = sheet.tabs['Tracker'][0];
    const trow = dataRows(sheet, 'Tracker')[0];
    expect(trow[th.indexOf('Bonus / Commission')]).toBe('10% bonus');
    // Edited in the sheet: the linked job picks it up.
    sheet.tabs['Tracker'][1][th.indexOf('Bonus / Commission')] = '15% bonus + commission';
    await syncWithSheet('S1');
    expect(localWorkspace.loadAll('init').opportunities.find((o) => o.id === job.id)!.variablePay).toBe('15% bonus + commission');
    // A new To Apply row brings its own.
    const ah = sheet.tabs['To Apply'][0];
    const added = ah.map(() => '');
    added[ah.indexOf('Company')] = 'Globex';
    added[ah.indexOf('Job Title')] = 'Lead';
    added[ah.indexOf('Bonus / Commission')] = 'Gratuity 15%';
    sheet.tabs['To Apply'].push(added);
    await syncWithSheet('S1');
    expect(localWorkspace.loadAll('init').opportunities.find((o) => o.company === 'Globex')!.variablePay).toBe('Gratuity 15%');
  });
});
