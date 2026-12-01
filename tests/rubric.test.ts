import { describe, expect, it } from 'vitest';
import { DEFAULT_RUBRIC, describeRubric, isRecommended, rubricFor, toApplyScore } from '../src/lib/scoring/rubric';
import { buildJobEvaluationPrompt, parseJobEvaluation } from '../src/lib/evaluation/jobEvaluation';
import { buildPatrolPrompt, DEFAULT_PATROL_SOURCES } from '../src/lib/prompts/patrol';
import { DEFAULT_CAREER_PROFILE } from '../src/lib/storage/localWorkspace';

const mine = { levels: ['', '', '', '', 'Head of product at a scale-up, pay known'], unknownPayMax: 3, recommendFrom: 5 };

describe('To Apply scoring scale', () => {
  it('keeps the default wording for blank levels', () => {
    const r = rubricFor({ scoringRubric: mine }, false);
    expect(r.levels[4]).toBe('Head of product at a scale-up, pay known');
    expect(r.levels[0]).toMatch(/exclusion/);
    expect(rubricFor({}, true)).toEqual(DEFAULT_RUBRIC);
    expect(describeRubric(r).startsWith('5＝Head of product')).toBe(true);
  });

  it('caps the score while pay is unknown, and a hard stop is always 1', () => {
    const r = rubricFor({ scoringRubric: mine });
    expect(toApplyScore(4.6, true, r)).toBe(3);
    expect(toApplyScore(4.6, false, r)).toBe(5);
    expect(toApplyScore(4.6, false, r, true)).toBe(1);
    expect(toApplyScore(4.6, true, { ...r, unknownPayMax: null })).toBe(5);
    expect(isRecommended(4, r)).toBe(false);
    expect(isRecommended(4, DEFAULT_RUBRIC)).toBe(true);
  });

  it('goes into the patrol and evaluation prompts', () => {
    const profile = { ...DEFAULT_CAREER_PROFILE, scoringRubric: mine };
    const patrol = buildPatrolPrompt({ profile, sources: DEFAULT_PATROL_SOURCES, spreadsheetId: 'S', atsKeywords: [], assistant: 'claude' });
    expect(patrol).toContain('【To Apply 評分（1–5）】');
    expect(patrol).toContain('5＝Head of product at a scale-up, pay known');
    expect(patrol).toContain('薪酬或年假未知時最高 3 分');
    expect(patrol).toContain('低於 5 分在報告標明「不建議申請」');
    const evalPrompt = buildJobEvaluationPrompt({ job: { company: 'X', jobTitle: 'PM', location: 'HK', opportunityType: 'Permanent' }, cv: null, profile, language: 'en' });
    expect(evalPrompt).toContain('List score');
    expect(evalPrompt).toContain('at most 3');
  });

  it('reads the list score from the AI answer', () => {
    const e = parseJobEvaluation('```json\n{"score": 4.1, "listScore": 4.4, "listScoreReason": "Core match"}\n```')!;
    expect(e.listScore).toBe(4);
    expect(e.listScoreReason).toBe('Core match');
    expect(parseJobEvaluation('```json\n{"score": 4.1}\n```')!.listScore).toBeUndefined();
  });
});
