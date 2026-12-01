import { describe, expect, it } from 'vitest';
import { buildQuestionExtractPrompt, isDuplicateQuestion, normaliseAssessment, normaliseType, parseQuestionExtract } from '../src/lib/questions/questions';
import { localWorkspace } from '../src/lib/storage/localWorkspace';
import { syncWithSheet } from '../src/lib/google/sync';
import { buildPatrolPrompt, DEFAULT_PATROL_SOURCES } from '../src/lib/prompts/patrol';
import { DEFAULT_CAREER_PROFILE } from '../src/lib/storage/localWorkspace';
import { dataRows, installFakeSheets } from './fakeSheets';

const iv = { id: 'INT-1', company: 'Contoso', jobTitle: 'Manager', roundName: 'HM', scheduledAt: '2026-12-01T10:00', postNotes: 'Asked about the last project. I answered with the rollout plan.' };

describe('question bank', () => {
  it('accepts English or Chinese labels', () => {
    expect(normaliseType('行為')).toBe('Behavioural');
    expect(normaliseType('behavioral')).toBe('Behavioural');
    expect(normaliseType('')).toBe('Experience');
    expect(normaliseAssessment('需補強')).toBe('Needs work');
    expect(normaliseAssessment('好')).toBe('Good');
    expect(normaliseAssessment('')).toBe('Not recorded');
  });

  it('reads the AI answer and drops empty questions', () => {
    const out = parseQuestionExtract('Here you go\n```json\n{"questions":[{"question":"Walk me through your last project","type":"技術","assessment":"OK","howIAnswered":"Rollout plan"},{"question":""}]}\n```');
    expect(out).toEqual([{ question: 'Walk me through your last project', type: 'Technical', howIAnswered: 'Rollout plan', assessment: 'OK', betterAnswer: '' }]);
    expect(parseQuestionExtract('no json here')).toBeNull();
  });

  it('treats the same question from the same interview as a duplicate', () => {
    const existing = [{ id: 'QST-1', interviewId: 'INT-1', company: 'Contoso', interviewDate: '2026-12-01', question: 'Walk me through your last project?', type: 'Technical' as const, howIAnswered: '', assessment: 'OK' as const, betterAnswer: '', source: '', createdAt: '', updatedAt: '' }];
    expect(isDuplicateQuestion({ question: 'walk me through  your last project', interviewId: 'INT-1', source: '', company: 'Contoso' }, existing)).toBe(true);
    expect(isDuplicateQuestion({ question: 'walk me through your last project', interviewId: 'INT-2', source: '', company: 'Contoso' }, existing)).toBe(false);
  });

  it('puts the notes in the prompt as data', () => {
    expect(buildQuestionExtractPrompt(iv, true)).toContain('the rollout plan');
    expect(buildQuestionExtractPrompt(iv, true)).toContain('Never invent questions');
  });

  it('syncs with the Question Bank tab both ways', async () => {
    const sheet = installFakeSheets();
    localWorkspace.createQuestion({ company: 'Contoso', interviewDate: '2026-12-01', question: 'Why Contoso?', type: 'Motivation', howIAnswered: '', assessment: 'Not recorded', betterAnswer: '', source: 'Added by hand' });
    await syncWithSheet('S1');
    expect(dataRows(sheet, 'Question Bank')).toHaveLength(1);
    // The AI patrol appends a row with a blank ID, using Chinese labels.
    sheet.tabs['Question Bank'].push(['2026-12-02', '', 'Fabrikam', '2026-11-30', 'Describe a difficult deadline', '情景', 'Talked about a past incident', '一般', 'Add the numbers', 'Interview notes INT-9 (2026-11-30)']);
    await syncWithSheet('S1');
    const qs = localWorkspace.loadAll('init').questions!.filter((q) => !q.deletedAt);
    expect(qs).toHaveLength(2);
    expect(qs.find((q) => q.company === 'Fabrikam')).toMatchObject({ type: 'Situational', assessment: 'OK', betterAnswer: 'Add the numbers' });
    // Syncing again does not import it twice.
    await syncWithSheet('S1');
    expect(localWorkspace.loadAll('init').questions!.filter((q) => !q.deletedAt)).toHaveLength(2);
    expect(dataRows(sheet, 'Question Bank')).toHaveLength(2);
  });

  it('tells the AI patrol how to fill the question bank', () => {
    const prompt = buildPatrolPrompt({ profile: DEFAULT_CAREER_PROFILE, sources: DEFAULT_PATROL_SOURCES, spreadsheetId: 'S', atsKeywords: [], assistant: 'claude' });
    expect(prompt).toContain('【面試題庫】');
    expect(prompt).toContain('Added At | ID | Company | Interview Date | Question | Type | How I Answered | Assessment | Better Answer | Source');
  });
});
