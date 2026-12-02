/**
 * What the daily AI patrol last reported, read from the Sheet's "Patrol Log" tab
 * (the patrol appends one row per run). Kept on this device so Home can say
 * whether the patrol is actually running.
 */
export interface PatrolRun {
  /** As written by the patrol: "yyyy-mm-dd HH:mm", Hong Kong time. */
  runAt: string;
  result: string;
  notChecked: string;
  changes: number;
  summary: string;
}

export type PatrolHealth = 'never' | 'ok' | 'incomplete' | 'failed' | 'stale';

const KEY = 'career_os_v7_last_patrol';
/** A daily patrol that hasn't reported for this long has probably stopped. */
export const STALE_AFTER_HOURS = 36;

/** "2026-12-02 07:05" (Hong Kong time) → epoch ms; NaN when unreadable. */
export function patrolRunTime(runAt: string): number {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})/.exec(runAt.trim());
  if (!m) return NaN;
  return Date.parse(`${m[1]}T${m[2].padStart(2, '0')}:${m[3]}:00+08:00`);
}

/** The newest readable run among Patrol Log rows (header row first). */
export function latestPatrolRun(rows: string[][] | undefined): PatrolRun | null {
  if (!rows || rows.length < 2) return null;
  const header = rows[0].map((h) => String(h).trim());
  const col = (name: string) => header.indexOf(name);
  let best: PatrolRun | null = null;
  for (const row of rows.slice(1)) {
    const cell = (name: string) => (col(name) >= 0 ? String(row[col(name)] ?? '').trim() : '');
    const runAt = cell('Run At');
    if (Number.isNaN(patrolRunTime(runAt))) continue;
    if (best && patrolRunTime(runAt) <= patrolRunTime(best.runAt)) continue;
    best = {
      runAt,
      result: cell('Result'),
      notChecked: cell('Not Checked'),
      changes: Number(cell('Changes')) || 0,
      summary: cell('Summary')
    };
  }
  return best;
}

export function patrolHealth(run: PatrolRun | null, now = Date.now()): PatrolHealth {
  if (!run) return 'never';
  if (now - patrolRunTime(run.runAt) > STALE_AFTER_HOURS * 3600_000) return 'stale';
  if (/失敗|fail/i.test(run.result)) return 'failed';
  if (/不完整|incomplete|partial/i.test(run.result)) return 'incomplete';
  return 'ok';
}

export function readLastPatrol(): PatrolRun | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as PatrolRun) : null;
  } catch {
    return null;
  }
}

export function saveLastPatrol(run: PatrolRun | null): void {
  if (!run) return;
  try {
    const prev = readLastPatrol();
    if (prev && patrolRunTime(prev.runAt) >= patrolRunTime(run.runAt)) return;
    localStorage.setItem(KEY, JSON.stringify(run));
    window.dispatchEvent(new CustomEvent('career-os:patrol-updated'));
  } catch {
    /* ignore */
  }
}
