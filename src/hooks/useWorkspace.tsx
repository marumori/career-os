import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionItem,
  Application,
  AtsKeyword,
  CareerEvidence,
  CareerProfile,
  InterviewQuestion,
  ContactRecord,
  CvVersion,
  EvidenceInboxItem,
  InterviewRecord,
  GoogleConnectionState,
  Language,
  Opportunity,
  PatrolLogEntry,
  RefreshState,
  WorkspaceData,
  WorkspaceSettings
} from '../types';
import { DEFAULT_SETTINGS } from '../lib/config/defaults';
import { importLinkedInJobs, saveSingleJob } from '../lib/linkedin/linkedin';
import { convertCvToMarkdown, markdownFileName } from '../lib/cv/toMarkdown';
import { TRANSLATIONS, Translations } from '../lib/i18n/translations';
import { confirmSheet, toast } from '../components/Feedback';
import { label } from '../lib/i18n/labels';
import {
  afterApplicationCreated,
  afterApplicationStatusChanged,
  afterFollowUpModeChanged,
  afterInterviewCreated,
  rollOverdueFollowUps,
  afterInterviewStatusChanged,
  suggestStatusFromInterview,
  upsertContactFromSender
} from '../lib/automation/automation';
import { DEFAULT_CAREER_PROFILE, dismissRecoveryIssues, localWorkspace, readRecoveryIssues, RecoveryIssue } from '../lib/storage/localWorkspace';
import { appendAuditEvent } from '../lib/audit/auditService';
import {
  evaluateJobAtsFit,
  extractTextFromCvFile,
  extractTop20AtsKeywords
} from '../lib/ats/atsEngine';
import { suggestJobTitles } from '../lib/ats/suggestTitles';
import {
  connectGoogleAccount,
  disconnectGoogleAccount,
  fetchOAuthConfig,
  hasLiveGoogleToken,
  pickExistingSpreadsheet,
  readGoogleConnection,
  saveGoogleConnection
} from '../lib/google/oauth';
import {
  appendPatrolLogToSheets,
  bindExistingSpreadsheet,
  findOrCreateCareerSpreadsheet,
} from '../lib/google/sheetsSync';
import { syncWithSheet } from '../lib/google/sync';
import { markUnlocked } from '../lib/security/appLock';
import { maybeCheckSheetAccess } from '../lib/google/sheetSecurity';
import { trashCareerOsFiles } from '../lib/google/deleteEverything';
import { checkWorkspaceOwner, clearBrowserWorkspace, maskEmail, readWorkspaceOwner, setWorkspaceOwner } from '../lib/storage/workspaceOwner';
import {
  clearSyncError,
  clearSyncHealth,
  markSyncAttempt,
  markSyncError,
  markSyncOk,
  markSyncPending,
  readSyncHealth,
  SyncHealthRecord,
  SyncStatus,
  syncStatus
} from '../lib/google/syncHealth';
import {
  createCareerDriveFolder,
  downloadDriveFileForAts,
  DriveFileSummary,
  listDriveCvFiles,
  parseDriveFileId,
  uploadCvFileToDrive,
  uploadSnapshotToDrive
} from '../lib/google/driveSync';

