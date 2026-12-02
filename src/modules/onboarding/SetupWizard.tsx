import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  CheckCircle2,
  FileText,
  Smartphone,
  Linkedin,
  Loader2,
  Lock,
  Plug,
  Sparkles,
  Target,
  X,
  ShieldCheck,
  FileUp,
} from 'lucide-react';
import { ModuleId } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';
import { AiSettingsPanel } from '../ai/AiSettingsPanel';
import { ACCEPTED_CV_TYPES, convertCvToMarkdown } from '../../lib/cv/toMarkdown';
import { extractTop20AtsKeywords } from '../../lib/ats/atsEngine';

export const ONBOARDED_KEY = 'career_os_v5_onboarded';

export function isOnboarded(): boolean {
  try {
    return localStorage.getItem(ONBOARDED_KEY) === '1';
  } catch {
    return true;
  }
}

export function markOnboarded(): void {
  try {
    localStorage.setItem(ONBOARDED_KEY, '1');
  } catch {
    // ignore
  }
}

type StepId = 'welcome' | 'google' | 'linkedin' | 'ai' | 'cv' | 'ats' | 'prefs' | 'done';
const ALL_STEPS: StepId[] = ['welcome', 'cv', 'ats', 'google', 'prefs', 'ai', 'linkedin', 'done'];

