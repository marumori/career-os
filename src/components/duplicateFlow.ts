import { appendAuditEvent } from '../lib/audit/auditService';
import { DuplicateMatch, MergeField, mergePatch, mergePreview } from '../lib/duplicates/duplicates';
import { label } from '../lib/i18n/labels';
import { ModuleId } from '../types';
import { duplicateSheet } from './Feedback';

const REASONS = {
  requisition: ['Same job ID', '相同職位編號'],
  url: ['Same job link', '相同職位連結'],
  'company-title': ['Same company and job title', '相同公司及職位名稱'],
  opportunity: ['Already applied from this job', '已從此職位申請'],
  'same-message': ['You pasted this message before', '你之前貼上過這則訊息']
} as const;

const FIELD_LABELS: Record<string, [string, string]> = {
  jobTitle: ['Job title', '職位名稱'],
  location: ['Location', '地點'],
  salaryRange: ['Salary', '薪酬'],
  requisitionId: ['Job ID', '職位編號'],
  canonicalUrl: ['Job link', '職位連結'],
  jobSource: ['Source', '來源'],
  opportunityType: ['Type', '類型'],
  jobDescription: ['Job description', '職位描述'],
  notes: ['Notes', '備註'],
  appliedDate: ['Applied date', '申請日期'],
  applicationChannel: ['Channel', '渠道'],
  applicationMethod: ['Method', '方法'],
  cvVersionId: ['CV version', 'CV 版本'],
  linkedOpportunityId: ['Linked job', '連結職位']
};

export type DuplicateOutcome =
  | { action: 'create'; duplicateOf?: string }
  | { action: 'merged'; patch: Record<string, string>; fields: MergeField[] }
  | { action: 'open' }
  | { action: 'cancel' };

/**
 * When `match` is set, asks the user what to do and records the choice in the audit log.
 * The caller then creates, patches the saved record, or opens it.
 */
export async function resolveDuplicate<T extends { id: string; company?: string; jobTitle?: string }>(opts: {
  match: DuplicateMatch<T> | null;
  incoming: Partial<T>;
  keys: (keyof T & string)[];
  module: ModuleId;
  isZh: boolean;
  title: [string, string];
  existingLabel?: string;
  allowSaveAnyway?: boolean;
}): Promise<DuplicateOutcome> {
  const { match, isZh } = opts;
  if (!match) return { action: 'create' };
  const L = (p: readonly [string, string]) => (isZh ? p[1] : p[0]);
  const fields = mergePreview(match.record, opts.incoming, opts.keys);
  const answer = await duplicateSheet({
    title: L(opts.title),
    existingLabel: opts.existingLabel ?? `${match.record.jobTitle ?? ''} @ ${match.record.company ?? ''} (${match.record.id})`,
    reason: L(REASONS[match.reason]),
    fields,
    fieldLabel: (k) => (FIELD_LABELS[k] ? L(FIELD_LABELS[k]) : label(k, isZh)),
    allowSaveAnyway: opts.allowSaveAnyway
  });
  const audit = (action: string, after: Record<string, unknown>) =>
    appendAuditEvent({
      eventType: 'SYSTEM',
      action,
      module: opts.module,
      recordId: match.record.id,
      operation: 'duplicate.resolve',
      afterMetadata: { reason: match.reason, ...after }
    });
  switch (answer.choice) {
    case 'merge': {
      audit('Merge duplicate into saved record', { mergedFields: answer.fields });
      return { action: 'merged', patch: mergePatch(fields, answer.fields), fields };
    }
    case 'save':
      audit('Save despite possible duplicate', { choice: 'save-anyway' });
      return { action: 'create', duplicateOf: match.record.id };
    case 'open':
      return { action: 'open' };
    default:
      return { action: 'cancel' };
  }
}
