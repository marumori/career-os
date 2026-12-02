import { describe, expect, it, beforeEach } from 'vitest';
import {
  findCliches,
  findEmDashLines,
  findPhraseLifts,
  findPlaceholders,
  findUnicodeDateRanges,
  findUnmarkedFutureYears,
  findUnsupportedNumbers,
  keywordCoverage,
  letterLength,
  runApplicationChecks
} from '../src/lib/cv/applicationChecks';
import { buildCoverLetterPrompt, buildSecondOpinionPrompt, buildTailorCvPrompt, extractKitDocument } from '../src/lib/prompts/applicationKit';
import { deleteKit, findKit, newKit, readKits, saveKit } from '../src/lib/storage/applicationKits';
import { DEFAULT_CAREER_PROFILE } from '../src/lib/storage/localWorkspace';

const POSTING = `Finance Manager @ Swire Properties
You will translate the client's business needs into data solutions and follow their delivery with the engineering team.
Requirements: HKICPA qualified, IFRS 9, SAP, Power BI, stakeholder management. Fluent Cantonese and English.`;

const MASTER = `# Chan Tai Man
Finance Manager, ABC Ltd, 2019-2024
- Cut month-end close from 10 to 6 days
- Led a team of 5 accountants; HK$2M cost saving
- HKICPA, SAP, Excel`;

describe('echo traps', () => {
  it('flags a 5+ word run copied from the posting', () => {
    const lifts = findPhraseLifts("I translate the client's business needs into data solutions daily.", POSTING);
    expect(lifts.length).toBe(1);
    expect(lifts[0]).toContain('business needs into data solutions');
  });
  it('ignores short overlaps and stopword-only runs', () => {
    expect(findPhraseLifts('Strong stakeholder management and SAP.', POSTING)).toEqual([]);
    expect(findPhraseLifts('and the of to in on for', 'and the of to in on for')).toEqual([]);
  });
  it('catches copied Chinese sentences', () => {
    const jd = '負責統籌公司年度財務預算及編製管理報告';
    expect(findPhraseLifts('我曾負責統籌公司年度財務預算及編製管理報告。', jd).length).toBe(1);
  });
});

describe('factual grounding', () => {
  it('flags numbers that are not in the master CV', () => {
    const out = findUnsupportedNumbers('Cut close by 40% and saved HK$2M across 6 days with 12 people', MASTER);
    expect(out).toContain('40%');
    expect(out).toContain('12');
    expect(out).not.toContain('HK$2M');
    expect(out.some((n) => n.startsWith('6'))).toBe(false);
  });
});

describe('keywords', () => {
  it('reports posting keywords covered and missing', () => {
    const cov = keywordCoverage('HKICPA qualified. SAP and Excel. Stakeholder management.', POSTING);
    expect(cov.covered).toEqual(expect.arrayContaining(['HKICPA', 'SAP', 'stakeholder management']));
    expect(cov.missing).toEqual(expect.arrayContaining(['IFRS 9']));
    expect(cov.missing).not.toContain('BI');
    expect(keywordCoverage('Ran the budget and rolling forecasts', 'Lead budgeting and forecasting').missing).toEqual([]);
  });
});

describe('style and ATS checks', () => {
  it('finds em-dashes, cliches, unicode date ranges, placeholders', () => {
    expect(findEmDashLines('Led the team — and won')).toHaveLength(1);
    expect(findEmDashLines('---')).toHaveLength(0);
    expect(findCliches('I am passionate about finance and a team player')).toEqual(['passionate about', 'team player']);
    expect(findUnicodeDateRanges('ABC Ltd 2019–2024; XYZ 2016 – Present; DEF 2012-2015')).toEqual(['2019–2024', '2016 – Present']);
    expect(findPlaceholders('Dear [Hiring Manager Name], see [my site](https://x.y)')).toEqual(['[Hiring Manager Name]']);
  });
  it('flags a future year unless it says expected', () => {
    const now = new Date('2026-12-02');
    expect(findUnmarkedFutureYears('MSc Finance, HKU, 2025-2027', now)).toHaveLength(1);
    expect(findUnmarkedFutureYears('MSc Finance, HKU, In progress, expected Jun 2027', now)).toHaveLength(0);
  });
  it('counts words or Chinese characters', () => {
    expect(letterLength('one two three')).toEqual({ unit: 'words', count: 3 });
    expect(letterLength('我有十年財務經驗').unit).toBe('chars');
  });
});

