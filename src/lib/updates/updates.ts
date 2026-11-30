import { Application, ContactRecord } from '../../types';
import { containsWords, matchApplication } from '../google/sheetsSync';

/**
 * Job Updates (求職動態): recruiter emails, WhatsApp messages and portal changes.
 *
 * Three ways in, from most to least automatic:
 *  1. Your AI patrol appends rows to the Sheet's "Updates" tab; Career OS picks them up on sync.
 *  2. Paste any message here; Career OS reads company / status from it (rules, or your own AI).
 *  3. Fill in the form by hand.
 */

const AUTO_APPLY_KEY = 'career_os_v5_auto_apply_updates';

/**
 * Off unless the user turns it on: a status is only changed for them after they
 * have seen the update. Even when on, only unambiguous matches are applied.
 */
export function readAutoApplyUpdates(): boolean {
  try {
    return localStorage.getItem(AUTO_APPLY_KEY) === 'on';
  } catch {
    return false;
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
  /** When more than one application fits, the ones to choose from (nothing is picked for the user). */
  candidateIds?: string[];
  /** Short reason, shown to the user. */
  why: string;
  interview?: InterviewHint | null;
}

const STATUS_RULES: { status: string; patterns: RegExp[]; why: string; whyZh?: string }[] = [
  {
    status: 'Offer',
    patterns: [
      /\boffer letter\b/i,
      /\boffer of employment\b/i,
      /\bjob offer\b/i,
      /\bpleased to (?:offer you|extend)\b(?!.{0,40}\binterview)/i,
      /\bextend (?:an|the|a formal) offer\b/i,
      /\boffer you the (?:position|role|job)\b/i,
      /錄取通知|聘書|聘用通知|正式\s*offer/i
    ],
    why: 'mentions a job offer', whyZh: '提及 Offer'
  },
  {
    // Checked before Rejected: "unfortunately we need to reschedule" is not a rejection.
    status: 'Interviewing',
    patterns: [/\breschedul/i, /改期|改時間|另約時間/],
    why: 'reschedules an interview', whyZh: '面試改期'
  },
  {
    status: 'Rejected',
    patterns: [
      /\bregret to (?:inform|advise|let you know)\b/i,
      /\b(?:not|won't|will not) be (?:moving|progressing|proceeding) (?:forward|further|with)/i,
      /\b(?:decided|chosen|decision) (?:not to|to not) (?:proceed|progress|move forward)/i,
      /\bmove forward with other candidates\b/i,
      /\bother candidates? (?:whose|who|that)\b/i,
      /\b(?:were|was|have been|has been) unsuccessful\b/i,
      /\bposition has (?:now )?been filled\b/i,
      /\bnot (?:been )?shortlisted\b/i,
      /未能進入|未獲(?:取錄|錄取|安排)|不獲(?:取錄|錄取)|另有人選|遺憾地?通知/
    ],
    why: 'reads like a rejection', whyZh: '看來是拒絕信'
  },
  {
    status: 'Interviewing',
    patterns: [
      /\binterview\b/i,
      /\bschedule (?:a )?(?:call|chat|meeting)\b/i,
      /\byour availability\b/i,
      /\bnext round\b/i,
      /\bare you free\b/i,
      /\bfree (?:for|to) (?:a )?(?:call|chat|meet)/i,
      /\b(?:quick|short) (?:call|chat)\b/i,
      /\b(?:like|love|want) to meet (?:you|with you)\b/i,
      /\bmeet (?:you|with you) (?:on|this|next|tomorrow)\b/i,
      /有冇時間|得唔得閒|約.*傾|見面/,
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

/** WhatsApp "export chat" / copy line: [29/11/2026, 18:42] Kelvin Hays: message */
const WA_PREFIX = /^\s*\[?\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?\]?\s*(?:-\s*)?([^:\n]{1,40}):\s*/im;

function stripWhatsApp(text: string): { sender: string; body: string } | null {
  const m = WA_PREFIX.exec(text);
  if (!m) return null;
  return { sender: m[1].trim(), body: text.replace(new RegExp(WA_PREFIX.source, 'gim'), '').trim() };
}

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };

export interface InterviewHint {
  /** Local date-time for <input type="datetime-local">, e.g. 2026-12-03T14:30 */
  scheduledAt: string;
  place?: string;
}

const WEEKDAYS_EN: Record<string, number> = { sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 };
const WEEKDAYS_ZH: Record<string, number> = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 };

/** The date of a weekday mentioned in a message: "Thursday" = the next Thursday, "next Thursday" / 下星期四 = the one in next week. */
function dateFromWeekday(text: string, now: Date): { day: number; month: number; year: number } | null {
  let target: number | undefined;
  let nextWeek = false;
  const en = /\b(next\s+)?(sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)(?:day|nesday|urday|sday)?\b/i.exec(text);
  const zh = /(下(?:個)?)?(?:星期|禮拜|週|周)([一二三四五六日天])/.exec(text);
  if (zh) {
    target = WEEKDAYS_ZH[zh[2]];
    nextWeek = Boolean(zh[1]);
  } else if (en) {
    target = WEEKDAYS_EN[en[2].toLowerCase()];
    nextWeek = Boolean(en[1]);
  }
  let offset: number | undefined;
  if (/\btomorrow\b|明天|聽日/i.test(text)) offset = 1;
  else if (/\btoday\b|今天|今日/i.test(text)) offset = 0;
  else if (target !== undefined) {
    const today = now.getDay();
    if (nextWeek) {
      // The given weekday in the following Monday-to-Sunday week.
      const toNextMonday = ((8 - today) % 7) || 7;
      offset = toNextMonday + ((target + 6) % 7);
    } else {
      offset = (target - today + 7) % 7 || 7;
    }
  }
  if (offset === undefined) return null;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  return { day: d.getDate(), month: d.getMonth(), year: d.getFullYear() };
}

/** Finds "3 Dec 2:30pm", "Dec 3 at 14:30", "3/12 下午2:30", "12月3日 14:30", "Thursday 3pm", "下星期三下午3點" and an optional place. */
export function findInterviewTime(text: string, now = new Date()): InterviewHint | null {
  let day: number | undefined;
  let month: number | undefined;
  let year: number | undefined;
  let m = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\b/i.exec(text);
  if (m) [day, month] = [Number(m[1]), MONTHS[m[2].toLowerCase()]];
  if (day === undefined && (m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/i.exec(text)))
    [day, month] = [Number(m[2]), MONTHS[m[1].toLowerCase()]];
  if (day === undefined && (m = /(\d{1,2})\s*月\s*(\d{1,2})\s*[日號号]/.exec(text))) [day, month] = [Number(m[2]), Number(m[1]) - 1];
  if (day === undefined && (m = /(?:^|[^\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/.exec(text))) [day, month] = [Number(m[1]), Number(m[2]) - 1];
  if (day === undefined) {
    const w = dateFromWeekday(text, now);
    if (w) [day, month, year] = [w.day, w.month, w.year];
  }
  if (day === undefined || month === undefined || month < 0 || month > 11 || day < 1 || day > 31) return null;

  let hour = 10;
  let minute = 0;
  const t =
    /(上午|下午|晏晝|朝早)?\s*(\d{1,2})(?:[:.：](\d{2}))?\s*([ap])\.?m\.?\b/i.exec(text) ??
    /(上午|下午|晏晝|朝早|晚上)\s*(\d{1,2})(?:[:.：點点](\d{2})?)?/.exec(text) ??
    /()\b(\d{1,2})[:.](\d{2})\b()/.exec(text) ??
    /()(\d{1,2})\s*[點点](?:(\d{2})分?|半)?()/.exec(text);
  if (t) {
    hour = Number(t[2]);
    minute = /半/.test(t[0]) ? 30 : Number(t[3] ?? 0);
    const pm = /p/i.test(t[4] ?? '') || /下午|晏晝|晚上/.test(t[1] ?? '');
    if (pm && hour < 12) hour += 12;
    if (/a/i.test(t[4] ?? '') && hour === 12) hour = 0;
  }
  if (year === undefined) {
    year = now.getFullYear();
    if (new Date(year, month, day) < new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)) year += 1;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const place = /(?:\bat|\bvenue:?|\blocation:?|\baddress:?|\b@|地點[:：]?|喺|在)\s*((?:[A-Z][\w&'-]*\s?){1,5}|[一-鿿]{2,12})/
    .exec(text.replace(/\b\d{1,2}(?:[:.]\d{2})?\s*[ap]\.?m\.?/gi, ''))?.[1]
    ?.trim()
    .replace(/[.,;:!?]+$/, '');
  return {
    scheduledAt: `${year}-${pad(month + 1)}-${pad(day)}T${pad(hour)}:${pad(minute)}`,
    place: place && !/^(the|a|an|your|our|least|all|any|this|that|our office)$/i.test(place) ? place : undefined
  };
}

function guessSource(text: string): ExtractedUpdate['source'] {
  if (/linkedin/i.test(text)) return 'LinkedIn';
  if (/whatsapp/i.test(text) || WA_PREFIX.test(text)) return 'WhatsApp';
  if (/jobsdb|indeed|workday|successfactors|greenhouse|lever\.co|taleo/i.test(text)) return 'Job Portal';
  if (/^(from|subject|to|date):/im.test(text) || /@/.test(text)) return 'Email';
  return 'Other';
}

/**
 * Rule-based reading of a pasted message. Free, instant and offline.
 * Company is taken from a known application whose company name appears in the text.
 */
/**
 * Which application a message is about. Whole-word company names only; when
 * "HSBC" and "HSBC Life" both appear in your list, the longer name wins only if
 * the message says it. Anything still ambiguous is left for you to pick.
 */
export function matchMessageToApplication(
  text: string,
  sender: string,
  apps: Application[],
  contacts: ContactRecord[] = []
): { match?: Application; candidates: Application[]; via?: 'company' | 'contact' | 'email' } {
  const live = apps.filter((a) => !a.deletedAt && a.company);
  let hits = live.filter((a) => containsWords(text, a.company));
  // Drop "HSBC" when "HSBC Life" also matched: the shorter name is part of the longer one.
  hits = hits.filter((a) => !hits.some((b) => b.company.length > a.company.length && containsWords(b.company, a.company)));
  if (hits.length === 0) {
    const firstWord = (c: string) => c.toLowerCase().split(/[\s,()]+/)[0] ?? '';
    hits = live.filter((a) => firstWord(a.company).length >= 4 && containsWords(text, firstWord(a.company)));
  }
  const pick = (list: Application[]) => {
    if (list.length <= 1) return list[0];
    const byTitle = list.filter((a) => a.jobTitle && containsWords(text, a.jobTitle));
    return byTitle.length === 1 ? byTitle[0] : undefined;
  };
  if (hits.length) {
    const match = pick(hits);
    return { match, candidates: match ? [match] : hits, via: 'company' };
  }
  // Agency recruiters rarely name the client: use the contact you linked to an application.
  const s = sender.trim().toLowerCase();
  if (s) {
    const person =
      contacts.find((c) => !c.deletedAt && c.email && s.includes(c.email.toLowerCase())) ??
      contacts.find((c) => !c.deletedAt && c.fullName && (s.includes(c.fullName.toLowerCase()) || c.fullName.toLowerCase().includes(s.split(/[\s(<]/)[0] ?? '')));
    const linked = live.filter((a) => (person?.linkedApplicationIds ?? []).includes(a.id));
    if (linked.length) {
      const active = linked.filter((a) => !['Rejected', 'Withdrawn', 'Accepted'].includes(a.status));
      const list = active.length ? active : linked;
      const match = pick(list);
      return { match, candidates: match ? [match] : list, via: 'contact' };
    }
  }
  const domain = /@([a-z0-9-]+)\./i.exec(text)?.[1];
  if (domain && !/gmail|yahoo|outlook|hotmail|icloud|linkedin/i.test(domain)) {
    const match = matchApplication(domain, '', live);
    if (match) return { match, candidates: [match], via: 'email' };
  }
  return { candidates: [] };
}

/**
 * Rule-based reading of a pasted message. Free, instant and offline.
 */
export function extractUpdateFromText(text: string, apps: Application[], zh = false, contacts: ContactRecord[] = []): ExtractedUpdate {
  const wa = stripWhatsApp(text);
  const clean = (wa?.body ?? text).trim();
  const subject = /^subject:\s*(.+)$/im.exec(clean)?.[1]?.trim() ?? clean.split('\n').find((l) => l.trim())?.trim().slice(0, 120) ?? '';
  const sender =
    wa?.sender ??
    // Keep "Name <email>" whole: the email links the sender to a saved contact.
    /^from:\s*(.+)$/im.exec(clean)?.[1]?.trim() ??
    /^\[[^\]]+\]\s*([^:]+):/m.exec(clean)?.[1]?.trim() ??
    '';
  const { match, candidates } = matchMessageToApplication(clean, sender, apps, contacts);
  const rule = STATUS_RULES.find((r) => r.patterns.some((p) => p.test(clean)));
  const where = match
    ? zh ? `對應 ${match.company}` : `matches ${match.company}`
    : candidates.length > 1
      ? zh ? `${candidates.length} 個申請都可能對應，請在下方選擇` : `could be ${candidates.length} applications, pick one below`
      : zh ? '未找到對應申請，請在下方選擇' : 'no matching application, pick one below';
  return {
    source: wa ? 'WhatsApp' : guessSource(clean),
    sender,
    subject,
    company: match?.company ?? '',
    role: match?.jobTitle ?? '',
    suggestedStatus: rule?.status ?? '',
    matchedApplicationId: match?.id,
    candidateIds: candidates.length > 1 ? candidates.map((a) => a.id) : undefined,
    interview: rule?.status === 'Interviewing' ? findInterviewTime(clean) : null,
    why: [rule ? (zh ? rule.whyZh ?? rule.why : rule.why) : zh ? '未見明確狀態字眼' : 'no clear status words', where].join(' · ')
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
