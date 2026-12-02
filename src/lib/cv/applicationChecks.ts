import { findAtsTermsIn } from '../ats/atsEngine';

/**
 * Instant checks on a tailored CV and cover letter, run in the browser with no AI.
 *
 * The rules are adapted from ai-job-search
 * (https://github.com/ai-job-search-dev/ai-job-search, MIT licence,
 * Copyright (c) 2026 Mads Lorentzen):
 *   - echo traps: no run of 5+ words lifted from the posting (10-echo-traps.md),
 *   - writing style: no em-dashes, no cliches (03-writing-style.md),
 *   - factual grounding: every number in the draft must exist in the master CV,
 *   - ATS: date ranges use an ASCII hyphen, posting keywords covered or honestly absent,
 *   - in-progress qualifications say so, cover letter stays one page (250-300 words).
 */

export type CheckLevel = 'ok' | 'warn' | 'fail';

export interface CheckResult {
  id: 'lifts' | 'numbers' | 'keywords' | 'dashes' | 'cliches' | 'dates' | 'future' | 'placeholders' | 'length' | 'company';
  level: CheckLevel;
  /** Hits to show the user; empty when the check passed. */
  items: string[];
  /** Extra numbers for the summary line (e.g. words in the letter, keywords covered). */
  meta?: Record<string, number | string>;
}

const STOP = new Set(
  'a an the and or of to in on for with at by from as is are be been was were will would can could should this that these those our your their its it we you they i my me us who which what when where how all any each per into over under about than then also not no so such via etc'.split(
    ' '
  )
);

const CJK = /[㐀-鿿豈-﫿]/;

function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9+#.'’&/-]*/g) ?? []).map((w) => w.replace(/[.'’]+$/, ''));
}

/** Runs of `n`+ words copied from the posting (echo-trap rule 2). Mostly-stopword runs are ignored. */
export function findPhraseLifts(draft: string, posting: string, n = 5): string[] {
  const out: string[] = [];
  if (!draft.trim() || !posting.trim()) return out;

  const p = words(posting);
  const grams = new Set<string>();
  for (let i = 0; i + n <= p.length; i++) grams.add(p.slice(i, i + n).join(' '));
  const d = words(draft);
  let i = 0;
  while (i + n <= d.length) {
    if (!grams.has(d.slice(i, i + n).join(' '))) {
      i++;
      continue;
    }
    let end = i + n;
    while (end < d.length && grams.has(d.slice(end - n + 1, end + 1).join(' '))) end++;
    const run = d.slice(i, end);
    const content = run.filter((w) => !STOP.has(w) && !/^\d+$/.test(w));
    if (content.length >= 3) out.push(run.join(' '));
    i = end;
  }

  // Chinese postings: 10+ identical characters in a row.
  const cjkRuns = posting.match(/[㐀-鿿豈-﫿]{10,}/g) ?? [];
  if (cjkRuns.length) {
    const draftCjk = draft.replace(/\s+/g, '');
    const seen = new Set<string>();
    for (const run of cjkRuns) {
      for (let s = 0; s + 10 <= run.length; s++) {
        const piece = run.slice(s, s + 10);
        if (draftCjk.includes(piece)) {
          let e = s + 10;
          while (e < run.length && draftCjk.includes(run.slice(s, e + 1))) e++;
          const hit = run.slice(s, e);
          if (!seen.has(hit)) {
            seen.add(hit);
            out.push(hit);
          }
          s = e - 1;
        }
      }
    }
  }
  return Array.from(new Set(out));
}

const NUMBER = /(?:HK\$|US\$|RMB|S\$|\$|€|£|¥)?\s?\d[\d,]*(?:\.\d+)?\s?(?:%|k\b|m\b|bn\b|million\b|billion\b|萬|億|倍|x\b)?/gi;

function normNumber(raw: string): string {
  return raw.toLowerCase().replace(/[\s,]/g, '').replace(/million$/, 'm').replace(/billion$/, 'bn');
}

/**
 * Numbers (percentages, money, headcounts, years) in the draft that the master CV
 * does not contain. Each one is either invented or needs a source.
 */
