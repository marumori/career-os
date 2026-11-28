import { EntityPrefix } from '../../types';

const COUNTER_STORAGE_KEY = 'career_os_v1_id_counters';

type CounterMap = Partial<Record<EntityPrefix, number>>;

function loadCounters(): CounterMap {
  try {
    const raw = localStorage.getItem(COUNTER_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as CounterMap;
  } catch {
    return {};
  }
}

function saveCounters(counters: CounterMap): void {
  localStorage.setItem(COUNTER_STORAGE_KEY, JSON.stringify(counters));
}

export function generateRecordId(prefix: EntityPrefix): string {
  const counters = loadCounters();
  const next = (counters[prefix] ?? 0) + 1;
  counters[prefix] = next;
  saveCounters(counters);
  return `${prefix}-${String(next).padStart(6, '0')}`;
}

export function generateCorrelationId(): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `COR-${Date.now().toString(36).toUpperCase()}-${rand}`;
}
