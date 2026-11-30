import React from 'react';
import { AlertTriangle, CloudOff, LogIn, RefreshCw } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';
import { downloadText } from './CopyButton';

/**
 * One line about where data is saved and whether it reached the Google Sheet.
 * Shown on every page, because Google sign-in lasts only about an hour and the
 * user must never think changes are synced when they are not.
 */
const AREA: Record<string, [string, string]> = {
  opportunities: ['Jobs', '職位'],
  applications: ['Applications', '申請'],
  actions: ['To-dos', '待辦'],
  interviews: ['Interviews', '面試'],
  contacts: ['Contacts', '聯絡人'],
  careerEvidence: ['Career evidence', '工作成就'],
  evidenceInbox: ['Job updates', '求職動態'],
  cvVersions: ['CVs', 'CV'],
  careerProfile: ['Career profile', '職業檔案'],
  settings: ['Settings', '設定'],
  patrolLogs: ['Patrol log', '巡查紀錄']
};

/** Shown when part of the saved data could not be read, with the ways to get it back. */
const RecoveryBanner: React.FC = () => {
  const { data, recoveryIssues, dismissRecoveryIssues, sync, refresh } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const L = (en: string, zh: string) => (isZh ? zh : en);
  const areas = recoveryIssues.map((i) => (AREA[i.area] ? (isZh ? AREA[i.area][1] : AREA[i.area][0]) : i.area)).join(isZh ? '、' : ', ');
  const download = () => {
    const dump: Record<string, string | null> = {};
    for (const i of recoveryIssues) dump[i.quarantineKey] = localStorage.getItem(i.quarantineKey);
    downloadText(`career-os-damaged-data-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(dump, null, 2), 'application/json');
  };
  const btn = 'min-h-[36px] rounded-lg px-3 font-medium';
  return (
    <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-900">
      <p className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
        <span>
          {L(`Some saved data could not be read: ${areas}. Nothing was deleted: the damaged copy is kept on this device. `, `部分已儲存的資料無法讀取：${areas}。沒有任何資料被刪除，損壞的副本仍保留在此裝置。`)}
          {sync.status !== 'off'
            ? L('Get it back from your Google Sheet, or restore a backup file.', '可從你的 Google Sheet 取回，或還原備份檔。')
            : L('Restore a backup file to get it back.', '請還原備份檔取回資料。')}
        </span>
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {sync.status !== 'off' && (
          <button type="button" onClick={refresh} className={`${btn} bg-rose-600 text-white hover:bg-rose-700`}>
            {L('Get from Google Sheet', '從 Google Sheet 取回')}
          </button>
        )}
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('career-os:navigate', { detail: 'settings' }))} className={`${btn} ${sync.status !== 'off' ? 'border border-rose-300 bg-white text-rose-800' : 'bg-rose-600 text-white'}`}>
          {L('Restore a backup', '還原備份')}
        </button>
        <button type="button" onClick={download} className={`${btn} text-rose-800 underline underline-offset-2`}>
          {L('Download damaged copy', '下載損壞的副本')}
        </button>
        <button type="button" onClick={dismissRecoveryIssues} className={`${btn} text-rose-700`}>
          {L('Dismiss', '關閉')}
        </button>
      </div>
    </div>
  );
};

export const LocalWorkspaceBanner: React.FC<{ showNudge?: boolean }> = (props) => {
  const { recoveryIssues } = useWorkspace();
  return (
    <>
      {recoveryIssues.length > 0 && <RecoveryBanner />}
      <SyncLine {...props} />
    </>
  );
};

const SyncLine: React.FC<{ showNudge?: boolean }> = ({ showNudge = false }) => {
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
