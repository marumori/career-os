import { describe, expect, it } from 'vitest';
import {
  afterApplicationCreated,
  afterApplicationStatusChanged,
  addFollowUpDays,
  afterFollowUpModeChanged,
  afterInterviewCreated,
  followUpDaysFor,
  nextWorkingDay,
  onWorkingDay,
  parseSender,
  rollOverdueFollowUps,
  STILL_WAITING_NOTE,
  quietApplications,
  suggestStatusFromInterview,
  upsertContactFromSender
} from '../src/lib/automation/automation';
import { interviewToGoogleCalendarUrl, interviewToIcs } from '../src/lib/calendar/ics';
import { localWorkspace } from '../src/lib/storage/localWorkspace';
import { InterviewRecord } from '../src/types';

const base = { status: 'Applied', applicationChannel: 'Direct', applicationMethod: 'Other', evidenceSource: 'Manual Input' };
const today = () => new Date().toISOString().slice(0, 10);
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

describe('automation', () => {
  it('sets one follow-up when you apply, never two', () => {
    const app = localWorkspace.createApplication({ ...base, company: 'Swire', jobTitle: 'FC', appliedDate: today() });
    const a = afterApplicationCreated(app, localWorkspace.loadAll())!;
    // Applied waits 10 working days by default.
    expect(a.dueDate).toBe(addFollowUpDays(today(), 10, true));
    expect(a.linkedRecordId).toBe(app.id);
    expect(afterApplicationCreated(app, localWorkspace.loadAll())).toBeNull();
  });

  it('a follow-up for an old application is due today, not in the past', () => {
    const app = localWorkspace.createApplication({ ...base, company: 'AIA', jobTitle: 'FP&A', appliedDate: '2026-01-02' });
    expect(afterApplicationCreated(app, localWorkspace.loadAll())!.dueDate).toBe(onWorkingDay(today()));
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

  it('opens Google Calendar with the interview filled in at Hong Kong time', () => {
    const url = new URL(interviewToGoogleCalendarUrl({ id: 'INT-1', company: 'Swire, HK', jobTitle: 'FC', roundName: 'Final', interviewType: 'Panel', scheduledAt: '2026-12-03T14:30', locationOrLink: 'https://zoom.us/j/1', status: 'Scheduled' } as InterviewRecord));
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('dates')).toBe('20261203T143000/20261203T153000');
    expect(url.searchParams.get('ctz')).toBe('Asia/Hong_Kong');
    expect(url.searchParams.get('text')).toBe('Interview: Swire, HK – FC');
    expect(url.searchParams.get('location')).toBe('https://zoom.us/j/1');
  });

  it('counts working days and skips weekends', () => {
    expect(addFollowUpDays('2026-12-04', 1, true)).toBe('2026-12-07'); // Fri + 1 working day = Mon
    expect(addFollowUpDays('2026-12-04', 1, false)).toBe('2026-12-05');
    expect(addFollowUpDays('2026-12-01', 10, true)).toBe('2026-12-15');
    expect(nextWorkingDay('2026-12-04')).toBe('2026-12-07');
    expect(onWorkingDay('2026-12-06')).toBe('2026-12-07');
  });

  it('uses each status\'s own waiting time, and none for closed ones', () => {
    const { settings } = localWorkspace.loadAll();
    expect(followUpDaysFor('Applied', settings)).toBe(10);
    expect(followUpDaysFor('Viewed', settings)).toBe(7);
    expect(followUpDaysFor('Interviewing', settings)).toBe(5);
    expect(followUpDaysFor('Rejected', settings)).toBeNull();
    expect(followUpDaysFor('Offer', settings)).toBeNull();
    expect(settings.applicationStatuses.indexOf('Viewed')).toBe(settings.applicationStatuses.indexOf('Applied') + 1);
  });

  it('a new status replaces the old follow-up with one on its own timing', () => {
    const app = localWorkspace.createApplication({ ...base, company: 'Initech', jobTitle: 'Risk Lead', appliedDate: today() });
    afterApplicationCreated(app, localWorkspace.loadAll());
    const viewed = localWorkspace.updateApplication(app.id, { status: 'Viewed' });
    afterApplicationStatusChanged(viewed, 'Applied', localWorkspace.loadAll());
    const open = localWorkspace.loadAll().actions.filter((a) => a.linkedRecordId === app.id && a.status === 'Pending');
    expect(open.map((a) => a.autoRule)).toEqual([`follow-up@Viewed:${app.id}`]);
    expect(open[0].dueDate).toBe(addFollowUpDays(today(), 7, true));
  });

  it('"do not chase" closes open follow-ups and keeps the application off the quiet list', () => {
    const app = localWorkspace.createApplication({ ...base, company: 'Globex', jobTitle: 'Analyst', appliedDate: '2026-01-05' });
    afterApplicationCreated(app, localWorkspace.loadAll());
    const quietBefore = localWorkspace.updateApplication(app.id, { followUpMode: 'none' }, false);
    afterFollowUpModeChanged(quietBefore, localWorkspace.loadAll());
    const data = localWorkspace.loadAll();
    expect(data.actions.filter((a) => a.linkedRecordId === app.id && a.status === 'Pending')).toHaveLength(0);
    expect(quietApplications(data).some((q) => q.app.id === app.id)).toBe(false);
  });

  it('moves overdue automatic follow-ups forward with a still-waiting note, once', () => {
    const app = localWorkspace.createApplication({ ...base, company: 'Acme', jobTitle: 'Analyst', appliedDate: today() });
    const auto = afterApplicationCreated(app, localWorkspace.loadAll())!;
    localWorkspace.updateAction(auto.id, { dueDate: '2026-11-20' });
    const mine = localWorkspace.createAction({ title: 'Call the recruiter', actionType: 'Follow Up', priority: 'Low', status: 'Pending', dueDate: '2026-11-20' });
    const moved = rollOverdueFollowUps(localWorkspace.loadAll(), '2026-12-05');
    expect(moved.map((a) => a.id)).toEqual([auto.id]);
    expect(moved[0].dueDate).toBe('2026-12-07'); // Saturday → Monday
    expect(moved[0].notes).toContain(STILL_WAITING_NOTE);
    localWorkspace.updateAction(auto.id, { dueDate: '2026-12-01' });
    const again = rollOverdueFollowUps(localWorkspace.loadAll(), '2026-12-08')[0];
    expect(again.notes?.split(STILL_WAITING_NOTE).length).toBe(2);
    expect(localWorkspace.loadAll().actions.find((a) => a.id === mine.id)!.dueDate).toBe('2026-11-20');
  });
});