interface WorkspaceContextValue {
  data: WorkspaceData;
  refreshState: RefreshState;
  errorMessage: string | null;
  syncNotice: string | null;
  isSyncing: boolean;
  oauthConfigured: boolean;
  googleConnection: GoogleConnectionState;
  t: Translations;
  activeOpportunities: Opportunity[];
  activeApplications: Application[];
  activeActions: ActionItem[];
  activeInterviews: InterviewRecord[];
  activeContacts: ContactRecord[];
  activeCareerEvidence: CareerEvidence[];
  activeEvidenceInbox: EvidenceInboxItem[];
  activeCvVersions: CvVersion[];
  primaryCv: CvVersion | null;
  activeAtsKeywords: AtsKeyword[];
  overdueActionsCount: number;
  /** Re-reads this device and, when signed in to Google, syncs the sheet. Never runs AI or creates to-dos itself. */
  refresh: () => void;
  /** Current Google Sheet sync state, for the status line shown on every page. */
  sync: { status: SyncStatus; health: SyncHealthRecord };
  /** Signs in to Google again (opens Google's popup) and syncs right away. Call from a click. */
  reconnectAndSync: () => Promise<void>;
  /** For a shared computer: sends unsynced changes if possible, signs out of Google and removes all Career OS data from this browser. */
  /**
   * Signs out and removes this browser's copy. Returns 'unsynced' (and clears nothing) when
   * there are changes that could not reach the Google Sheet, unless `discardUnsynced` is set.
   */
  signOutAndClear: (discardUnsynced?: boolean) => Promise<'done' | 'unsynced'>;
  /**
   * Deletes everything: moves the Career OS Sheet and Drive folders to the Google Drive
   * trash, signs out and clears this browser. Returns 'failed' (and clears nothing) if
   * Google refused any file, so the user can retry.
   */
  deleteEverything: () => Promise<'done' | 'failed'>;
  /** The Google account this browser's data belongs to (masked), if any. */
  workspaceOwner: string | null;
  clearSyncNotice: () => void;
  setLanguage: (lang: Language) => void;
  updateSettings: (patch: Partial<WorkspaceSettings>) => void;
  updateCareerProfile: (patch: Partial<CareerProfile>) => void;
  scanCvFileForAts: (file: File) => Promise<{ text: string; keywords: AtsKeyword[]; warning?: string }>;
  rescanCvFromDrive: (cvId: string) => Promise<{ count: number; warning?: string }>;
  toggleAtsKeyword: (term: string) => void;
  /** Select or unselect every ATS keyword of the Default CV in one go. */
  setAllAtsKeywords: (selected: boolean) => void;
  recordPatrolLog: (entry: PatrolLogEntry) => Promise<void>;
  createOpportunity: (input: Omit<Opportunity, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>) => void;
  updateOpportunity: (id: string, patch: Partial<Opportunity>) => void;
  /** Deletes several jobs or applications in one go; returns an undo. */
  deleteMany: (kind: 'opportunities' | 'applications', ids: string[]) => () => void;
  /** Sets the same fields on several jobs in one go. */
  updateOpportunities: (ids: string[], patch: Partial<Opportunity>) => void;
  deleteOpportunity: (id: string) => void;
  /** Makes a job record for an application that has none (e.g. added by hand), and links them. */
  createLinkedOpportunity: (applicationId: string, patch?: Partial<Opportunity>) => void;
  createApplication: (input: Omit<Application, 'id' | 'createdAt' | 'updatedAt' | 'lastActivityAt' | 'deletedAt'>) => Application | null;
  updateApplication: (id: string, patch: Partial<Application>, isMeaningfulActivity?: boolean) => void;
  deleteApplication: (id: string) => void;
  createAction: (input: Omit<ActionItem, 'id' | 'createdAt' | 'updatedAt' | 'completedAt' | 'deletedAt'>) => void;
  updateAction: (id: string, patch: Partial<ActionItem>) => void;
  deleteAction: (id: string) => void;
  createInterview: (input: Omit<InterviewRecord, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>) => void;
  /** Keeps the sender of a message as a contact linked to the application. Returns their name when new. */
  linkContactFromSender: (sender: string, applicationId: string) => { name: string; created: boolean } | null;
  updateInterview: (id: string, patch: Partial<InterviewRecord>) => void;
  deleteInterview: (id: string) => void;
  createQuestion: (input: Omit<InterviewQuestion, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>) => void;
  updateQuestion: (id: string, patch: Partial<InterviewQuestion>) => void;
  deleteQuestion: (id: string) => void;
  createContact: (input: Omit<ContactRecord, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>) => void;
  updateContact: (id: string, patch: Partial<ContactRecord>) => void;
  deleteContact: (id: string) => void;
  createCareerEvidence: (input: Omit<CareerEvidence, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>) => void;
  updateCareerEvidence: (id: string, patch: Partial<CareerEvidence>) => void;
  deleteCareerEvidence: (id: string) => void;
  createEvidenceInboxItem: (input: Omit<EvidenceInboxItem, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>) => void;
  updateEvidenceInboxItem: (id: string, patch: Partial<EvidenceInboxItem>) => void;
  deleteEvidenceInboxItem: (id: string) => void;
  restoreSnapshot: (rawJson: string) => { restoredCounts: Record<string, number> };
  previewSnapshot: (rawJson: string) => { exportedAt?: string; counts: Record<string, number> };
  /** Parts of the saved data that could not be read and were set aside. */
  recoveryIssues: RecoveryIssue[];
  dismissRecoveryIssues: () => void;
  uploadCvToDrive: (file: File, label: string, targetFocus?: string, notes?: string) => Promise<void>;
  /** Converts any CV (.pdf/.docx/.md) to Markdown, saves it as a CV version (default if first or makePrimary), and uploads the .md to the user's Drive when connected. */
  addCvFromFile: (
    file: File,
    opts?: { label?: string; targetFocus?: string; makePrimary?: boolean }
  ) => Promise<{ cv: CvVersion | null; keywords: AtsKeyword[]; warning?: string }>;
  /** Saves edited Markdown back to a CV version and rescans its ATS keywords. */
  saveCvMarkdown: (cvId: string, markdown: string) => Promise<void>;
  linkDriveCv: (driveUrlOrId: string, label: string, fileName?: string, targetFocus?: string) => Promise<void>;
  importDriveCvFile: (file: DriveFileSummary, label?: string) => Promise<void>;
  listDriveCvs: () => Promise<DriveFileSummary[]>;
  updateCvVersion: (id: string, patch: Partial<CvVersion>) => void;
  deleteCvVersion: (id: string) => void;
  exportSnapshot: () => string;
  connectGoogle: () => Promise<void>;
  pickGoogleSheet: () => Promise<void>;
  disconnectGoogle: () => Promise<void>;
  createGoogleSheet: (title?: string) => Promise<void>;
  bindGoogleSheet: (sheetUrlOrId: string) => Promise<void>;
  pushToGoogleSheets: () => Promise<void>;
  pullFromGoogleSheets: () => Promise<void>;
  createDriveFolder: (folderName?: string) => Promise<void>;
  backupToGoogleDrive: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

/**
 * Two-way sync with the user's Career OS Sheet: read what changed in the sheet
 * (by the user or their AI patrol), merge it locally, optionally auto-apply
 * matched updates, then write the merged result back.
 */
function syncSummary(r: { sheetEdits: number; newUpdates: number; autoApplied: number; applications: number }, zh: boolean): string {
  if (zh) {
    return `已與 Google Sheet 同步：${r.applications} 個申請${r.sheetEdits ? `，讀入 Sheet 內 ${r.sheetEdits} 項改動` : ''}${r.newUpdates ? `，${r.newUpdates} 則新求職動態` : ''}${r.autoApplied ? `（${r.autoApplied} 則已自動更新狀態）` : ''}。`;
  }
  return `Synced with Google Sheet: ${r.applications} applications${r.sheetEdits ? `, ${r.sheetEdits} changes read from the sheet` : ''}${r.newUpdates ? `, ${r.newUpdates} new updates` : ''}${r.autoApplied ? ` (${r.autoApplied} statuses updated automatically)` : ''}.`;
}

const EMPTY_WORKSPACE: WorkspaceData = {
  opportunities: [],
  applications: [],
  actions: [],
  interviews: [],
  contacts: [],
  careerEvidence: [],
  evidenceInbox: [],
  cvVersions: [],
  careerProfile: DEFAULT_CAREER_PROFILE,
  patrolLogs: [],
  auditLogs: [],
  settings: DEFAULT_SETTINGS,
  lastLoadedAt: new Date().toISOString()
};

/** Where a message shared from another app waits for the Job Updates page. */
export const SHARED_TEXT_KEY = 'career_os_shared_text';

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<WorkspaceData>(EMPTY_WORKSPACE);
  const [refreshState, setRefreshState] = useState<RefreshState>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [googleConnection, setGoogleConnection] = useState<GoogleConnectionState>(() =>
    readGoogleConnection()
  );

  const autoPushTimerRef = useRef<number | null>(null);
  const reloadSilentlyRef = useRef<(() => void) | null>(null);

  const load = useCallback((trigger: 'init' | 'refresh') => {
    setRefreshState('loading');
    setErrorMessage(null);
    try {
      const loaded = localWorkspace.loadAll(trigger);
      setData(loaded);
      setRefreshState('success');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load Local Workspace');
      setRefreshState('error');
    }
  }, []);

  const reloadSilently = useCallback(() => {
    try {
      const loaded = localWorkspace.loadAll();
      setData(loaded);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Storage write verification failed');
    }
  }, []);

  reloadSilentlyRef.current = reloadSilently;

  const [syncHealth, setSyncHealth] = useState<SyncHealthRecord>(() => readSyncHealth());
  const [liveToken, setLiveToken] = useState(() => hasLiveGoogleToken());
  const [bgSyncing, setBgSyncing] = useState(false);
  const bgSyncingRef = useRef(false);

