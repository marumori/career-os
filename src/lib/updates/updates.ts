import { Application } from '../../types';
import { matchApplication } from '../google/sheetsSync';

/**
 * Job Updates (求職動態): recruiter emails, WhatsApp messages and portal changes.
 *
 * Three ways in, from most to least automatic:
 *  1. Your AI patrol appends rows to the Sheet's "Updates" tab; Career OS picks them up on sync.
 *  2. Paste any message here; Career OS reads company / status from it (rules, or your own AI).
 *  3. Fill in the form by hand.
 */

const AUTO_APPLY_KEY = 'career_os_v5_auto_apply_updates';

export function readAutoApplyUpdates(): boolean {
  try {
    return localStorage.getItem(AUTO_APPLY_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveAutoApplyUpdates(on: boolean): void {
  try {
    localStorage.setItem(AUTO_APPLY_KEY, on ? 'on' : 'off');
  } catch {
    /* ignore */
  }
}

export interface ExtractedUpdate {
  source: 'Email' | 'WhatsApp' | 'LinkedIn' | 'Job Portal' | 'Other';
  sender: string;
  subject: string;
  company: string;
  role: string;
  suggestedStatus: string;
  matchedApplicationId?: string;
  /** Short reason, shown to the user. */
  why: string;
}

const STATUS_RULES: { status: string; patterns: RegExp[]; why: string; whyZh?: string }[] = [
  {
    status: 'Offer',
    patterns: [/\boffer letter\b/i, /\bpleased to offer\b/i, /\bextend (?:an|the) offer\b/i, /錄取|聘書|offer/],
    why: 'mentions an offer', whyZh: '提及 Offer'
  },
  {
    status: 'Rejected',
    patterns: [
      /\bunfortunately\b/i,
      /\bregret to\b/i,
      /\bnot (?:be )?(?:moving|proceed)/i,
      /\bother candidates\b/i,
      /\bunsuccessful\b/i,
      /\bposition has been filled\b/i,
      /未能|遺憾|不獲|另有人選/
    ],
    why: 'reads like a rejection', whyZh: '看來是拒絕信'
  },
  {
    status: 'Interviewing',
    patterns: [
      /\binterview\b/i,
      /\bschedule (?:a )?(?:call|chat|meeting)\b/i,
      /\bavailability\b/i,
      /\bnext round\b/i,
      /\bassessment\b/i,
      /面試|約見|安排.*時間/
    ],
    why: 'asks for an interview or next round', whyZh: '邀請面試或下一輪'
  },
  {
    status: 'Screening',
    patterns: [/\bshortlisted\b/i, /\bviewed your (?:application|profile)\b/i, /\bunder review\b/i, /\breviewing your\b/i, /初步篩選|正在審閱/],
    why: 'application is being reviewed', whyZh: '申請正在審閱'
  },
  {
    status: 'Applied',
    patterns: [/\bthank you for (?:your )?appl/i, /\bapplication (?:has been )?received\b/i, /\bwe have received your\b/i, /已收到你的申請|感謝.*申請/],
    why: 'confirms your application was received', whyZh: '確認已收到申請'
  }
];

function guessSource(text: string): ExtractedUpdate['source'] {
  if (/linkedin/i.test(text)) return 'LinkedIn';
  if (/whatsapp|\[\d{1,2}:\d{2}/i.test(text)) return 'WhatsApp';
  if (/jobsdb|indeed|workday|successfactors|greenhouse|lever\.co|taleo/i.test(text)) return 'Job Portal';
  if (/^(from|subject|to|date):/im.test(text) || /@/.test(text)) return 'Email';
  return 'Other';
}

/**
 * Rule-based reading of a pasted message. Free, instant and offline.
 * Company is taken from a known application whose company name appears in the text.
 */
export function extractUpdateFromText(text: string, apps: Application[], zh = false): ExtractedUpdate {
  const clean = text.trim();
  const subject = /^subject:\s*(.+)$/im.exec(clean)?.[1]?.trim() ?? clean.split('\n').find((l) => l.trim())?.trim().slice(0, 120) ?? '';
  const sender =
    /^from:\s*(.+)$/im.exec(clean)?.[1]?.replace(/<[^>]+>/, '').trim() ??
    /^\[[^\]]+\]\s*([^:]+):/m.exec(clean)?.[1]?.trim() ??
    '';
  const lower = clean.toLowerCase();
  const live = apps.filter((a) => !a.deletedAt);
  const byCompany = live
    .filter((a) => a.company && lower.includes(a.company.toLowerCase()))
    .sort((a, b) => b.company.length - a.company.length);
  let match: Application | undefined = byCompany[0];
  if (byCompany.length > 1) match = byCompany.find((a) => lower.includes(a.jobTitle.toLowerCase())) ?? byCompany[0];
  if (!match) {
    const domain = /@([a-z0-9-]+)\./i.exec(clean)?.[1];
    if (domain && !/gmail|yahoo|outlook|hotmail|icloud|linkedin/i.test(domain)) match = matchApplication(domain, '', live);
  }
  const rule = STATUS_RULES.find((r) => r.patterns.some((p) => p.test(clean)));
  return {
    source: guessSource(clean),
    sender,
    subject,
    company: match?.company ?? '',
    role: match?.jobTitle ?? '',
    suggestedStatus: rule?.status ?? '',
    matchedApplicationId: match?.id,
    why: zh
      ? [rule ? rule.whyZh ?? rule.why : '未見明確狀態字眼', match ? `對應 ${match.company}` : '未找到對應申請，請在下方選擇'].join(' · ')
      : [rule ? rule.why : 'no clear status words', match ? `matches ${match.company}` : 'no matching application, pick one below'].join(' · ')
  };
}

export const UPDATE_EXTRACT_SYSTEM =
  'You read one job-search message (email, WhatsApp or portal notice) and return only JSON. Never invent facts that are not in the message.';

export function buildUpdateExtractPrompt(text: string, apps: Application[], statuses: string[]): string {
  const list = apps
    .filter((a) => !a.deletedAt)
    .slice(0, 80)
    .map((a) => `${a.id} | ${a.company} | ${a.jobTitle} | ${a.status}`)
    .join('\n');
  return `Message:
"""
${text.slice(0, 6000)}
"""

My applications (ID | Company | Job Title | Status):
${list || '(none)'}

Allowed statuses: ${statuses.join(', ')}

Return JSON only, no prose:
{"source":"Email|WhatsApp|LinkedIn|Job Portal|Other","sender":"","subject":"","company":"","role":"","suggestedStatus":"one allowed status or empty","matchedApplicationId":"an ID from my list or empty","why":"one short sentence"}`;
}

export function parseExtractJson(output: string): Partial<ExtractedUpdate> | null {
  const m = /\{[\s\S]*\}/.exec(output);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]) as Record<string, unknown>;
    const str = (k: string) => (typeof j[k] === 'string' ? (j[k] as string) : '');
    return {
      source: (['Email', 'WhatsApp', 'LinkedIn', 'Job Portal', 'Other'].includes(str('source')) ? str('source') : 'Other') as ExtractedUpdate['source'],
      sender: str('sender'),
      subject: str('subject'),
      company: str('company'),
      role: str('role'),
      suggestedStatus: str('suggestedStatus'),
      matchedApplicationId: str('matchedApplicationId') || undefined,
      why: str('why')
    };
  } catch {
    return null;
  }
}
