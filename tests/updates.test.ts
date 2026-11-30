import { describe, expect, it } from 'vitest';
import { extractUpdateFromText, findInterviewTime, readAutoApplyUpdates } from '../src/lib/updates/updates';
import { matchApplication } from '../src/lib/google/sheetsSync';
import { Application, ContactRecord } from '../src/types';

const app = (id: string, company: string, jobTitle: string, status = 'Applied') =>
  ({ id, company, jobTitle, status, deletedAt: null }) as Application;
const apps = [
  app('A1', 'HSBC', 'Head of FP&A'),
  app('A2', 'HSBC Life', 'Finance Manager'),
  app('A3', 'Swire Properties', 'Financial Controller'),
  app('A4', 'AIA', 'FP&A Manager')
];
const read = (t: string, contacts: ContactRecord[] = []) => extractUpdateFromText(t, apps, false, contacts);
const now = new Date(2026, 10, 30, 9, 0); // Mon 30 Nov 2026

describe('reading a pasted message', () => {
  it('matches HSBC, not HSBC Life', () => {
    expect(read('We regret to inform you that HSBC has decided not to proceed.')).toMatchObject({ matchedApplicationId: 'A1', suggestedStatus: 'Rejected' });
    expect(read('Thank you for applying to HSBC Life.').matchedApplicationId).toBe('A2');
  });

  it('does not call an interview invitation an offer', () => {
    expect(read('Hi, we can offer you a first-round interview with Swire Properties next week.').suggestedStatus).toBe('Interviewing');
    expect(read('We are pleased to offer you the position at AIA. Your offer letter is attached.').suggestedStatus).toBe('Offer');
  });

  it('does not call a reschedule a rejection', () => {
    expect(read('Unfortunately the hiring manager is sick, can we reschedule your AIA interview?').suggestedStatus).toBe('Interviewing');
  });

  it('asks instead of guessing when two applications fit', () => {
    const two = [app('B1', 'Swire Properties', 'Financial Controller'), app('B2', 'Swire Properties', 'Group Accountant')];
    const r = extractUpdateFromText('Swire Properties would like to invite you to interview.', two);
    expect(r.matchedApplicationId).toBeUndefined();
    expect(r.candidateIds).toEqual(['B1', 'B2']);
  });

  it('uses the recruiter you linked when the client is not named', () => {
    const kelvin = { id: 'C1', fullName: 'Kelvin Hays', company: 'Michael Page', relationshipType: 'Recruiter', linkedApplicationIds: ['A3'] } as ContactRecord;
    const r = read('[29/11/2026, 18:42] Kelvin Hays: Hi, my client would like to meet you on Thursday 3pm for the FC role', [kelvin]);
    expect(r).toMatchObject({ matchedApplicationId: 'A3', suggestedStatus: 'Interviewing' });
  });

  it('reads weekdays and Cantonese times', () => {
    expect(findInterviewTime('meet you on Thursday 3pm', now)?.scheduledAt).toBe('2026-12-03T15:00');
    expect(findInterviewTime('想約你下星期三下午3點面試', now)?.scheduledAt).toBe('2026-12-09T15:00');
    expect(findInterviewTime('first interview on 3 Dec 2:30pm at Pacific Place. Are you free?', now)).toEqual({ scheduledAt: '2026-12-03T14:30', place: 'Pacific Place' });
  });

  it('sheet matching refuses to guess between two roles at one company', () => {
    const two = [app('B1', 'Swire Properties', 'Financial Controller'), app('B2', 'Swire Properties', 'Group Accountant')];
    expect(matchApplication('Swire Properties', '', two)).toBeUndefined();
    expect(matchApplication('Swire Properties', 'Group Accountant', two)?.id).toBe('B2');
    expect(matchApplication('HSBC', '', apps)?.id).toBe('A1');
  });

  it('auto-apply is off until the user turns it on', () => {
    expect(readAutoApplyUpdates()).toBe(false);
  });
});

describe('sender', () => {
  it('keeps the email so the recruiter is saved with it and recognised next time', async () => {
    const { extractUpdateFromText } = await import('../src/lib/updates/updates');
    const app = { id: 'APP-1', company: 'Swire Properties', jobTitle: 'FC', status: 'Applied' } as never;
    const first = extractUpdateFromText('From: Mary Chan <mary.chan@swireproperties.com>\nSubject: Interview\n\nInterview on Thursday 3pm.', [app], false);
    expect(first.sender).toBe('Mary Chan <mary.chan@swireproperties.com>');
    // A later message that never names the company is matched through her saved contact.
    const contact = { id: 'CON-1', fullName: 'Mary Chan', email: 'mary.chan@swireproperties.com', company: 'Swire Properties', linkedApplicationIds: ['APP-1'] } as never;
    const later = extractUpdateFromText('From: M. Chan <mary.chan@swireproperties.com>\nSubject: Next round\n\nPlease see attached.', [app], false, [contact]);
    expect(later.matchedApplicationId).toBe('APP-1');
  });
});