describe('runApplicationChecks', () => {
  it('returns nothing before any draft exists', () => {
    expect(runApplicationChecks({ posting: POSTING, masterCv: MASTER, tailoredCv: '', coverLetter: '' })).toEqual([]);
  });
  it('flags a long letter and a missing company name', () => {
    const letter = Array.from({ length: 400 }, () => 'word').join(' ');
    const r = runApplicationChecks({ posting: POSTING, masterCv: MASTER, tailoredCv: '', coverLetter: letter, company: 'Swire Properties' });
    expect(r.find((c) => c.id === 'length')?.level).toBe('fail');
    expect(r.find((c) => c.id === 'company')?.level).toBe('warn');
  });
});

describe('prompts', () => {
  const profile = { ...DEFAULT_CAREER_PROFILE, fullName: 'Chan Tai Man' };
  const base = { cv: { label: 'Main', markdown: MASTER }, profile, jobDescription: POSTING, jobLabel: 'Finance Manager @ Swire Properties', language: 'zh-HK' as const };
  it('tailor prompt carries the rules, the posting and the master CV', () => {
    const p = buildTailorCvPrompt(base);
    expect(p).toContain('Stretch check');
    expect(p).toContain('Swire Properties');
    expect(p).toContain('HK$2M cost saving');
    expect(p).toContain('plain hyphen');
  });
  it('cover letter prompt includes the tailored CV, review prompt both drafts', () => {
    expect(buildCoverLetterPrompt({ ...base, tailoredCv: 'TAILORED-CV-TEXT' })).toContain('TAILORED-CV-TEXT');
    const r = buildSecondOpinionPrompt({ ...base, tailoredCv: 'CV-DRAFT', coverLetter: 'LETTER-DRAFT' });
    expect(r).toContain('CV-DRAFT');
    expect(r).toContain('LETTER-DRAFT');
    expect(r).toContain('Factual grounding audit');
  });
});

describe('extractKitDocument', () => {
  const cvBody = '# Chan Tai Man\nFinance Manager\n\n---\n\n## Experience\n- Cut month-end close from 10 to 6 days at ABC Ltd, 2019-2024';
  it('takes the CV between the rules after its heading, keeping inner rules', () => {
    const answer = `1. **要求對照 / Requirement map**\n| a | b |\n|---|---|\n\n4. **度身 CV / Tailored CV (Markdown)**\n---\n${cvBody}\n---\n`;
    expect(extractKitDocument(answer, 'cv')).toBe(cvBody);
  });
  it('uses the whole text when only the document was pasted', () => {
    expect(extractKitDocument('Dear Hiring Manager,\nI am...', 'letter')).toBe('Dear Hiring Manager,\nI am...');
  });
  it('finds the letter after its heading', () => {
    const letter = 'Subject: Finance Manager with IFRS 9 experience\n\nDear Hiring Manager,\n' + 'I bring ten years of finance. '.repeat(5);
    const answer = `1. **用咗邊啲事實 / Facts used**\n- x\n\n2. **求職信 / Cover letter**\n---\n${letter}\n---`;
    expect(extractKitDocument(answer, 'letter')).toBe(letter.trim());
  });
});

describe('kit storage', () => {
  beforeEach(() => localStorage.clear());
  it('saves, finds and deletes a kit; empty kits are not stored', () => {
    const k = newKit('CV-1', 'Main', 'Finance Manager @ Swire');
    saveKit(k);
    expect(readKits()).toHaveLength(0);
    saveKit({ ...k, coverLetter: 'Dear Hiring Manager' });
    expect(findKit('CV-1', 'Finance Manager @ Swire')?.coverLetter).toBe('Dear Hiring Manager');
    deleteKit(k.id);
    expect(readKits()).toHaveLength(0);
  });
});
