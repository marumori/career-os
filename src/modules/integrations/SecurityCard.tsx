import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { checkSheetAccess, isPrivate, readSheetAccess, SheetAccess } from '../../lib/google/sheetSecurity';
import { readAppLock, saveAppLock } from '../../lib/security/appLock';
import { maskEmail, readWorkspaceOwner } from '../../lib/storage/workspaceOwner';
import { hasLiveGoogleToken } from '../../lib/google/oauth';
import { DeleteEverything } from './DeleteEverything';

export function useSheetAccess(): SheetAccess | null {
  const [a, setA] = useState<SheetAccess | null>(() => readSheetAccess());
  useEffect(() => {
    const on = () => setA(readSheetAccess());
    window.addEventListener('career-os:sheet-access', on);
    return () => window.removeEventListener('career-os:sheet-access', on);
  }, []);
  return a;
}

/** Who can see and change this workspace: Sheet sharing, last editor, and the app lock. */
export const SecurityCard: React.FC = () => {
  const { data, googleConnection } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const L = (en: string, zh: string) => (isZh ? zh : en);
  const access = useSheetAccess();
  const owner = readWorkspaceOwner() ?? googleConnection.userEmail;
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lock, setLock] = useState(() => readAppLock());

  const runCheck = async () => {
    if (!googleConnection.spreadsheetId) return;
    setChecking(true);
    setError(null);
    try {
      await checkSheetAccess(googleConnection.spreadsheetId, owner);
    } catch {
      setError(L('Could not check. Sign in to Google again and retry.', '檢查唔到。請重新登入 Google 再試。'));
    } finally {
      setChecking(false);
    }
  };

  const shareUrl = googleConnection.spreadsheetUrl;
  const ok = isPrivate(access);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-emerald-50 p-2.5 text-emerald-600">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-slate-900">{L('Data security', '資料安全')}</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {L(
              'Only you should be able to open or change your job-search data.',
              '只有你本人可以睇到同修改你嘅求職資料。'
            )}
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {googleConnection.spreadsheetId && (
          <div
            className={`rounded-lg border p-3 text-xs ${
              !access ? 'border-slate-200 bg-slate-50' : ok ? 'border-emerald-200 bg-emerald-50/60' : 'border-rose-200 bg-rose-50/70'
            }`}
            data-testid="sheet-access"
          >
            <div className="flex items-start gap-2">
              {access && !ok ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              ) : (
                <CheckCircle2 className={`mt-0.5 h-4 w-4 shrink-0 ${access ? 'text-emerald-600' : 'text-slate-400'}`} />
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="font-semibold text-slate-900">
                  {!access
                    ? L('Sheet access not checked yet', '未檢查 Sheet 存取權')
                    : ok
                      ? L('Your Sheet is private to you', '你個 Sheet 只有你可以存取')
                      : L('Someone else can reach your Sheet', '有其他人可以存取你個 Sheet')}
                </div>
                {access?.anyoneWithLink && (
                  <p className="text-rose-800">{L('Anyone with the link can open it. Turn off link sharing.', '任何有連結嘅人都打得開。請關閉「知道連結的使用者」分享。')}</p>
                )}
                {access && access.others.length > 0 && (
                  <p className="text-rose-800">
                    {L('Shared with: ', '已分享畀：')}
                    {access.others.map((o) => `${o.who.includes('@') ? maskEmail(o.who) : o.who} (${o.role})`).join(', ')}
                  </p>
                )}
                {access?.modifiedByOther && (
                  <p className="text-rose-800">
                    {L('Last changed by ', '最後修改者唔係你：')}
                    {access.lastModifiedBy ? maskEmail(access.lastModifiedBy) : L('another account', '另一個帳戶')}
                    {L('. Check the version history in Google Sheets.', '。請喺 Google Sheets 睇「版本記錄」。')}
                  </p>
                )}
                {access && (
                  <p className="text-slate-500">
                    {L('Checked', '檢查時間')} {new Date(access.checkedAt).toLocaleString(isZh ? 'zh-HK' : 'en-HK', { timeZone: 'Asia/Hong_Kong' })}
                    {L(' · rechecked automatically every 6 hours', ' · 每 6 小時自動再檢查')}
                  </p>
                )}
                {error && <p className="text-rose-700">{error}</p>}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={runCheck}
                    disabled={checking || !hasLiveGoogleToken()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
                    {L('Check now', '即刻檢查')}
                  </button>
                  {access && !ok && shareUrl && (
                    <a
                      href={shareUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center rounded-lg bg-rose-600 px-3 py-1.5 font-medium text-white hover:bg-rose-700"
                    >
                      {L('Open Sheet → Share', '打開 Sheet →「共用」')}
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 text-xs">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={lock}
            disabled={!owner}
            onChange={(e) => {
              setLock(e.target.checked);
              saveAppLock(e.target.checked);
            }}
          />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 font-semibold text-slate-900">
              <Lock className="h-3.5 w-3.5" />
              {L('Lock Career OS until I sign in', '開 Career OS 要先登入 Google')}
            </span>
            <span className="mt-0.5 block text-slate-500">
              {owner
                ? L(
                    `Each new tab shows nothing until ${maskEmail(owner)} signs in. Recommended on a shared or family computer.`,
                    `每次開新分頁，要用 ${maskEmail(owner)} 登入先會顯示資料。共用或家庭電腦建議開啟。`
                  )
                : L('Connect Google first.', '請先連接 Google。')}
            </span>
          </span>
        </label>

        <details className="rounded-lg border border-slate-200 p-3 text-xs text-slate-600">
          <summary className="cursor-pointer font-medium text-slate-700">{L('How your data is protected', '你嘅資料點樣受保護')}</summary>
          <ul className="mt-2 list-disc space-y-1 pl-4 leading-relaxed">
            <li>
              <b>{L('Confidentiality', '機密性')}</b>
              {L(
                ': data stays in this browser and your own Google Drive. Career OS has no server database; the site blocks sending data anywhere except Google and the AI you chose. Google access is limited to files Career OS created (drive.file), and the sign-in token is cleared when the tab closes.',
                '：資料只存喺呢個瀏覽器同你自己嘅 Google Drive。Career OS 冇伺服器資料庫，網站亦會阻止資料傳去 Google 同你揀嘅 AI 以外嘅地方。Google 權限只限 Career OS 建立嘅檔案（drive.file），登入權杖關閉分頁就清除。'
              )}
            </li>
            <li>
              <b>{L('Integrity', '完整性')}</b>
              {L(
                ': only the Google account that owns this browser\'s data can sync it. Every change is kept in the audit log and Status History, and Career OS warns you if someone else edited the Sheet.',
                '：只有擁有呢個瀏覽器資料嘅 Google 帳戶先可以同步。每個改動都記錄喺審計紀錄同 Status History，有其他人改過 Sheet 會即刻提你。'
              )}
            </li>
            <li>
              <b>{L('Availability', '可用性')}</b>
              {L(
                ': two copies kept in step automatically (this browser and your Sheet), plus Drive backups or JSON exports whenever you make one. If this device loses data, the Sheet fills it back in.',
                '：呢個瀏覽器同你個 Sheet 會自動保持同步，另外你隨時可以備份去 Drive 或者匯出 JSON。呢部機有資料遺失，Sheet 會自動補返。'
              )}
            </li>
            <li>
              <b>{L('Limits', '限制')}</b>
              {L(
                ': anyone who can use your unlocked computer account can read browser storage, so lock your device and turn on the lock above on shared computers. Gemini runs as you: keep your Google account protected with 2-Step Verification.',
                '：任何人用到你已解鎖嘅電腦帳戶，都讀得到瀏覽器儲存，所以請鎖好部機，共用電腦要開上面嘅上鎖功能。Gemini 用你嘅身份運行，請為 Google 帳戶開啟兩步驗證。'
              )}
            </li>
          </ul>
        </details>

        <DeleteEverything />
      </div>
    </div>
  );
};
