import {
  ActionItem,
  Application,
  CareerProfile,
  CvVersion,
  Opportunity,
  PatrolGates,
  PatrolLogEntry,
  WorkspaceData,
  WorkspaceSettings
} from '../../types';
import { DEFAULT_SETTINGS } from '../config/defaults';
import { appendAuditEvent, readAuditLogs } from '../audit/auditService';
import { generateCorrelationId, generateRecordId } from '../ids/idGenerator';

const KEYS = {
  opportunities: 'career_os_v1_opportunities',
  applications: 'career_os_v1_applications',
  actions: 'career_os_v1_actions',
  cvVersions: 'career_os_v2_cv_versions',
  careerProfile: 'career_os_v2_career_profile',
  patrolLogs: 'career_os_v3_patrol_logs',
  settings: 'career_os_v1_settings'
} as const;

export const DEFAULT_PATROL_GATES: PatrolGates = {
  minSalaryHkd: '',
  minAnnualLeaveDays: '',
  excludedTitles: '',
  excludedCompanies: '',
  excludedConditions: '',
  permanentOnly: true,
  maxDaysPosted: 14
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
  updatedAt: new Date(0).toISOString()
};

function readJson<T>(key: string, fallback: T): T {
  const raw = localStorage.getItem(key);
  if (!raw) return fallback;
  return JSON.parse(raw) as T;
}

function writeJson<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export const localWorkspace = {
  loadAll(trigger: 'init' | 'refresh' = 'init'): WorkspaceData {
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
    const cvVersions = readJson<CvVersion[]>(KEYS.cvVersions, []);
    const patrolLogs = readJson<PatrolLogEntry[]>(KEYS.patrolLogs, []);
    const storedProfile = readJson<Partial<CareerProfile>>(KEYS.careerProfile, {});
    const careerProfile: CareerProfile = {
      ...DEFAULT_CAREER_PROFILE,
      ...storedProfile,
      atsKeywords: storedProfile.atsKeywords ?? [],
      patrolGates: {
        ...DEFAULT_PATROL_GATES,
        ...(storedProfile.patrolGates ?? {})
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

    appendAuditEvent({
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
      cvVersions,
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
      beforeMetadata: { status: before.status, jobTitle: before.jobTitle },
      afterMetadata: { status: updated.status, jobTitle: updated.jobTitle }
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
    input: Omit<Application, 'id' | 'createdAt' | 'updatedAt' | 'lastActivityAt' | 'deletedAt'>
  ): Application {
    const now = new Date().toISOString();
    const record: Application = {
      ...input,
      id: generateRecordId('APP'),
      lastActivityAt: now,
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
    isMeaningfulActivity = true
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
      module: 'applications',
      recordId: id,
      operation: 'applications.update',
      beforeMetadata: { status: before.status, lastActivityAt: before.lastActivityAt },
      afterMetadata: { status: updated.status, lastActivityAt: updated.lastActivityAt }
    });
    return updated;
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
    input: Omit<ActionItem, 'id' | 'createdAt' | 'updatedAt' | 'completedAt' | 'deletedAt'>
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
      module: 'actions',
      recordId: record.id,
      operation: 'actions.create',
      afterMetadata: { title: record.title, dueDate: record.dueDate, priority: record.priority }
    });
    return record;
  },

  updateAction(id: string, patch: Partial<ActionItem>): ActionItem {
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
      module: 'actions',
      recordId: id,
      operation: 'actions.update',
      beforeMetadata: { status: before.status, dueDate: before.dueDate },
      afterMetadata: { status: updated.status, dueDate: updated.dueDate }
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
      afterMetadata: { label: updated.label, isPrimary: updated.isPrimary }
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
      afterMetadata: { targetRoles: updated.targetRoles, preferredLocation: updated.preferredLocation }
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
      beforeMetadata: { language: current.language, currency: current.currency },
      afterMetadata: { language: updated.language, currency: updated.currency }
    });
    return updated;
  },

  exportSnapshot(): string {
    const data = {
      exportedAt: new Date().toISOString(),
      schemaVersion: DEFAULT_SETTINGS.schemaVersion,
      opportunities: readJson<Opportunity[]>(KEYS.opportunities, []),
      applications: readJson<Application[]>(KEYS.applications, []),
      actions: readJson<ActionItem[]>(KEYS.actions, []),
      cvVersions: readJson<CvVersion[]>(KEYS.cvVersions, []),
      careerProfile: readJson<CareerProfile>(KEYS.careerProfile, DEFAULT_CAREER_PROFILE),
      settings: readJson<WorkspaceSettings>(KEYS.settings, DEFAULT_SETTINGS)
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

  mergeFromRemote(remote: {
    opportunities: Opportunity[];
    applications: Application[];
    actions: ActionItem[];
    settings: Partial<WorkspaceSettings> | null;
  }): { opportunities: number; applications: number; actions: number } {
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
        if (!existing || item.updatedAt >= existing.updatedAt) {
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

    writeJson(KEYS.opportunities, mergedOpportunities);
    writeJson(KEYS.applications, mergedApplications);
    writeJson(KEYS.actions, mergedActions);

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

    appendAuditEvent({
      eventType: 'MIGRATION',
      action: 'Pull & Merge from Google Sheets',
      module: 'integrations',
      operation: 'localWorkspace.mergeFromRemote',
      dataSource: 'google_sheets',
      afterMetadata: {
        opportunities: mergedOpportunities.length,
        applications: mergedApplications.length,
        actions: mergedActions.length
      }
    });

    return {
      opportunities: mergedOpportunities.length,
      applications: mergedApplications.length,
      actions: mergedActions.length
    };
  }
};
