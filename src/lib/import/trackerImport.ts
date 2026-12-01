import { Application, InterviewQuestion, InterviewRecord, Opportunity, WorkspaceData } from '../../types';
import { findApplicationDuplicate, findOpportunityDuplicate } from '../duplicates/duplicates';
import { normaliseAssessment, normaliseType, isDuplicateQuestion } from '../questions/questions';

/**
 * Bring an existing job-search tracker into Career OS, once, without touching it.
 *
 * Works on plain rows (from a Google Sheet the user picked, or a CSV file), so any
 * layout fits: each tab is matched to a kind of record and each Career OS field to
 * one of the tab's columns. Columns are guessed from their headers in English or
 * Chinese, and the user can change every guess before importing.
 */

export type ImportTarget = 'applications' | 'jobs' | 'interviews' | 'questions' | 'skip';

export interface FieldDef {
  key: string;
  en: string;
  zh: string;
  required?: boolean;
  /** Lower-case header words that suggest this field. */
  hints: string[];
}

const F = (key: string, en: string, zh: string, hints: string[], required = false): FieldDef => ({ key, en, zh, hints, required });

export const FIELDS: Record<Exclude<ImportTarget, 'skip'>, FieldDef[]> = {
  applications: [
    F('company', 'Company', '公司', ['company', 'employer', 'organisation', 'organization', '公司', '僱主'], true),
    F('jobTitle', 'Job title', '職位', ['job title', 'title', 'role', 'position', '職位', '職稱'], true),
    F('status', 'Status', '狀態', ['status', '狀態']),
    F('appliedDate', 'Applied date', '申請日期', ['applied date', 'applied', 'date applied', 'application date', '申請日期']),
    F('lastUpdate', 'Last update', '最後更新', ['last update', 'last updated', 'updated', '最後更新']),
    F('channel', 'Channel', '渠道', ['channel', 'source', '渠道', '來源']),
    F('agency', 'Agency', '顧問公司', ['agency', 'recruiter firm', '顧問', '獵頭']),
    F('location', 'Location', '地點', ['location', 'city', 'country', 'region', '地點']),
    F('salary', 'Salary', '薪酬', ['salary', 'salary min', 'pay', 'package', '薪酬', '月薪']),
    F('variablePay', 'Bonus / commission', '花紅／佣金', ['bonus / commission', 'bonus', 'commission', 'gratuity', 'incentive', 'variable pay', '花紅', '佣金', '約滿酬金']),
    F('link', 'Job link', '職位連結', ['job link', 'link', 'url', 'posting link', '連結']),
    F('notes', 'Notes', '備註', ['notes', 'comments', 'remarks', 'detail', 'comment', '備註']),
    F('closeReason', 'Close reason', '結束原因', ['close reason', 'reason', 'rejection reason', '原因'])
  ],
  jobs: [
    F('company', 'Company', '公司', ['company', 'employer', '公司'], true),
    F('jobTitle', 'Job title', '職位', ['job title', 'title', 'role', 'position', '職位'], true),
    F('location', 'Location', '地點', ['location', '地點']),
    F('salary', 'Salary', '薪酬', ['salary', 'pay', '薪酬']),
    F('variablePay', 'Bonus / commission', '花紅／佣金', ['bonus / commission', 'bonus', 'commission', 'gratuity', 'incentive', 'variable pay', '花紅', '佣金', '約滿酬金']),
    F('link', 'Job link', '職位連結', ['job link', 'link', 'url', '連結']),
    F('fit', 'Fit (0-100)', 'Fit（0–100）', ['fit', 'ats', 'match', '配對']),
    F('score', 'Score (1-5)', '評分（1–5）', ['score', '評分']),
    F('scoreReason', 'Score reason', '評分理由', ['score reason', '評分理由']),
    F('notes', 'Notes', '備註', ['gap / note', 'gap', 'note', 'notes', '備註'])
  ],
  interviews: [
    F('company', 'Company', '公司', ['company', '公司'], true),
    F('jobTitle', 'Job title', '職位', ['job title', 'title', 'role', '職位']),
    F('date', 'Date', '日期', ['interview date', 'date', '日期']),
    F('round', 'Round', '輪次', ['round', 'stage', '輪']),
    F('notes', 'Notes / feedback', '筆記 / 回饋', ['interview notes', 'notes', 'feedback', 'notes / feedback', '筆記'])
  ],
  questions: [
    F('question', 'Question', '題目', ['question', '題目', '問題'], true),
    F('company', 'Company', '公司', ['company', '公司']),
    F('date', 'Interview date', '面試日期', ['interview date', 'date', '日期']),
    F('type', 'Type', '類型', ['type', '類型']),
    F('answer', 'How I answered', '我的答法', ['how i answered', 'answer', '答法']),
    F('assessment', 'Assessment', '評估', ['assessment', '評估']),
    F('better', 'Better answer', '更好答法', ['better answer', 'improvement', '改善']),
    F('source', 'Source', '來源', ['source', '來源'])
  ]
};

