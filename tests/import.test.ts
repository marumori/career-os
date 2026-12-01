import { describe, expect, it } from 'vitest';
import { applyImport, guessMapping, guessTarget, mapStatus, parseCsv, planImport, toDay } from '../src/lib/import/trackerImport';
import { localWorkspace } from '../src/lib/storage/localWorkspace';

// A personal tracker laid out its own way (columns as a real user had them).
const tracker = {
  name: 'Tracker',
  rows: [
    ['ID', 'Company', 'Job Title', 'Status', 'Stage/Detail', 'Next Step', 'Next Step Date', 'Applied Date', 'Last Update', 'Days Since Update', 'Channel', 'Agency', 'Contact', 'Location/Model', 'Posting', 'Salary Min', 'Salary Max', 'Salary Note', '目標檢查', 'Fit', 'Reason', 'Fit Reason', 'Job Link', 'Key Notes'],
    ['A01', 'Lalamove', 'Tech Risk Manager', 'Interview', '2nd round', '', '', '2026-11-03', '2026-11-25', '6', 'Agency', 'Michael Page', 'Coco', 'Hong Kong', 'Open', '60000', '70000', '', '', 'High', '', '', 'https://example.com/1', 'good fit'],
    ['A02', 'MUFG', 'TPRM AVP', 'Rejected', '', '', '', '3/11/2026', '', '', 'LinkedIn', '', '', '', 'Closed', '', '', '', '', '', 'Role closed', '', '', ''],
    ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']
  ]
};
const toApply = { name: 'To Apply', rows: [['Priority', 'Company', 'Job Title', 'Fit', 'Link', 'Score', 'Score Reason'], ['1', 'HKJC', 'IT Risk Lead', '82', 'https://linkedin.com/jobs/view/9', '4', 'Core match, pay unknown']] };
const questions = { name: 'Question Bank', rows: [['Added At', 'ID', 'Company', 'Interview Date', 'Question', 'Type', 'How I Answered', 'Assessment', 'Better Answer', 'Source'], ['2026-11-26', 'Q1', 'Lalamove', '2026-11-25', 'Why Lalamove?', '動機', 'Growth', '一般', 'Tie to risk scale-up', 'Interview Feedback']] };

describe('importing an existing tracker', () => {
  it('guesses what each tab holds and which column is which', () => {
    expect(guessTarget(tracker)).toBe('applications');
    expect(guessTarget(toApply)).toBe('jobs');
    expect(guessTarget(questions)).toBe('questions');
    expect(guessTarget({ name: 'Dashboard', rows: [['KPI']] })).toBe('skip');
    const m = guessMapping(tracker.rows[0], 'applications');
    expect(tracker.rows[0][m.company as number]).toBe('Company');
    expect(tracker.rows[0][m.appliedDate as number]).toBe('Applied Date');
    expect(tracker.rows[0][m.agency as number]).toBe('Agency');
    expect(tracker.rows[0][m.link as number]).toBe('Job Link');
    expect(tracker.rows[0][m.closeReason as number]).toBe('Reason');
  });

  it('reads dates and statuses written in different ways', () => {
    expect(toDay('3/11/2026')).toBe('2026-11-03');
    expect(toDay('2026-11-25 10:00')).toBe('2026-11-25');
    expect(toDay('')).toBe('');
    const known = ['Applied', 'Viewed', 'Screening', 'Interviewing', 'Offer', 'Accepted', 'Rejected', 'Withdrawn', 'On Hold'];
    expect(mapStatus('Interview', known)).toBe('Interviewing');
    expect(mapStatus('已撤回', known)).toBe('Withdrawn');
    expect(mapStatus('Closed', known)).toBe('Rejected');
    expect(mapStatus('', known)).toBe('Applied');
  });

  it('plans and imports, leaving out what is already there, and links interviews and questions', () => {
    localWorkspace.createApplication({ company: 'MUFG', jobTitle: 'TPRM AVP', status: 'Applied', appliedDate: '2026-11-03', applicationChannel: 'Direct', applicationMethod: 'Other', evidenceSource: 'Manual Input' });
    const data = localWorkspace.loadAll();
    const tabs = [tracker, toApply, questions, { name: 'Interview Feedback', rows: [['Company', 'Interview Date', 'Raw Notes'], ['Lalamove', '2026-11-25', 'Asked why Lalamove']] }].map((tab) => {
      const target = guessTarget(tab);
      return { tab, target, mapping: target === 'skip' ? {} : guessMapping(tab.rows[0], target as Exclude<typeof target, 'skip'>) };
    });
    const plan = planImport(tabs, data, '2026-12-01');
    expect(plan.applications.map((a) => a.company)).toEqual(['Lalamove']);
    expect(plan.duplicates).toBe(1);
    expect(plan.applications[0]).toMatchObject({ status: 'Interviewing', appliedDate: '2026-11-03', agency: 'Michael Page', lastActivityAt: '2026-11-25T12:00:00.000Z' });
    expect(plan.jobs[0]).toMatchObject({ company: 'HKJC', atsFitScore: 82, score: 4, jobSource: 'LinkedIn' });
    expect(plan.interviews[0]).toMatchObject({ company: 'Lalamove', status: 'Completed', postNotes: 'Asked why Lalamove' });

    const res = applyImport(plan, localWorkspace);
    expect(res).toEqual({ applications: 1, jobs: 1, interviews: 1, questions: 1 });
    const after = localWorkspace.loadAll();
    const app = after.applications.find((a) => a.company === 'Lalamove')!;
    const iv = after.interviews.find((i) => i.company === 'Lalamove')!;
    expect(iv.linkedApplicationId).toBe(app.id);
    expect(after.questions!.find((q) => q.company === 'Lalamove')).toMatchObject({ type: 'Motivation', assessment: 'OK', interviewId: iv.id });
    // Importing again adds nothing new.
    const again = planImport(tabs, after, '2026-12-01');
    expect(again.applications.length + again.jobs.length + again.interviews.length + again.questions.length).toBe(0);
  });

  it('reads CSV with quotes and new lines', () => {
    expect(parseCsv('﻿Company,Notes\r\n"A, Ltd","line 1\nline 2"\n\nB,"say ""hi"""\n')).toEqual([
      ['Company', 'Notes'],
      ['A, Ltd', 'line 1\nline 2'],
      ['B', 'say "hi"']
    ]);
  });
});
