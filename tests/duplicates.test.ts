import { describe, expect, it } from 'vitest';
import {
  findApplicationDuplicate,
  findOpportunityDuplicate,
  findUpdateDuplicate,
  mergePatch,
  mergePreview,
  normCompany
} from '../src/lib/duplicates/duplicates';
import { saveSingleJob } from '../src/lib/linkedin/linkedin';
import { localWorkspace } from '../src/lib/storage/localWorkspace';
import { Application, EvidenceInboxItem, Opportunity } from '../src/types';

const opp = (p: Partial<Opportunity>): Opportunity =>
  ({ id: 'OPP-1', company: 'Swire Pacific Limited', jobTitle: 'Sr. Manager, FP&A', location: '', status: 'Evaluating', opportunityType: 'Permanent', jobSource: 'LinkedIn', createdAt: '', updatedAt: '', ...p }) as Opportunity;

describe('duplicate checks', () => {
  it('treats company suffixes and title abbreviations as the same job', () => {
    expect(findOpportunityDuplicate({ company: 'Swire Pacific', jobTitle: 'Senior Manager FP&A' }, [opp({})])?.reason).toBe('company-title');
  });

  it('keeps different companies apart', () => {
    expect(normCompany('HSBC Life (International) Limited')).toBe('hsbc life');
    expect(findOpportunityDuplicate({ company: 'HSBC', jobTitle: 'Analyst' }, [opp({ company: 'HSBC Life', jobTitle: 'Analyst' })])).toBeNull();
  });

  it('matches by job link and LinkedIn ID', () => {
    const o = opp({ canonicalUrl: 'https://www.linkedin.com/jobs/view/123/', requisitionId: 'LI-123' });
    expect(findOpportunityDuplicate({ company: 'X', jobTitle: 'Y', canonicalUrl: 'https://www.linkedin.com/jobs/view/123?trk=a' }, [o])?.reason).toBe('url');
    expect(findOpportunityDuplicate({ company: 'LinkedIn Employer', jobTitle: 'Y', requisitionId: 'li-123' }, [o])?.reason).toBe('requisition');
  });

  it('finds an application already made from the same job', () => {
    const a = { id: 'APP-1', company: 'AIA', jobTitle: 'Analyst', linkedOpportunityId: 'OPP-9' } as Application;
    expect(findApplicationDuplicate({ company: 'Other', jobTitle: 'Other', linkedOpportunityId: 'OPP-9' }, [a])?.reason).toBe('opportunity');
    expect(findApplicationDuplicate({ company: 'AIA', jobTitle: 'Analyst' }, [{ ...a, deletedAt: '2026-01-01' }])).toBeNull();
  });

  it('spots the same pasted message despite spacing', () => {
    const item = { id: 'EVD-1', rawExcerpt: 'Hi Chan,\n\nThanks for applying to Swire!' } as EvidenceInboxItem;
    expect(findUpdateDuplicate('hi chan thanks for applying to swire', [item])).not.toBeNull();
    expect(findUpdateDuplicate('ok', [item])).toBeNull();
  });

  it('previews a merge: fills blanks, appends notes, flags conflicts', () => {
    const fields = mergePreview(opp({ location: '', notes: 'old', salaryRange: '60k' }), { location: 'Quarry Bay', notes: 'new', salaryRange: '70k' }, ['location', 'notes', 'salaryRange']);
    expect(fields.map((f) => [f.key, f.kind])).toEqual([['location', 'fill'], ['notes', 'append'], ['salaryRange', 'conflict']]);
    expect(mergePatch(fields, ['location', 'notes'])).toEqual({ location: 'Quarry Bay', notes: 'old\n\nnew' });
  });

  it('the job bookmark recognises a saved job by its LinkedIn ID', () => {
    const first = saveSingleJob({ title: 'Financial Controller', company: 'Swire', url: 'https://www.linkedin.com/jobs/view/4455/' });
    const again = saveSingleJob({ title: 'FC', company: 'Swire Pacific Ltd', linkedInId: '4455' });
    expect(again).toMatchObject({ status: 'duplicate', id: first.id });
    expect(localWorkspace.loadAll().opportunities).toHaveLength(1);
  });
});
