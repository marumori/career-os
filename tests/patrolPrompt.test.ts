import { describe, expect, it } from 'vitest';
import { buildFollowUpSection, buildPatrolPrompt, DEFAULT_PATROL_SOURCES, effectiveSearches, linkedInTimeRange, presetForLocation } from '../src/lib/prompts/patrol';
import { DEFAULT_SETTINGS } from '../src/lib/config/defaults';
import { DEFAULT_CAREER_PROFILE, DEFAULT_PATROL_GATES, DEFAULT_PATROL_SEARCH } from '../src/lib/storage/localWorkspace';

const profile = {
  ...DEFAULT_CAREER_PROFILE,
  targetRoles: 'Product Manager, Product Owner',
  patrolGates: { ...DEFAULT_PATROL_GATES, minSalaryHkd: '50000', maxDaysPosted: 7 }
};
const build = (p = profile, sources = DEFAULT_PATROL_SOURCES) =>
  buildPatrolPrompt({ profile: p, sources, spreadsheetId: 'SHEET', atsKeywords: [], assistant: 'claude' });

describe('patrol prompt sources', () => {
  it('falls back to one search per target role', () => {
    expect(effectiveSearches(profile)).toEqual(['"Product Manager"', '"Product Owner"']);
    const prompt = build();
    expect(prompt).toContain('1. "Product Manager"');
    expect(prompt).toContain(`f_TPR=${linkedInTimeRange(7)}`);
    expect(linkedInTimeRange(7)).toBe('r604800');
  });

  it('lists the user\'s own searches, agencies, employers and boards', () => {
    const prompt = build({
      ...profile,
      patrolSearch: {
        ...DEFAULT_PATROL_SEARCH,
        keywordGroups: '"product manager"\n"product owner" OR "programme manager"',
        resultsPerGroup: 50,
        agencySites: 'Agency A, Agency B',
        companySites: 'Bank C\nInsurer D',
        jobBoards: 'Board E',
        webSearchSupplement: false
      }
    });
    expect(prompt).toContain('2. "product owner" OR "programme manager"');
    expect(prompt).toContain('每組最少看 50 個結果');
    expect(prompt).toContain('顧問公司網站：Agency A、Agency B');
    expect(prompt).toContain('公司官網：Bank C、Insurer D');
    expect(prompt).toContain('其他求職網站：Board E');
    expect(prompt).toContain('不使用一般網頁搜尋');
    expect(prompt).not.toContain('1. "Product Manager"');
  });

  it('asks for coverage numbers and a strict completeness rule', () => {
    const prompt = build();
    expect(prompt).toContain('【掃描覆蓋紀錄】');
    expect(prompt).toContain('全部資料來源均實際檢查方可「完整」');
  });

  it('follows the chosen sign-in behaviour', () => {
    expect(build()).toContain('請使用者登入');
    const skip = build(profile, { ...DEFAULT_PATROL_SOURCES, loginBehaviour: 'skip' });
    expect(skip).not.toContain('請使用者登入');
    expect(skip).toContain('記入 Not Checked 及原因');
  });

  it('describes every accepted pay combination', () => {
    const prompt = build({
      ...profile,
      patrolGates: { ...profile.patrolGates, minSalaryHkd: '60000', minAnnualLeaveDays: '20', extraSalaryTiers: [{ minMonthly: '62000', minLeaveDays: '15' }] }
    });
    expect(prompt).toContain('Salary gate：月薪 ≥ 60K（年假 ≥ 20 日） 或 月薪 ≥ 62K（年假 ≥ 15 日）（符合任何一個組合即可）');
  });

  it('offers starter lists by location', () => {
    expect(presetForLocation('Hong Kong SAR')?.agencies).toContain('Michael Page');
    expect(presetForLocation('Mars')).toBeNull();
  });

  it('writes the follow-up timing for each open status', () => {
    const section = buildFollowUpSection(DEFAULT_SETTINGS);
    expect(section).toContain('Applied 滿 10 個工作日、Viewed 滿 7 個工作日、Screening 滿 7 個工作日、Interviewing 滿 5 個工作日');
    expect(section).not.toContain('Rejected');
    expect(section).toContain('跟進中，未有回覆');
    const noRoll = buildFollowUpSection({ ...DEFAULT_SETTINGS, rollOverdueFollowUps: false, followUpWorkingDays: false });
    expect(noRoll).not.toContain('跟進中，未有回覆');
    expect(noRoll).toContain('Applied 滿 10 日');
    const prompt = buildPatrolPrompt({ profile, sources: DEFAULT_PATROL_SOURCES, spreadsheetId: 'S', atsKeywords: [], assistant: 'claude', settings: DEFAULT_SETTINGS });
    expect(prompt.indexOf('【跟進節奏】')).toBeLessThan(prompt.indexOf('【巡檢紀錄】'));
  });
});

describe('patrol prompt notification emails', () => {
  it('reads LinkedIn and job-site notification emails without logging in', () => {
    const prompt = build();
    expect(prompt).toContain('平台通知郵件');
    expect(prompt).toContain('linkedin.com');
  });
});

describe('patrol prompt mailboxes', () => {
  it('needs nothing filled in: uses the connected Gmail and builds its own watch list from the Sheet', () => {
    const prompt = buildPatrolPrompt({ profile, sources: DEFAULT_PATROL_SOURCES, spreadsheetId: 'SHEET', atsKeywords: [], assistant: 'gemini', accountEmail: 'me@gmail.com' });
    expect(prompt).toContain('me@gmail.com（連接 Career OS 的 Gmail）');
    expect(prompt).toContain('Company、Contact、Agency');
    expect(prompt).toContain('轉寄郵件一樣要檢查');
    expect(prompt).not.toContain('<填寫你的求職電郵帳戶');
  });

  it('adds the user\'s extra companies and recruiters to the automatic list', () => {
    const prompt = build(profile, { ...DEFAULT_PATROL_SOURCES, companiesToWatch: 'Acme', recruiterNames: 'Sam (Agency A)' });
    expect(prompt).toContain('另加使用者補充：Acme、Sam (Agency A)');
  });
});
