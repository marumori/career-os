export type Language = 'zh-HK' | 'en';

export type ModuleId =
  | 'overview'
  | 'opportunities'
  | 'applications'
  | 'actions'
  | 'interviews'
  | 'contacts'
  | 'career'
  | 'cv-review'
  | 'ai'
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
  | 'QST'
  | 'AUD'
  | 'INTG';

export type RefreshState = 'idle' | 'loading' | 'success' | 'error';

export type JobEvaluationDecision = 'Apply' | 'Consider' | 'Research first' | 'Skip';

export interface JobEvaluationDimension {
  key: 'cvMatch' | 'direction' | 'comp' | 'culture' | 'redFlags';
  /** 1-5, or null when there was no evidence (never defaulted to 3). */
  score: number | null;
  evidence: 'supported' | 'partial' | 'unknown';
  note: string;
}

export interface JobEvaluationGap {
  requirement: string;
  importance: 'critical' | 'high' | 'meaningful' | 'preferred' | 'low_signal';
  /** stated = JD must-have wording, structural = JD layout, inferred = AI's market guess. */
  source: 'stated' | 'structural' | 'inferred';
  match: 'strong' | 'partial' | 'missing';
  risk: string;
  mitigation: string;
}

export interface JobEvaluation {
  /** Global 1.0-5.0 score. */
  score: number;
  /** Always derived from score, hard stops and legitimacy, never taken from the AI. */
  decision: JobEvaluationDecision;
  verdict: string;
  dimensions: JobEvaluationDimension[];
  hardStops: string[];
  legitimacy: 'high' | 'caution' | 'suspicious';
  legitimacyNote: string;
  gaps: JobEvaluationGap[];
  strengths: string[];
  /** Whole-number score on the user's own To Apply scale, when the AI gave one. */
  listScore?: number;
  listScoreReason?: string;
  /** The AI's full answer (Markdown), capped. */
  report: string;
  provider: string;
  model?: string;
  evaluatedAt: string;
}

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
  /** Pay on top of base salary, as written: bonus, gratuity, commission, 13th month, etc. */
  variablePay?: string;
  status: 'Evaluating' | 'Interested' | 'Applied' | 'Archived';
  notes?: string;
  linkedApplicationId?: string;
  atsFitScore?: number;
  atsMatchedKeywords?: string[];
  atsMissingKeywords?: string[];
  atsBenchmarks?: string[];
  /** Full job description text, when captured (bookmark, paste or file). */
  jobDescription?: string;
  /** To Apply score on the user's own 1-5 scale (whole number), from the AI patrol, an evaluation or the user. */
  score?: number;
  /** One sentence on the score: function, level, gaps, unknowns. */
  scoreReason?: string;
  /** Latest "should I apply?" evaluation (method adapted from career-ops). */
  evaluation?: JobEvaluation;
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
  /** "none": never remind me to follow up. "combined": followed up together with another application. */
  followUpMode?: FollowUpMode;
  /** Recruitment agency handling it, if any. */
  agency?: string;
  /** Why it ended (rejected, withdrawn, role closed, bounced…). */
  closeReason?: string;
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
  /** Set on to-dos Career OS made by itself, e.g. "follow-up:APP-…", so it never makes them twice. */
  autoRule?: string;
  deletedAt?: string | null;
}

export type QuestionType = 'Experience' | 'Situational' | 'Behavioural' | 'HR' | 'Motivation' | 'Technical';
export type AnswerAssessment = 'Good' | 'OK' | 'Needs work' | 'Not recorded';

