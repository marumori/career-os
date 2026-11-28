export type Language = 'zh-HK' | 'en';

export type ModuleId =
  | 'overview'
  | 'opportunities'
  | 'applications'
  | 'actions'
  | 'interviews'
  | 'contacts'
  | 'career'
  | 'insights'
  | 'evidence'
  | 'integrations'
  | 'sync-audit'
  | 'settings';

export type EntityPrefix =
  | 'OPP'
  | 'APP'
  | 'ACT'
  | 'INT'
  | 'CON'
  | 'EVD'
  | 'CV'
  | 'EVI'
  | 'AUD'
  | 'INTG';

export type RefreshState =
  | 'idle'
  | 'loading'
  | 'success'
  | 'error';

export interface Opportunity {
  id: string;
  company: string;
  jobTitle: string;
  opportunityType: string;
  jobSource: string;
  requisitionId?: string;
  canonicalUrl?: string;
  location: string;
  salaryRange?: string;
  status: 'Evaluating' | 'Interested' | 'Applied' | 'Archived';
  notes?: string;
  linkedApplicationId?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface Application {
  id: string;
  linkedOpportunityId?: string;
  company: string;
  jobTitle: string;
  requisitionId?: string;
  status: string;
  appliedDate: string;
  applicationChannel: string;
  applicationMethod: string;
  evidenceSource: string;
  cvVersionId?: string;
  notes?: string;
  lastActivityAt: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface ActionItem {
  id: string;
  title: string;
  actionType: string;
  priority: 'High' | 'Medium' | 'Low';
  status: 'Pending' | 'Completed' | 'Snoozed';
  dueDate: string;
  linkedRecordId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
  deletedAt?: string | null;
}

export interface CvVersion {
  id: string;
  label: string;
  fileName: string;
  mimeType: string;
  source: 'google_drive_upload' | 'google_drive_link' | 'local_reference';
  driveFileId?: string;
  driveUrl?: string;
  targetFocus?: string;
  isPrimary: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface CareerProfile {
  fullName: string;
  headline: string;
  targetRoles: string;
  preferredLocation: string;
  linkedinUrl: string;
  summary: string;
  updatedAt: string;
}

export interface LinkedInJobListing {
  jobId: string;
  jobTitle: string;
  company: string;
  location: string;
  postedDate: string;
  canonicalUrl: string;
  salaryRange?: string;
}

export type AuditEventType =
  | 'READ'
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'REFRESH'
  | 'CONNECT'
  | 'DISCONNECT'
  | 'EXPORT'
  | 'MIGRATION'
  | 'ERROR';

export type AuditDataSource = 'local_workspace' | 'google_sheets' | 'google_drive';

export interface AuditEvent {
  auditId: string;
  timestamp: string;
  actor: 'user' | 'system';
  eventType: AuditEventType;
  action: string;
  module: ModuleId;
  recordId?: string;
  operation: string;
  result: 'SUCCESS' | 'ERROR';
  dataSource: AuditDataSource;
  correlationId: string;
  beforeMetadata?: Record<string, unknown>;
  afterMetadata?: Record<string, unknown>;
  errorCode?: string;
  schemaVersion: string;
}

export interface WorkspaceSettings {
  language: Language;
  timezone: string;
  currency: string;
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD';
  timeFormat: '24h' | '12h';
  defaultSalaryPeriod: 'Monthly' | 'Annual';
  applicationStatuses: string[];
  opportunityTypes: string[];
  actionTypes: string[];
  jobSources: string[];
  applicationChannels: string[];
  applicationMethods: string[];
  evidenceSources: string[];
  followUpUrgencyDays: {
    warning: number;
    urgent: number;
  };
  schemaVersion: string;
}

export interface WorkspaceData {
  opportunities: Opportunity[];
  applications: Application[];
  actions: ActionItem[];
  cvVersions: CvVersion[];
  careerProfile: CareerProfile;
  auditLogs: AuditEvent[];
  settings: WorkspaceSettings;
  lastLoadedAt: string;
}

export interface GoogleConnectionState {
  connected: boolean;
  userEmail: string | null;
  userName: string | null;
  sheetsConnected: boolean;
  spreadsheetId: string | null;
  spreadsheetTitle: string | null;
  spreadsheetUrl: string | null;
  driveConnected: boolean;
  driveFolderId: string | null;
  driveFolderName: string | null;
  driveFolderUrl: string | null;
  lastSyncAt: string | null;
  lastBackupAt: string | null;
  lastSyncDirection: 'push' | 'pull' | 'backup' | null;
}

export interface SyncResult {
  opportunitiesCount: number;
  applicationsCount: number;
  actionsCount: number;
  syncedAt: string;
}