export function findUnsupportedNumbers(draft: string, masterCv: string): string[] {
  const known = new Set<string>();
  const knownDigits = new Set<string>();
  for (const m of masterCv.match(NUMBER) ?? []) {
    known.add(normNumber(m));
    knownDigits.add(m.replace(/[^\d.]/g, ''));
  }
  const out: string[] = [];
  for (const m of draft.match(NUMBER) ?? []) {
    const raw = m.trim();
    const digits = raw.replace(/[^\d.]/g, '');
    if (!digits || /^\d$/.test(digits)) continue; // single digits ("3 bullets") are too noisy
    if (known.has(normNumber(raw))) continue;
    // Same figure written differently ("40 %" vs "40%", "HK$2M" vs "$2m") counts as found.
    if (knownDigits.has(digits)) continue;
    out.push(raw);
  }
  return Array.from(new Set(out));
}

const EXTRA_KEYWORD_STOP = new Set(['HK', 'HKSAR', 'JD', 'CV', 'USA', 'UK', 'PRC', 'OK', 'AM', 'PM', 'MON', 'FRI', 'II', 'III', 'IV', 'NA', 'N/A', 'Q&A', 'FAQ', 'LTD', 'CO', 'INC', 'HR']);

/** Hard keywords in the posting: known ATS terms plus acronyms and tool names such as SQL, IFRS 9, HKICPA, C++. */
export function postingKeywords(posting: string, customTerms?: string): string[] {
  const out = new Map<string, string>();
  for (const t of findAtsTermsIn(posting, customTerms)) out.set(t.toLowerCase(), t);
  for (const m of posting.match(/\b[A-Z][A-Z0-9+#&/-]{1,9}(?:\s?\d{1,5})?\b/g) ?? []) {
    const k = m.trim();
    if (EXTRA_KEYWORD_STOP.has(k.toUpperCase()) || /^\d/.test(k)) continue;
    // Part of a known term already listed ("BI" in "Power BI").
    if (Array.from(out.values()).some((t) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(t))) continue;
    if (!out.has(k.toLowerCase())) out.set(k.toLowerCase(), k);
  }
  return Array.from(out.values()).slice(0, 40);
}

function stem(w: string): string {
  return w.toLowerCase().replace(/(ing|ed|es|s|e)$/, '');
}

/** "budgeting" in the ad is covered by "budget" in the CV; only for one-word terms. */
function sameStem(keyword: string, draftStems: Set<string>): boolean {
  if (/\s/.test(keyword) || keyword.length < 5 || keyword === keyword.toUpperCase()) return false;
  return draftStems.has(stem(keyword));
}

export function keywordCoverage(draft: string, posting: string, customTerms?: string): { covered: string[]; missing: string[] } {
  const keys = postingKeywords(posting, customTerms);
  const lower = ` ${draft.toLowerCase()} `;
  const draftWords = new Set(words(draft).map(stem));
  const covered: string[] = [];
  const missing: string[] = [];
  for (const k of keys) {
    const re = new RegExp(`(^|[^a-z0-9])${k.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`);
    if (re.test(lower) || sameStem(k, draftWords)) covered.push(k);
    else missing.push(k);
  }
  return { covered, missing };
}

const CLICHES = [
  'passionate about',
  'i believe i would be a great fit',
  'great fit for',
  'leverage my',
  'hit the ground running',
  'drive results',
  'results-driven',
  'synergy',
  'synergies',
  'team player',
  'go-getter',
  'self-starter',
  'think outside the box',
  'detail-oriented',
  'hard-working',
  'hardworking',
  'to whom it may concern',
  'dynamic environment',
  'i am writing to express my interest',
  '充滿熱誠',
  '熱愛挑戰',
  '具團隊精神',
  '抗壓能力強',
  '學習能力強',
  '積極主動',
  '敬啟者'
];

export function findCliches(text: string): string[] {
  const lower = text.toLowerCase();
  return CLICHES.filter((c) => lower.includes(c));
}

/** Lines with an em-dash (or a typed " -- "), which the style guide bans. */
export function findEmDashLines(text: string): string[] {
  return text
    .split('\n')
    .filter((l) => /—|\s--\s/.test(l) && !/^\s*-{3,}\s*$/.test(l))
    .map((l) => l.trim().slice(0, 120));
}

/** Date ranges joined by an en- or em-dash. Many ATS parsers split ranges only on "-". */
export function findUnicodeDateRanges(text: string): string[] {
  const re = /(?:(?:19|20)\d{2})\s*[–—]\s*(?:(?:19|20)\d{2}|present|now|current|today|至今|現在)|(?:[A-Za-z]{3,9}\.?\s)?(?:19|20)\d{2}\s*[–—]\s*[A-Za-z]{3,9}\.?\s(?:19|20)\d{2}/gi;
  return Array.from(new Set((text.match(re) ?? []).map((s) => s.trim())));
}

/** Lines with a future year that do not say the qualification or role is still in progress. */
export function findUnmarkedFutureYears(text: string, now = new Date()): string[] {
  const year = now.getFullYear();
  return text
    .split('\n')
    .filter((line) => {
      const years = (line.match(/\b(?:19|20)\d{2}\b/g) ?? []).map(Number);
      if (!years.some((y) => y > year)) return false;
      return !/expected|in progress|ongoing|pursuing|anticipated|預計|修讀中|進行中|就讀中/i.test(line);
    })
    .map((l) => l.trim().slice(0, 120));
}

export function findPlaceholders(text: string): string[] {
  const hits = text.match(/\[[^\]\n]{2,40}\]|\bX{2,}\b|\bTBC\b|\bTBD\b|<[A-Z _]{3,30}>|＿{2,}|_{3,}/g) ?? [];
  // Markdown links look like [text](url): those are fine.
  return Array.from(new Set(hits.filter((h) => !text.includes(`${h}(`))));
}

/** Words for English, characters for Chinese. */
export function letterLength(text: string): { unit: 'words' | 'chars'; count: number } {
  const body = text.replace(/^#.*$/gm, '').trim();
  const cjk = (body.match(new RegExp(CJK.source, 'g')) ?? []).length;
  const en = words(body.replace(new RegExp(CJK.source, 'g'), ' ')).length;
  return cjk > en ? { unit: 'chars', count: cjk } : { unit: 'words', count: en };
}

export interface KitCheckInput {
  posting: string;
  masterCv: string;
  tailoredCv: string;
  coverLetter: string;
  company?: string;
  customTerms?: string;
  now?: Date;
}

export function runApplicationChecks(input: KitCheckInput): CheckResult[] {
  const { posting, masterCv, tailoredCv, coverLetter } = input;
  const both = [tailoredCv, coverLetter].filter((t) => t.trim()).join('\n\n');
  const results: CheckResult[] = [];
  if (!both.trim()) return results;

  const lifts = posting.trim() ? findPhraseLifts(both, posting) : [];
  results.push({ id: 'lifts', level: lifts.length ? 'warn' : 'ok', items: lifts.slice(0, 12) });

  if (masterCv.trim()) {
    const nums = findUnsupportedNumbers(both, masterCv);
    results.push({ id: 'numbers', level: nums.length ? 'fail' : 'ok', items: nums.slice(0, 15) });
  }

  if (posting.trim() && tailoredCv.trim()) {
    const cov = keywordCoverage(tailoredCv, posting, input.customTerms);
    const total = cov.covered.length + cov.missing.length;
    if (total > 0) {
      results.push({
        id: 'keywords',
        level: cov.missing.length === 0 ? 'ok' : cov.covered.length / total >= 0.6 ? 'warn' : 'fail',
        items: cov.missing.slice(0, 15),
        meta: { covered: cov.covered.length, total, coveredList: cov.covered.slice(0, 15).join(', ') }
      });
    }
  }

  const dashes = findEmDashLines(both);
  results.push({ id: 'dashes', level: dashes.length ? 'warn' : 'ok', items: dashes.slice(0, 8) });

  const cliches = findCliches(both);
  results.push({ id: 'cliches', level: cliches.length ? 'warn' : 'ok', items: cliches });

  if (tailoredCv.trim()) {
    const dates = findUnicodeDateRanges(tailoredCv);
    results.push({ id: 'dates', level: dates.length ? 'warn' : 'ok', items: dates.slice(0, 8) });
    const future = findUnmarkedFutureYears(tailoredCv, input.now);
    results.push({ id: 'future', level: future.length ? 'fail' : 'ok', items: future.slice(0, 5) });
  }

  const ph = findPlaceholders(both);
  results.push({ id: 'placeholders', level: ph.length ? 'fail' : 'ok', items: ph.slice(0, 10) });

  if (coverLetter.trim()) {
    const len = letterLength(coverLetter);
    const [lo, hi] = len.unit === 'words' ? [200, 330] : [300, 650];
    results.push({
      id: 'length',
      level: len.count > hi ? 'fail' : len.count < lo ? 'warn' : 'ok',
      items: [],
      meta: { count: len.count, unit: len.unit, lo, hi }
    });
    const company = (input.company ?? '').trim();
    if (company) {
      const firstWord = company.split(/[\s(（]/)[0];
      const named = coverLetter.toLowerCase().includes(firstWord.toLowerCase());
      results.push({ id: 'company', level: named ? 'ok' : 'warn', items: named ? [] : [company] });
    }
  }
  return results;
}