  // The Google token expires after about an hour; re-check every 30 s so the
  // status line flips to "sign in again" on time instead of claiming all is well.
  useEffect(() => {
    const id = window.setInterval(() => setLiveToken(hasLiveGoogleToken()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  /**
   * One background sync with the sheet. Every outcome is recorded: a success
   * that brought changes, and every failure, go to the audit log; the status
   * line always shows the last good sync time.
   */
  const backgroundSync = useCallback(async (reason: 'open' | 'interval' | 'change' | 'refresh' | 'reconnect'): Promise<boolean> => {
    const conn = readGoogleConnection();
    setLiveToken(hasLiveGoogleToken());
    if (!conn.connected || !conn.spreadsheetId) return false;
    if (!hasLiveGoogleToken()) return false;
    if (bgSyncingRef.current) return false;
    // Workspaces connected before owner checks existed belong to the account already signed in.
    if (!readWorkspaceOwner() && conn.userEmail) setWorkspaceOwner(conn.userEmail);
    bgSyncingRef.current = true;
    setBgSyncing(true);
    markSyncAttempt();
    const hadError = Boolean(readSyncHealth().lastError);
    try {
      const r = await syncWithSheet(conn.spreadsheetId);
      setSyncHealth(markSyncOk());
      void maybeCheckSheetAccess(conn.spreadsheetId, readWorkspaceOwner() ?? conn.userEmail);
      setGoogleConnection(readGoogleConnection());
      reloadSilentlyRef.current?.();
      if (r.newUpdates > 0 || r.sheetEdits > 0 || hadError || reason === 'refresh' || reason === 'reconnect') {
        appendAuditEvent({
          eventType: 'SYNC',
          actor: 'sync',
          action: `Two-way sync with Google Sheet (${reason})`,
          module: 'integrations',
          operation: 'google.sheets.sync',
          dataSource: 'google_sheets',
          afterMetadata: r
        });
      }
      if (r.newUpdates > 0 || r.sheetEdits > 0) {
        setSyncNotice(syncSummary(r, localWorkspace.loadAll().settings.language === 'zh-HK'));
      }
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sheet sync failed';
      setSyncHealth(markSyncError(msg));
      setLiveToken(hasLiveGoogleToken());
      appendAuditEvent({
        eventType: 'ERROR',
        actor: 'sync',
        action: `Google Sheet sync failed (${reason})`,
        module: 'integrations',
        operation: 'google.sheets.sync',
        result: 'ERROR',
        dataSource: 'google_sheets',
        errorCode: 'SYNC_FAILED',
        afterMetadata: { message: msg }
      });
      return false;
    } finally {
      bgSyncingRef.current = false;
      setBgSyncing(false);
    }
  }, []);

  /**
   * Google sign-in that refuses a second person on the same browser: their
   * sheet must never receive the first person's records.
   */
  const signInChecked = useCallback(async (): Promise<GoogleConnectionState> => {
    const prev = readGoogleConnection();
    const conn = await connectGoogleAccount();
    const check = checkWorkspaceOwner(conn.userEmail);
    if (!check.ok) {
      await disconnectGoogleAccount();
      if (prev.connected) saveGoogleConnection({ ...prev });
      setGoogleConnection(readGoogleConnection());
      setLiveToken(false);
      appendAuditEvent({
        eventType: 'ERROR',
        action: 'Blocked sign-in with a different Google account',
        module: 'integrations',
        operation: 'google.oauth.ownerCheck',
        result: 'ERROR',
        errorCode: 'WORKSPACE_OWNER_MISMATCH',
        dataSource: 'google_sheets'
      });
      const zh = localWorkspace.loadAll().settings.language === 'zh-HK';
      throw new Error(
        zh
          ? `此瀏覽器的 Career OS 資料屬於 ${maskEmail(check.owner)}。請用該帳戶登入；如要給另一人使用，請先在「Google 與同步」按「登出並清除此瀏覽器」。`
          : `The Career OS data in this browser belongs to ${maskEmail(check.owner)}. Sign in with that account, or use "Sign out and clear this browser" in Google & Sync before someone else uses it.`
      );
    }
    if (check.firstTime && conn.userEmail) setWorkspaceOwner(conn.userEmail);
    // Only the owner gets here, so this tab may show the workspace even with the app lock on.
    if (conn.userEmail) markUnlocked();
    return conn;
  }, []);

  // Automatic check for changes your AI patrol (or you) made in the Sheet:
  // shortly after opening, then every 10 minutes while the tab is visible,
  // and again when the tab comes back to the front.
  useEffect(() => {
    const tick = (reason: 'open' | 'interval') => {
      if (document.hidden) return;
      void backgroundSync(reason);
    };
    const onVisible = () => {
      if (!document.hidden && readSyncHealth().pending) void backgroundSync('change');
    };
    const first = window.setTimeout(() => tick('open'), 2500);
    const every = window.setInterval(() => tick('interval'), 10 * 60 * 1000);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [backgroundSync]);

  const scheduleAutoSheetSync = useCallback(() => {
    const conn = readGoogleConnection();
    if (!conn.connected || !conn.spreadsheetId) return;
    // Remember there is something to send, even while signed out, so it goes on the next sign-in.
    setSyncHealth(markSyncPending());
    // Background sync only while this tab holds a live Google token; never pop up sign-in on its own.
    if (!hasLiveGoogleToken()) {
      setLiveToken(false);
      return;
    }
    if (autoPushTimerRef.current) {
      window.clearTimeout(autoPushTimerRef.current);
    }
    autoPushTimerRef.current = window.setTimeout(() => {
      void backgroundSync('change');
    }, 1500);
  }, [backgroundSync]);

  useEffect(() => {
    load('init');
    return () => {
      if (autoPushTimerRef.current) window.clearTimeout(autoPushTimerRef.current);
    };
  }, [load]);

  // Once a day is enough, but opening the app is when it matters: overdue automatic
  // follow-ups move to today (or the next working day) with a "still no reply" note.
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        const moved = rollOverdueFollowUps(localWorkspace.loadAll());
        if (moved.length > 0) {
          reloadSilentlyRef.current?.();
          scheduleAutoSheetSync();
        }
      } catch {
        /* a damaged record must not stop the app from opening */
      }
    }, 1000);
    return () => window.clearTimeout(id);
  }, [scheduleAutoSheetSync]);

