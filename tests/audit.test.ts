import { describe, expect, it } from 'vitest';
import { appendAuditEvent, diffMetadata, readAuditLogs, trimAuditLogs } from '../src/lib/audit/auditService';
import { localWorkspace } from '../src/lib/storage/localWorkspace';

const base = { status: 'Applied', appliedDate: '2026-11-01', applicationChannel: 'Direct', applicationMethod: 'Other', evidenceSource: 'Manual Input' };

describe('audit log', () => {
  it('internal re-reads do not flood the log', () => {
    localWorkspace.createApplication({ ...base, company: 'Swire', jobTitle: 'FC' });
    for (let i = 0; i < 600; i++) localWorkspace.loadAll();
    const logs = readAuditLogs();
    expect(logs.filter((l) => l.eventType === 'READ')).toHaveLength(0);
    expect(logs.filter((l) => l.eventType === 'CREATE')).toHaveLength(1);
  });

  it('drops old READ events before any change history', () => {
    const ev = (i: number, eventType: 'READ' | 'CREATE') =>
      ({ auditId: `A${i}`, timestamp: new Date(2026, 0, 1, 0, 0, i).toISOString(), eventType }) as never;
    const logs = [...Array.from({ length: 8 }, (_, i) => ev(i, 'READ')), ev(100, 'CREATE'), ev(101, 'CREATE')];
    const kept = trimAuditLogs(logs, 5);
    expect(kept).toHaveLength(5);
    expect(kept.filter((l) => l.eventType === 'CREATE')).toHaveLength(2);
  });

  it('records what changed without copying free text', () => {
    const c = localWorkspace.createContact({ fullName: 'Kelvin Hays', company: 'Michael Page', relationshipType: 'Recruiter', phoneOrWhatsapp: '+852 9123 4567' });
    localWorkspace.updateContact(c.id, { phoneOrWhatsapp: '+852 6000 0000', relationshipType: 'Hiring Manager', notes: 'salary 80k discussed' });
    const upd = readAuditLogs().find((l) => l.action === 'Update Contact')!;
    expect(upd.afterMetadata).toMatchObject({ relationshipType: 'Hiring Manager' });
    expect((upd.afterMetadata!.changedFields as string[]).sort()).toEqual(['notes', 'phoneOrWhatsapp', 'relationshipType']);
    const all = JSON.stringify(readAuditLogs());
    expect(all).not.toContain('Kelvin');
    expect(all).not.toContain('9123');
    expect(all).not.toContain('80k');
  });

  it('redacts sensitive keys passed in by mistake', () => {
    appendAuditEvent({ eventType: 'SYSTEM', action: 'x', module: 'overview', operation: 'x', afterMetadata: { rawExcerpt: 'secret', apiKey: 'k' } });
    expect(readAuditLogs()[0].afterMetadata).toEqual({ rawExcerpt: '[REDACTED]', apiKey: '[REDACTED]' });
  });

  it('diffMetadata keeps short safe values only', () => {
    const d = diffMetadata({ status: 'Applied', notes: 'a' }, { status: 'Offer', notes: 'b' });
    expect(d.afterMetadata).toEqual({ changedFields: ['status', 'notes'], status: 'Offer' });
  });

  it('records the auto-apply actor as sync', () => {
    const a = localWorkspace.createApplication({ ...base, company: 'AIA', jobTitle: 'FP&A' });
    localWorkspace.updateApplication(a.id, { status: 'Interviewing' }, true, 'sync');
    expect(readAuditLogs()[0]).toMatchObject({ actor: 'sync', beforeMetadata: { status: 'Applied' }, afterMetadata: { status: 'Interviewing' } });
  });
});
