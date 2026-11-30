import React from 'react';
import { CloudOff, RefreshCw } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';

/**
 * One slim line about where data is saved. Connected: a quiet sync status.
 * Not connected: a short nudge with one button, instead of a wall of text.
 */
export const LocalWorkspaceBanner: React.FC = () => {
  const { data, googleConnection, isSyncing, oauthConfigured } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const L = (en: string, zh: string) => (isZh ? zh : en);
  const open = (id: string) => window.dispatchEvent(new CustomEvent('career-os:navigate', { detail: id }));

  if (googleConnection.connected && googleConnection.sheetsConnected) {
    return (
      <div className="mb-3 flex items-center gap-1.5 text-[11px] text-slate-400">
        <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin text-indigo-500' : 'text-emerald-500'}`} />
        <span>
          {L('Saved to your Google Sheet', '已同步到你的 Google Sheet')}
          {googleConnection.lastSyncAt &&
            ` · ${new Date(googleConnection.lastSyncAt).toLocaleTimeString(isZh ? 'zh-HK' : 'en-GB', { hour: '2-digit', minute: '2-digit' })}`}
        </span>
      </div>
    );
  }

  if (!oauthConfigured) {
    return (
      <div className="mb-3 flex items-center gap-1.5 text-[11px] text-slate-400">
        <CloudOff className="h-3 w-3" />
        <span>{L('Saved on this device only', '只儲存在此裝置')}</span>
      </div>
    );
  }

  return (
    <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900">
      <span className="flex min-w-0 items-center gap-2">
        <CloudOff className="h-4 w-4 shrink-0 text-amber-600" />
        <span className="truncate sm:whitespace-normal">
          {L('Only saved in this browser. Connect Google to keep a copy in your own Drive.', '目前只存在此瀏覽器。連接 Google，在你自己的 Drive 保留副本。')}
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