export interface ImportTab {
  name: string;
  /** Row 1 is the header. */
  rows: string[][];
}

export type Mapping = Record<string, number | -1>;

const clean = (h: string) => h.trim().toLowerCase().replace(/\s+/g, ' ');

/** Best column for each field: an exact header match first, then a header that contains a hint. */
export function guessMapping(headers: string[], target: Exclude<ImportTarget, 'skip'>): Mapping {
  const hs = headers.map(clean);
  const used = new Set<number>();
  const out: Mapping = {};
  for (const f of FIELDS[target]) {
    let idx = hs.findIndex((h, i) => !used.has(i) && f.hints.includes(h));
    if (idx < 0) idx = hs.findIndex((h, i) => !used.has(i) && h !== '' && f.hints.some((x) => x.length > 2 && h.includes(x)));
    out[f.key] = idx;
    if (idx >= 0) used.add(idx);
  }
  return out;
}

/** What a tab probably holds, from its name and headers. */
export function guessTarget(tab: ImportTab): ImportTarget {
  const name = clean(tab.name);
  const hs = (tab.rows[0] ?? []).map(clean);
  if (/dashboard|archive|history|log|summary|儀表|紀錄/.test(name)) return 'skip';
  if (/question|題/.test(name) || hs.includes('question')) return 'questions';
  if (/interview|面試/.test(name)) return 'interviews';
  if (/to apply|shortlist|wishlist|jobs|待申請/.test(name)) return 'jobs';
  if (/tracker|application|申請/.test(name) || hs.includes('status')) return 'applications';
  return 'skip';
}

const ISO = /^\d{4}-\d{2}-\d{2}/;

export type DayOrder = 'dmy' | 'mdy';
const SLASH_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/;

/**
 * Works out whether "3/11/2026" means 3 November or March 11 from the dates in the file itself:
 * a first part above 12 settles day-first, a second part above 12 settles month-first.
 * With no telling date it stays day-first, the more common order outside the US.
 */
export function detectDayOrder(values: string[], fallback: DayOrder = 'dmy'): DayOrder {
  let dmy = 0;
  let mdy = 0;
  for (const v of values) {
    const m = SLASH_DATE.exec((v ?? '').trim());
    if (!m) continue;
    if (Number(m[1]) > 12) dmy++;
    else if (Number(m[2]) > 12) mdy++;
  }
  if (dmy === mdy) return fallback;
  return dmy > mdy ? 'dmy' : 'mdy';
}

