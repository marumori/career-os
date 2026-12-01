import { Application, WorkspaceData } from '../../types';

/**
 * Job-search numbers with one rule: every stage is a subset of the stage
 * before it, so no rate can pass 100%. The definitions match the Google
 * Sheet Dashboard (Total, Response rate, Interviewing, Offer).
 */

export const SMALL_SAMPLE = 10;

const REACHED_INTERVIEW = ['Interviewing', 'Offer', 'Accepted'];
const OFFER = ['Offer', 'Accepted'];

export interface Rate {
  num: number;
  den: number;
  /** null when there is nothing to divide by: show "—", not 0%. */
  pct: number | null;
  small: boolean;
}

export const rate = (num: number, den: number): Rate => ({
  num,
  den,
  pct: den > 0 ? Math.round((num / den) * 100) : null,
  small: den > 0 && den < SMALL_SAMPLE
});

export type Period = 'all' | '30' | '90';

export interface AppFacts {
  app: Application;
  responded: boolean;
  interviewed: boolean;
  offer: boolean;
}

export function applicationFacts(data: WorkspaceData, period: Period = 'all'): AppFacts[] {
  const since = period === 'all' ? '' : new Date(Date.now() - Number(period) * 86_400_000).toISOString().slice(0, 10);
  const withInterview = new Set(data.interviews.filter((i) => !i.deletedAt && i.status !== 'Cancelled' && i.linkedApplicationId).map((i) => i.linkedApplicationId));
  return data.applications
    .filter((a) => !a.deletedAt && (!since || (a.appliedDate || a.createdAt.slice(0, 10)) >= since))
    .map((app) => {
      const interviewed = withInterview.has(app.id) || REACHED_INTERVIEW.includes(app.status);
      return {
        app,
        // Same rule as the sheet Dashboard: anything but Applied/Withdrawn means the company replied
        // (plus a withdrawal after an interview, which the sheet cannot see).
        responded: !['Applied', 'Withdrawn'].includes(app.status) || interviewed,
        interviewed,
        offer: OFFER.includes(app.status)
      };
    });
}

export interface FunnelStage {
  key: 'saved' | 'applied' | 'responded' | 'interviewed' | 'offer';
  count: number;
  /** Conversion from the previous stage. */
  fromPrev: Rate | null;
  ids: string[];
}

export function funnel(data: WorkspaceData, facts: AppFacts[]): FunnelStage[] {
  const jobs = data.opportunities.filter((o) => !o.deletedAt);
  const applied = facts.map((f) => f.app);
  const fromSaved = applied.filter((a) => a.linkedOpportunityId && jobs.some((o) => o.id === a.linkedOpportunityId));
  const responded = facts.filter((f) => f.responded);
  const interviewed = facts.filter((f) => f.interviewed);
  const offer = facts.filter((f) => f.offer);
  return [
    { key: 'saved', count: jobs.length, fromPrev: null, ids: jobs.map((o) => o.id) },
    // Only applications made from a saved job count toward this step, so it cannot pass 100%.
    { key: 'applied', count: applied.length, fromPrev: rate(fromSaved.length, jobs.length), ids: applied.map((a) => a.id) },
    { key: 'responded', count: responded.length, fromPrev: rate(responded.length, applied.length), ids: responded.map((f) => f.app.id) },
    { key: 'interviewed', count: interviewed.length, fromPrev: rate(interviewed.length, responded.length), ids: interviewed.map((f) => f.app.id) },
    { key: 'offer', count: offer.length, fromPrev: rate(offer.length, interviewed.length), ids: offer.map((f) => f.app.id) }
  ];
}

export interface Headline {
  key: 'response' | 'interview' | 'offer' | 'followUps' | 'quiet';
  rate?: Rate;
  count?: number;
  ids: string[];
}

export function headlines(data: WorkspaceData, facts: AppFacts[]): Headline[] {
  const n = facts.length;
  const today = new Date().toISOString().slice(0, 10);
  const urgent = data.settings.followUpUrgencyDays.urgent || 14;
  const due = data.actions.filter((a) => !a.deletedAt && a.status !== 'Completed' && a.dueDate <= today);
  const quiet = facts.filter(
    (f) => ['Applied', 'Viewed', 'Screening'].includes(f.app.status) && (Date.now() - new Date(f.app.lastActivityAt).getTime()) / 86_400_000 >= urgent
  );
  const pick = (fn: (f: AppFacts) => boolean) => facts.filter(fn).map((f) => f.app.id);
  return [
    { key: 'response', rate: rate(facts.filter((f) => f.responded).length, n), ids: pick((f) => f.responded) },
    { key: 'interview', rate: rate(facts.filter((f) => f.interviewed).length, n), ids: pick((f) => f.interviewed) },
    { key: 'offer', rate: rate(facts.filter((f) => f.offer).length, n), ids: pick((f) => f.offer) },
    { key: 'followUps', count: due.length, ids: Array.from(new Set(due.map((a) => a.linkedRecordId).filter((x): x is string => Boolean(x)))) },
    { key: 'quiet', count: quiet.length, ids: quiet.map((f) => f.app.id) }
  ];
}

export interface BreakdownRow {
  key: string;
  n: number;
  response: Rate;
  interview: Rate;
  ids: string[];
}

/** How each group performs, e.g. by application channel or by CV version. */
export function breakdown(facts: AppFacts[], keyOf: (a: Application) => string): BreakdownRow[] {
  const groups = new Map<string, AppFacts[]>();
  for (const f of facts) {
    const k = keyOf(f.app) || '—';
    groups.set(k, [...(groups.get(k) ?? []), f]);
  }
  return Array.from(groups.entries())
    .map(([key, fs]) => ({
      key,
      n: fs.length,
      response: rate(fs.filter((f) => f.responded).length, fs.length),
      interview: rate(fs.filter((f) => f.interviewed).length, fs.length),
      ids: fs.map((f) => f.app.id)
    }))
    .sort((a, b) => b.n - a.n);
}

export function factsToCsv(facts: AppFacts[], cvLabel: (id?: string) => string): string {
  const head = ['ID', 'Company', 'Job title', 'Status', 'Applied date', 'Channel', 'Method', 'CV', 'Responded', 'Reached interview', 'Offer'];
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  // Guard against spreadsheet formula injection from typed company names.
  const safe = (v: string) => cell(/^[=+\-@]/.test(v) ? `'${v}` : v);
  const rows = facts.map((f) =>
    [f.app.id, f.app.company, f.app.jobTitle, f.app.status, f.app.appliedDate, f.app.applicationChannel, f.app.applicationMethod, cvLabel(f.app.cvVersionId), f.responded ? 'Yes' : 'No', f.interviewed ? 'Yes' : 'No', f.offer ? 'Yes' : 'No']
      .map((v) => safe(String(v ?? '')))
      .join(',')
  );
  return [head.join(','), ...rows].join('\n');
}
