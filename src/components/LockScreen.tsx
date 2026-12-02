import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';
import { maskEmail } from '../lib/storage/workspaceOwner';

/** Shown instead of the app while the app lock is on and this tab has not signed in. */
export const LockScreen: React.FC<{ owner: string }> = ({ owner }) => {
  const { data, reconnectAndSync, errorMessage } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
          <Lock className="h-5 w-5" />
        </span>
        <h1 className="keep-mobile mt-3 text-lg font-semibold text-slate-900">{isZh ? 'Career OS 已上鎖' : 'Career OS is locked'}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {isZh ? `請用 ${maskEmail(owner)} 登入 Google 解鎖。` : `Sign in to Google as ${maskEmail(owner)} to unlock.`}
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await reconnectAndSync();
            } finally {
              setBusy(false);
            }
          }}
          className="mt-4 w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {busy ? (isZh ? '登入中…' : 'Signing in…') : isZh ? '用 Google 登入解鎖' : 'Sign in with Google to unlock'}
        </button>
        {errorMessage && <p className="mt-3 text-xs text-rose-700">{errorMessage}</p>}
      </div>
    </div>
  );
};
