import { AuditDataSource, AuditEvent, AuditEventType, ModuleId } from '../../types';
import { SCHEMA_VERSION } from '../config/defaults';
import { generateCorrelationId, generateRecordId } from '../ids/idGenerator';

const AUDIT_STORAGE_KEY = 'career_os_v1_audit_logs';
const MAX_LOCAL_AUDIT_ENTRIES = 500;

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
  'payload'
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
    const existing = readAuditLogs();
    const updated = [event, ...existing].slice(0, MAX_LOCAL_AUDIT_ENTRIES);
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(updated));
    lastAuditStorageError = null;
  } catch (err) {
    lastAuditStorageError =
      err instanceof Error ? err.message : 'Audit storage write failed (quota or security error)';
  }

  return event;
}
