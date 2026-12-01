import { describe, expect, it } from 'vitest';
import { applicationFacts, breakdown, closeReasons, dataChecks, factsToCsv, funnel, headlines, payVsGate, weeklyApplications } from '../src/lib/insights/insights';
import { localWorkspace } from '../src/lib/storage/localWorkspace';

const base = { appliedDate: '2026-11-01', applicationChannel: 'Direct', applicationMethod: 'Other', evidenceSource: 'Manual Input' };

describe('insights', () => {
  it('never shows more than 100% from saved jobs to applications', () => {
    // The case from the review: 3 saved jobs, 4 applications (one typed in by hand) used to show 133%.
    const jobs = ['A', 'B', 'C'].map((c) => localWorkspace.createOpportunity({ company: c, jobTitle: 'X', opportunityType: 'Permanent', jobSource: 'LinkedIn', location: '', status: 'Evaluating' }));
    for (const j of jobs) localWorkspace.createApplication({ ...base, company: j.company, jobTitle: 'X', status: 'Applied', linkedOpportunityId: j.id });
    localWorkspace.createApplication({ ...base, company: 'D', jobTitle: 'X', status: 'Applied' });
    const data = localWorkspace.loadAll();
    const f = funnel(data, applicationFacts(data));
    expect(f[1]).toMatchObject({ count: 4, fromPrev: { num: 3, den: 3, pct: 100 } });
  });

  it('shows no rate rather than 0% when there is nothing to divide by', () => {
    const data = localWorkspace.loadAll();
    const h = headlines(data, applicationFacts(data));
    expect(h[0].rate).toMatchObject({ den: 0, pct: null });
    expect(funnel(data, [])[2].fromPrev!.pct).toBeNull();
  });

  it('counts each stage once and within the previous one', () => {
    const a = localWorkspace.createApplication({ ...base, company: 'A', jobTitle: 'X', status: 'Applied' });
    localWorkspace.createApplication({ ...base, company: 'B', jobTitle: 'X', status: 'Rejected' });
    localWorkspace.createApplication({ ...base, company: 'C', jobTitle: 'X', status: 'Offer' });
    localWorkspace.createApplication({ ...base, company: 'E', jobTitle: 'X', status: 'Withdrawn' });
    // Two interview rounds for one application count once.
    for (const r of [1, 2]) localWorkspace.createInterview({ linkedApplicationId: a.id, company: 'A', jobTitle: 'X', roundNumber: r, roundName: `R${r}`, interviewType: 'Panel', scheduledAt: '2026-11-10T10:00', status: 'Scheduled' });
    const data = localWorkspace.loadAll();
    const facts = applicationFacts(data);
    const f = funnel(data, facts);
    expect(f.map((s) => s.count)).toEqual([0, 4, 3, 2, 1]);
    const h = headlines(data, facts);
    expect(h[0].rate).toMatchObject({ num: 3, den: 4, pct: 75, small: true });
    expect(h[1].rate!.pct).toBe(50);
  });

  it('breaks down by channel and keeps the ids for drill-down', () => {
    localWorkspace.createApplication({ ...base, company: 'A', jobTitle: 'X', status: 'Interviewing', applicationChannel: 'Recruiter Referral' });
    localWorkspace.createApplication({ ...base, company: 'B', jobTitle: 'X', status: 'Applied' });
    const data = localWorkspace.loadAll();
    const rows = breakdown(applicationFacts(data), (a) => a.applicationChannel);
    expect(rows.map((r) => [r.key, r.n, r.interview.pct]).sort()).toEqual([['Direct', 1, 0], ['Recruiter Referral', 1, 100]]);
    expect(rows.flatMap((r) => r.ids)).toHaveLength(2);
  });

  it('exports CSV without letting a company name run as a formula', () => {
    localWorkspace.createApplication({ ...base, company: '=HYPERLINK("x")', jobTitle: 'X', status: 'Applied' });
    const data = localWorkspace.loadAll();
    const csv = factsToCsv(applicationFacts(data), () => '');
    expect(csv.split('\n')[1]).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it('groups why applications ended, and lists the ones without a reason', () => {
    localWorkspace.createApplication({ ...base, company: 'A', jobTitle: 'X', status: 'Rejected', closeReason: 'Role closed' });
    localWorkspace.createApplication({ ...base, company: 'B', jobTitle: 'X', status: 'Rejected', closeReason: 'Role closed' });
    const c = localWorkspace.createApplication({ ...base, company: 'C', jobTitle: 'X', status: 'Withdrawn' });
    localWorkspace.createApplication({ ...base, company: 'D', jobTitle: 'X', status: 'Applied', closeReason: 'ignored while open' });
    const data = localWorkspace.loadAll();
    const facts = applicationFacts(data);
    expect(closeReasons(facts).map((b) => [b.key, b.count])).toEqual([['Role closed', 2], ['—', 1]]);
    expect(dataChecks(data, facts).find((x) => x.key === 'noCloseReason')!.ids).toEqual([c.id]);
  });

  it('counts applications per Monday-start week', () => {
    localWorkspace.createApplication({ ...base, appliedDate: '2026-11-30', company: 'A', jobTitle: 'X', status: 'Applied' });
    localWorkspace.createApplication({ ...base, appliedDate: '2026-12-01', company: 'B', jobTitle: 'X', status: 'Applied' });
    localWorkspace.createApplication({ ...base, appliedDate: '2026-11-29', company: 'C', jobTitle: 'X', status: 'Applied' });
    const w = weeklyApplications(applicationFacts(localWorkspace.loadAll()), 2, new Date('2026-12-02T12:00:00Z'));
    expect(w.map((b) => [b.key, b.count])).toEqual([['2026-11-23', 1], ['2026-11-30', 2]]);
  });

  it('compares the pay of applied jobs with the gate, never guessing', () => {
    localWorkspace.updateCareerProfile({ patrolGates: { ...localWorkspace.loadAll().careerProfile.patrolGates, minSalaryHkd: '60000' } });
    const hi = localWorkspace.createOpportunity({ company: 'A', jobTitle: 'X', opportunityType: 'Permanent', jobSource: 'LinkedIn', location: '', status: 'Evaluating', salaryRange: 'HK$70,000' });
    const lo = localWorkspace.createOpportunity({ company: 'B', jobTitle: 'X', opportunityType: 'Permanent', jobSource: 'LinkedIn', location: '', status: 'Evaluating', salaryRange: '40K-45K' });
    const a = localWorkspace.createApplication({ ...base, company: 'A', jobTitle: 'X', status: 'Applied', linkedOpportunityId: hi.id });
    const b = localWorkspace.createApplication({ ...base, company: 'B', jobTitle: 'X', status: 'Applied', linkedOpportunityId: lo.id });
    const c = localWorkspace.createApplication({ ...base, company: 'C', jobTitle: 'X', status: 'Applied' });
    const data = localWorkspace.loadAll();
    const p = payVsGate(data, applicationFacts(data));
    expect(p.pass).toEqual([a.id]);
    expect(p.below).toEqual([b.id]);
    expect(p.unknown).toEqual([c.id]);
  });
});
