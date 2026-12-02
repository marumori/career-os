import {
  ActionItem,
  Application,
  CareerEvidence,
  CareerProfile,
  ContactRecord,
  CvVersion,
  EvidenceInboxItem,
  InterviewQuestion,
  InterviewRecord,
  Opportunity,
  PatrolGates,
  PatrolSearchConfig,
  PatrolLogEntry,
  AuditEvent,
  WorkspaceData,
  WorkspaceSettings
} from '../../types';
import { DEFAULT_SETTINGS } from '../config/defaults';
import { appendAuditEvent, diffMetadata, mergeAuditLogs, readAuditLogs } from '../audit/auditService';
import { EntityPrefix } from '../../types';
import { generateCorrelationId, generateRecordId } from '../ids/idGenerator';

const KEYS = {
  opportunities: 'career_os_v1_opportunities',
  applications: 'career_os_v1_applications',
  actions: 'career_os_v1_actions',
  interviews: 'career_os_v4_interviews',
  contacts: 'career_os_v4_contacts',
  careerEvidence: 'career_os_v4_career_evidence',
  evidenceInbox: 'career_os_v4_evidence_inbox',
  cvVersions: 'career_os_v2_cv_versions',
  questions: 'career_os_v6_questions',
  careerProfile: 'career_os_v2_career_profile',
  patrolLogs: 'career_os_v3_patrol_logs',
  settings: 'career_os_v1_settings'
} as const;

const COLLECTIONS = ['opportunities', 'applications', 'actions', 'interviews', 'contacts', 'careerEvidence', 'evidenceInbox', 'cvVersions', 'questions'] as const;
export type CollectionName = (typeof COLLECTIONS)[number];

export const DEFAULT_PATROL_GATES: PatrolGates = {
  minSalaryHkd: '',
  minAnnualLeaveDays: '',
  excludedTitles: '',
  excludedCompanies: '',
  excludedConditions: '',
  permanentOnly: true,
  maxDaysPosted: 14
};

export const DEFAULT_PATROL_SEARCH: PatrolSearchConfig = {
  keywordGroups: '',
  resultsPerGroup: 50,
  agencySites: '',
  companySites: '',
  jobBoards: '',
  webSearchSupplement: true
};

export const DEFAULT_CAREER_PROFILE: CareerProfile = {
  fullName: '',
  headline: '',
  targetRoles: '',
  preferredLocation: 'Hong Kong',
  linkedinUrl: '',
  summary: '',
  cvRawText: '',
  atsKeywords: [],
  patrolGates: DEFAULT_PATROL_GATES,
  patrolSearch: DEFAULT_PATROL_SEARCH,
  updatedAt: new Date(0).toISOString()
};

const QUARANTINE_PREFIX = 'career_os_quarantine_';

export function getQuarantinedStorageKeys(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const k = localStorage.key(i);
    if (k && k.startsWith(QUARANTINE_PREFIX)) keys.push(k);
  }
  return keys;
}

export function exportQuarantinedData(): Record<string, string> {
  const dump: Record<string, string> = {};
  for (const k of getQuarantinedStorageKeys()) {
    const val = localStorage.getItem(k);
    if (val !== null) dump[k] = val;
  }
  return dump;
}

const RECOVERY_KEY = 'career_os_recovery_issues';

export interface RecoveryIssue {
  key: string;
  /** Which part of the workspace, e.g. "applications". */
  area: string;
  quarantineKey: string;
  at: string;
}

const areaOf = (key: string) => (Object.entries(KEYS).find(([, v]) => v === key)?.[0] ?? key);

export function readRecoveryIssues(): RecoveryIssue[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECOVERY_KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function dismissRecoveryIssues(): void {
  localStorage.removeItem(RECOVERY_KEY);
}

/**
 * Data that cannot be read is never silently replaced. The damaged copy is moved
 * aside (once, so it cannot fill storage), the user is told which part is
 * affected, and they can restore it from the Google Sheet or a backup file.
 */
function quarantine(key: string, raw: string, reason: string): void {
  try {
    const quarantineKey = `${QUARANTINE_PREFIX}${key}_${Date.now()}`;
    localStorage.setItem(quarantineKey, raw);
    localStorage.removeItem(key);
    const issues = readRecoveryIssues().filter((i) => i.key !== key);
    localStorage.setItem(RECOVERY_KEY, JSON.stringify([...issues, { key, area: areaOf(key), quarantineKey, at: new Date().toISOString() }]));
    appendAuditEvent({
      eventType: 'ERROR',
      actor: 'system',
      action: 'Saved data could not be read',
      module: 'settings',
      operation: 'localWorkspace.readJson',
      result: 'ERROR',
      errorCode: reason,
      afterMetadata: { area: areaOf(key), quarantineKey }
    });
  } catch {
    // Storage full: leave the damaged value where it is rather than lose it.
  }
}

function readJson<T>(key: string, fallback: T): T {
  const raw = localStorage.getItem(key);
  if (!raw) return fallback;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    quarantine(key, raw, 'CORRUPT_LOCAL_JSON');
    return fallback;
  }
  if (Array.isArray(fallback)) {
    if (!Array.isArray(parsed)) {
      quarantine(key, raw, 'UNEXPECTED_SHAPE');
      return fallback;
    }
    // Drop entries that are not records, so one bad item cannot break every page.
    const needsId = (COLLECTIONS as readonly string[]).includes(areaOf(key));
    return parsed.filter((r) => r && typeof r === 'object' && (!needsId || typeof (r as { id?: unknown }).id === 'string')) as T;
  }
  if (fallback && typeof fallback === 'object' && (!parsed || typeof parsed !== 'object')) {
    quarantine(key, raw, 'UNEXPECTED_SHAPE');
    return fallback;
  }
  return parsed as T;
}