  // Handle OAuth callback AND 1-click LinkedIn Bookmarklet import (?li_title=...)
  useEffect(() => {
    let active = true;
    fetchOAuthConfig().then((cfg) => {
      if (active) setOauthConfigured(cfg.configured);
    });
    const current0 = () => localWorkspace.loadAll();

    // Runs on load and whenever the bookmarklet re-targets an already-open dashboard tab.
    const handleIncoming = () => {
      const url = new URL(window.location.href);
      // Job data from the LinkedIn bookmarklet arrives in the #fragment, which
      // browsers never send to the server. (Query params kept for old bookmarklets.)
      const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
      const param = (k: string) => hashParams.get(k) ?? url.searchParams.get(k);

      // Text shared from another app (e.g. a WhatsApp message) via the share sheet.
      // It only fills the message box on Job Updates; nothing is saved until the user acts.
      const shared = hashParams.get('share_text');
      if (shared !== null) {
        window.history.replaceState({}, '', '/#/evidence');
        try {
          sessionStorage.setItem(SHARED_TEXT_KEY, shared.slice(0, 20000));
        } catch {
          /* ignore */
        }
        window.dispatchEvent(new CustomEvent('career-os:navigate', { detail: 'evidence' }));
        window.dispatchEvent(new CustomEvent('career-os:shared-text'));
        return;
      }

      // 0) Bulk import from a LinkedIn search results page
      const liBulk = hashParams.get('li_bulk');
      if (liBulk) {
        // Clear the link first so a reload cannot import twice.
        window.history.replaceState({}, '', '/#/opportunities');
        window.dispatchEvent(new CustomEvent('career-os:navigate', { detail: 'opportunities' }));
        const zh = current0().settings.language === 'zh-HK';
        let jobs: { t: string; c: string; l?: string; u?: string; id?: string }[] = [];
        try {
          const parsed = JSON.parse(liBulk);
          jobs = Array.isArray(parsed) ? parsed.filter((j) => j && typeof j === 'object').slice(0, 200) : [];
        } catch {
          jobs = [];
        }
        if (!jobs.length) {
          setErrorMessage('Could not read the LinkedIn import. Please run the bookmarklet again.');
          return;
        }
        // Any website can link here, so a bulk import is only saved after the user agrees.
        const sample = jobs.slice(0, 3).map((j) => `${String(j.t ?? '').slice(0, 60)} @ ${String(j.c ?? '').slice(0, 40)}`).join('\n');
        void confirmSheet({
          title: zh ? `從 LinkedIn 匯入 ${jobs.length} 個職位？` : `Import ${jobs.length} jobs from LinkedIn?`,
          body: `${sample}${jobs.length > 3 ? (zh ? `\n…及另外 ${jobs.length - 3} 個` : `\n…and ${jobs.length - 3} more`) : ''}`,
          confirmLabel: zh ? '匯入' : 'Import'
        }).then((ok) => {
          if (!ok) return;
          const res = importLinkedInJobs(jobs);
          reloadSilently();
          scheduleAutoSheetSync();
          setSyncNotice(
            zh
              ? `已從 LinkedIn 匯入 ${res.added} 個職位${res.skipped ? `（${res.skipped} 個已存在）` : ''}，並計算 ATS Fit。下一步：在「職位」揀選要申請的職位。`
              : `Imported ${res.added} LinkedIn jobs${res.skipped ? ` (${res.skipped} already saved)` : ''} with ATS fit scores. Next: pick the ones to apply for in Jobs.`
          );
        });
        return;
      }

      // 1) Bookmarklet 1-click LinkedIn job import
      const liTitle = param('li_title');
      const liCompany = param('li_company');
      if (liTitle && liCompany) {
        const liLocation = param('li_location') || current0().careerProfile.preferredLocation || '';
        const liUrl = (param('li_url') || '').split('?')[0];
        const liId = param('li_id') || '';
        const liDesc = param('li_desc') || '';

        const res = saveSingleJob({
          title: liTitle,
          company: liCompany,
          location: liLocation,
          url: liUrl,
          linkedInId: liId,
          description: liDesc,
          source: 'LinkedIn'
        });
        reloadSilently();
        const zh = current0().settings.language === 'zh-HK';
        if (res.status === 'duplicate') {
          setSyncNotice(zh ? `已在「職位」內：${liTitle} @ ${liCompany}${liDesc ? '（已補上 JD）' : ''}` : `Already in Jobs: ${liTitle} @ ${liCompany}${liDesc ? ' (job description added)' : ''}`);
        } else {
          scheduleAutoSheetSync();
          setSyncNotice(
            zh
              ? `已儲存「${liTitle} @ ${liCompany}」，ATS Fit ${res.score}/100。下一步：在 CV 審閱用這個 JD 改寫 CV。`
              : `Saved "${liTitle} @ ${liCompany}" (ATS Fit ${res.score}/100). Next: tailor your CV to it in CV Review.`
          );
        }

        window.history.replaceState({}, '', '/#/opportunities');
        window.dispatchEvent(new CustomEvent('career-os:navigate', { detail: 'opportunities' }));
        return;
      }
    };
    handleIncoming();
    window.addEventListener('hashchange', handleIncoming);

    return () => {
      active = false;
      window.removeEventListener('hashchange', handleIncoming);
    };
  }, [reloadSilently, scheduleAutoSheetSync]);

  const safeRun = useCallback(
    (fn: () => void, autoSync = false) => {
      setErrorMessage(null);
      try {
        fn();
        reloadSilently();
        if (autoSync) scheduleAutoSheetSync();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Operation failed';
        setErrorMessage(msg);
        appendAuditEvent({
          eventType: 'ERROR',
          action: 'Change could not be saved',
          module: 'overview',
          operation: 'localWorkspace.write',
          result: 'ERROR',
          errorCode: /quota/i.test(msg) ? 'STORAGE_FULL' : 'WRITE_FAILED',
          afterMetadata: { message: msg.slice(0, 120) }
        });
      }
    },
    [reloadSilently, scheduleAutoSheetSync]
  );

  const runSyncAction = useCallback(
    async (fn: () => Promise<void>) => {
      setErrorMessage(null);
      setSyncNotice(null);
      setIsSyncing(true);
      try {
        await fn();
        setGoogleConnection(readGoogleConnection());
        reloadSilently();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Google sync operation failed';
        setErrorMessage(msg);
        appendAuditEvent({
          eventType: 'ERROR',
          action: 'Google Sync Error',
          module: 'integrations',
          operation: 'google.sync',
          result: 'ERROR',
          dataSource: 'google_sheets',
          afterMetadata: { message: msg }
        });
        reloadSilently();
      } finally {
        setIsSyncing(false);
      }
    },
    [reloadSilently]
  );

  const activeOpportunities = useMemo(
    () => data.opportunities.filter((o) => !o.deletedAt),
    [data.opportunities]
  );

  const activeApplications = useMemo(
    () => data.applications.filter((a) => !a.deletedAt),
    [data.applications]
  );

  const activeActions = useMemo(() => data.actions.filter((a) => !a.deletedAt), [data.actions]);
  const activeInterviews = useMemo(() => (data.interviews ?? []).filter((i) => !i.deletedAt), [data.interviews]);
  const activeContacts = useMemo(() => (data.contacts ?? []).filter((c) => !c.deletedAt), [data.contacts]);
  const activeCareerEvidence = useMemo(() => (data.careerEvidence ?? []).filter((e) => !e.deletedAt), [data.careerEvidence]);
  const activeEvidenceInbox = useMemo(() => (data.evidenceInbox ?? []).filter((e) => !e.deletedAt), [data.evidenceInbox]);

  const activeCvVersions = useMemo(
    () => data.cvVersions.filter((c) => !c.deletedAt),
    [data.cvVersions]
  );

  const primaryCv = useMemo(
    () => activeCvVersions.find((c) => c.isPrimary) ?? activeCvVersions[0] ?? null,
    [activeCvVersions]
  );

  const activeAtsKeywords = useMemo(() => {
    if (primaryCv?.atsKeywords && primaryCv.atsKeywords.length > 0) {
      return primaryCv.atsKeywords;
    }
    return data.careerProfile.atsKeywords ?? [];
  }, [primaryCv, data.careerProfile.atsKeywords]);

