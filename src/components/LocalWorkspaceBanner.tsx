import React from 'react';
import { AlertTriangle, CloudOff, LogIn, RefreshCw } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';

/**
 * One line about where data is saved and whether it reached the Google Sheet.
 * Shown on every page, because Google sign-in lasts only about an hour and the
 * user must never think changes are synced when they are not.
 */
export const LocalWorkspaceBanner: React.FC<{ showNudge?: boolean }> = ({ showNudge = false }) => {
  const { data, googleConnection, oauthConfigured, sync, reconnectAndSync, refresh } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const L = (en: string, zh: string) => (isZh ? zh : en);
  const open = (id: string) => window.dispatchEvent(new CustomEvent('career-os:navigate', { detail: id }));
  const time = (iso: string | null) =>
    iso ? new Date(iso).toLocaleTimeString(isZh ? 'zh-HK' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) : null;
  const lastOk = time(sync.health.lastOkAt ?? googleConnection.lastSyncAt);
  const since = lastOk ? L(` Last synced ${lastOk}.`, `最後同步 ${lastOk}。`) : '';

  if (sync.status === 'needs-signin') {
    return (
      <div role="status" className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        <span className="flex min-w-0 items-center gap-2">
          <LogIn className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            {sync.health.pending
              ? L('Changes not synced to your Google Sheet yet: Google sign-in has expired.', '有改動未同步到 Google Sheet：Google 登入已過期。')
              : L('Google sign-in has expired, so your sheet is not being checked.', 'Google 登入已過期，暫停檢查你的 Sheet。')}
            {since}
          </span>
        </span>
        <button
          type="button"
          onClick={() => void reconnectAndSync()}
          className="min-h-[36px] shrink-0 rounded-lg bg-amber-600 px-3 font-medium text-white hover:bg-amber-700"
        >
          {L('Sign in & sync', '登入並同步')}
        </button>
      </div>
    );
  }

  if (sync.status === 'error') {
    return (
      <div role="alert" className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
        <span className="flex min-w-0 items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>
            {L('Google Sheet sync failed', 'Google Sheet 同步失敗')}: {sync.health.lastError}.{since}{' '}
            {L('Your data is safe on this device.', '資料仍安全儲存在此裝置。')}
          </span>
        </span>
        <button
          type="button"
          onClick={refresh}
          className="min-h-[36px] shrink-0 rounded-lg bg-rose-600 px-3 font-medium text-white hover:bg-rose-700"
        >
          {L('Try again', '再試')}
        </button>
      </div>
    );
  }

  if (sync.status !== 'off') {
    const label =
      sync.status === 'syncing'
        ? L('Syncing with your Google Sheet…', '正在與 Google Sheet 同步…')
        : sync.status === 'pending'
          ? L('Changes waiting to sync…', '有改動等待同步…')
          : L(`Synced to your Google Sheet${lastOk ? ` · ${lastOk}` : ''}`, `已同步到你的 Google Sheet${lastOk ? ` · ${lastOk}` : ''}`);
    return (
      <div role="status" className="mb-3 flex items-center gap-1.5 text-[11px] text-slate-400">
        <RefreshCw className={`h-3 w-3 ${sync.status === 'syncing' ? 'animate-spin text-indigo-500' : sync.status === 'pending' ? 'text-amber-500' : 'text-emerald-500'}`} />
        <span>{label}</span>
      </div>
    );
  }

  if (!oauthConfigured || !showNudge) {
    return (
      <div className="mb-3 flex items-center gap-1.5 text-[11px] text-slate-400">
        <CloudOff className="h-3 w-3" />
        <span>{L('Saved in this browser only. Export a backup in Settings.', '只儲存在此瀏覽器。可在「設定」匯出備份。')}</span>
      </div>
    );
  }

  return (
    <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900">
      <span className="flex min-w-0 items-center gap-2">
        <CloudOff className="h-4 w-4 shrink-0 text-amber-600" />
        <span className="truncate sm:whitespace-normal">
          {L('Only saved in this browser. Clearing browser data deletes it. Connect Google to keep a copy in your own Drive.', '目前只存在此瀏覽器，清除瀏覽器資料會一併刪除。連接 Google，在你自己的 Drive 保留副本。')}
        </span>
      </span>
      <button
        type="button"
        onClick={() => open('integrations')}
        className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1 font-medium text-white hover:bg-amber-700"
      >
        {L('Connect', '連接')}
      </button>
    </div>
  );
};