/** One question an interviewer asked, kept so the next interview goes better. */
export interface InterviewQuestion {
  id: string;
  interviewId?: string;
  applicationId?: string;
  company: string;
  /** yyyy-mm-dd */
  interviewDate: string;
  question: string;
  type: QuestionType;
  howIAnswered: string;
  assessment: AnswerAssessment;
  betterAnswer: string;
  /** Where it came from, e.g. "Interview notes INT-… 2026-12-01". */
  source: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface InterviewRecord {
  id: string;
  linkedApplicationId?: string;
  company: string;
  jobTitle: string;
  roundNumber: number;
  roundName: string;
  interviewType:
    | 'HR Screening'
    | 'Hiring Manager'
    | 'Technical / Case'
    | 'Panel'
    | 'Executive / Final'
    | 'Other';
  scheduledAt: string;
  locationOrLink?: string;
  interviewerNames?: string;
  status: 'Scheduled' | 'Completed' | 'Rescheduled' | 'Cancelled' | 'Passed' | 'Rejected';
  prepNotes?: string;
  postNotes?: string;
  followUpAction?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface ContactRecord {
  id: string;
  fullName: string;
  roleTitle?: string;
  company: string;
  relationshipType: 'Recruiter' | 'Hiring Manager' | 'Referral' | 'Peer' | 'Executive' | 'Other';
  email?: string;
  phoneOrWhatsapp?: string;
  linkedinUrl?: string;
  linkedApplicationIds?: string[];
  lastContactedAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface CareerEvidence {
  id: string;
  claimTitle: string;
  category:
    | 'Achievement'
    | 'Leadership'
    | 'Technical / Domain'
    | 'Compliance / Risk'
    | 'Certification'
    | 'Project';
  summary: string;
  metricsOrImpact?: string;
  sourceProvenance: string;
  verified: boolean;
  linkedCvIds?: string[];
  tags?: string[];
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface EvidenceInboxItem {
  id: string;
  sourceChannel:
    | 'Email'
    | 'WhatsApp'
    | 'LinkedIn'
    | 'Job Portal'
    | 'AI Patrol'
    | 'Manual Email'
    | 'Manual WhatsApp'
    | 'LinkedIn Assisted'
    | 'Other';
  sender: string;
  subjectOrTitle: string;
  receivedAt: string;
  rawExcerpt: string;
  extractedCompany?: string;
  extractedRole?: string;
  suggestedStatus?: string;
  matchedApplicationId?: string;
  status: 'Unreviewed' | 'Matched' | 'Duplicate' | 'Conflict' | 'Confirmed' | 'Dismissed';
  conflictNote?: string;
  /** Set when Career OS applied the suggested status automatically (so it can be undone). */
  autoApplied?: boolean;
  previousStatus?: string;
  confirmedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface CvVersion {
  id: string;
  label: string;
  fileName: string;
  mimeType: string;
  source: 'google_drive_upload' | 'google_drive_link' | 'local_reference' | 'local_markdown';
  /** Markdown copy of the CV (the canonical, token-cheap format used by ATS scan + AI). */
  markdown?: string;
  /** Original upload format before conversion to Markdown. */
  sourceFormat?: 'pdf' | 'docx' | 'md' | 'txt';
  driveFileId?: string;
  driveUrl?: string;
  targetFocus?: string;
  isPrimary: boolean;
  notes?: string;
  extractedKeywords?: string[];
  atsKeywords?: AtsKeyword[];
  atsScannedAt?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface AtsKeyword {
  term: string;
  category: 'domain' | 'framework' | 'tool' | 'leadership' | 'general';
  score: number;
  selected: boolean;
}

export interface PatrolGates {
  /** Minimum pay in the user's own currency (the field name is historical). */
  minSalaryHkd: string;
  /** Whether the pay figures above and in the tiers are per month (default) or per year. */
  salaryPeriod?: 'monthly' | 'annual';
  minAnnualLeaveDays: string;
  excludedTitles: string;
  excludedCompanies: string;
  excludedConditions: string;
  permanentOnly: boolean;
  maxDaysPosted: number;
  /**
   * Other pay / leave combinations that also pass, besides the one above
   * (e.g. a higher salary with fewer leave days). Any one combination passing is enough.
   */
  extraSalaryTiers?: SalaryTier[];
}

export interface SalaryTier {
  /** Minimum pay, as typed (e.g. "62000"), in the gate's period (monthly unless salaryPeriod is annual). */
  minMonthly: string;
  /** Minimum annual leave days for this combination; blank = any. */
  minLeaveDays: string;
}

/** Where the user's AI patrol should look for new jobs. Synced with the profile. */
export interface ScoringRubric {
  /** What each score means, index 0 = score 1 … index 4 = score 5. */
  levels: string[];
  /** Highest score allowed while pay or leave is unknown; null = no cap. */
  unknownPayMax: number | null;
  /** Lowest score worth applying to; below it the report says "not recommended". */
  recommendFrom: number;
}

export interface PatrolSearchConfig {
  /** One search per line, written as the job site expects (quotes, OR). */
  keywordGroups: string;
  /** How many results to look at for each search, at least. */
  resultsPerGroup: number;
  /** Recruitment agencies whose own job sites are checked (one per line or comma separated). */
  agencySites: string;
  /** Employers whose careers sites are checked (one per line or comma separated). */
  companySites: string;
  /** Other job boards to search (e.g. JobsDB, Indeed). */
  jobBoards: string;
  /** Allow a general web search as a supplement only. */
  webSearchSupplement: boolean;
}

export interface CareerProfile {
  fullName: string;
  headline: string;
  targetRoles: string;
  preferredLocation: string;
  linkedinUrl: string;
  summary: string;
  cvRawText: string;
  atsKeywords: AtsKeyword[];
  patrolGates: PatrolGates;
  /** The user's own 1-5 scale for the To Apply list. */
  scoringRubric?: ScoringRubric;
  /** Where the AI patrol searches for jobs. Optional for older saved profiles. */
  patrolSearch?: PatrolSearchConfig;
  /** Extra ATS terms for this user's field (comma separated). */
  customAtsTerms?: string;
  /** Text of the user's LinkedIn "Save to PDF" export, as Markdown (optional). */
  linkedinProfileMarkdown?: string;
  updatedAt: string;
}

export interface CvReview {
  id: string;
  cvId: string;
  cvLabel: string;
  createdAt: string;
  /** 'manual' when the user pasted the result from their own AI chat. */
  provider: string;
  model?: string;
  targetRoles: string;
  /** The job this review was for, e.g. "Financial Controller @ Swire". */
  jobLabel?: string;
  output: string;
  driveFileId?: string;
  driveUrl?: string;
}

export interface LinkedInJobListing {
  jobId: string;
  jobTitle: string;
  company: string;
  location: string;
  postedDate: string;
  canonicalUrl: string;
  salaryRange?: string;
  descriptionSnippet?: string;
}

export interface AtsFitEvaluation {
  score: number;
  tier: 'priority' | 'consider' | 'low' | 'excluded';
  matchedKeywords: string[];
  transferableKeywords: string[];
  missingKeywords: string[];
  benchmarkTags: string[];
  exclusionReasons: string[];
  /** Pay check against the salary gate: unknown when the posting does not say enough. */
  salaryGate?: SalaryGateResult;
  rationale: string;
}

export type SalaryGateResult = 'pass' | 'below' | 'unknown' | 'not-set';

export interface PatrolLogEntry {
  runAtHk: string;
  result: '完整' | '不完整' | '失敗';
  checked: string;
  notChecked: string;
  changes: number;
  summary: string;
}

export type AuditActor = 'user' | 'system' | 'sync' | 'migration';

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
  | 'SYNC'
  | 'RESTORE'
  | 'SYSTEM'
  | 'ERROR';

export type AuditDataSource = 'local_workspace' | 'google_sheets' | 'google_drive';

export interface AuditEvent {
  auditId: string;
  timestamp: string;
  actor: AuditActor;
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
  /** Days without news before a follow-up is due, per status. Statuses not listed use followUpUrgencyDays.warning. */
  followUpRules?: FollowUpRule[];
  /** Count follow-up dates in working days (Mon-Fri) instead of calendar days. */
  followUpWorkingDays?: boolean;
  /** Move overdue automatic follow-ups to the next working day, noting that there is still no reply. */
  rollOverdueFollowUps?: boolean;
  schemaVersion: string;
}

export type FollowUpMode = 'normal' | 'none' | 'combined';

export interface FollowUpRule {
  status: string;
  afterDays: number;
}

export interface WorkspaceData {
  opportunities: Opportunity[];
  applications: Application[];
  actions: ActionItem[];
  interviews: InterviewRecord[];
  contacts: ContactRecord[];
  careerEvidence: CareerEvidence[];
  evidenceInbox: EvidenceInboxItem[];
  cvVersions: CvVersion[];
  /** Interview question bank. */
  questions?: InterviewQuestion[];
  careerProfile: CareerProfile;
  patrolLogs: PatrolLogEntry[];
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
  interviewsCount?: number;
  contactsCount?: number;
  careerEvidenceCount?: number;
  evidenceInboxCount?: number;
  syncedAt: string;
}
