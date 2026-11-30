import { Application, EvidenceInboxItem, Opportunity } from '../../types';

/**
 * Duplicate checks run before a record is saved. They are deliberately strict:
 * a false "this is a duplicate" is more annoying than a missed one, because the
 * user can always merge later. "HSBC" and "HSBC Life" are different companies.
 */

const COMPANY_NOISE = /\b(the|limited|ltd|co|company|corp|corporation|inc|incorporated|plc|llc|group|holdings?|hong kong|hk|hksar|asia pacific|apac)\b/g;

export function normCompany(s: string | undefined): string {
  return (s ?? '')
    .toLowerCase()
    .replace(/[（(][^)）]*[)）]/g, ' ')
    .replace(/[.,&'’\-_/]/g, ' ')
    .replace(COMPANY_NOISE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const TITLE_ABBR: [RegExp, string][] = [
  [/\bsr\b/g, 'senior'],
  [/\bjr\b/g, 'junior'],
  [/\bmgr\b/g, 'manager'],
  [/\bassoc\b/g, 'associate'],
  [/\bavp\b/g, 'assistant vice president'],
  [/\bsvp\b/g, 'senior vice president'],
  [/\bvp\b/g, 'vice president'],
  [/\bfp ?a\b/g, 'fpa'],
  [/\bfc\b/g, 'financial controller']
];

export function normTitle(s: string | undefined): string {
  let t = (s ?? '').toLowerCase().replace(/&/g, ' ').replace(/[.,'’\-_/()|]/g, ' ');
  for (const [re, to] of TITLE_ABBR) t = t.replace(re, to);
  return t.replace(/\s+/g, ' ').trim();
}

const normUrl = (u: string | undefined) => (u ?? '').trim().split(/[?#]/)[0].replace(/\/+$/, '').toLowerCase();

export type DuplicateReason = 'requisition' | 'url' | 'company-title' | 'opportunity' | 'same-message';

export interface DuplicateMatch<T> {
  record: T;
  reason: DuplicateReason;
}

export function findOpportunityDuplicate(
  input: Pick<Opportunity, 'company' | 'jobTitle'> & Partial<Pick<Opportunity, 'requisitionId' | 'canonicalUrl'>>,
  opportunities: Opportunity[],
  ignoreId?: string
): DuplicateMatch<Opportunity> | null {
  const live = opportunities.filter((o) => !o.deletedAt && o.id !== ignoreId);
  const req = input.requisitionId?.trim().toLowerCase();
  if (req) {
    // A LinkedIn job ID is unique on its own; an employer's requisition number is only unique per company.
    const global = req.startsWith('li-');
    const hit = live.find((o) => o.requisitionId?.trim().toLowerCase() === req && (global || normCompany(o.company) === normCompany(input.company)));
    if (hit) return { record: hit, reason: 'requisition' };
  }
  const url = normUrl(input.canonicalUrl);
  if (url) {
    const hit = live.find((o) => normUrl(o.canonicalUrl) === url);
    if (hit) return { record: hit, reason: 'url' };
  }
  const c = normCompany(input.company);
  const t = normTitle(input.jobTitle);
  if (c && t) {
    const hit = live.find((o) => normCompany(o.company) === c && normTitle(o.jobTitle) === t);
    if (hit) return { record: hit, reason: 'company-title' };
  }
  return null;
}

export function findApplicationDuplicate(
  input: Pick<Application, 'company' | 'jobTitle'> & Partial<Pick<Application, 'linkedOpportunityId' | 'requisitionId'>>,
  applications: Application[],
  ignoreId?: string
): DuplicateMatch<Application> | null {
  const live = applications.filter((a) => !a.deletedAt && a.id !== ignoreId);
  if (input.linkedOpportunityId) {
    const hit = live.find((a) => a.linkedOpportunityId === input.linkedOpportunityId);
    if (hit) return { record: hit, reason: 'opportunity' };
  }
  const req = input.requisitionId?.trim().toLowerCase();
  if (req) {
    const hit = live.find((a) => a.requisitionId?.trim().toLowerCase() === req && normCompany(a.company) === normCompany(input.company));
    if (hit) return { record: hit, reason: 'requisition' };
  }
  const c = normCompany(input.company);
  const t = normTitle(input.jobTitle);
  if (c && t) {
    const hit = live.find((a) => normCompany(a.company) === c && normTitle(a.jobTitle) === t);
    if (hit) return { record: hit, reason: 'company-title' };
  }
  return null;
}

const normMessage = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').replace(/[^\p{L}\p{N} ]/gu, '').trim();

/** The same pasted message (ignoring spacing and punctuation) already in Updates. */
export function findUpdateDuplicate(text: string, items: EvidenceInboxItem[]): DuplicateMatch<EvidenceInboxItem> | null {
  const n = normMessage(text);
  if (n.length < 12) return null;
  const hit = items.find((i) => !i.deletedAt && normMessage(i.rawExcerpt) === n);
  return hit ? { record: hit, reason: 'same-message' } : null;
}

export interface MergeField {
  key: string;
  existing: string;
  incoming: string;
  /** fill: existing is empty. append: notes are combined. conflict: both set and different. */
  kind: 'fill' | 'append' | 'conflict';
}

const asText = (v: unknown) => (v === undefined || v === null ? '' : String(v)).trim();

/** What a merge would change. Fill and append are picked by default; conflicts are not. */
export function mergePreview<T extends object>(existing: T, incoming: Partial<T>, keys: (keyof T & string)[]): MergeField[] {
  const out: MergeField[] = [];
  for (const key of keys) {
    const a = asText(existing[key]);
    const b = asText(incoming[key]);
    if (!b || a.toLowerCase() === b.toLowerCase()) continue;
    if (key === 'jobTitle' && normTitle(a) === normTitle(b)) continue;
    if (!a) out.push({ key, existing: a, incoming: b, kind: 'fill' });
    else if (key === 'notes' || key === 'jobDescription') {
      if (!a.includes(b)) out.push({ key, existing: a, incoming: b, kind: 'append' });
    } else out.push({ key, existing: a, incoming: b, kind: 'conflict' });
  }
  return out;
}

/** Turns the fields the user ticked into a patch for the existing record. */
export function mergePatch(fields: MergeField[], chosen: string[]): Record<string, string> {
  const patch: Record<string, string> = {};
  for (const f of fields) {
    if (!chosen.includes(f.key)) continue;
    patch[f.key] = f.kind === 'append' ? `${f.existing}\n\n${f.incoming}` : f.incoming;
  }
  return patch;
}

export const OPPORTUNITY_MERGE_KEYS: (keyof Opportunity & string)[] = [
  'jobTitle',
  'location',
  'salaryRange',
  'requisitionId',
  'canonicalUrl',
  'jobSource',
  'opportunityType',
  'jobDescription',
  'notes'
];

export const APPLICATION_MERGE_KEYS: (keyof Application & string)[] = [
  'jobTitle',
  'requisitionId',
  'appliedDate',
  'applicationChannel',
  'applicationMethod',
  'cvVersionId',
  'linkedOpportunityId',
  'notes'
];