export const SetupWizard: React.FC<{ onClose: () => void; onNavigate: (m: ModuleId) => void }> = ({ onClose, onNavigate }) => {
  const {
    data,
    googleConnection,
    oauthConfigured,
    isSyncing,
    errorMessage,
    primaryCv,
    activeAtsKeywords,
    connectGoogle,
    addCvFromFile,
    saveCvMarkdown,
    updateCareerProfile,
    toggleAtsKeyword,
    setLanguage
  } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  // Phone-first order: the CV is what unlocks value, so it comes first. Google is skipped when this site has no sign-in set up.
  const STEPS = useMemo(() => ALL_STEPS.filter((x) => x !== 'google' || oauthConfigured), [oauthConfigured]);
  const [step, setStep] = useState<StepId>('welcome');
  const idx = STEPS.indexOf(step);

  const [linkedinUrl, setLinkedinUrl] = useState(data.careerProfile.linkedinUrl);
  const [liBusy, setLiBusy] = useState(false);
  const [liMsg, setLiMsg] = useState<string | null>(null);
  const [cvWarning, setCvWarning] = useState<string | null>(null);
  const [cvEdit, setCvEdit] = useState<string | null>(null);
  const [customTerms, setCustomTerms] = useState(data.careerProfile.customAtsTerms ?? '');
  const [prefs, setPrefs] = useState(() => ({
    targetRoles: data.careerProfile.targetRoles,
    preferredLocation: data.careerProfile.preferredLocation || 'Hong Kong',
    minSalaryHkd: data.careerProfile.patrolGates.minSalaryHkd,
    minAnnualLeaveDays: data.careerProfile.patrolGates.minAnnualLeaveDays,
    excludedTitles: data.careerProfile.patrolGates.excludedTitles,
    excludedCompanies: data.careerProfile.patrolGates.excludedCompanies
  }));
  const cvInput = useRef<HTMLInputElement | null>(null);
  const liInput = useRef<HTMLInputElement | null>(null);

  const go = (d: 1 | -1) => setStep(STEPS[Math.min(STEPS.length - 1, Math.max(0, idx + d))]);

  const finish = (target?: ModuleId) => {
    markOnboarded();
    onClose();
    if (target) onNavigate(target);
  };

  const saveLinkedIn = async (file?: File | null) => {
    setLiMsg(null);
    let md: string | undefined;
    if (file) {
      setLiBusy(true);
      try {
        md = (await convertCvToMarkdown(file)).markdown;
      } catch (err) {
        setLiMsg(err instanceof Error ? err.message : 'Could not read the file.');
      } finally {
        setLiBusy(false);
      }
    }
    updateCareerProfile({
      linkedinUrl: linkedinUrl.trim(),
      ...(md ? { linkedinProfileMarkdown: md } : {})
    });
    if (md) setLiMsg(isZh ? `已讀取 LinkedIn PDF（約 ${md.length.toLocaleString()} 字），只存在此裝置。` : `Read your LinkedIn PDF (${md.length.toLocaleString()} characters). Stored on this device only.`);
  };

  const onCvFile = async (file: File | null) => {
    if (!file) return;
    setCvWarning(null);
    const res = await addCvFromFile(file, { makePrimary: true });
    if (res.warning) setCvWarning(res.warning);
    if (res.cv) setCvEdit(res.cv.markdown ?? '');
  };

  const rescanWithTerms = async () => {
    updateCareerProfile({ customAtsTerms: customTerms });
    if (primaryCv?.markdown) {
      // saveCvMarkdown rescans using the saved custom terms
      await saveCvMarkdown(primaryCv.id, primaryCv.markdown);
    }
  };

  const savePrefs = () => {
    updateCareerProfile({
      targetRoles: prefs.targetRoles,
      preferredLocation: prefs.preferredLocation,
      patrolGates: {
        ...data.careerProfile.patrolGates,
        minSalaryHkd: prefs.minSalaryHkd,
        minAnnualLeaveDays: prefs.minAnnualLeaveDays,
        excludedTitles: prefs.excludedTitles,
        excludedCompanies: prefs.excludedCompanies
      }
    });
  };

  const previewKeywords = useMemo(
    () => (cvEdit && cvEdit !== primaryCv?.markdown ? extractTop20AtsKeywords(cvEdit, customTerms) : null),
    [cvEdit, primaryCv?.markdown, customTerms]
  );

  const StepIcon = { welcome: Lock, google: Plug, linkedin: Linkedin, ai: Bot, cv: FileText, ats: Sparkles, prefs: Target, done: CheckCircle2 }[step];
  const titles: Record<StepId, [string, string]> = {
    welcome: ['Welcome to Career OS', '歡迎使用 Career OS'],
    google: ['Connect your Google account', '連接你的 Google 帳戶'],
    linkedin: ['Add your LinkedIn', '加入你的 LinkedIn'],
    ai: ['Your AI assistant', '你嘅 AI 助手'],
    cv: ['Upload your CV', '上傳你的 CV'],
    ats: ['Your top 20 CV keywords', '你 CV 的 20 個關鍵字'],
    prefs: ['What are you looking for?', '你在找甚麼工作？'],
    done: ['You are all set', '設定完成']
  };

  const input = (label: string, value: string, onChange: (v: string) => void, ph = '', numeric = false) => (
    <label className="block text-xs font-medium text-slate-700">
      {label}
      <input
        type="text"
        inputMode={numeric ? 'numeric' : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={ph}
        className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
      />
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 flex animate-fade items-stretch justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="flex max-h-full w-full max-w-2xl flex-col overflow-hidden bg-white shadow-2xl sm:animate-dialog sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))] sm:pt-2">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            {STEPS.slice(1, -1).map((s, i) => (
              <span
                key={s}
                className={`h-1.5 w-6 rounded-full ${i + 1 <= idx ? 'bg-indigo-500' : 'bg-slate-200'}`}
              />
            ))}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setLanguage(isZh ? 'en' : 'zh-HK')}
              className="min-h-[44px] px-2 text-sm font-medium text-slate-600 hover:text-indigo-700"
            >
              {isZh ? 'English' : '中文'}
            </button>
            <button type="button" onClick={() => finish()} aria-label={isZh ? '關閉' : 'Close'} className="flex h-11 w-11 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          <div className="mb-4 flex items-center gap-3">
            <div className="rounded-xl bg-indigo-50 p-2.5 text-indigo-600">
              <StepIcon className="h-5 w-5" />
            </div>
            <div>
              {step !== 'welcome' && step !== 'done' && (
                <p className="text-xs font-medium text-indigo-600">
                  {isZh ? `第 ${idx} / ${STEPS.length - 2} 步` : `Step ${idx} of ${STEPS.length - 2}`}
                  {['ats', 'prefs', 'ai', 'linkedin'].includes(step) && <span className="text-slate-400">{isZh ? ' · 可以略過，之後再改' : ' · optional, change it later'}</span>}
                </p>
              )}
              <h2 className="text-lg font-bold text-slate-900">{titles[step][isZh ? 1 : 0]}</h2>
            </div>
          </div>

          {errorMessage && step !== 'welcome' && oauthConfigured && (
            <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">{errorMessage}</div>
          )}

          {step === 'welcome' && (
            <div className="space-y-4 text-sm text-slate-700">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                {isZh ? '你的資料只存在你自己的 Google Drive' : 'Your data stays in your own Google Drive'}
              </span>
              <h3 className="text-2xl font-bold leading-tight tracking-tight text-slate-900 sm:text-3xl">
                {isZh ? '找工作，由一個清晰的儀表板開始。' : 'Your whole job search, in one clear dashboard.'}
              </h3>
              <p className="text-slate-600">
                {isZh
                  ? '把 LinkedIn 職位帶回來並計算 ATS 分數，按職位改寫 CV，追蹤每個申請，再讓你自己的 AI 每日幫你檢查求職郵件。'
                  : 'Bring LinkedIn jobs back with an ATS score, tailor your CV to each one, track every application, and let your own AI check your job emails daily.'}
              </p>
              <ol className="grid gap-2 sm:grid-cols-3">
                {[
                  [isZh ? '上傳 CV' : 'Upload your CV', isZh ? '約 2 分鐘' : 'about 2 minutes'],
                  [isZh ? '找職位、改寫 CV' : 'Find jobs, tailor CV', isZh ? '每次搜尋' : 'each search'],
                  [isZh ? '追蹤申請、自動跟進' : 'Track and automate', isZh ? '每日' : 'every day']
                ].map(([title, when], i) => (
                  <li key={title} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">{i + 1}</div>
                    <div className="mt-2 text-sm font-semibold text-slate-900">{title}</div>
                    <div className="text-[11px] text-slate-500">{when}</div>
                  </li>
                ))}
              </ol>
              <ul className="space-y-1.5 text-xs text-slate-600">
                {[
                  isZh ? '本站沒有資料庫，你的 CV 及求職紀錄從不經過我們的伺服器。' : 'No database here. Your CV and records never pass through our server.',
                  isZh ? '用你自己的 Google Gemini，香港可直接使用。' : 'You use your own Google Gemini, which works in Hong Kong.'
                ].map((x) => (
                  <li key={x} className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>{x}</span>
                  </li>
                ))}
              </ul>
              <div className="flex gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                <Smartphone className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {isZh
                    ? '用手機就可以完成，約 2 分鐘。之後可以「加至主畫面」，像 App 一樣打開。'
                    : 'You can do all of this on your phone in about 2 minutes. Then use "Add to Home Screen" to open it like an app.'}
                </span>
              </div>
            </div>
          )}

          {step === 'google' && (
            <div className="space-y-3 text-sm text-slate-700">
              <p>
                {isZh
                  ? 'Career OS 會在你的 Google Drive 建立一個「Career OS Workspace」Sheet 及 CV 資料夾，作為你的雲端資料庫，讓手機及電腦同步。'
                  : 'Career OS creates a "Career OS Workspace" Sheet and a CV folder in your own Google Drive. That is your cloud copy, so your phone and laptop stay in sync.'}
              </p>
              <p className="text-xs text-slate-500">
                {isZh
                  ? 'Career OS 只能打開它自己建立或你親自揀選的檔案，看不到你 Drive 其他內容。'
                  : 'Career OS can only open files it created or that you pick, never the rest of your Drive.'}
              </p>
              {googleConnection.connected ? (
                <div className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                  ✓ {googleConnection.userEmail ?? 'Google'} {googleConnection.spreadsheetTitle ? `· ${googleConnection.spreadsheetTitle}` : ''}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isSyncing || !oauthConfigured}
                  onClick={connectGoogle}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {isSyncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plug className="h-4 w-4" />}
                  {isZh ? '用 Google 登入' : 'Sign in with Google'}
                </button>
              )}
              {!oauthConfigured && (
                <p className="text-xs text-amber-700">
                  {isZh ? '本站尚未設定 Google 登入，你可以先跳過，只用本機模式。' : 'Google sign-in is not configured on this site yet. You can skip and use local-only mode.'}
                </p>
              )}
            </div>
          )}

          {step === 'linkedin' && (
            <div className="space-y-3 text-sm text-slate-700">
              {input(isZh ? 'LinkedIn 個人檔案網址' : 'LinkedIn profile URL', linkedinUrl, setLinkedinUrl, 'https://www.linkedin.com/in/…')}
              <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                <div className="font-medium text-slate-800">{isZh ? '選填：上傳 LinkedIn「Save to PDF」' : 'Optional: upload LinkedIn\'s "Save to PDF"'}</div>
                <p className="mt-1">
                  {isZh
                    ? 'LinkedIn 不允許外部程式讀取個人檔案。在你的 LinkedIn 檔案按「More → Save to PDF」，上傳後 CV 審閱會核對 CV 與 LinkedIn 是否一致。'
                    : 'LinkedIn does not let outside apps read profiles. On your profile click "More → Save to PDF" and upload it here, so the CV review can check your CV matches LinkedIn.'}
                </p>
                <label className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/50 px-4 py-3 text-sm font-semibold text-indigo-700 active:bg-indigo-100">
                  <FileUp className="h-5 w-5" />
                  <span className="truncate">{isZh ? '選擇 LinkedIn PDF' : 'Choose LinkedIn PDF'}</span>
                  <input
                    ref={liInput}
                    type="file"
                    accept=".pdf"
                    onChange={(e) => saveLinkedIn(e.target.files?.[0] ?? null)}
                    className="sr-only"
                  />
                </label>
                {liBusy && <Loader2 className="mt-2 h-4 w-4 animate-spin text-indigo-600" />}
                {liMsg && <p className="mt-2 text-emerald-700">{liMsg}</p>}
              </div>
              <p className="text-xs text-slate-500">
                {isZh
                  ? 'LinkedIn 職位搜尋會在你自己已登入的瀏覽器打開，再用一個書籤按鈕把結果帶回儀表板，全程不經本站伺服器。設定完成後，「職位」頁會一步步教你加入這個按鈕。'
                  : 'LinkedIn job search opens in your own signed-in browser, and one bookmark button brings the results back, never through this site’s server. After setup, the Jobs page shows you step by step how to add that button.'}
              </p>
            </div>
          )}

          {step === 'ai' && (
            <div className="space-y-3 text-sm text-slate-700">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                <div className="font-semibold text-emerald-900">{isZh ? '預設：用你 Google 帳戶的 Gemini，免費' : 'Default: use Gemini with your Google account, free'}</div>
                <p className="mt-1 text-xs leading-relaxed text-emerald-900/80">
                  {isZh
                    ? 'Career OS 會幫你準備好問題，你按「複製」再貼到 Gemini，然後把答案貼回來。呢一步唔使設定，直接撳「下一步」。'
                    : 'Career OS writes the question for you. Tap Copy, paste it into Gemini, then paste the answer back. Nothing to set up here, just tap Next.'}
                </p>
              </div>
              <p className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
                {isZh
                  ? '想 Gemini 每日自動幫你睇求職郵件同搵新職位？完成精靈之後撳「設定每日自動巡檢」，跟住 5 步做，大約 3 分鐘。'
                  : 'Want Gemini to check your job emails and find new jobs every day? After this setup, tap "Set up the daily patrol" and follow 5 steps (about 3 minutes).'}
              </p>
              <details className="rounded-xl border border-slate-200 p-3">
                <summary className="min-h-[44px] cursor-pointer py-2 text-sm font-medium text-slate-700">
                  {isZh ? '進階：讓 Career OS 直接幫你問 AI（需要 API Key，香港暫不可用）' : 'Advanced: let Career OS ask the AI directly (needs an API key; not available in Hong Kong yet)'}
                </summary>
                <div className="mt-2">
                  <AiSettingsPanel isZh={isZh} />
                </div>
              </details>
            </div>
          )}

          {step === 'cv' && (
            <div className="space-y-3 text-sm text-slate-700">
              <p>
                {isZh
                  ? '支援 PDF 或 Word。CV 只在你的手機或電腦內讀取，不會上傳到我們的伺服器。'
                  : 'PDF or Word. Your CV is read on your own phone or computer and never uploaded to our server.'}
              </p>
              <label className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/50 px-4 py-3 text-sm font-semibold text-indigo-700 active:bg-indigo-100">
                <FileUp className="h-5 w-5" />
                <span className="truncate">{primaryCv ? (isZh ? `已上傳：${primaryCv.label}（按此更換）` : `Uploaded: ${primaryCv.label} (tap to replace)`) : isZh ? '選擇 CV 檔案（PDF / Word）' : 'Choose your CV (PDF / Word)'}</span>
                <input
                  ref={cvInput}
                  type="file"
                  accept={ACCEPTED_CV_TYPES}
                  disabled={isSyncing}
                  onChange={(e) => onCvFile(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
              </label>
              {isSyncing && (
                <div className="flex items-center gap-2 text-xs text-indigo-700">
                  <Loader2 className="h-4 w-4 animate-spin" /> {isZh ? '轉換中…' : 'Converting…'}
                </div>
              )}
              {cvWarning && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{cvWarning}</div>}
              {primaryCv && (
                <div className="space-y-2">
                  <div className="text-xs text-emerald-700">
                    ✓ {isZh ? '預設 CV：' : 'Default CV: '}
                    {primaryCv.label} {primaryCv.driveUrl ? (isZh ? '（已存到你的 Drive）' : '(saved to your Drive)') : ''}
                  </div>
                  <label className="block text-xs font-medium text-slate-700">
                    {isZh ? 'Markdown 預覽（可修正轉換錯誤）' : 'Markdown preview (fix any conversion errors)'}
                    <textarea
                      value={cvEdit ?? primaryCv.markdown ?? ''}
                      onChange={(e) => setCvEdit(e.target.value)}
                      rows={10}
                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-[11px]"
                    />
                  </label>
                  {cvEdit !== null && cvEdit !== primaryCv.markdown && (
                    <button
                      type="button"
                      onClick={() => saveCvMarkdown(primaryCv.id, cvEdit)}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                    >
                      {isZh ? '保存修改' : 'Save edits'}
                      {previewKeywords ? ` (${previewKeywords.length} ATS)` : ''}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {step === 'ats' && (
            <div className="space-y-3 text-sm text-slate-700">
              <p className="text-xs text-slate-500">
                {isZh
                  ? '從你的 CV 自動找出 recruiter ATS 會掃描的 20 個關鍵字。點擊可取消／選取；已選的會用於職位配對及 AI 巡檢。'
                  : 'Found automatically in your CV: the 20 terms a recruiter\'s ATS scans for. Click to deselect/select; selected ones drive job matching and the AI patrol.'}
              </p>
              {activeAtsKeywords.length === 0 ? (
                <div className="rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-500">{isZh ? '先在上一步上傳 CV。' : 'Upload a CV in the previous step first.'}</div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {activeAtsKeywords.map((kw, i) => (
                    <button
                      key={kw.term}
                      type="button"
                      onClick={() => toggleAtsKeyword(kw.term)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                        kw.selected ? 'border-indigo-300 bg-indigo-50 text-indigo-800' : 'border-slate-200 text-slate-400 line-through'
                      }`}
                    >
                      <span className="font-mono text-[10px] opacity-60">#{i + 1}</span>
                      {kw.term}
                    </button>
                  ))}
                </div>
              )}
              <label className="block text-xs font-medium text-slate-700">
                {isZh ? '加入你行業的專用詞（逗號分隔，選填）' : 'Add terms specific to your field (comma separated, optional)'}
                <div className="mt-1 flex gap-2">
                  <input
                    type="text"
                    value={customTerms}
                    onChange={(e) => setCustomTerms(e.target.value)}
                    placeholder={isZh ? '例：IFRS 17, Murex, Figma' : 'e.g. IFRS 17, Murex, Figma'}
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={isSyncing || !primaryCv?.markdown}
                    onClick={rescanWithTerms}
                    className="shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white disabled:opacity-40"
                  >
                    {isZh ? '重新掃描' : 'Rescan'}
                  </button>
                </div>
              </label>
            </div>
          )}

          {step === 'prefs' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                {input(isZh ? '目標職位（逗號分隔）' : 'Target roles (comma separated)', prefs.targetRoles, (v) => setPrefs({ ...prefs, targetRoles: v }), isZh ? '例如：Financial Controller, FP&A Manager' : 'e.g. Financial Controller, FP&A Manager')}
              </div>
              {input(isZh ? '地點' : 'Location', prefs.preferredLocation, (v) => setPrefs({ ...prefs, preferredLocation: v }))}
              {input(isZh ? '最低月薪（選填）' : 'Minimum monthly salary (optional)', prefs.minSalaryHkd, (v) => setPrefs({ ...prefs, minSalaryHkd: v }), '60000', true)}
              {input(isZh ? '最少年假日數（選填）' : 'Minimum annual leave days (optional)', prefs.minAnnualLeaveDays, (v) => setPrefs({ ...prefs, minAnnualLeaveDays: v }), '15', true)}
              {input(isZh ? '排除職稱（選填）' : 'Exclude titles (optional)', prefs.excludedTitles, (v) => setPrefs({ ...prefs, excludedTitles: v }), 'Intern, Sales')}
              <div className="sm:col-span-2">
                {input(isZh ? '排除公司（選填）' : 'Exclude companies (optional)', prefs.excludedCompanies, (v) => setPrefs({ ...prefs, excludedCompanies: v }))}
              </div>
            </div>
          )}

          {step === 'done' && (
            <div className="space-y-3 text-sm text-slate-700">
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-emerald-800">
                <CheckCircle2 className="h-5 w-5 animate-[pulse_1s_ease-in-out_1]" />
                <span className="font-medium">{isZh ? '設定完成！你的首頁會一步步帶你走。' : 'Done! Your Home page guides you from here, one step at a time.'}</span>
              </div>
              <button
                type="button"
                onClick={() => finish('opportunities')}
                className="flex w-full items-center justify-between rounded-xl bg-indigo-600 px-4 py-3.5 text-left text-white shadow-sm hover:bg-indigo-700"
              >
                <span>
                  <span className="block text-sm font-semibold">{isZh ? '下一步：儲存你想申請的職位' : 'Next: save jobs you want to apply for'}</span>
                  <span className="block text-xs text-indigo-100">
                    {isZh ? '貼上 LinkedIn / JobsDB 連結，即看 CV 配對度' : 'Paste a LinkedIn / JobsDB link and see how well your CV fits'}
                  </span>
                </span>
                <ArrowRight className="h-5 w-5" />
              </button>
              <div className="grid gap-2 sm:grid-cols-2">
                {[
                  { id: 'cv-review' as ModuleId, en: 'Review my CV first', zh: '先審閱我的 CV' },
                  { id: 'ai' as ModuleId, en: 'Set up the daily patrol (5 steps)', zh: '設定每日自動巡檢（5 步）' }
                ].map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => finish(a.id)}
                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-50"
                  >
                    {isZh ? a.zh : a.en} →
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-500">
                {isZh ? '你可隨時在「設定」重新執行此設定。' : 'You can run this setup again any time from Settings.'}
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button
            type="button"
            disabled={idx === 0}
            onClick={() => go(-1)}
            className="inline-flex min-h-[44px] items-center gap-1 pr-3 text-sm text-slate-600 disabled:opacity-30"
          >
            <ArrowLeft className="h-4 w-4" />
            {isZh ? '上一步' : 'Back'}
          </button>
          {step !== 'done' ? (
            <div className="flex items-center gap-3">
              {step !== 'welcome' && (
                <button type="button" onClick={() => go(1)} className="min-h-[44px] px-3 text-sm text-slate-500 hover:text-slate-800">
                  {isZh ? '略過' : 'Skip'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (step === 'linkedin') void saveLinkedIn(null);
                  if (step === 'prefs') savePrefs();
                  go(1);
                }}
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl bg-indigo-600 px-5 text-base font-semibold text-white active:scale-[0.97] hover:bg-indigo-700"
              >
                {step === 'welcome' ? (isZh ? '開始設定' : 'Get started') : isZh ? '下一步' : 'Next'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => finish('overview')}
              className="min-h-[48px] rounded-xl bg-indigo-600 px-5 text-base font-semibold text-white hover:bg-indigo-700"
            >
              {isZh ? '進入儀表板' : 'Open dashboard'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
