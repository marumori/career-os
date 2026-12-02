import { dismissRecoveryIssues, localWorkspace, readRecoveryIssues } from '../storage/localWorkspace';
import { appendAuditEvent, mergeAuditLogs } from '../audit/auditService';
import { readAutoApplyUpdates } from '../updates/updates';
import { saveLastPatrol } from '../patrol/patrolStatus';
import { readSheetChanges, SheetChangedError, writeWorkspaceToSheets } from './sheetsSync';

export type SyncSummary = {
  sheetEdits: number;
  newUpdates: number;
  autoApplied: number;
  applications: number;
};

/**
 * Two-way sync with the user's Career OS Sheet: read what changed in the sheet
 * (by the user or their AI patrol), merge it locally, optionally auto-apply
 * matched updates, then write the merged result back in place.
 */
async function syncOnce(spreadsheetId: string): Promise<SyncSummary> {
  const local = localWorkspace.loadAll();
  const changes = await readSheetChanges(spreadsheetId, local, (snap) => {
    const renamed = localWorkspace.resolveIdClashes(snap);
    return Object.keys(renamed).length ? localWorkspace.loadAll() : undefined;
  });
  localWorkspace.mergeFromRemote(changes);
  saveLastPatrol(changes.lastPatrol);
  mergeAuditLogs(changes.audit);
  let autoApplied = 0;
  if (readAutoApplyUpdates()) {
    const apps = localWorkspace.loadAll().applications;
    for (const u of changes.newUpdates) {
      const app = apps.find((a) => a.id === u.matchedApplicationId && !a.deletedAt);
      if (!app || !u.suggestedStatus || u.suggestedStatus === app.status) continue;
      localWorkspace.updateApplication(app.id, { status: u.suggestedStatus }, true, 'sync');
      localWorkspace.updateEvidenceInboxItem(u.id, {
        status: 'Confirmed',
        autoApplied: true,
        previousStatus: app.status,
        confirmedAt: new Date().toISOString()
      }, 'sync');
      autoApplied++;
    }
  }
  const merged = localWorkspace.loadAll();
  const res = await writeWorkspaceToSheets(spreadsheetId, merged, changes.history, changes.fingerprint, changes.audit);
  // The sheet keeps a full copy of the workspace, so anything that could not be
  // read on this device has now been filled back in from it.
  const recovered = readRecoveryIssues();
  if (recovered.length) {
    dismissRecoveryIssues();
    appendAuditEvent({ eventType: 'RESTORE', actor: 'sync', action: 'Recovered unreadable data from Google Sheet', module: 'sync-audit', operation: 'sync.recover', afterMetadata: { areas: recovered.map((i) => i.area) } });
  }
  return { sheetEdits: changes.sheetEdits, newUpdates: changes.newUpdates.length, autoApplied, applications: res.applicationsCount };
}

/**
 * If the sheet changes while we sync (the AI patrol appends a row), the write
 * is abandoned before touching anything and the whole sync runs again.
 */
export async function syncWithSheet(spreadsheetId: string): Promise<SyncSummary> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await syncOnce(spreadsheetId);
    } catch (err) {
      if (!(err instanceof SheetChangedError) || attempt >= 2) throw err;
    }
  }
}

