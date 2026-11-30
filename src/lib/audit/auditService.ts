import { AuditDataSource, AuditEvent, AuditEventType, ModuleId } from '../../types';
import { SCHEMA_VERSION } from '../config/defaults';
import { generateCorrelationId, generateRecordId } from '../ids/idGenerator';

const AUDIT_STORAGE_KEY = 'career_os_v1_audit_logs';
/** Kept in this browser; older READ events are dropped first, then the oldest of the rest. */
const MAX_LOCAL_AUDIT_ENTRIES = 1000;

export type AuditActor = 'user' | 'system' | 'sync' | 'migration';

const SENSITIVE_KEYS = new Set([
  'token',
  'accessToken',
  'refreshToken',
  'password',
  'apiKey',
  'fullCv',
  'fullJd',
  'emailBody',
  'whatsappMessage',
  'prompt',
  'payload',
  // Free text that can hold CV content, messages or personal details.
  'rawExcerpt',
  'markdown',
  'jobDescription',
  'notes',
  'prepNotes',
  'postNotes',
  'summary',
  'cvRawText',
  'linkedinProfileMarkdown',
  'email',
  'phoneOrWhatsapp',
  'fullName',
  'interviewerNames',
  'linkedinUrl'
]);

let lastAuditStorageError: string | null = null;

export function getAuditStorageHealth(): { healthy: boolean; lastError: string | null } {
  return { healthy: lastAuditStorageError === null, lastError: lastAuditStorageError };
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 3) return '[MAX_DEPTH]';
  if (typeof value === 'string') {
    return value.length > 160 ? `${value.slice(0, 120)}... [truncated]` : value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeValue(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEYS.has(k) ? '[REDACTED]' : sanitizeValue(v, depth + 1);
    }
    return out;
  }
  return value;
}

function sanitizeMetadata(
  meta?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  return sanitizeValue(meta, 0) as Record<string, unknown>;
}

export function readAuditLogs(): AuditEvent[] {
  try {
    const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      lastAuditStorageError = 'Audit log storage is not an array; returning empty list.';
      return [];
    }
    return parsed as AuditEvent[];
  } catch (err) {
    lastAuditStorageError = err instanceof Error ? err.message : 'Failed to parse audit logs';
    return [];
  }
}

export interface LogAuditInput {
  eventType: AuditEventType;
  action: string;
  module: ModuleId;
  operation: string;
  actor?: AuditActor;
  recordId?: string;
  result?: 'SUCCESS' | 'ERROR';
  dataSource?: AuditDataSource;
  correlationId?: string;
  beforeMetadata?: Record<string, unknown>;
  afterMetadata?: Record<string, unknown>;
  errorCode?: string;
}

export function appendAuditEvent(input: LogAuditInput): AuditEvent {
  const event: AuditEvent = {
    auditId: generateRecordId('AUD'),
    timestamp: new Date().toISOString(),
    actor: input.actor ?? 'user',
    eventType: input.eventType,
    action: input.action,
    module: input.module,
    recordId: input.recordId,
    operation: input.operation,
    result: input.result ?? 'SUCCESS',
    dataSource: input.dataSource ?? 'local_workspace',
    correlationId: input.correlationId ?? generateCorrelationId(),
    beforeMetadata: sanitizeMetadata(input.beforeMetadata),
    afterMetadata: sanitizeMetadata(input.afterMetadata),
    errorCode: input.errorCode,
    schemaVersion: SCHEMA_VERSION
  };

  try {
    const updated = trimAuditLogs([event, ...readAuditLogs()]);
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(updated));
    lastAuditStorageError = null;
  } catch (err) {
    lastAuditStorageError =
      err instanceof Error ? err.message : 'Audit storage write failed (quota or security error)';
  }

  return event;
}

/** Keeps the newest entries, dropping READ events before any change history. */
export function trimAuditLogs(logs: AuditEvent[], max = MAX_LOCAL_AUDIT_ENTRIES): AuditEvent[] {
  if (logs.length <= max) return logs;
  const sorted = [...logs].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const changes = sorted.filter((l) => l.eventType !== 'READ');
  if (changes.length >= max) return changes.slice(0, max);
  const keepReads = new Set(sorted.filter((l) => l.eventType === 'READ').slice(0, max - changes.length));
  return sorted.filter((l) => l.eventType !== 'READ' || keepReads.has(l));
}

/** Adds audit events recorded on another device (from the Google Sheet), without duplicates. */
export function mergeAuditLogs(remote: AuditEvent[]): number {
  const local = readAuditLogs();
  const seen = new Set(local.map((l) => l.auditId));
  const fresh = remote.filter((r) => r && typeof r.auditId === 'string' && typeof r.timestamp === 'string' && !seen.has(r.auditId));
  if (!fresh.length) return 0;
  try {
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(trimAuditLogs([...local, ...fresh].sort((a, b) => b.timestamp.localeCompare(a.timestamp)))));
  } catch (err) {
    lastAuditStorageError = err instanceof Error ? err.message : 'Audit storage write failed';
  }
  return fresh.length;
}

/**
 * Before/after metadata for an update: the fields that changed, with values
 * for short non-sensitive fields only (status, dates, links between records).
 * Free-text fields are named but never copied.
 */
export function diffMetadata<T extends object>(
  before: T,
  after: T
): { beforeMetadata: Record<string, unknown>; afterMetadata: Record<string, unknown> } {
  const b = before as Record<string, unknown>;
  const a = after as Record<string, unknown>;
  const skip = new Set(['updatedAt', 'lastActivityAt']);
  const changed = Object.keys({ ...b, ...a }).filter((k) => !skip.has(k) && JSON.stringify(b[k]) !== JSON.stringify(a[k]));
  const beforeMetadata: Record<string, unknown> = { changedFields: changed };
  const afterMetadata: Record<string, unknown> = { changedFields: changed };
  for (const k of changed) {
    const shortValue = (v: unknown) => v === undefined || v === null || typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && v.length <= 60);
    if (!SENSITIVE_KEYS.has(k) && shortValue(b[k]) && shortValue(a[k])) {
      beforeMetadata[k] = b[k] ?? null;
      afterMetadata[k] = a[k] ?? null;
    }
  }
  return { beforeMetadata, afterMetadata };
}