/** yyyy-mm-dd from "2026-11-03", "3/11/2026" (in the given order) or "Nov 3, 2026"; '' when unreadable. */
export function toDay(v: string | undefined, order: DayOrder = 'dmy'): string {
  const t = (v ?? '').trim();
  if (!t) return '';
  if (ISO.test(t)) return t.slice(0, 10);
  const m = SLASH_DATE.exec(t);
  if (m) {
    const [day, month] = order === 'dmy' ? [m[1], m[2]] : [m[2], m[1]];
    if (Number(month) > 12 || Number(day) > 31) return '';
    return `${m[3]}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? '' : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const STATUS_WORDS: [RegExp, string][] = [
  [/offer/i, 'Offer'],
  [/accept/i, 'Accepted'],
  [/interview|面試/i, 'Interviewing'],
  [/view|已讀|查看/i, 'Viewed'],
  [/screen|review|篩選/i, 'Screening'],
  [/reject|declin|unsuccess|regret|不獲|拒/i, 'Rejected'],
  [/withdr|撤回/i, 'Withdrawn'],
  [/hold|暫停/i, 'On Hold'],
  [/closed|關閉/i, 'Rejected'],
  [/appl|申請/i, 'Applied']
];

export function mapStatus(raw: string | undefined, known: string[]): string {
  const v = (raw ?? '').trim();
  if (!v) return 'Applied';
  const exact = known.find((k) => k.toLowerCase() === v.toLowerCase());
  if (exact) return exact;
  for (const [re, st] of STATUS_WORDS) if (re.test(v) && known.includes(st)) return st;
  return 'Applied';
}

export interface ImportPlan {
  applications: (Omit<Application, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'lastActivityAt'> & { lastActivityAt?: string })[];
  jobs: Omit<Opportunity, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>[];
  interviews: Omit<InterviewRecord, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>[];
  questions: Omit<InterviewQuestion, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>[];
  /** Rows already in Career OS (same company and title, or same question). */
  duplicates: number;
  /** Rows missing a required field. */
  skipped: number;
}

export const emptyPlan = (): ImportPlan => ({ applications: [], jobs: [], interviews: [], questions: [], duplicates: 0, skipped: 0 });

/** Turns the mapped rows into Career OS records, leaving out duplicates and rows with no company / title. */
export function planImport(
  tabs: { tab: ImportTab; target: ImportTarget; mapping: Mapping }[],
  data: WorkspaceData,
  today = new Date().toISOString().slice(0, 10)
): ImportPlan {
  const plan = emptyPlan();
  const statuses = data.settings.applicationStatuses;
  const seenApps: Application[] = [...data.applications];
  const seenJobs: Opportunity[] = [...data.opportunities];
  const seenQs: InterviewQuestion[] = [...(data.questions ?? [])];
  const fake = { id: '', createdAt: '', updatedAt: '', deletedAt: null };
  const order = detectDayOrder(tabs.filter((t) => t.target !== 'skip').flatMap((t) => t.tab.rows.slice(1).flat().map((c) => String(c ?? ''))));
  const asDay = (v: string) => toDay(v, order);

  for (const { tab, target, mapping } of tabs) {
    if (target === 'skip') continue;
    const fields = FIELDS[target];
    for (const row of tab.rows.slice(1)) {
      const get = (k: string) => {
        const i = mapping[k];
        return i !== undefined && i >= 0 ? String(row[i] ?? '').trim() : '';
      };
      if (row.every((c) => !String(c ?? '').trim())) continue;
      if (fields.some((f) => f.required && !get(f.key))) {
        plan.skipped++;
        continue;
      }
      if (target === 'applications') {
        const rec = {
          company: get('company'),
          jobTitle: get('jobTitle'),
          status: mapStatus(get('status'), statuses),
          appliedDate: asDay(get('appliedDate')) || today,
          applicationChannel: get('channel') || 'Direct',
          applicationMethod: 'Other',
          evidenceSource: 'Imported',
          agency: get('agency') || undefined,
          closeReason: get('closeReason') || undefined,
          notes: [get('notes'), get('location') && `Location: ${get('location')}`, get('salary') && `Salary: ${get('salary')}`, get('variablePay') && `Bonus / commission: ${get('variablePay')}`, get('link')]
            .filter(Boolean)
            .join('\n') || undefined,
          lastActivityAt: asDay(get('lastUpdate')) ? `${asDay(get('lastUpdate'))}T12:00:00.000Z` : undefined
        };
        if (findApplicationDuplicate(rec, seenApps)) {
          plan.duplicates++;
          continue;
        }
        plan.applications.push(rec);
        seenApps.push({ ...rec, ...fake, lastActivityAt: '' } as Application);
      } else if (target === 'jobs') {
        const fit = Number(get('fit').replace(/[^\d.]/g, ''));
        const score = Number(get('score').replace(/[^\d.]/g, ''));
        const rec = {
          company: get('company'),
          jobTitle: get('jobTitle'),
          opportunityType: 'Permanent',
          jobSource: /linkedin/i.test(get('link')) ? 'LinkedIn' : 'Other',
          canonicalUrl: /^https?:\/\//.test(get('link')) ? get('link') : undefined,
          location: get('location') || data.careerProfile.preferredLocation || '',
          salaryRange: get('salary') || undefined,
          variablePay: get('variablePay') || undefined,
          status: 'Evaluating' as const,
          notes: get('notes') || undefined,
          atsFitScore: get('fit') && Number.isFinite(fit) ? Math.max(0, Math.min(100, Math.round(fit))) : undefined,
          score: get('score') && Number.isFinite(score) && score > 0 ? Math.max(1, Math.min(5, Math.round(score))) : undefined,
          scoreReason: get('scoreReason') || undefined
        };
        if (findOpportunityDuplicate(rec, seenJobs) || findApplicationDuplicate(rec, seenApps)) {
          plan.duplicates++;
          continue;
        }
        plan.jobs.push(rec);
        seenJobs.push({ ...rec, ...fake } as Opportunity);
      } else if (target === 'interviews') {
        const day = asDay(get('date')) || today;
        const round = get('round') || 'Interview';
        const dup = [...data.interviews, ...plan.interviews].some(
          (i) => !('deletedAt' in i && i.deletedAt) && i.company.trim().toLowerCase() === get('company').toLowerCase() && i.scheduledAt.slice(0, 10) === day && i.roundName === round
        );
        if (dup) {
          plan.duplicates++;
          continue;
        }
        // Linked to an application when the import runs, once every application has an ID.
        plan.interviews.push({
          company: get('company'),
          jobTitle: get('jobTitle'),
          roundNumber: 1,
          roundName: round,
          interviewType: 'Other',
          scheduledAt: `${day}T09:00`,
          status: day < today ? 'Completed' : 'Scheduled',
          postNotes: get('notes') || undefined
        });
      } else if (target === 'questions') {
        const rec = {
          company: get('company'),
          interviewDate: asDay(get('date')),
          question: get('question'),
          type: normaliseType(get('type')),
          howIAnswered: get('answer'),
          assessment: normaliseAssessment(get('assessment')),
          betterAnswer: get('better'),
          source: get('source') || `Imported from ${tab.name}`
        };
        if (isDuplicateQuestion(rec, seenQs)) {
          plan.duplicates++;
          continue;
        }
        plan.questions.push(rec);
        seenQs.push({ ...rec, ...fake } as InterviewQuestion);
      }
    }
  }
  return plan;
}

/** Minimal CSV reader (quotes, commas and new lines inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const t = text.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c === '"' && t[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export interface ImportResult {
  applications: number;
  jobs: number;
  interviews: number;
  questions: number;
}

/** Creates the planned records. Interviews link to the one application at the same company, if there is exactly one. */
export function applyImport(
  plan: ImportPlan,
  store: {
    createApplication: (a: ImportPlan['applications'][number]) => Application;
    createOpportunity: (o: ImportPlan['jobs'][number]) => Opportunity;
    createInterview: (i: ImportPlan['interviews'][number]) => InterviewRecord;
    createQuestion: (q: ImportPlan['questions'][number]) => InterviewQuestion;
    loadAll: () => WorkspaceData;
  }
): ImportResult {
  plan.applications.forEach((a) => store.createApplication(a));
  plan.jobs.forEach((o) => store.createOpportunity(o));
  const apps = store.loadAll().applications.filter((a) => !a.deletedAt);
  const created: InterviewRecord[] = [];
  for (const iv of plan.interviews) {
    const same = apps.filter((a) => a.company.trim().toLowerCase() === iv.company.trim().toLowerCase());
    const app = same.length === 1 ? same[0] : undefined;
    created.push(store.createInterview({ ...iv, linkedApplicationId: app?.id, jobTitle: iv.jobTitle || app?.jobTitle || '' }));
  }
  for (const q of plan.questions) {
    const iv = created.find((i) => i.company.toLowerCase() === q.company.toLowerCase() && i.scheduledAt.slice(0, 10) === q.interviewDate);
    store.createQuestion({ ...q, interviewId: iv?.id, applicationId: iv?.linkedApplicationId });
  }
  return { applications: plan.applications.length, jobs: plan.jobs.length, interviews: plan.interviews.length, questions: plan.questions.length };
}
