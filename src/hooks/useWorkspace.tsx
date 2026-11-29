import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionItem,
  Application,
  AtsKeyword,
  CareerEvidence,
  CareerProfile,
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
import { TRANSLATIONS, Translations } from '../lib/i18n/translations';
import { DEFAULT_CAREER_PROFILE, localWorkspace } from '../lib/storage/localWorkspace';
import { appendAuditEvent } from '../lib/audit/auditService';
import {
  evaluateJobAtsFit,
  extractTextFromCvFile,
  extractTop20AtsKeywords
} from '../lib/ats/atsEngine';
import {
  completeGoogleOAuthCallback,
  disconnectGoogleAccount,
  fetchOAuthConfig,
  readGoogleConnection,
  startGoogleOAuth
} from '../lib/google/oauth';
import {
  appendPatrolLogToSheets,
  bindExistingSpreadsheet,
  findOrCreateCareerSpreadsheet,
  pullWorkspaceFromSheets,
  pushWorkspaceToSheets
} from '../lib/google/sheetsSync';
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
  refresh: () => void;
  clearSyncNotice: () => void;
  setLanguage: (lang: Language) => void;
  updateSettings: (patch: Partial<WorkspaceSettings>) => void;
  updateCareerProfile: (patch: Partial<CareerProfile>) => void;
  scanCvFileForAts: (file: File) => Promise<{ text: string; keywords: AtsKeyword[]; warning?: string }>;
  rescanCvFromDrive: (cvId: string) => Promise<{ count: number; warning?: string }>;
  toggleAtsKeyword: (term: string) => void;
  recordPatrolLog: (entry: PatrolLogEntry) => Promise<void>;
  createOpportunity: (input: Omit<Opportunity, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>) => void;
  updateOpportunity: (id: string, patch: Partial<Opportunity>) => void;
  deleteOpportunity: (id: string) => void;
  createApplication: (input: Omit<Application, 'id' | 'createdAt' | 'updatedAt' | 'lastActivityAt' | 'deletedAt'>) => Application | null;
  updateApplication: (id: string, patch: Partial<Application>) => void;
  deleteApplication: (id: string) => void;
  createAction: (input: Omit<ActionItem, 'id' | 'createdAt' | 'updatedAt' | 'completedAt' | 'deletedAt'>) => void;
  updateAction: (id: string, patch: Partial<ActionItem>) => void;
  deleteAction: (id: string) => void;
  createInterview: (input: Omit<InterviewRecord, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>) => void;
  updateInterview: (id: string, patch: Partial<InterviewRecord>) => void;
  deleteInterview: (id: string) => void;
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
  uploadCvToDrive: (file: File, label: string, targetFocus?: string, notes?: string) => Promise<void>;
  linkDriveCv: (driveUrlOrId: string, label: string, fileName?: string, targetFocus?: string) => Promise<void>;
  importDriveCvFile: (file: DriveFileSummary, label?: string) => Promise<void>;
  listDriveCvs: () => Promise<DriveFileSummary[]>;
  updateCvVersion: (id: string, patch: Partial<CvVersion>) => void;
  deleteCvVersion: (id: string) => void;
  exportSnapshot: () => string;
  connectGoogle: () => Promise<void>;
  disconnectGoogle: () => Promise<void>;
  createGoogleSheet: (title?: string) => Promise<void>;
  bindGoogleSheet: (sheetUrlOrId: string) => Promise<void>;
  pushToGoogleSheets: () => Promise<void>;
  pullFromGoogleSheets: () => Promise<void>;
  createDriveFolder: (folderName?: string) => Promise<void>;
  backupToGoogleDrive: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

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
      const loaded = localWorkspace.loadAll('init');
      setData(loaded);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Storage write verification failed');
    }
  }, []);

  const scheduleAutoSheetSync = useCallback(() => {
    const conn = readGoogleConnection();
    if (!conn.connected || !conn.spreadsheetId) return;
    if (autoPushTimerRef.current) {
      window.clearTimeout(autoPushTimerRef.current);
    }
    autoPushTimerRef.current = window.setTimeout(() => {
      const latestConn = readGoogleConnection();
      if (!latestConn.connected || !latestConn.spreadsheetId) return;
      const latestData = localWorkspace.loadAll('init');
      pushWorkspaceToSheets(latestConn.spreadsheetId, latestData)
        .then(() => {
          setGoogleConnection(readGoogleConnection());
        })
        .catch(() => {
          // Silent background retry next mutation
        });
    }, 1500);
  }, []);

  useEffect(() => {
    load('init');
    return () => {
      if (autoPushTimerRef.current) window.clearTimeout(autoPushTimerRef.current);
    };
  }, [load]);

  // Handle OAuth callback AND 1-click LinkedIn Bookmarklet import (?li_title=...)
  useEffect(() => {
    let active = true;
    fetchOAuthConfig().then((cfg) => {
      if (active) setOauthConfigured(cfg.configured);
    });

    const url = new URL(window.location.href);

    // 1) Bookmarklet 1-click LinkedIn job import
    const liTitle = url.searchParams.get('li_title');
    const liCompany = url.searchParams.get('li_company');
    if (liTitle && liCompany) {
      const liLocation = url.searchParams.get('li_location') || 'Hong Kong';
      const liUrl = (url.searchParams.get('li_url') || '').split('?')[0];
      const liId = url.searchParams.get('li_id') || '';
      const liDesc = url.searchParams.get('li_desc') || '';

      const current = localWorkspace.loadAll('init');
      const primary = current.cvVersions.find((c) => !c.deletedAt && c.isPrimary) ?? current.cvVersions[0];
      const effectiveProfile: CareerProfile = {
        ...current.careerProfile,
        atsKeywords:
          primary?.atsKeywords && primary.atsKeywords.length > 0
            ? primary.atsKeywords
            : current.careerProfile.atsKeywords
      };

      const isDup = current.opportunities.some(
        (o) =>
          !o.deletedAt &&
          ((liId && o.requisitionId?.toLowerCase() === `li-${liId.toLowerCase()}`) ||
            (liUrl && o.canonicalUrl?.split('?')[0].toLowerCase() === liUrl.toLowerCase()) ||
            (o.company.toLowerCase() === liCompany.toLowerCase() &&
              o.jobTitle.toLowerCase() === liTitle.toLowerCase()))
      );

      if (isDup) {
        setSyncNotice(`Already in Opportunities (deduplicated): ${liTitle} @ ${liCompany}`);
      } else {
        const fit = evaluateJobAtsFit(
          {
            jobTitle: liTitle,
            company: liCompany,
            location: liLocation,
            descriptionSnippet: liDesc
          },
          effectiveProfile
        );
        localWorkspace.createOpportunity({
          company: liCompany,
          jobTitle: liTitle,
          opportunityType: current.settings.opportunityTypes[0] ?? 'Permanent',
          jobSource: 'LinkedIn',
          location: liLocation,
          requisitionId: liId ? `LI-${liId}` : undefined,
          canonicalUrl: liUrl || undefined,
          status: fit.tier === 'priority' ? 'Interested' : 'Evaluating',
          atsFitScore: fit.score,
          atsMatchedKeywords: fit.matchedKeywords,
          atsMissingKeywords: fit.missingKeywords,
          atsBenchmarks: fit.benchmarkTags,
          notes: `[已驗證：LinkedIn Tab] ATS Fit ${fit.score}/100 · ${fit.rationale}`
        });
        reloadSilently();
        scheduleAutoSheetSync();
        setSyncNotice(
          `Saved "${liTitle} @ ${liCompany}" (ATS Fit ${fit.score}/100) to Dashboard & auto-syncing to Google Sheet.`
        );
      }

      window.history.replaceState({}, '', '/');
      return () => {
        active = false;
      };
    }

    // 2) Google OAuth PKCE callback + auto-provision Sheet
    const oauthCode = url.searchParams.get('code');
    const oauthState = url.searchParams.get('state');
    const oauthError = url.searchParams.get('error');

    if (oauthError) {
      setErrorMessage(`Google OAuth cancelled or denied: ${oauthError}`);
      window.history.replaceState({}, '', '/');
      return () => {
        active = false;
      };
    }

    if (oauthCode) {
      setIsSyncing(true);
      completeGoogleOAuthCallback(oauthCode, oauthState)
        .then(async (conn) => {
          if (!active) return;
          setGoogleConnection(conn);
          appendAuditEvent({
            eventType: 'CONNECT',
            action: 'Connected Google Account (PKCE)',
            module: 'integrations',
            operation: 'google.oauth.connect',
            dataSource: 'google_sheets',
            afterMetadata: { userEmail: conn.userEmail ?? 'unknown' }
          });

          // Zero-friction automation: automatically find or create Career OS Google Sheet right after login
          if (!conn.spreadsheetId) {
            try {
              const sheet = await findOrCreateCareerSpreadsheet('Career OS Workspace');
              setGoogleConnection(readGoogleConnection());
              setSyncNotice(
                `Connected ${conn.userEmail ?? 'Google'} & auto-connected Google Sheet "${sheet.spreadsheetTitle}".`
              );
            } catch {
              setSyncNotice(
                conn.userEmail
                  ? `Connected Google account: ${conn.userEmail}`
                  : 'Connected Google account successfully.'
              );
            }
          } else {
            setSyncNotice(
              conn.userEmail
                ? `Connected Google account: ${conn.userEmail}`
                : 'Connected Google account successfully.'
            );
          }
          reloadSilently();
        })
        .catch((err) => {
          if (!active) return;
          const msg = err instanceof Error ? err.message : 'Google OAuth callback failed';
          setErrorMessage(msg);
          appendAuditEvent({
            eventType: 'ERROR',
            action: 'Google OAuth Connection Failed',
            module: 'integrations',
            operation: 'google.oauth.connect',
            result: 'ERROR',
            errorCode: 'OAUTH_CALLBACK_FAILED'
          });
          reloadSilently();
        })
        .finally(() => {
          if (active) setIsSyncing(false);
          window.history.replaceState({}, '', '/');
        });
    }

    return () => {
      active = false;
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
        setErrorMessage(err instanceof Error ? err.message : 'Operation failed');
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
    const topSelected = keywords
      .filter((k) => k.selected)
      .slice(0, 3)
      .map((k) => k.term)
      .join(', ');
    localWorkspace.updateCareerProfile({
      ...(cvText !== undefined ? { cvRawText: cvText } : {}),
      atsKeywords: keywords,
      targetRoles: topSelected
    });
  }, []);

  const rescanCvFromDriveInternal = useCallback(
    async (cv: CvVersion): Promise<{ count: number; warning?: string }> => {
      if (!cv.driveFileId) {
        return { count: 0, warning: 'This CV is not stored in Google Drive.' };
      }
      const file = await downloadDriveFileForAts(cv.driveFileId, cv.mimeType, cv.fileName);
      const { text, warning } = await extractTextFromCvFile(file);
      const keywords = text ? extractTop20AtsKeywords(text) : [];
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
    refresh: () => load('refresh'),
    clearSyncNotice: () => setSyncNotice(null),
    setLanguage: (language) => safeRun(() => localWorkspace.updateSettings({ language }), true),
    updateSettings: (patch) => safeRun(() => localWorkspace.updateSettings(patch), true),
    updateCareerProfile: (patch) => safeRun(() => localWorkspace.updateCareerProfile(patch)),
    scanCvFileForAts: async (file: File) => {
      const { text, warning } = await extractTextFromCvFile(file);
      const keywords = text ? extractTop20AtsKeywords(text) : [];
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
    deleteOpportunity: (id) => safeRun(() => localWorkspace.softDeleteOpportunity(id), true),
    createApplication: (input) => {
      setErrorMessage(null);
      try {
        const created = localWorkspace.createApplication(input);
        reloadSilently();
        scheduleAutoSheetSync();
        return created;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to create application');
        return null;
      }
    },
    updateApplication: (id, patch) => safeRun(() => localWorkspace.updateApplication(id, patch), true),
    deleteApplication: (id) => safeRun(() => localWorkspace.softDeleteApplication(id), true),
    createAction: (input) => safeRun(() => localWorkspace.createAction(input), true),
    updateAction: (id, patch) => safeRun(() => localWorkspace.updateAction(id, patch), true),
    deleteAction: (id) => safeRun(() => localWorkspace.softDeleteAction(id), true),
    createInterview: (input) => safeRun(() => localWorkspace.createInterview(input), true),
    updateInterview: (id, patch) => safeRun(() => localWorkspace.updateInterview(id, patch), true),
    deleteInterview: (id) => safeRun(() => localWorkspace.deleteInterview(id), true),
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
      return res;
    },
    uploadCvToDrive: async (file: File, label: string, targetFocus?: string, notes?: string) => {
      await runSyncAction(async () => {
        const { text } = await extractTextFromCvFile(file);
        const keywords = text ? extractTop20AtsKeywords(text) : [];
        const uploaded = await uploadCvFileToDrive(file);
        const isFirst = activeCvVersions.length === 0;
        localWorkspace.createCvVersion({
          label: label.trim() || file.name,
          fileName: uploaded.name,
          mimeType: uploaded.mimeType,
          source: 'google_drive_upload',
          driveFileId: uploaded.id,
          driveUrl: uploaded.webViewLink,
          targetFocus: targetFocus?.trim() || undefined,
          isPrimary: isFirst,
          notes: notes?.trim() || undefined,
          extractedKeywords: keywords.map((k) => k.term),
          atsKeywords: keywords,
          atsScannedAt: new Date().toISOString()
        });
        if (isFirst && keywords.length > 0) {
          syncProfileFromKeywords(keywords, text);
        }
        setSyncNotice(
          keywords.length > 0
            ? `Uploaded "${uploaded.name}" to Google Drive and extracted ${keywords.length} ATS keywords.`
            : `Uploaded "${uploaded.name}" to Google Drive (Career OS CVs).`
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
        await startGoogleOAuth();
      });
    },
    disconnectGoogle: async () => {
      await runSyncAction(async () => {
        const next = await disconnectGoogleAccount();
        setGoogleConnection(next);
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
        if (!conn.spreadsheetId) {
          throw new Error('Create or connect a Google Sheet first.');
        }
        const latest = localWorkspace.loadAll('init');
        const res = await pushWorkspaceToSheets(conn.spreadsheetId, latest);
        appendAuditEvent({
          eventType: 'EXPORT',
          action: 'Push Workspace to Google Sheets',
          module: 'integrations',
          operation: 'google.sheets.push',
          dataSource: 'google_sheets',
          afterMetadata: {
            opportunities: res.opportunitiesCount,
            applications: res.applicationsCount,
            actions: res.actionsCount
          }
        });
        setSyncNotice(
          `Pushed ${res.opportunitiesCount} opportunities, ${res.applicationsCount} applications, and ${res.actionsCount} actions to Google Sheets.`
        );
      });
    },
    pullFromGoogleSheets: async () => {
      await runSyncAction(async () => {
        const conn = readGoogleConnection();
        if (!conn.spreadsheetId) {
          throw new Error('Create or connect a Google Sheet first.');
        }
        const remote = await pullWorkspaceFromSheets(conn.spreadsheetId);
        const merged = localWorkspace.mergeFromRemote(remote);
        setSyncNotice(
          `Pulled & merged from Google Sheets (${merged.opportunities} opportunities, ${merged.applications} applications, ${merged.actions} actions).`
        );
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