function writeJson<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export const localWorkspace = {
  /**
   * Reads the whole workspace. Only a real read by the user is audited: the
   * app opening ('init') and a manual Refresh. Internal re-reads after each
   * change are not, so they cannot push real history out of the log.
   */
  loadAll(trigger: 'init' | 'refresh' | 'internal' = 'internal'): WorkspaceData {
    const correlationId = generateCorrelationId();
    if (trigger === 'refresh') {
      appendAuditEvent({
        eventType: 'REFRESH',
        action: 'Manual Workspace Refresh',
        module: 'overview',
        operation: 'localWorkspace.refresh',
        correlationId
      });
    }

    const opportunities = readJson<Opportunity[]>(KEYS.opportunities, []);
    const applications = readJson<Application[]>(KEYS.applications, []);
    const actions = readJson<ActionItem[]>(KEYS.actions, []);
    const interviews = readJson<InterviewRecord[]>(KEYS.interviews, []);
    const contacts = readJson<ContactRecord[]>(KEYS.contacts, []);
    const careerEvidence = readJson<CareerEvidence[]>(KEYS.careerEvidence, []);
    const evidenceInbox = readJson<EvidenceInboxItem[]>(KEYS.evidenceInbox, []);
    const cvVersions = readJson<CvVersion[]>(KEYS.cvVersions, []);
    const questions = readJson<InterviewQuestion[]>(KEYS.questions, []);
    const patrolLogs = readJson<PatrolLogEntry[]>(KEYS.patrolLogs, []);
    const storedProfile = readJson<Partial<CareerProfile>>(KEYS.careerProfile, {});
    const careerProfile: CareerProfile = {
      ...DEFAULT_CAREER_PROFILE,
      ...storedProfile,
      atsKeywords: storedProfile.atsKeywords ?? [],
      patrolGates: {
        ...DEFAULT_PATROL_GATES,
        ...(storedProfile.patrolGates ?? {})
      },
      patrolSearch: {
        ...DEFAULT_PATROL_SEARCH,
        ...(storedProfile.patrolSearch ?? {})
      }
    };
    const storedSettings = readJson<Partial<WorkspaceSettings>>(KEYS.settings, {});
    const settings: WorkspaceSettings = {
      ...DEFAULT_SETTINGS,
      ...storedSettings,
      followUpUrgencyDays: {
        ...DEFAULT_SETTINGS.followUpUrgencyDays,
        ...(storedSettings.followUpUrgencyDays ?? {})
      }
    };
    // "Viewed" (a recruiter opened the application) arrived after the first release: add it after Applied.
    if (settings.applicationStatuses.includes('Applied') && !settings.applicationStatuses.includes('Viewed')) {
      const list = [...settings.applicationStatuses];
      list.splice(list.indexOf('Applied') + 1, 0, 'Viewed');
      settings.applicationStatuses = list;
    }

    if (trigger !== 'internal') appendAuditEvent({
      eventType: 'READ',
      action: trigger === 'refresh' ? 'Read Workspace on Refresh' : 'Initial Workspace Load',
      module: 'overview',
      operation: 'localWorkspace.loadAll',
      correlationId,
      afterMetadata: {
        opportunitiesCount: opportunities.filter((o) => !o.deletedAt).length,
        applicationsCount: applications.filter((a) => !a.deletedAt).length,
        actionsCount: actions.filter((a) => !a.deletedAt).length,
        cvVersionsCount: cvVersions.filter((c) => !c.deletedAt).length
      }
    });

    return {
      opportunities,
      applications,
      actions,
      interviews,
      contacts,
      careerEvidence,
      evidenceInbox,
      cvVersions,
      questions,
      careerProfile,
      patrolLogs,
      settings,
      auditLogs: readAuditLogs(),
      lastLoadedAt: new Date().toISOString()
    };
  },

  appendPatrolLog(entry: PatrolLogEntry): PatrolLogEntry {
    const existing = readJson<PatrolLogEntry[]>(KEYS.patrolLogs, []);
    writeJson(KEYS.patrolLogs, [entry, ...existing].slice(0, 200));
    appendAuditEvent({
      eventType: 'CREATE',
      action: `Patrol Log (${entry.result})`,
      module: 'opportunities',
      operation: 'patrolLog.append',
      afterMetadata: { runAtHk: entry.runAtHk, result: entry.result, changes: entry.changes }
    });
    return entry;
  },

  createOpportunity(
    input: Omit<Opportunity, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>
  ): Opportunity {
    const now = new Date().toISOString();
    const record: Opportunity = {
      ...input,
      id: generateRecordId('OPP'),
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    };
    const list = readJson<Opportunity[]>(KEYS.opportunities, []);
    writeJson(KEYS.opportunities, [record, ...list]);
    appendAuditEvent({
      eventType: 'CREATE',
      action: 'Create Opportunity',
      module: 'opportunities',
      recordId: record.id,
      operation: 'opportunities.create',
      afterMetadata: { company: record.company, jobTitle: record.jobTitle, status: record.status }
    });
    return record;
  },

  updateOpportunity(id: string, patch: Partial<Opportunity>): Opportunity {
    const list = readJson<Opportunity[]>(KEYS.opportunities, []);
    const idx = list.findIndex((o) => o.id === id);
    if (idx === -1) throw new Error(`Opportunity ${id} not found`);
    const before = list[idx];
    const updated: Opportunity = {
      ...before,
      ...patch,
      id: before.id,
      updatedAt: new Date().toISOString()
    };
    list[idx] = updated;
    writeJson(KEYS.opportunities, list);
    appendAuditEvent({
      eventType: 'UPDATE',
      action: 'Update Opportunity',
      module: 'opportunities',
      recordId: id,
      operation: 'opportunities.update',
      ...diffMetadata(before, updated)
    });
    return updated;
  },

  softDeleteOpportunity(id: string): void {
    const list = readJson<Opportunity[]>(KEYS.opportunities, []);
    const idx = list.findIndex((o) => o.id === id);
    if (idx === -1) throw new Error(`Opportunity ${id} not found`);
    const before = list[idx];
    list[idx] = { ...before, deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    writeJson(KEYS.opportunities, list);
    appendAuditEvent({
      eventType: 'DELETE',
      action: 'Soft Delete Opportunity',
      module: 'opportunities',
      recordId: id,
      operation: 'opportunities.softDelete',
      beforeMetadata: { company: before.company, jobTitle: before.jobTitle }
    });
  },

  createApplication(
    input: Omit<Application, 'id' | 'createdAt' | 'updatedAt' | 'lastActivityAt' | 'deletedAt'> & { lastActivityAt?: string }
  ): Application {
    const now = new Date().toISOString();
    const record: Application = {
      ...input,
      id: generateRecordId('APP'),
      // An import can carry the date of the last news; anything typed today starts now.
      lastActivityAt: input.lastActivityAt || now,
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    };
    const list = readJson<Application[]>(KEYS.applications, []);
    writeJson(KEYS.applications, [record, ...list]);
    appendAuditEvent({
      eventType: 'CREATE',
      action: 'Create Application',
      module: 'applications',
      recordId: record.id,
      operation: 'applications.create',
      afterMetadata: {
        company: record.company,
        jobTitle: record.jobTitle,
        status: record.status,
        cvVersionId: record.cvVersionId ?? null,
        linkedOpportunityId: record.linkedOpportunityId ?? null
      }
    });
    return record;
  },

  updateApplication(
    id: string,
    patch: Partial<Application>,
    isMeaningfulActivity = true,
    actor: 'user' | 'sync' | 'system' = 'user'
  ): Application {
    const list = readJson<Application[]>(KEYS.applications, []);
    const idx = list.findIndex((a) => a.id === id);
    if (idx === -1) throw new Error(`Application ${id} not found`);
    const before = list[idx];
    const now = new Date().toISOString();
    const updated: Application = {
      ...before,
      ...patch,
      id: before.id,
      updatedAt: now,
      lastActivityAt: isMeaningfulActivity ? now : before.lastActivityAt
    };
    list[idx] = updated;
    writeJson(KEYS.applications, list);
    appendAuditEvent({
      eventType: 'UPDATE',
      action: 'Update Application',
      actor,
      module: 'applications',
      recordId: id,
      operation: 'applications.update',
      ...(() => {
        // Status History in the sheet is built from these status values.
        const d = diffMetadata(before, updated);
        return {
          beforeMetadata: { ...d.beforeMetadata, status: before.status, lastActivityAt: before.lastActivityAt },
          afterMetadata: { ...d.afterMetadata, status: updated.status, lastActivityAt: updated.lastActivityAt }
        };
      })()
    });
    return updated;
  },

  /** Brings back records deleted moments ago (the Undo on a bulk delete). */
  undeleteRecords(kind: 'opportunities' | 'applications', ids: string[]): void {
    const key = kind === 'opportunities' ? KEYS.opportunities : KEYS.applications;
    const list = readJson<{ id: string; deletedAt?: string; updatedAt: string }[]>(key, []);
    const now = new Date().toISOString();
    const set = new Set(ids);
    writeJson(key, list.map((r) => (set.has(r.id) && r.deletedAt ? { ...r, deletedAt: undefined, updatedAt: now } : r)));
    appendAuditEvent({
      eventType: 'RESTORE',
      action: `Undo delete of ${ids.length} ${kind}`,
      module: kind,
      operation: `${kind}.undelete`,
      afterMetadata: { ids }
    });
  },

  softDeleteApplication(id: string): void {
    const list = readJson<Application[]>(KEYS.applications, []);
    const idx = list.findIndex((a) => a.id === id);
    if (idx === -1) throw new Error(`Application ${id} not found`);
    const before = list[idx];
    list[idx] = { ...before, deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    writeJson(KEYS.applications, list);
    appendAuditEvent({
      eventType: 'DELETE',
      action: 'Soft Delete Application',
      module: 'applications',
      recordId: id,
      operation: 'applications.softDelete',
      beforeMetadata: { company: before.company, status: before.status }
    });
  },

  createAction(
    input: Omit<ActionItem, 'id' | 'createdAt' | 'updatedAt' | 'completedAt' | 'deletedAt'>,
    actor: 'user' | 'system' = 'user'
  ): ActionItem {
    const now = new Date().toISOString();
    const record: ActionItem = {
      ...input,
      id: generateRecordId('ACT'),
      createdAt: now,
      updatedAt: now,
      completedAt: input.status === 'Completed' ? now : null,
      deletedAt: null
    };
    const list = readJson<ActionItem[]>(KEYS.actions, []);
    writeJson(KEYS.actions, [record, ...list]);
    appendAuditEvent({
      eventType: 'CREATE',
      action: 'Create Action',
      actor,
      module: 'actions',
      recordId: record.id,
      operation: 'actions.create',
      afterMetadata: { title: record.title, dueDate: record.dueDate, priority: record.priority }
    });
    return record;
  },

  updateAction(id: string, patch: Partial<ActionItem>, actor: 'user' | 'system' = 'user'): ActionItem {
    const list = readJson<ActionItem[]>(KEYS.actions, []);
    const idx = list.findIndex((a) => a.id === id);
    if (idx === -1) throw new Error(`Action ${id} not found`);
    const before = list[idx];
    const now = new Date().toISOString();
    const nextStatus = patch.status ?? before.status;
    const updated: ActionItem = {
      ...before,
      ...patch,
      id: before.id,
      updatedAt: now,
      completedAt: nextStatus === 'Completed' ? before.completedAt ?? now : null
    };
    list[idx] = updated;
    writeJson(KEYS.actions, list);
    appendAuditEvent({
      eventType: 'UPDATE',
      action: 'Update Action',
      actor,
      module: 'actions',
      recordId: id,
      operation: 'actions.update',
      ...diffMetadata(before, updated)
    });
    return updated;
  },

  softDeleteAction(id: string): void {
    const list = readJson<ActionItem[]>(KEYS.actions, []);
    const idx = list.findIndex((a) => a.id === id);
    if (idx === -1) throw new Error(`Action ${id} not found`);
    const before = list[idx];
    list[idx] = { ...before, deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    writeJson(KEYS.actions, list);
    appendAuditEvent({
      eventType: 'DELETE',
      action: 'Soft Delete Action',
      module: 'actions',
      recordId: id,
      operation: 'actions.softDelete',
      beforeMetadata: { title: before.title, status: before.status }
    });
  },

  createCvVersion(
    input: Omit<CvVersion, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>
  ): CvVersion {
    const now = new Date().toISOString();
    const existing = readJson<CvVersion[]>(KEYS.cvVersions, []);
    const shouldBePrimary = input.isPrimary || existing.filter((c) => !c.deletedAt).length === 0;
    const record: CvVersion = {
      ...input,
      id: generateRecordId('CV'),
      isPrimary: shouldBePrimary,
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    };
    const nextList = shouldBePrimary
      ? existing.map((c) => ({ ...c, isPrimary: false }))
      : existing;
    writeJson(KEYS.cvVersions, [record, ...nextList]);
    appendAuditEvent({
      eventType: 'CREATE',
      action: 'Register CV Version',
      module: 'career',
      recordId: record.id,
      operation: 'cv.create',
      dataSource: record.driveFileId ? 'google_drive' : 'local_workspace',
      afterMetadata: { label: record.label, fileName: record.fileName, source: record.source }
    });
    return record;
  },

  updateCvVersion(id: string, patch: Partial<CvVersion>): CvVersion {
    const list = readJson<CvVersion[]>(KEYS.cvVersions, []);
    const idx = list.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error(`CV ${id} not found`);
    const before = list[idx];
    const now = new Date().toISOString();
    const updated: CvVersion = {
      ...before,
      ...patch,
      id: before.id,
      updatedAt: now
    };
    const nextList = list.map((item, i) => {
      if (i === idx) return updated;
      if (patch.isPrimary) return { ...item, isPrimary: false };
      return item;
    });
    writeJson(KEYS.cvVersions, nextList);
    appendAuditEvent({
      eventType: 'UPDATE',
      action: 'Update CV Version',
      module: 'career',
      recordId: id,
      operation: 'cv.update',
      ...diffMetadata(before, updated)
    });
    return updated;
  },

  softDeleteCvVersion(id: string): void {
    const list = readJson<CvVersion[]>(KEYS.cvVersions, []);
    const idx = list.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error(`CV ${id} not found`);
    const before = list[idx];
    list[idx] = {
      ...before,
      isPrimary: false,
      deletedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    writeJson(KEYS.cvVersions, list);
    appendAuditEvent({
      eventType: 'DELETE',
      action: 'Soft Delete CV Version',
      module: 'career',
      recordId: id,
      operation: 'cv.softDelete',
      beforeMetadata: { label: before.label, fileName: before.fileName }
    });
  },

  updateCareerProfile(patch: Partial<CareerProfile>): CareerProfile {
    const current: CareerProfile = {
      ...DEFAULT_CAREER_PROFILE,
      ...readJson<Partial<CareerProfile>>(KEYS.careerProfile, {})
    };
    const updated: CareerProfile = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString()
    };
    writeJson(KEYS.careerProfile, updated);
    appendAuditEvent({
      eventType: 'UPDATE',
      action: 'Update Career Profile',
      module: 'career',
      operation: 'careerProfile.update',
      ...diffMetadata(current, updated)
    });
    return updated;
  },

  updateSettings(patch: Partial<WorkspaceSettings>): WorkspaceSettings {
    const current = readJson<WorkspaceSettings>(KEYS.settings, DEFAULT_SETTINGS);
    const updated: WorkspaceSettings = {
      ...DEFAULT_SETTINGS,
      ...current,
      ...patch,
      followUpUrgencyDays: {
        ...DEFAULT_SETTINGS.followUpUrgencyDays,
        ...(current.followUpUrgencyDays ?? {}),
        ...(patch.followUpUrgencyDays ?? {})
      }
    };
    writeJson(KEYS.settings, updated);
    appendAuditEvent({
      eventType: 'UPDATE',
      action: 'Update Workspace Settings',
      module: 'settings',
      operation: 'settings.update',
      ...diffMetadata(current, updated)
    });
    return updated;
  },


  createInterview(input: Omit<InterviewRecord, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>): InterviewRecord {
    const now = new Date().toISOString();
    const record: InterviewRecord = { ...input, id: generateRecordId('INT'), createdAt: now, updatedAt: now, deletedAt: null };
    const list = readJson<InterviewRecord[]>(KEYS.interviews, []);
    writeJson(KEYS.interviews, [record, ...list]);
    appendAuditEvent({ eventType: 'CREATE', action: 'Create Interview Record', module: 'interviews', recordId: record.id, operation: 'localWorkspace.createInterview', afterMetadata: { company: record.company, roundName: record.roundName, status: record.status } });
    return record;
  },
  updateInterview(id: string, patch: Partial<InterviewRecord>): InterviewRecord | null {
    const list = readJson<InterviewRecord[]>(KEYS.interviews, []);
    const existing = list.find((i) => i.id === id);
    if (!existing) return null;
    const updated: InterviewRecord = { ...existing, ...patch, id: existing.id, updatedAt: new Date().toISOString() };
    writeJson(KEYS.interviews, list.map((i) => (i.id === id ? updated : i)));
    appendAuditEvent({ eventType: 'UPDATE', action: 'Update Interview Record', module: 'interviews', recordId: id, operation: 'localWorkspace.updateInterview', ...diffMetadata(existing, updated) });
    return updated;
  },
  deleteInterview(id: string): void {
    const list = readJson<InterviewRecord[]>(KEYS.interviews, []);
    const now = new Date().toISOString();
    writeJson(KEYS.interviews, list.map((i) => (i.id === id ? { ...i, deletedAt: now, updatedAt: now } : i)));
    appendAuditEvent({ eventType: 'DELETE', action: 'Delete Interview Record', module: 'interviews', recordId: id, operation: 'localWorkspace.deleteInterview', beforeMetadata: (() => { const i = list.find((x) => x.id === id); return i ? { company: i.company, roundName: i.roundName, status: i.status } : undefined; })() });
  },
  createContact(input: Omit<ContactRecord, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>): ContactRecord {
    const now = new Date().toISOString();
    const record: ContactRecord = { ...input, id: generateRecordId('CON'), createdAt: now, updatedAt: now, deletedAt: null };
    const list = readJson<ContactRecord[]>(KEYS.contacts, []);
    writeJson(KEYS.contacts, [record, ...list]);
    appendAuditEvent({ eventType: 'CREATE', action: 'Create Contact', module: 'contacts', recordId: record.id, operation: 'localWorkspace.createContact', afterMetadata: { company: record.company, relationshipType: record.relationshipType } });
    return record;
  },
  updateContact(id: string, patch: Partial<ContactRecord>): ContactRecord | null {
    const list = readJson<ContactRecord[]>(KEYS.contacts, []);
    const existing = list.find((c) => c.id === id);
    if (!existing) return null;
    const updated: ContactRecord = { ...existing, ...patch, id: existing.id, updatedAt: new Date().toISOString() };
    writeJson(KEYS.contacts, list.map((c) => (c.id === id ? updated : c)));
    appendAuditEvent({ eventType: 'UPDATE', action: 'Update Contact', module: 'contacts', recordId: id, operation: 'localWorkspace.updateContact', ...diffMetadata(existing, updated) });
    return updated;
  },
  deleteContact(id: string): void {
    const list = readJson<ContactRecord[]>(KEYS.contacts, []);
    const now = new Date().toISOString();
    writeJson(KEYS.contacts, list.map((c) => (c.id === id ? { ...c, deletedAt: now, updatedAt: now } : c)));
    appendAuditEvent({ eventType: 'DELETE', action: 'Delete Contact', module: 'contacts', recordId: id, operation: 'localWorkspace.deleteContact', beforeMetadata: (() => { const i = list.find((x) => x.id === id); return i ? { company: i.company, relationshipType: i.relationshipType } : undefined; })() });
  },
  createCareerEvidence(input: Omit<CareerEvidence, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>): CareerEvidence {
    const now = new Date().toISOString();
    const record: CareerEvidence = { ...input, id: generateRecordId('EVD'), createdAt: now, updatedAt: now, deletedAt: null };
    const list = readJson<CareerEvidence[]>(KEYS.careerEvidence, []);
    writeJson(KEYS.careerEvidence, [record, ...list]);
    appendAuditEvent({ eventType: 'CREATE', action: 'Create Career Evidence', module: 'career', recordId: record.id, operation: 'localWorkspace.createCareerEvidence', afterMetadata: { claimTitle: record.claimTitle, verified: record.verified } });
    return record;
  },
  updateCareerEvidence(id: string, patch: Partial<CareerEvidence>): CareerEvidence | null {
    const list = readJson<CareerEvidence[]>(KEYS.careerEvidence, []);
    const existing = list.find((e) => e.id === id);
    if (!existing) return null;
    const updated: CareerEvidence = { ...existing, ...patch, id: existing.id, updatedAt: new Date().toISOString() };
    writeJson(KEYS.careerEvidence, list.map((e) => (e.id === id ? updated : e)));
    appendAuditEvent({ eventType: 'UPDATE', action: 'Update Career Evidence', module: 'career', recordId: id, operation: 'localWorkspace.updateCareerEvidence', ...diffMetadata(existing, updated) });
    return updated;
  },
  deleteCareerEvidence(id: string): void {
    const list = readJson<CareerEvidence[]>(KEYS.careerEvidence, []);
    const now = new Date().toISOString();
    writeJson(KEYS.careerEvidence, list.map((e) => (e.id === id ? { ...e, deletedAt: now, updatedAt: now } : e)));
    appendAuditEvent({ eventType: 'DELETE', action: 'Delete Career Evidence', module: 'career', recordId: id, operation: 'localWorkspace.deleteCareerEvidence', beforeMetadata: (() => { const i = list.find((x) => x.id === id); return i ? { category: i.category, verified: i.verified } : undefined; })() });
  },
  createQuestion(input: Omit<InterviewQuestion, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>, actor: 'user' | 'system' | 'sync' = 'user'): InterviewQuestion {
    const now = new Date().toISOString();
    const record: InterviewQuestion = { ...input, id: generateRecordId('QST'), createdAt: now, updatedAt: now, deletedAt: null };
    writeJson(KEYS.questions, [record, ...readJson<InterviewQuestion[]>(KEYS.questions, [])]);
    appendAuditEvent({ eventType: 'CREATE', actor, action: 'Add Interview Question', module: 'interviews', recordId: record.id, operation: 'localWorkspace.createQuestion', afterMetadata: { company: record.company, type: record.type } });
    return record;
  },
  updateQuestion(id: string, patch: Partial<InterviewQuestion>): InterviewQuestion | null {
    const list = readJson<InterviewQuestion[]>(KEYS.questions, []);
    const existing = list.find((q) => q.id === id);
    if (!existing) return null;
    const updated: InterviewQuestion = { ...existing, ...patch, id: existing.id, updatedAt: new Date().toISOString() };
    writeJson(KEYS.questions, list.map((q) => (q.id === id ? updated : q)));
    appendAuditEvent({ eventType: 'UPDATE', action: 'Update Interview Question', module: 'interviews', recordId: id, operation: 'localWorkspace.updateQuestion', ...diffMetadata(existing, updated) });
    return updated;
  },
  deleteQuestion(id: string): void {
    const list = readJson<InterviewQuestion[]>(KEYS.questions, []);
    const now = new Date().toISOString();
    writeJson(KEYS.questions, list.map((q) => (q.id === id ? { ...q, deletedAt: now, updatedAt: now } : q)));
    appendAuditEvent({ eventType: 'DELETE', action: 'Delete Interview Question', module: 'interviews', recordId: id, operation: 'localWorkspace.deleteQuestion' });
  },
  createEvidenceInboxItem(input: Omit<EvidenceInboxItem, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>): EvidenceInboxItem {
    const now = new Date().toISOString();
    const record: EvidenceInboxItem = { ...input, id: generateRecordId('EVI'), createdAt: now, updatedAt: now, deletedAt: null };
    const list = readJson<EvidenceInboxItem[]>(KEYS.evidenceInbox, []);
    writeJson(KEYS.evidenceInbox, [record, ...list]);
    appendAuditEvent({ eventType: 'CREATE', action: 'Capture Evidence Inbox Item', module: 'evidence', recordId: record.id, operation: 'localWorkspace.createEvidenceInboxItem', afterMetadata: { sourceChannel: record.sourceChannel, status: record.status } });
    return record;
  },
  updateEvidenceInboxItem(id: string, patch: Partial<EvidenceInboxItem>, actor: 'user' | 'sync' = 'user'): EvidenceInboxItem | null {
    const list = readJson<EvidenceInboxItem[]>(KEYS.evidenceInbox, []);
    const existing = list.find((e) => e.id === id);
    if (!existing) return null;
    const updated: EvidenceInboxItem = { ...existing, ...patch, id: existing.id, updatedAt: new Date().toISOString() };
    writeJson(KEYS.evidenceInbox, list.map((e) => (e.id === id ? updated : e)));
    appendAuditEvent({ eventType: 'UPDATE', actor, action: 'Update Evidence Inbox Item', module: 'evidence', recordId: id, operation: 'localWorkspace.updateEvidenceInboxItem', ...diffMetadata(existing, updated) });
    return updated;
  },
  deleteEvidenceInboxItem(id: string): void {
    const list = readJson<EvidenceInboxItem[]>(KEYS.evidenceInbox, []);
    const now = new Date().toISOString();
    writeJson(KEYS.evidenceInbox, list.map((e) => (e.id === id ? { ...e, deletedAt: now, updatedAt: now } : e)));
    appendAuditEvent({ eventType: 'DELETE', action: 'Delete Evidence Inbox Item', module: 'evidence', recordId: id, operation: 'localWorkspace.deleteEvidenceInboxItem', beforeMetadata: (() => { const i = list.find((x) => x.id === id); return i ? { sourceChannel: i.sourceChannel, status: i.status, matchedApplicationId: i.matchedApplicationId } : undefined; })() });
  },
  /** Reads a backup file without changing anything, so the user can see what it holds first. */
  previewSnapshot(rawJson: string): { exportedAt?: string; counts: Record<string, number> } {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error('This file is not a Career OS backup (it is not valid JSON).');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('This file is not a Career OS backup.');
    const counts: Record<string, number> = {};
    for (const name of COLLECTIONS) {
      const v = parsed[name];
      if (v === undefined) continue;
      if (!Array.isArray(v)) throw new Error(`This backup is damaged: "${name}" is not a list.`);
      counts[name] = v.filter((r) => r && typeof r === 'object' && typeof (r as { id?: unknown }).id === 'string').length;
    }
    if (!Object.keys(counts).length && !parsed.careerProfile) throw new Error('This file is not a Career OS backup.');
    return { exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : undefined, counts };
  },

  restoreSnapshot(rawJson: string): { restoredCounts: Record<string, number> } {
    const { counts } = this.previewSnapshot(rawJson);
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    // Keep what is here now, in case the backup was the wrong one.
    const preRestoreKey = `${QUARANTINE_PREFIX}pre_restore_${Date.now()}`;
    try { localStorage.setItem(preRestoreKey, this.exportSnapshot()); } catch { /* storage full: restore anyway */ }
    for (const name of COLLECTIONS) {
      if (!Array.isArray(parsed[name])) continue;
      writeJson(KEYS[name], (parsed[name] as unknown[]).filter((r) => r && typeof r === 'object' && typeof (r as { id?: unknown }).id === 'string'));
    }
    if (parsed.careerProfile && typeof parsed.careerProfile === 'object') {
      writeJson(KEYS.careerProfile, { ...DEFAULT_CAREER_PROFILE, ...(parsed.careerProfile as Partial<CareerProfile>) });
    }
    if (parsed.settings && typeof parsed.settings === 'object') {
      writeJson(KEYS.settings, { ...DEFAULT_SETTINGS, ...(parsed.settings as Partial<WorkspaceSettings>) });
    }
    if (Array.isArray(parsed.patrolLogs)) writeJson(KEYS.patrolLogs, parsed.patrolLogs.filter((r) => r && typeof r === 'object'));
    if (Array.isArray(parsed.auditLogs)) mergeAuditLogs(parsed.auditLogs as AuditEvent[]);
    const restored = new Set(Object.keys(counts).map((n) => KEYS[n as CollectionName] as string));
    const left = readRecoveryIssues().filter((i) => !restored.has(i.key) && i.area !== 'careerProfile' && i.area !== 'settings');
    if (left.length) localStorage.setItem(RECOVERY_KEY, JSON.stringify(left));
    else dismissRecoveryIssues();
    appendAuditEvent({ eventType: 'RESTORE', actor: 'user', action: 'Restore Workspace from backup file', module: 'settings', operation: 'localWorkspace.restoreSnapshot', afterMetadata: { restoredCounts: counts, exportedAt: parsed.exportedAt, preRestoreKey } });
    return { restoredCounts: counts };
  },

  exportSnapshot(): string {
    const data = {
      exportedAt: new Date().toISOString(),
      schemaVersion: DEFAULT_SETTINGS.schemaVersion,
      opportunities: readJson<Opportunity[]>(KEYS.opportunities, []),
      applications: readJson<Application[]>(KEYS.applications, []),
      actions: readJson<ActionItem[]>(KEYS.actions, []),
      interviews: readJson<InterviewRecord[]>(KEYS.interviews, []),
      contacts: readJson<ContactRecord[]>(KEYS.contacts, []),
      careerEvidence: readJson<CareerEvidence[]>(KEYS.careerEvidence, []),
      evidenceInbox: readJson<EvidenceInboxItem[]>(KEYS.evidenceInbox, []),
      cvVersions: readJson<CvVersion[]>(KEYS.cvVersions, []),
      questions: readJson<InterviewQuestion[]>(KEYS.questions, []),
      careerProfile: readJson<CareerProfile>(KEYS.careerProfile, DEFAULT_CAREER_PROFILE),
      settings: readJson<WorkspaceSettings>(KEYS.settings, DEFAULT_SETTINGS),
      patrolLogs: readJson<PatrolLogEntry[]>(KEYS.patrolLogs, []),
      // Already redacted when recorded: no tokens, keys, CV text or message bodies.
      auditLogs: readAuditLogs()
    };
    appendAuditEvent({
      eventType: 'EXPORT',
      action: 'Export Local Workspace Snapshot',
      module: 'settings',
      operation: 'localWorkspace.exportSnapshot',
      afterMetadata: {
        opportunities: data.opportunities.length,
        applications: data.applications.length,
        actions: data.actions.length,
        cvVersions: data.cvVersions.length
      }
    });
    return JSON.stringify(data, null, 2);
  },

  /**
   * Another device may have used the same old counter ID (APP-000001) for a
   * different record. Before merging, give each such local record a new ID and
   * update every local reference to it, so neither record is lost.
   * Two copies are "the same record" when their createdAt matches.
   */
  resolveIdClashes(remote: Partial<Record<CollectionName, { id: string; createdAt?: string }[]>>): Record<string, string> {
    const renamed: Record<string, string> = {};
    const lists = {} as Record<CollectionName, { id: string; createdAt?: string }[]>;
    for (const name of COLLECTIONS) lists[name] = readJson<{ id: string; createdAt?: string }[]>(KEYS[name], []);
    for (const name of COLLECTIONS) {
      const theirs = new Map((remote[name] ?? []).map((r) => [r.id, r]));
      lists[name] = lists[name].map((rec) => {
        const other = theirs.get(rec.id);
        if (!other || !other.createdAt || !rec.createdAt || other.createdAt === rec.createdAt) return rec;
        const newId = generateRecordId(rec.id.split('-')[0] as EntityPrefix);
        renamed[rec.id] = newId;
        return { ...rec, id: newId };
      });
    }
    if (Object.keys(renamed).length === 0) return renamed;
    const re = (v?: string | null) => (v && renamed[v] ? renamed[v] : v);
    const reAll = (vs?: string[]) => vs?.map((v) => renamed[v] ?? v);
    type AnyRec = Record<string, unknown>;
    const fix = (r: AnyRec): AnyRec => {
      const out = { ...r };
      for (const k of ['linkedApplicationId', 'linkedOpportunityId', 'cvVersionId', 'linkedRecordId', 'matchedApplicationId', 'interviewId', 'applicationId']) {
        if (typeof out[k] === 'string') out[k] = re(out[k] as string);
      }
      for (const k of ['linkedApplicationIds', 'linkedCvIds']) {
        if (Array.isArray(out[k])) out[k] = reAll(out[k] as string[]);
      }
      return out;
    };
    for (const name of COLLECTIONS) writeJson(KEYS[name], (lists[name] as AnyRec[]).map(fix));
    appendAuditEvent({
      eventType: 'MIGRATION',
      actor: 'sync',
      action: 'Re-keyed records that clashed with another device',
      module: 'integrations',
      operation: 'localWorkspace.resolveIdClashes',
      dataSource: 'google_sheets',
      afterMetadata: { renamed }
    });
    return renamed;
  },

  mergeFromRemote(remote: {
    opportunities: Opportunity[];
    applications: Application[];
    actions: ActionItem[];
    interviews?: InterviewRecord[];
    contacts?: ContactRecord[];
    careerEvidence?: CareerEvidence[];
    evidenceInbox?: EvidenceInboxItem[];
    cvVersions?: CvVersion[];
    questions?: InterviewQuestion[];
    careerProfile?: CareerProfile | null;
    settings: Partial<WorkspaceSettings> | null;
  }): { opportunities: number; applications: number; actions: number; interviews: number; contacts: number; careerEvidence: number; evidenceInbox: number } {
    const mergeById = <T extends { id: string; updatedAt: string }>(
      localItems: T[],
      remoteItems: T[]
    ): T[] => {
      const map = new Map<string, T>();
      for (const item of localItems) {
        map.set(item.id, item);
      }
      for (const item of remoteItems) {
        const existing = map.get(item.id);
        if (!existing || item.updatedAt > existing.updatedAt) {
          map.set(item.id, item);
        }
      }
      return Array.from(map.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    };

    const mergedOpportunities = mergeById(
      readJson<Opportunity[]>(KEYS.opportunities, []),
      remote.opportunities
    );
    const mergedApplications = mergeById(
      readJson<Application[]>(KEYS.applications, []),
      remote.applications
    );
    const mergedActions = mergeById(
      readJson<ActionItem[]>(KEYS.actions, []),
      remote.actions
    );

    const mergedInterviews = mergeById(readJson<InterviewRecord[]>(KEYS.interviews, []), remote.interviews ?? []);
    const mergedContacts = mergeById(readJson<ContactRecord[]>(KEYS.contacts, []), remote.contacts ?? []);
    const mergedCareerEvidence = mergeById(readJson<CareerEvidence[]>(KEYS.careerEvidence, []), remote.careerEvidence ?? []);
    const mergedEvidenceInbox = mergeById(readJson<EvidenceInboxItem[]>(KEYS.evidenceInbox, []), remote.evidenceInbox ?? []);
    writeJson(KEYS.opportunities, mergedOpportunities);
    writeJson(KEYS.applications, mergedApplications);
    writeJson(KEYS.actions, mergedActions);
    writeJson(KEYS.interviews, mergedInterviews);
    writeJson(KEYS.contacts, mergedContacts);
    writeJson(KEYS.careerEvidence, mergedCareerEvidence);
    writeJson(KEYS.evidenceInbox, mergedEvidenceInbox);
    if (remote.questions?.length) {
      writeJson(KEYS.questions, mergeById(readJson<InterviewQuestion[]>(KEYS.questions, []), remote.questions));
    }
    if (remote.cvVersions?.length) {
      writeJson(KEYS.cvVersions, mergeById(readJson<CvVersion[]>(KEYS.cvVersions, []), remote.cvVersions));
    }
    if (remote.careerProfile) {
      const current = readJson<CareerProfile>(KEYS.careerProfile, DEFAULT_CAREER_PROFILE);
      if (!current.updatedAt || (remote.careerProfile.updatedAt && remote.careerProfile.updatedAt > current.updatedAt)) {
        writeJson(KEYS.careerProfile, { ...DEFAULT_CAREER_PROFILE, ...remote.careerProfile });
      }
    }

    if (remote.settings) {
      const current = readJson<WorkspaceSettings>(KEYS.settings, DEFAULT_SETTINGS);
      writeJson(KEYS.settings, {
        ...DEFAULT_SETTINGS,
        ...current,
        ...remote.settings,
        followUpUrgencyDays: {
          ...DEFAULT_SETTINGS.followUpUrgencyDays,
          ...(current.followUpUrgencyDays ?? {}),
          ...(remote.settings.followUpUrgencyDays ?? {})
        }
      });
    }

    // Audited by the caller (one SYNC event per sync that brought changes), not once per merge.

    return {
      opportunities: mergedOpportunities.length,
      applications: mergedApplications.length,
      actions: mergedActions.length,
      interviews: mergedInterviews.length,
      contacts: mergedContacts.length,
      careerEvidence: mergedCareerEvidence.length,
      evidenceInbox: mergedEvidenceInbox.length
    };
  }
};
