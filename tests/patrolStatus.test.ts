import { describe, expect, it } from 'vitest';
import { latestPatrolRun, patrolHealth, patrolRunTime, readLastPatrol, saveLastPatrol } from '../src/lib/patrol/patrolStatus';
import { syncWithSheet } from '../src/lib/google/sync';
import { installFakeSheets } from './fakeSheets';

const HEADER = ['Run At', 'Result', 'Checked', 'Not Checked', 'Changes', 'Summary'];
const run = (runAt: string, result = '完整') => ({ runAt, result, notChecked: '', changes: 0, summary: '' });

describe('patrol status', () => {
  it('reads Run At as Hong Kong time', () => {
    expect(new Date(patrolRunTime('2026-12-02 08:05')).toISOString()).toBe('2026-12-02T00:05:00.000Z');
    expect(patrolRunTime('yesterday')).toBeNaN();
  });

  it('picks the newest readable row, whatever order the AI wrote them in', () => {
    const rows = [HEADER, ['2026-12-01 08:00', '完整', 'Gmail', '', '2', 'ok'], ['bad', '失敗'], ['2026-12-02 08:00', '不完整', 'Gmail', 'LinkedIn', '1', 'login']];
    expect(latestPatrolRun(rows)).toEqual({ runAt: '2026-12-02 08:00', result: '不完整', notChecked: 'LinkedIn', changes: 1, summary: 'login' });
    expect(latestPatrolRun([HEADER])).toBeNull();
  });

  it('says whether the patrol is healthy', () => {
    const now = patrolRunTime('2026-12-02 12:00');
    expect(patrolHealth(null, now)).toBe('never');
    expect(patrolHealth(run('2026-12-02 08:00'), now)).toBe('ok');
    expect(patrolHealth(run('2026-12-02 08:00', '不完整'), now)).toBe('incomplete');
    expect(patrolHealth(run('2026-12-02 08:00', '失敗'), now)).toBe('failed');
    expect(patrolHealth(run('2026-11-30 08:00'), now)).toBe('stale');
  });

  it('keeps only a newer run', () => {
    saveLastPatrol(run('2026-12-02 08:00'));
    saveLastPatrol(run('2026-12-01 08:00'));
    expect(readLastPatrol()?.runAt).toBe('2026-12-02 08:00');
  });

  it('picks up the last run from the Sheet on sync', async () => {
    const sheet = installFakeSheets();
    await syncWithSheet('S1');
    sheet.tabs['Patrol Log'] = [HEADER, ['2026-12-02 08:00', '完整', 'Gmail; LinkedIn', '', '3', '3 updates']];
    await syncWithSheet('S1');
    expect(readLastPatrol()).toMatchObject({ runAt: '2026-12-02 08:00', changes: 3 });
  });
});
