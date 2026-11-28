import { AuditDataSource, AuditEvent, AuditEventType, ModuleId } from '../../types';
import { SCHEMA_VERSION } from '../config/defaults';
import { generateCorrelationId, generateRecordId } from '../ids/idGenerator';

const AUDIT_STORAGE_KEY = 'career_os_v1_audit_logs';
const MAX_LOCAL_AUDIT_ENTRIES = 500;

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

function sanitizeMetadata(
  meta?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (SENSITIVE_KEYS.has(key)) {
      safe[key] = '[REDACTED]';
    } else if (typeof value === 'string' && value.length > 160) {
      safe[key] = `${value.slice(0, 120)}... [truncated]`;
    } else {
      safe[key] = value;
    }
  }
  return safe;
}

export function readAuditLogs(): AuditEvent[] {
  try {
    const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as AuditEvent[];
  } catch {
    return [];
  }
}

export interface LogAuditInput {
  eventType: AuditEventType;
  action: string;
  module: ModuleId;
  operation: string;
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
    actor: 'user',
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
  } catch {
    // Preserve stability if storage quota is reached
  }

  return event;
}
