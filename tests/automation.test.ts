import { describe, expect, it } from 'vitest';
import {
  afterApplicationCreated,
  afterApplicationStatusChanged,
  afterInterviewCreated,
  parseSender,
  quietApplications,
  suggestStatusFromInterview,
  upsertContactFromSender
} from '../src/lib/automation/automation';
import { interviewToIcs } from '../src/lib/calendar/ics';
import { localWorkspace } from '../src/lib/storage/localWorkspace';
import { InterviewRecord } from '../src/types';

const base = { status: 'Applied', applicationChannel: 'Direct', applicationMethod: 'Other', evidenceSource: 'Manual Input' };
const today = () => new Date().toISOString().slice(0, 10);
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

describe('automation', () => {
  it('sets one follow-up when you apply, never two', () => {
    const app = localWorkspace.createApplication({ ...base, company: 'Swire', jobTitle: 'FC', appliedDate: today() });
    const a = afterApplicationCreated(app, localWorkspace.loadAll())!;
    expect(a.dueDate).toBe(inDays(7));
    expect(a.linkedRecordId).toBe(app.id);
    expect(afterApplicationCreated(app, localWorkspace.loadAll())).toBeNull();
  });

  it('a follow-up for an old application is due today, not in the past', () => {
    const app = localWorkspace.createApplication({ ...base, company: 'AIA', jobTitle: 'FP&A', appliedDate: '2026-01-02' });
    expect(afterApplicationCreated(app, localWorkspace.loadAll())!.dueDate).toBe(today());
  });

  it('an interview adds prep and thank-you to-dos and moves the application forward', () => {
    const app = localWorkspace.createApplication({ ...base, company: 'Swire', jobTitle: 'FC', appliedDate: today() });
    afterApplicationCreated(app, localWorkspace.loadAll());
    const iv = localWorkspace.createInterview({ linkedApplicationId: app.id, company: 'Swire', jobTitle: 'FC', roundNumber: 1, roundName: 'HR', interviewType: 'HR Screening', scheduledAt: `${inDays(3)}T10:00`, status: 'Scheduled' });
    const res = afterInterviewCreated(iv, localWorkspace.loadAll());
    expect(res.actions.map((a) => [a.actionType, a.dueDate])).toEqual([['Interview Prep', inDays(2)], ['Thank You Note', inDays(4)]]);
    expect(res.movedTo).toBe('Interviewing');
    const data = localWorkspace.loadAll();
    expect(data.applications[0].status).toBe('Interviewing');
    // The "no reply yet" follow-up is done now that they replied.
    expect(data.actions.find((a) => a.autoRule === `follow-up:${app.id}`)!.status).toBe('Completed');
  });

  it('closing an application closes its automatic to-dos', () => {
    const app = localWorkspace.createApplication({ ...base, company: 'Swire', jobTitle: 'FC', appliedDate: today() });
    const iv = localWorkspace.createInterview({ linkedApplicationId: app.id, company: 'Swire', jobTitle: 'FC', roundNumber: 1, roundName: 'HR', interviewType: 'HR Screening', scheduledAt: `${inDays(3)}T10:00`, status: 'Scheduled' });
    afterInterviewCreated(iv, localWorkspace.loadAll());
    const mine = localWorkspace.createAction({ title: 'my own', actionType: 'Follow Up', priority: 'Low', status: 'Pending', dueDate: today(), linkedRecordId: app.id });
    const updated = localWorkspace.updateApplication(app.id, { status: 'Rejected' })!;
    afterApplicationStatusChanged(updated, 'Interviewing', localWorkspace.loadAll());
    const acts = localWorkspace.loadAll().actions;
    expect(acts.filter((a) => a.autoRule).every((a) => a.status === 'Completed')).toBe(true);
    expect(acts.find((a) => a.id === mine.id)!.status).toBe('Pending');
    expect(localWorkspace.loadAll().auditLogs.find((l) => l.action === 'Update Action')!.actor).toBe('system');
  });

  it('suggests the application status from an interview result', () => {
    const app = { id: 'APP-1', status: 'Interviewing' } as never;
    expect(suggestStatusFromInterview({ status: 'Rejected' } as InterviewRecord, app)).toBe('Rejected');
    expect(suggestStatusFromInterview({ status: 'Passed' } as InterviewRecord, app)).toBeNull();
    expect(suggestStatusFromInterview({ status: 'Passed' } as InterviewRecord, { status: 'Applied' } as never)).toBe('Interviewing');
  });

  it('lists quiet applications with nothing planned', () => {
    const app = localWorkspace.createApplication({ ...base, company: 'Swire', jobTitle: 'FC', appliedDate: '2026-01-01' });
    const raw = JSON.parse(localStorage.getItem('career_os_v1_applications')!);
    raw[0].lastActivityAt = '2026-01-01T00:00:00Z';
    localStorage.setItem('career_os_v1_applications', JSON.stringify(raw));
    expect(quietApplications(localWorkspace.loadAll()).map((q) => q.app.id)).toEqual([app.id]);
    afterApplicationCreated(app, localWorkspace.loadAll());
    expect(quietApplications(localWorkspace.loadAll())).toEqual([]);
  });

  it('reads a person from a message sender, ignoring system mailboxes', () => {
    expect(parseSender('Kelvin Hays <kelvin.hays@michaelpage.com.hk>')).toEqual({ name: 'Kelvin Hays', email: 'kelvin.hays@michaelpage.com.hk' });
    expect(parseSender('mary.chan@swire.com')).toEqual({ name: 'Mary Chan', email: 'mary.chan@swire.com' });
    expect(parseSender('noreply@linkedin.com')).toBeNull();
    expect(parseSender('hr@swire.com')).toBeNull();
    expect(parseSender('Email')).toBeNull();
  });

  it('keeps the recruiter as a contact linked to the application, once', () => {
    const app = localWorkspace.createApplication({ ...base, company: 'Swire', jobTitle: 'FC', appliedDate: today() });
    const first = upsertContactFromSender('Kelvin Hays <kelvin.hays@michaelpage.com.hk>', app, localWorkspace.loadAll())!;
    expect(first.created).toBe(true);
    expect(first.contact).toMatchObject({ company: 'Michaelpage', linkedApplicationIds: [app.id] });
    const again = upsertContactFromSender('kelvin.hays@michaelpage.com.hk', app, localWorkspace.loadAll())!;
    expect(again.created).toBe(false);
    expect(localWorkspace.loadAll().contacts).toHaveLength(1);
  });

  it('exports an interview as a calendar event at Hong Kong time', () => {
    const ics = interviewToIcs({ id: 'INT-1', company: 'Swire, HK', jobTitle: 'FC', roundName: 'Final', interviewType: 'Panel', scheduledAt: '2026-12-03T14:30', locationOrLink: 'https://zoom.us/j/1', status: 'Scheduled' } as InterviewRecord);
    expect(ics).toContain('DTSTART;TZID=Asia/Hong_Kong:20261203T143000');
    expect(ics).toContain('DTEND;TZID=Asia/Hong_Kong:20261203T153000');
    expect(ics).toContain('SUMMARY:Interview: Swire\\, HK – FC');
    expect(ics).toContain('URL:https://zoom.us/j/1');
    expect(ics.split('\r\n').every((l) => l.length <= 75)).toBe(true);
  });
});
