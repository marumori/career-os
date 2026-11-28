import React from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';

export const LocalWorkspaceBanner: React.FC = () => {
  const { t, data, googleConnection } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';

  if (googleConnection.connected && googleConnection.sheetsConnected) {
    return (
      <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-emerald-950">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <span className="font-semibold">
                {isZh ? '已連接 Google Sheets 同步：' : 'Google Sheets Connected: '}
              </span>
              {googleConnection.spreadsheetTitle ?? 'Career OS Workspace'}
              {googleConnection.lastSyncAt && (
                <span className="ml-2 text-xs text-emerald-700">
                  ({isZh ? '最後同步' : 'Last sync'}:{' '}
                  {new Date(googleConnection.lastSyncAt).toLocaleTimeString()})
                </span>
              )}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
            <ShieldCheck className="h-3.5 w-3.5" />
            {t.localWarning.badge}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-amber-950">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div className="text-xs leading-relaxed sm:text-sm">
            <span className="font-semibold">{t.localWarning.title}：</span>
            <span>{t.localWarning.body}</span>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
          <ShieldCheck className="h-3.5 w-3.5" />
          {t.localWarning.badge}
        </span>
      </div>
    </div>
  );
};