  const overdueActionsCount = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return activeActions.filter(
      (a) => a.status !== 'Completed' && a.dueDate && a.dueDate < today
    ).length;
  }, [activeActions]);

  const syncProfileFromKeywords = useCallback((keywords: AtsKeyword[], cvText?: string) => {
    // Empty target roles start from the top suggested job titles, not raw keywords.
    const topSelected = suggestJobTitles(keywords, 5)
      .map((t) => t.title)
      .join(', ');
    // Target roles are the user's own words: only fill them in when empty, never overwrite.
    const current = localWorkspace.loadAll().careerProfile.targetRoles?.trim();
    localWorkspace.updateCareerProfile({
      ...(cvText !== undefined ? { cvRawText: cvText } : {}),
      atsKeywords: keywords,
      ...(current ? {} : { targetRoles: topSelected })
    });
  }, []);

  const rescanCvFromDriveInternal = useCallback(
    async (cv: CvVersion): Promise<{ count: number; warning?: string }> => {
      let text = cv.markdown ?? '';
      let warning: string | undefined;
      if (!text) {
        if (!cv.driveFileId) {
          return { count: 0, warning: 'This CV has no Markdown copy and is not stored in Google Drive.' };
        }
        const file = await downloadDriveFileForAts(cv.driveFileId, cv.mimeType, cv.fileName);
        const extracted = await extractTextFromCvFile(file);
        text = extracted.text;
        warning = extracted.warning;
        if (text) localWorkspace.updateCvVersion(cv.id, { markdown: text });
      }
      const keywords = text ? extractTop20AtsKeywords(text, localWorkspace.loadAll().careerProfile.customAtsTerms) : [];
      const scannedAt = new Date().toISOString();

      localWorkspace.updateCvVersion(cv.id, {
        atsKeywords: keywords,
        extractedKeywords: keywords.map((k) => k.term),
        atsScannedAt: scannedAt
      });

      if (cv.isPrimary || activeCvVersions.length <= 1) {
        syncProfileFromKeywords(keywords, text);
      }
      reloadSilently();
      return { count: keywords.length, warning };
    },
    [activeCvVersions.length, reloadSilently, syncProfileFromKeywords]
  );

  const addCvFromFileInternal = useCallback(
    async (
      file: File,
      opts: { label?: string; targetFocus?: string; notes?: string; makePrimary?: boolean }
    ): Promise<{ cv: CvVersion | null; keywords: AtsKeyword[]; warning?: string }> => {
      setErrorMessage(null);
      setSyncNotice(null);
      setIsSyncing(true);
      try {
        const { markdown, sourceFormat, warning } = await convertCvToMarkdown(file);
        const customTerms = localWorkspace.loadAll().careerProfile.customAtsTerms;
        const keywords = markdown ? extractTop20AtsKeywords(markdown, customTerms) : [];
        const label = (opts.label ?? '').trim() || file.name.replace(/\.[^.]+$/, '');
        const mdName = markdownFileName(file.name);

        let drive: { id: string; webViewLink: string; name: string } | null = null;
        let driveWarning: string | undefined;
        if (readGoogleConnection().connected && markdown) {
          try {
            drive = await uploadCvFileToDrive(new File([markdown], mdName, { type: 'text/markdown' }));
          } catch (err) {
            driveWarning = `Saved on this device only. Google Drive upload failed: ${err instanceof Error ? err.message : 'unknown error'}`;
          }
        }

        const isFirst = localWorkspace.loadAll().cvVersions.filter((c) => !c.deletedAt).length === 0;
        const makePrimary = opts.makePrimary ?? isFirst;
        const cv = localWorkspace.createCvVersion({
          label,
          fileName: drive?.name ?? mdName,
          mimeType: 'text/markdown',
          source: drive ? 'google_drive_upload' : 'local_markdown',
          driveFileId: drive?.id,
          driveUrl: drive?.webViewLink,
          targetFocus: opts.targetFocus?.trim() || undefined,
          notes: opts.notes?.trim() || `Converted from .${sourceFormat}`,
          isPrimary: makePrimary,
          markdown,
          sourceFormat,
          extractedKeywords: keywords.map((k) => k.term),
          atsKeywords: keywords,
          atsScannedAt: new Date().toISOString()
        });
        if (makePrimary && keywords.length > 0) {
          syncProfileFromKeywords(keywords, markdown);
        }
        reloadSilently();
        setSyncNotice(
          localWorkspace.loadAll().settings.language === 'zh-HK'
            ? `已儲存 CV「${label}」${drive ? '（此裝置及你的 Google Drive）' : '（此裝置）'}，找到 ${keywords.length} 個關鍵字。`
            : `Saved "${label}"${drive ? ' on this device and in your Google Drive' : ' on this device'}${makePrimary ? ' as your default CV' : ''}. Found ${keywords.length} keywords.`
        );
        return { cv, keywords, warning: [warning, driveWarning].filter(Boolean).join(' ') || undefined };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not read this CV file.';
        setErrorMessage(msg);
        appendAuditEvent({
          eventType: 'ERROR',
          action: 'CV upload failed',
          module: 'career',
          operation: 'cv.addFromFile',
          result: 'ERROR',
          errorCode: 'CV_UPLOAD_FAILED',
          afterMetadata: { message: msg.slice(0, 120), fileType: file.type }
        });
        return { cv: null, keywords: [], warning: msg };
      } finally {
        setIsSyncing(false);
      }
    },
    [reloadSilently, syncProfileFromKeywords]
  );

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const recoveryIssues = useMemo(() => readRecoveryIssues(), [data]);

  const value: WorkspaceContextValue = {
    data,
    refreshState,
    errorMessage,
    syncNotice,
    isSyncing,
    oauthConfigured,
    googleConnection,
    t: TRANSLATIONS[data.settings.language],
    activeOpportunities,
    activeApplications,
    activeActions,
    activeInterviews,
    activeContacts,
    activeCareerEvidence,
    activeEvidenceInbox,
    activeCvVersions,
    primaryCv,
    activeAtsKeywords,
    overdueActionsCount,
    refresh: () => {
      load('refresh');
      const conn = readGoogleConnection();
      if (!conn.connected || !conn.spreadsheetId) return;
      const zh = localWorkspace.loadAll().settings.language === 'zh-HK';
      if (!hasLiveGoogleToken()) {
        setLiveToken(false);
        setSyncNotice(
          zh
            ? '已重新讀取此裝置的資料。Google Sheet 未同步：請重新登入 Google。'
            : 'Refreshed this device. Google Sheet not synced: sign in to Google again.'
        );
        return;
      }
      void backgroundSync('refresh').then((ok) => {
        if (!ok) {
          setSyncNotice(
            zh
              ? '已重新讀取此裝置的資料，但 Google Sheet 同步失敗，稍後會再試。'
              : 'Refreshed this device, but the Google Sheet sync failed. It will try again.'
          );
        }
      });
    },
    sync: {
      status: syncStatus({
        connected: googleConnection.connected,
        hasSheet: Boolean(googleConnection.spreadsheetId),
        syncing: bgSyncing || isSyncing,
        liveToken,
        health: syncHealth
      }),
      health: syncHealth
    },
    reconnectAndSync: async () => {
      setErrorMessage(null);
      try {
        const conn = await signInChecked();
        setGoogleConnection(conn);
        setLiveToken(true);
        setSyncHealth(clearSyncError());
        await backgroundSync('reconnect');
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Google sign-in failed');
      }
    },
    signOutAndClear: async (discardUnsynced = false) => {
      setErrorMessage(null);
      // Last chance to send unsynced changes to the owner's own sheet. If that is not
      // possible (e.g. sign-in expired), never delete them without the user saying so.
      if (readSyncHealth().pending && !discardUnsynced) {
        setIsSyncing(true);
        const sent = await backgroundSync('change').catch(() => false);
        setIsSyncing(false);
        if (!sent || readSyncHealth().pending) return 'unsynced';
      }
      setIsSyncing(true);
      try {
        await disconnectGoogleAccount();
      } catch {
        /* signing out still goes ahead */
      } finally {
        clearBrowserWorkspace();
        setIsSyncing(false);
        window.location.replace('/');
      }
      return 'done';
    },
    deleteEverything: async () => {
      setErrorMessage(null);
      const conn = readGoogleConnection();
      setIsSyncing(true);
      try {
        if (conn.connected && (conn.spreadsheetId || conn.driveFolderId)) {
          if (!hasLiveGoogleToken()) await signInChecked();
          const r = await trashCareerOsFiles(conn.spreadsheetId, [conn.driveFolderId]);
          if (r.failed.length) {
            setErrorMessage(
              localWorkspace.loadAll().settings.language === 'zh-HK'
                ? `Google 拒絕刪除 ${r.failed.length} 個檔案，此瀏覽器的資料未清除。請再試一次。`
                : `Google refused to delete ${r.failed.length} file(s). Nothing was cleared from this browser. Try again.`
            );
            return 'failed';
          }
        }
        try {
          await disconnectGoogleAccount();
        } catch {
          /* clearing still goes ahead */
        }
        clearBrowserWorkspace();
        window.location.replace('/');
        return 'done';
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Delete failed');
        return 'failed';
      } finally {
        setIsSyncing(false);
      }
    },
    workspaceOwner: (() => {
      const o = readWorkspaceOwner();
      return o ? maskEmail(o) : null;
    })(),
    clearSyncNotice: () => setSyncNotice(null),
    setLanguage: (language) => safeRun(() => localWorkspace.updateSettings({ language }), true),
    updateSettings: (patch) => safeRun(() => localWorkspace.updateSettings(patch), true),
    updateCareerProfile: (patch) => safeRun(() => localWorkspace.updateCareerProfile(patch)),
    scanCvFileForAts: async (file: File) => {
      const { text, warning } = await extractTextFromCvFile(file);
      const keywords = text ? extractTop20AtsKeywords(text, data.careerProfile.customAtsTerms) : [];
      if (keywords.length > 0) {
        syncProfileFromKeywords(keywords, text);
        reloadSilently();
      }
      return { text, keywords, warning };
    },
    rescanCvFromDrive: async (cvId: string) => {
      const target = activeCvVersions.find((c) => c.id === cvId);
      if (!target) return { count: 0, warning: 'CV not found.' };
      setErrorMessage(null);
      setIsSyncing(true);
      try {
        const res = await rescanCvFromDriveInternal(target);
        if (res.count > 0) {
          setSyncNotice(`ATS scan identified ${res.count} keywords from "${target.label}".`);
        }
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to scan CV from Google Drive.';
        setErrorMessage(msg);
        return { count: 0, warning: msg };
      } finally {
        setIsSyncing(false);
      }
    },
    setAllAtsKeywords: (selected: boolean) => {
      safeRun(() => {
        const next = activeAtsKeywords.map((k) => ({ ...k, selected }));
        if (primaryCv) {
          localWorkspace.updateCvVersion(primaryCv.id, {
            atsKeywords: next,
            extractedKeywords: next.map((k) => k.term)
          });
        }
        syncProfileFromKeywords(next);
      });
    },
    toggleAtsKeyword: (term: string) => {
      safeRun(() => {
        const next = activeAtsKeywords.map((k) =>
          k.term === term ? { ...k, selected: !k.selected } : k
        );
        if (primaryCv) {
          localWorkspace.updateCvVersion(primaryCv.id, {
            atsKeywords: next,
            extractedKeywords: next.map((k) => k.term)
          });
        }
        syncProfileFromKeywords(next);
      });
    },
    recordPatrolLog: async (entry: PatrolLogEntry) => {
      await runSyncAction(async () => {
        localWorkspace.appendPatrolLog(entry);
        const conn = readGoogleConnection();
        if (conn.connected && conn.spreadsheetId) {
          await appendPatrolLogToSheets(conn.spreadsheetId, entry);
          setSyncNotice(`Recorded Patrol Log (${entry.runAtHk}) locally and appended to Google Sheets Patrol Log!A:F.`);
        } else {
          setSyncNotice(`Recorded Patrol Log (${entry.runAtHk}) locally. Connect Google Sheets to append to Patrol Log!A:F.`);
        }
      });
    },
    createOpportunity: (input) => safeRun(() => localWorkspace.createOpportunity(input), true),
    updateOpportunity: (id, patch) => safeRun(() => localWorkspace.updateOpportunity(id, patch), true),
    updateOpportunities: (ids, patch) => safeRun(() => ids.forEach((id) => localWorkspace.updateOpportunity(id, patch)), true),
    deleteMany: (kind, ids) => {
      safeRun(() => ids.forEach((id) => (kind === 'opportunities' ? localWorkspace.softDeleteOpportunity(id) : localWorkspace.softDeleteApplication(id))), true);
      return () => safeRun(() => localWorkspace.undeleteRecords(kind, ids), true);
    },
    deleteOpportunity: (id) => safeRun(() => localWorkspace.softDeleteOpportunity(id), true),
    createLinkedOpportunity: (applicationId, patch = {}) =>
      safeRun(() => {
        const app = localWorkspace.loadAll().applications.find((a) => a.id === applicationId);
        if (!app || app.linkedOpportunityId) return;
        const job = localWorkspace.createOpportunity({
          company: app.company,
          jobTitle: app.jobTitle,
          opportunityType: 'Permanent',
          jobSource: app.applicationChannel || 'Other',
          location: '',
          status: 'Applied',
          linkedApplicationId: app.id,
          ...patch
        });
        localWorkspace.updateApplication(app.id, { linkedOpportunityId: job.id }, false);
      }, true),
    createApplication: (input) => {
      setErrorMessage(null);
      try {
        const created = localWorkspace.createApplication(input);
        const followUp = afterApplicationCreated(created, localWorkspace.loadAll());
        reloadSilently();
        scheduleAutoSheetSync();
        if (followUp) {
          const zh = data.settings.language === 'zh-HK';
          const when = new Date(`${followUp.dueDate}T12:00:00`).toLocaleDateString(zh ? 'zh-HK' : 'en-GB', { day: 'numeric', month: 'short' });
          toast(zh ? `已加入申請，並設定 ${when} 跟進提醒。` : `Application added. Follow-up reminder set for ${when}.`);
        }
        return created;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to create application');
        return null;
      }
    },
    updateApplication: (id, patch, isMeaningfulActivity = true) =>
      safeRun(() => {
        const before = localWorkspace.loadAll().applications.find((a) => a.id === id);
        const updated = localWorkspace.updateApplication(id, patch, isMeaningfulActivity);
        if (before && updated && patch.status && patch.status !== before.status) afterApplicationStatusChanged(updated, before.status, localWorkspace.loadAll());
        if (before && updated && patch.followUpMode !== undefined && patch.followUpMode !== before.followUpMode) afterFollowUpModeChanged(updated, localWorkspace.loadAll());
      }, true),
    deleteApplication: (id) => safeRun(() => localWorkspace.softDeleteApplication(id), true),
    createAction: (input) => safeRun(() => localWorkspace.createAction(input), true),
    updateAction: (id, patch) => safeRun(() => localWorkspace.updateAction(id, patch), true),
    deleteAction: (id) => safeRun(() => localWorkspace.softDeleteAction(id), true),
    createInterview: (input) =>
      safeRun(() => {
        const iv = localWorkspace.createInterview(input);
        const res = afterInterviewCreated(iv, localWorkspace.loadAll());
        const zh = data.settings.language === 'zh-HK';
        const parts = [
          res.actions.length ? (zh ? `已加入 ${res.actions.length} 個準備及答謝待辦` : `${res.actions.length} prep and thank-you to-dos added`) : '',
          res.movedTo ? (zh ? '申請已改為「面試中」' : 'application moved to Interviewing') : ''
        ].filter(Boolean);
        if (parts.length) toast(zh ? `面試已加入：${parts.join('，')}。` : `Interview added: ${parts.join(', ')}.`);
      }, true),
    linkContactFromSender: (sender, applicationId) => {
      const now = localWorkspace.loadAll();
      const app = now.applications.find((a) => a.id === applicationId && !a.deletedAt);
      if (!app) return null;
      try {
        const res = upsertContactFromSender(sender, app, now);
        reloadSilently();
        scheduleAutoSheetSync();
        return res ? { name: res.contact.fullName, created: res.created } : null;
      } catch {
        return null;
      }
    },
    updateInterview: (id, patch) =>
      safeRun(() => {
        const before = localWorkspace.loadAll().interviews.find((i) => i.id === id);
        const iv = localWorkspace.updateInterview(id, patch);
        if (!iv || !before || !patch.status || patch.status === before.status) return;
        const now = localWorkspace.loadAll();
        afterInterviewStatusChanged(iv, now);
        const app = now.applications.find((a) => a.id === iv.linkedApplicationId && !a.deletedAt);
        const next = suggestStatusFromInterview(iv, app);
        if (app && next) {
          const zh = now.settings.language === 'zh-HK';
          toast({
            message: zh ? `要把 ${app.company} 的申請改為「${label(next, true)}」嗎？` : `Mark the ${app.company} application as ${next}?`,
            actionLabel: zh ? '更新' : 'Update',
            onAction: () => {
              const prev = app.status;
              localWorkspace.updateApplication(app.id, { status: next });
              afterApplicationStatusChanged({ ...app, status: next }, prev, localWorkspace.loadAll());
              reloadSilently();
              scheduleAutoSheetSync();
            }
          });
        }
      }, true),
    deleteInterview: (id) => safeRun(() => localWorkspace.deleteInterview(id), true),
    createQuestion: (input) => safeRun(() => localWorkspace.createQuestion(input), true),
    updateQuestion: (id, patch) => safeRun(() => localWorkspace.updateQuestion(id, patch), true),
    deleteQuestion: (id) => safeRun(() => localWorkspace.deleteQuestion(id), true),
    createContact: (input) => safeRun(() => localWorkspace.createContact(input), true),
    updateContact: (id, patch) => safeRun(() => localWorkspace.updateContact(id, patch), true),
    deleteContact: (id) => safeRun(() => localWorkspace.deleteContact(id), true),
    createCareerEvidence: (input) => safeRun(() => localWorkspace.createCareerEvidence(input), true),
    updateCareerEvidence: (id, patch) => safeRun(() => localWorkspace.updateCareerEvidence(id, patch), true),
    deleteCareerEvidence: (id) => safeRun(() => localWorkspace.deleteCareerEvidence(id), true),
    createEvidenceInboxItem: (input) => safeRun(() => localWorkspace.createEvidenceInboxItem(input), true),
    updateEvidenceInboxItem: (id, patch) => safeRun(() => localWorkspace.updateEvidenceInboxItem(id, patch), true),
    deleteEvidenceInboxItem: (id) => safeRun(() => localWorkspace.deleteEvidenceInboxItem(id), true),
    restoreSnapshot: (rawJson) => {
      const res = localWorkspace.restoreSnapshot(rawJson);
      reloadSilently();
      scheduleAutoSheetSync();
      return res;
    },
    previewSnapshot: (rawJson) => localWorkspace.previewSnapshot(rawJson),
    recoveryIssues,
    dismissRecoveryIssues: () => {
      dismissRecoveryIssues();
      reloadSilently();
    },
    uploadCvToDrive: async (file: File, label: string, targetFocus?: string, notes?: string) => {
      await addCvFromFileInternal(file, { label, targetFocus, notes });
    },
    addCvFromFile: (file, opts) => addCvFromFileInternal(file, opts ?? {}),
    saveCvMarkdown: async (cvId: string, markdown: string) => {
      await runSyncAction(async () => {
        const cv = activeCvVersions.find((c) => c.id === cvId);
        if (!cv) throw new Error('CV not found.');
        const md = markdown.trim();
        const keywords = extractTop20AtsKeywords(md, data.careerProfile.customAtsTerms);
        let driveFields: Partial<CvVersion> = {};
        if (readGoogleConnection().connected) {
          const uploaded = await uploadCvFileToDrive(
            new File([md], markdownFileName(cv.label), { type: 'text/markdown' })
          );
          driveFields = { driveFileId: uploaded.id, driveUrl: uploaded.webViewLink, fileName: uploaded.name, mimeType: 'text/markdown' };
        }
        localWorkspace.updateCvVersion(cvId, {
          ...driveFields,
          markdown: md,
          atsKeywords: keywords,
          extractedKeywords: keywords.map((k) => k.term),
          atsScannedAt: new Date().toISOString()
        });
        if (cv.isPrimary) syncProfileFromKeywords(keywords, md);
        setSyncNotice(
          localWorkspace.loadAll().settings.language === 'zh-HK'
            ? `已儲存「${cv.label}」${driveFields.driveFileId ? '並更新 Google Drive 副本' : ''}，找到 ${keywords.length} 個關鍵字。`
            : `Saved "${cv.label}"${driveFields.driveFileId ? ' and updated the copy in your Google Drive' : ''}. Found ${keywords.length} keywords.`
        );
      });
    },
    linkDriveCv: async (driveUrlOrId: string, label: string, fileName?: string, targetFocus?: string) => {
      await runSyncAction(async () => {
        const fileId = parseDriveFileId(driveUrlOrId);
        const trimmedUrl = driveUrlOrId.trim();
        const driveUrl = trimmedUrl.startsWith('http')
          ? trimmedUrl
          : fileId
            ? `https://drive.google.com/file/d/${fileId}/view`
            : undefined;
        const created = localWorkspace.createCvVersion({
          label: label.trim() || fileName?.trim() || 'Linked CV',
          fileName: fileName?.trim() || `${label.trim() || 'CV'}.pdf`,
          mimeType: 'application/pdf',
          source: driveUrl ? 'google_drive_link' : 'local_reference',
          driveFileId: fileId ?? undefined,
          driveUrl,
          targetFocus: targetFocus?.trim() || undefined,
          isPrimary: activeCvVersions.length === 0
        });
        if (fileId && readGoogleConnection().connected) {
          try {
            const res = await rescanCvFromDriveInternal(created);
            setSyncNotice(
              res.count > 0
                ? `Linked "${created.label}" and extracted ${res.count} ATS keywords from Google Drive.`
                : `Linked "${created.label}".`
            );
            return;
          } catch {
            // Keep linked record even if Drive file wasn't created by Career OS under drive.file scope
          }
        }
        setSyncNotice(`Registered CV "${created.label}".`);
      });
    },
    importDriveCvFile: async (file: DriveFileSummary, label?: string) => {
      await runSyncAction(async () => {
        const created = localWorkspace.createCvVersion({
          label: label?.trim() || file.name.replace(/\.[^.]+$/, ''),
          fileName: file.name,
          mimeType: file.mimeType,
          source: 'google_drive_link',
          driveFileId: file.id,
          driveUrl: file.webViewLink,
          isPrimary: activeCvVersions.length === 0
        });
        const res = await rescanCvFromDriveInternal(created);
        setSyncNotice(
          res.count > 0
            ? `Imported "${file.name}" from Google Drive and extracted ${res.count} ATS keywords.`
            : `Imported "${file.name}" from Google Drive.`
        );
      });
    },
    listDriveCvs: async () => {
      return listDriveCvFiles();
    },
    updateCvVersion: (id, patch) =>
      safeRun(() => {
        const updated = localWorkspace.updateCvVersion(id, patch);
        if (patch.isPrimary && updated.atsKeywords && updated.atsKeywords.length > 0) {
          syncProfileFromKeywords(updated.atsKeywords);
        }
      }),
    deleteCvVersion: (id) => safeRun(() => localWorkspace.softDeleteCvVersion(id)),
    exportSnapshot: () => {
      const json = localWorkspace.exportSnapshot();
      reloadSilently();
      return json;
    },
    connectGoogle: async () => {
      await runSyncAction(async () => {
        const conn = await signInChecked();
        setGoogleConnection(conn);
        setLiveToken(true);
        setSyncHealth(clearSyncError());
        appendAuditEvent({
          eventType: 'CONNECT',
          action: 'Connected Google Account (browser-only token)',
          module: 'integrations',
          operation: 'google.oauth.connect',
          dataSource: 'google_sheets'
        });
        if (!conn.spreadsheetId) {
          const sheet = await findOrCreateCareerSpreadsheet('Career OS Workspace');
          setSyncNotice(`Connected ${conn.userEmail ?? 'Google'} and linked your Google Sheet "${sheet.spreadsheetTitle}".`);
        } else {
          setSyncNotice(`Connected Google account${conn.userEmail ? `: ${conn.userEmail}` : ''}.`);
        }
        // Send anything changed while signed out, and pull the AI patrol's rows, straight away.
        window.setTimeout(() => void backgroundSync('reconnect'), 0);
      });
    },
    pickGoogleSheet: async () => {
      await runSyncAction(async () => {
        const picked = await pickExistingSpreadsheet();
        if (!picked) return;
        const bound = await bindExistingSpreadsheet(picked.id);
        setSyncNotice(`Connected to your Google Sheet "${bound.spreadsheetTitle}".`);
      });
    },
    disconnectGoogle: async () => {
      await runSyncAction(async () => {
        const next = await disconnectGoogleAccount();
        setGoogleConnection(next);
        setSyncHealth(clearSyncHealth());
        appendAuditEvent({
          eventType: 'DISCONNECT',
          action: 'Disconnected Google Account',
          module: 'integrations',
          operation: 'google.oauth.disconnect',
          dataSource: 'google_sheets'
        });
        setSyncNotice('Disconnected Google account. Local data remains intact.');
      });
    },
    createGoogleSheet: async (title?: string) => {
      await runSyncAction(async () => {
        const res = await findOrCreateCareerSpreadsheet(title || 'Career OS Workspace');
        appendAuditEvent({
          eventType: 'CONNECT',
          action: res.existed
            ? 'Auto-Connected Existing Career OS Google Sheet'
            : 'Created Career OS Google Sheet',
          module: 'integrations',
          operation: 'google.sheets.findOrCreate',
          dataSource: 'google_sheets',
          afterMetadata: {
            spreadsheetId: res.spreadsheetId,
            title: res.spreadsheetTitle,
            existed: res.existed
          }
        });
        setSyncNotice(
          res.existed
            ? `Reconnected to your existing Google Sheet "${res.spreadsheetTitle}".`
            : `Created Google Sheet "${res.spreadsheetTitle}".`
        );
      });
    },
    bindGoogleSheet: async (sheetUrlOrId: string) => {
      await runSyncAction(async () => {
        const bound = await bindExistingSpreadsheet(sheetUrlOrId);
        appendAuditEvent({
          eventType: 'CONNECT',
          action: 'Bound Existing Google Sheet',
          module: 'integrations',
          operation: 'google.sheets.bind',
          dataSource: 'google_sheets',
          afterMetadata: { spreadsheetId: bound.spreadsheetId, title: bound.spreadsheetTitle }
        });
        setSyncNotice(`Connected to Google Sheet "${bound.spreadsheetTitle}".`);
      });
    },
    pushToGoogleSheets: async () => {
      await runSyncAction(async () => {
        const conn = readGoogleConnection();
        if (!conn.spreadsheetId) throw new Error('Create or connect a Google Sheet first.');
        const r = await syncWithSheet(conn.spreadsheetId);
        setSyncHealth(markSyncOk());
        appendAuditEvent({
          eventType: 'SYNC',
          action: 'Two-way sync with Google Sheet',
          module: 'integrations',
          operation: 'google.sheets.sync',
          dataSource: 'google_sheets',
          afterMetadata: r
        });
        setSyncNotice(syncSummary(r, data.settings.language === 'zh-HK'));
      });
    },
    pullFromGoogleSheets: async () => {
      await runSyncAction(async () => {
        const conn = readGoogleConnection();
        if (!conn.spreadsheetId) throw new Error('Create or connect a Google Sheet first.');
        const r = await syncWithSheet(conn.spreadsheetId);
        setSyncHealth(markSyncOk());
        appendAuditEvent({
          eventType: 'SYNC',
          action: 'Two-way sync with Google Sheet (check for updates)',
          module: 'integrations',
          operation: 'google.sheets.sync',
          dataSource: 'google_sheets',
          afterMetadata: r
        });
        setSyncNotice(syncSummary(r, data.settings.language === 'zh-HK'));
      });
    },
    createDriveFolder: async (folderName?: string) => {
      await runSyncAction(async () => {
        const folder = await createCareerDriveFolder(folderName || 'Career OS Backups');
        appendAuditEvent({
          eventType: 'CONNECT',
          action: 'Created Google Drive Backup Folder',
          module: 'integrations',
          operation: 'google.drive.createFolder',
          dataSource: 'google_drive',
          afterMetadata: { folderId: folder.folderId, folderName: folder.folderName }
        });
        setSyncNotice(`Created Google Drive folder "${folder.folderName}".`);
      });
    },
    backupToGoogleDrive: async () => {
      await runSyncAction(async () => {
        const conn = readGoogleConnection();
        let folderId = conn.driveFolderId;
        if (!folderId) {
          const created = await createCareerDriveFolder('Career OS Backups');
          folderId = created.folderId;
        }
        const snapshot = localWorkspace.exportSnapshot();
        const uploaded = await uploadSnapshotToDrive(folderId, snapshot);
        appendAuditEvent({
          eventType: 'EXPORT',
          action: 'Backup JSON Snapshot to Google Drive',
          module: 'integrations',
          operation: 'google.drive.backup',
          dataSource: 'google_drive',
          afterMetadata: { fileId: uploaded.fileId, fileName: uploaded.fileName }
        });
        setSyncNotice(`Uploaded backup "${uploaded.fileName}" to Google Drive.`);
      });
    }
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
};

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return ctx;
}
