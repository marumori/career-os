import React, { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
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
import { useWorkspace } from '../../hooks/useWorkspace';
import { getOAuthRedirectUri } from '../../lib/google/oauth';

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
    createGoogleSheet,
    bindGoogleSheet,
    pushToGoogleSheets,
    pullFromGoogleSheets,
    createDriveFolder,
    backupToGoogleDrive
  } = useWorkspace();

  const isZh = data.settings.language === 'zh-HK';
  const [sheetInput, setSheetInput] = useState('');
  const [newSheetTitle, setNewSheetTitle] = useState('Career OS Workspace');
  const [newFolderName, setNewFolderName] = useState('Career OS Backups');

  const redirectUri = getOAuthRedirectUri();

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
              ? 'Phase 2 — 透過 Zero-Custody OAuth PKCE 連接個人 Google Sheets 與 Google Drive。'
              : 'Phase 2 — Connect your personal Google Sheets and Google Drive via Zero-Custody OAuth PKCE.'}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" />
          Zero-Custody PKCE
        </span>
      </div>

      {syncNotice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{syncNotice}</span>
          </div>
          <button
            type="button"
            onClick={clearSyncNotice}
            className="text-xs font-medium text-emerald-700 hover:underline"
          >
            {isZh ? '關閉' : 'Dismiss'}
          </button>
        </div>
      )}

      {/* Card 1: Google Account Connection */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-indigo-50 p-2.5 text-indigo-600">
              <Plug className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isZh ? '1. Google 帳戶授權 (OAuth 2.0 + PKCE)' : '1. Google Account (OAuth 2.0 + PKCE)'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '存取權杖僅存於你的瀏覽器本機，Cloudflare Worker 不會儲存任何個人資料或 Token。'
                  : 'Access tokens stay only in your browser. Cloudflare Workers never stores your data or tokens.'}
              </p>
              {googleConnection.connected && (
                <div className="mt-2 inline-flex items-center gap-2 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span>
                    {googleConnection.userName
                      ? `${googleConnection.userName} (${googleConnection.userEmail ?? ''})`
                      : googleConnection.userEmail ?? (isZh ? '已連接 Google 帳戶' : 'Google Account Connected')}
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
              <button
                type="button"
                disabled={isSyncing}
                onClick={disconnectGoogle}
                className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{isZh ? '中斷連接' : 'Disconnect'}</span>
              </button>
            )}
          </div>
        </div>

        {!oauthConfigured && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            <div className="font-semibold">
              {isZh
                ? '尚未於 Cloudflare 設定 Google OAuth Secrets'
                : 'Google OAuth Secrets Not Configured Yet on Cloudflare'}
            </div>
            <p className="mt-1 leading-relaxed">
              {isZh
                ? '請在 Cloudflare Worker 的 Settings → Variables and Secrets 新增 GOOGLE_CLIENT_ID 與 GOOGLE_CLIENT_SECRET，並於 Google Cloud Console 將下方網址加入 Authorized redirect URIs：'
                : 'Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Cloudflare Worker Settings -> Variables and Secrets, and add this URL to Authorized redirect URIs in Google Cloud Console:'}
            </p>
            <code className="mt-2 block break-all rounded bg-white/80 px-2.5 py-1.5 font-mono text-[11px] text-slate-800">
              {redirectUri}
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
                  ? '同步 Opportunities、Applications、Actions、Settings 與 AuditLogs 分頁。Pull 會按最新 updatedAt 自動合併，不覆蓋較新紀錄。'
                  : 'Syncs Opportunities, Applications, Actions, Settings, and AuditLogs tabs. Pull merges safely by newest updatedAt.'}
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

        <div className="mt-4 grid gap-4 md:grid-cols-2">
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
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs disabled:bg-slate-100"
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
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs disabled:bg-slate-100"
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
                <ArrowUpFromLine className="h-3.5 w-3.5" />
              )}
              <span>{isZh ? '上傳至 Google Sheets (Push)' : 'Push to Google Sheets'}</span>
            </button>
            <button
              type="button"
              disabled={!googleConnection.connected || !googleConnection.spreadsheetId || isSyncing}
              onClick={pullFromGoogleSheets}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              {isSyncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowDownToLine className="h-3.5 w-3.5" />
              )}
              <span>{isZh ? '從 Google Sheets 拉取合併 (Pull)' : 'Pull & Merge from Sheets'}</span>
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
    </div>
  );
};
