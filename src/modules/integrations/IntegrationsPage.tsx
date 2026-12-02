import React, { useState } from 'react';
import {
  RefreshCw,
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  FolderPlus,
  Link2,
  Loader2,
  LogOut,
  Plug,
  ShieldCheck,
  Table2
} from 'lucide-react';
import { ImportTrackerPanel } from './ImportTrackerPanel';
import { SecurityCard } from './SecurityCard';
import { useWorkspace } from '../../hooks/useWorkspace';
import { downloadText } from '../../components/CopyButton';
import { confirmSheet } from '../../components/Feedback';

export const IntegrationsPage: React.FC = () => {
  const {
    data,
    googleConnection,
    oauthConfigured,
    isSyncing,
    syncNotice,
    clearSyncNotice,
    connectGoogle,
    disconnectGoogle,
    signOutAndClear,
    exportSnapshot,
    workspaceOwner,
    createGoogleSheet,
    bindGoogleSheet,
    pickGoogleSheet,
    pushToGoogleSheets,
    pullFromGoogleSheets,
    createDriveFolder,
    backupToGoogleDrive
  } = useWorkspace();

  const isZh = data.settings.language === 'zh-HK';
  const [sheetInput, setSheetInput] = useState('');
  const [newSheetTitle, setNewSheetTitle] = useState('Career OS Workspace');
  const [newFolderName, setNewFolderName] = useState('Career OS Backups');

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const handleBindSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheetInput.trim()) return;
    await bindGoogleSheet(sheetInput.trim());
    setSheetInput('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isZh ? '外部整合 (Google OAuth & Sync)' : 'Integrations (Google OAuth & Sync)'}
          </h1>
          <p className="text-sm text-slate-500">
            {isZh
              ? '在瀏覽器內直接以 Google 登入，連接你自己的 Google Sheets 與 Google Drive。Token 及資料不經過本站伺服器。'
              : 'Sign in with Google directly in your browser and connect your own Google Sheets and Drive. Tokens and data never pass through this site\'s server.'}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" />
          Zero-Custody
        </span>
      </div>

      <SecurityCard />

      {/* Card 1: Google Account Connection */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-indigo-50 p-2.5 text-indigo-600">
              <Plug className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isZh ? '1. Google 帳戶授權（只限瀏覽器）' : '1. Google Account (browser-only sign-in)'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? 'Google 直接把存取權杖發到你的瀏覽器分頁（約 1 小時有效，關閉分頁即清除），本站伺服器從不接觸。只要求 drive.file 權限：只能存取 Career OS 建立或你親自選擇的檔案。'
                  : 'Google issues the access token straight to this browser tab (valid ~1 hour, cleared when you close the tab); this site\'s server never sees it. Only the drive.file scope is requested: Career OS can only touch files it created or that you pick.'}
              </p>
              {googleConnection.connected && (
                <div className="mt-2 inline-flex items-center gap-2 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span>
                    {googleConnection.userName
                      ? `${googleConnection.userName} (${googleConnection.userEmail ?? ''})`
                      : googleConnection.userEmail ?? (isZh ? '已連接 Google 帳戶' : 'Google Account Connected')}
                  {workspaceOwner && (
                    <span className="block text-[11px] font-normal text-slate-500">
                      {isZh ? `此瀏覽器的資料只供 ${workspaceOwner} 使用` : `This browser's data belongs to ${workspaceOwner}`}
                    </span>
                  )}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!googleConnection.connected ? (
              <button
                type="button"
                disabled={isSyncing}
                onClick={connectGoogle}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {isSyncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plug className="h-4 w-4" />}
                <span>{isZh ? '連接 Google 帳戶' : 'Connect Google Account'}</span>
              </button>
            ) : (
              <>
              <button
                type="button"
                disabled={isSyncing}
                onClick={connectGoogle}
                className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-white px-3.5 py-2 text-xs font-medium text-indigo-700 transition hover:bg-indigo-50 disabled:opacity-50"
                title={isZh ? 'Google 每次只批出約 1 小時的瀏覽器權杖' : 'Google issues browser tokens for about 1 hour at a time'}
              >
                <Plug className="h-3.5 w-3.5" />
                <span>{isZh ? '重新登入 Google' : 'Refresh Google sign-in'}</span>
              </button>
              <button
                type="button"
                disabled={isSyncing}
                onClick={disconnectGoogle}
                className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{isZh ? '中斷連接' : 'Disconnect'}</span>
              </button>
              <button
                type="button"
                disabled={isSyncing}
                onClick={async () => {
                  const ok = await confirmSheet({
                    title: isZh ? '登出並清除此瀏覽器？' : 'Sign out and clear this browser?',
                    body: isZh
                      ? '適合公用或家人共用的電腦。會先把未同步的改動送到你的 Google Sheet，然後登出，並刪除此瀏覽器內所有 Career OS 資料。你的 Sheet 和 Drive 不受影響，下次登入可以取回。'
                      : 'For a shared or family computer. Unsynced changes are sent to your Google Sheet first, then you are signed out and every Career OS record is removed from this browser. Your Sheet and Drive are kept, so signing in again brings everything back.',
                    confirmLabel: isZh ? '登出並清除' : 'Sign out and clear',
                    danger: true
                  });
                  if (!ok) return;
                  if ((await signOutAndClear()) === 'done') return;
                  // Changes could not reach the sheet: keep them unless the user takes a backup first.
                  const keep = await confirmSheet({
                    title: isZh ? '有改動未同步到 Google Sheet' : 'Some changes are not in your Google Sheet yet',
                    body: isZh
                      ? '暫時無法同步（Google 登入可能已過期），清除會令這些改動消失。請先「登入並同步」；或下載備份檔後再清除。'
                      : 'They could not be sent (Google sign-in may have expired), so clearing now would lose them. Sign in & sync first, or download a backup file and then clear.',
                    confirmLabel: isZh ? '下載備份並清除' : 'Download backup and clear',
                    cancelLabel: isZh ? '先不要清除' : 'Keep my data',
                    danger: true
                  });
                  if (!keep) return;
                  downloadText(`career-os-backup-${new Date().toISOString().slice(0, 10)}.json`, exportSnapshot(), 'application/json');
                  await signOutAndClear(true);
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{isZh ? '登出並清除此瀏覽器' : 'Sign out and clear this browser'}</span>
              </button>
              </>
            )}
          </div>
        </div>

        {!oauthConfigured && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            <div className="font-semibold">
              {isZh
                ? '本站尚未設定 Google 登入'
                : 'Google sign-in is not configured on this site yet'}
            </div>
            <p className="mt-1 leading-relaxed">
              {isZh
                ? '營運者需在 Cloudflare Worker 的 Variables 新增 GOOGLE_CLIENT_ID（公開 Client ID，不需要 Secret），並於 Google Cloud Console 將下方網址加入 Authorized JavaScript origins：'
                : 'The operator needs to add GOOGLE_CLIENT_ID (the public client ID, no secret needed) as a Cloudflare Worker variable, and add this origin under Authorized JavaScript origins in Google Cloud Console:'}
            </p>
            <code className="mt-2 block break-all rounded bg-white/80 px-2.5 py-1.5 font-mono text-[11px] text-slate-800">
              {origin}
            </code>
          </div>
        )}
      </div>

      {/* Card 2: Google Sheets Sync */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-emerald-50 p-2.5 text-emerald-600">
              <Table2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isZh ? '2. Google Sheets 雙向同步' : '2. Google Sheets Sync'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '你的 Sheet 有 Dashboard、Tracker、To Apply、Updates、Interviews、Status History 及 Patrol Log 分頁。你或你的 AI 在 Sheet 內的改動，下次同步時會自動帶回 Career OS（開啟時及每 10 分鐘自動同步）。'
                  : 'Your sheet has Dashboard, Tracker, To Apply, Updates, Interviews, Status History and Patrol Log tabs. Edits you or your AI make in the sheet come back into Career OS on the next sync (automatic on open and every 10 minutes).'}
              </p>
            </div>
          </div>
          {googleConnection.spreadsheetUrl && (
            <a
              href={googleConnection.spreadsheetUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-slate-50"
            >
              <span>{googleConnection.spreadsheetTitle ?? 'Open Sheet'}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 [&>*]:min-w-0">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="text-xs font-semibold text-slate-800">
              {isZh
                ? '一鍵建立或自動連接你的 Career OS Google Sheet'
                : 'Auto-Connect or Create Your Career OS Sheet'}
            </div>
            <div className="mt-2 flex gap-2">
              <input
                type="text"
                value={newSheetTitle}
                onChange={(e) => setNewSheetTitle(e.target.value)}
                disabled={!googleConnection.connected || isSyncing}
                className="w-0 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs disabled:bg-slate-100"
                placeholder="Career OS Workspace"
              />
              <button
                type="button"
                disabled={!googleConnection.connected || isSyncing}
                onClick={() => createGoogleSheet(newSheetTitle)}
                className="shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
              >
                {isZh ? '自動連接 / 建立' : 'Connect / Create'}
              </button>
            </div>
          </div>

          <form onSubmit={handleBindSheet} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="text-xs font-semibold text-slate-800">
              {isZh ? '或連結現有的 Google Sheet URL / ID' : 'Or Bind an Existing Sheet URL / ID'}
            </div>
            <div className="mt-2 flex gap-2">
              <input
                type="text"
                value={sheetInput}
                onChange={(e) => setSheetInput(e.target.value)}
                disabled={!googleConnection.connected || isSyncing}
                className="w-0 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs disabled:bg-slate-100"
                placeholder="https://docs.google.com/spreadsheets/d/..."
              />
              <button
                type="submit"
                disabled={!googleConnection.connected || isSyncing || !sheetInput.trim()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span>{isZh ? '連結' : 'Bind'}</span>
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!googleConnection.connected || isSyncing}
                onClick={pickGoogleSheet}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-40"
              >
                {isZh ? '從 Google Drive 選擇現有 Sheet' : 'Pick an existing Sheet from Drive'}
              </button>
              <span className="text-[11px] text-slate-500">
                {isZh
                  ? '為保障私隱，Career OS 只能看到你親自揀選的 Sheet。'
                  : 'For privacy, Career OS can only see Sheets you pick yourself.'}
              </span>
            </div>
          </form>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="text-xs text-slate-500">
            {googleConnection.lastSyncAt
              ? `${isZh ? '最後同步' : 'Last Sync'}: ${new Date(googleConnection.lastSyncAt).toLocaleString()}`
              : isZh
                ? '尚未執行同步'
                : 'Not synced yet'}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!googleConnection.connected || !googleConnection.spreadsheetId || isSyncing}
              onClick={pushToGoogleSheets}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-40"
            >
              {isSyncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>{isZh ? '立即同步' : 'Sync now'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Card 3: Google Drive Snapshot Backup */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-sky-50 p-2.5 text-sky-600">
              <CloudUpload className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isZh ? '3. Google Drive JSON 快照備份' : '3. Google Drive Snapshot Backups'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '一鍵將完整 Workspace JSON 備份到你的專屬 Google Drive 資料夾。'
                  : 'Upload timestamped full Workspace JSON snapshots into your dedicated Google Drive folder.'}
              </p>
            </div>
          </div>
          {googleConnection.driveFolderUrl && (
            <a
              href={googleConnection.driveFolderUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-sky-600 hover:bg-slate-50"
            >
              <span>{googleConnection.driveFolderName ?? 'Open Drive Folder'}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {!googleConnection.driveFolderId && (
              <>
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  disabled={!googleConnection.connected || isSyncing}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs disabled:bg-slate-100"
                />
                <button
                  type="button"
                  disabled={!googleConnection.connected || isSyncing}
                  onClick={() => createDriveFolder(newFolderName)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  <span>{isZh ? '建立備份資料夾' : 'Create Backup Folder'}</span>
                </button>
              </>
            )}
            {googleConnection.lastBackupAt && (
              <span className="text-xs text-slate-500">
                {isZh ? '最後備份' : 'Last Backup'}:{' '}
                {new Date(googleConnection.lastBackupAt).toLocaleString()}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={!googleConnection.connected || isSyncing}
            onClick={backupToGoogleDrive}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-40"
          >
            {isSyncing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CloudUpload className="h-3.5 w-3.5" />
            )}
            <span>{isZh ? '立即備份至 Google Drive' : 'Backup Snapshot to Drive'}</span>
          </button>
        </div>
      </div>

      <ImportTrackerPanel />
    </div>
  );
};
