import React, { useMemo, useState } from 'react';
import { ArrowRight, Bot, CalendarClock, Gauge, Search, ShieldCheck, Sparkles } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { CopyButton } from '../../components/CopyButton';
import { AiSettingsPanel } from './AiSettingsPanel';
import { PatrolStatusCard, useLastPatrol } from './PatrolStatusCard';
import { AiSettings, MANUAL_ASSISTANT_URLS, readAiSettings } from '../../lib/ai/providers';
import {
  buildPatrolPrompt,
  effectiveSearches,
  PatrolPersonalSources,
  presetForLocation,
  readPatrolSources,
  savePatrolSources,
  splitList,
  splitSearches
} from '../../lib/prompts/patrol';
import { DEFAULT_PATROL_SEARCH } from '../../lib/storage/localWorkspace';
import { ModuleId, PatrolSearchConfig, ScoringRubric } from '../../types';
import { DEFAULT_LEVELS_EN, DEFAULT_RUBRIC } from '../../lib/scoring/rubric';

const SCHEDULE_TIPS: Record<string, { en: string; zh: string }> = {
  chatgpt: {
    en: 'In ChatGPT: start a new chat, paste the prompt, and ask it to run daily (Tasks / scheduled tasks). Connect Gmail and Google Drive in ChatGPT so it can read your mail and write your Sheet.',
    zh: '在 ChatGPT：開新對話貼上 Prompt，要求每日執行（Tasks／排程任務）。在 ChatGPT 連接 Gmail 及 Google Drive，讓它可讀取郵件及寫入你的 Sheet。'
  },
  gemini: {
    en: 'In the Gemini app: paste the prompt and use "Scheduled actions" to run it daily. Turn on the Google Workspace extension so it can read Gmail and your Sheet.',
    zh: '在 Gemini App：貼上 Prompt，用「Scheduled actions」設為每日執行。開啟 Google Workspace 擴充功能，讓它可讀取 Gmail 及你的 Sheet。'
  },
  claude: {
    en: 'In Claude: paste the prompt into a scheduled task, and connect the Gmail and Google Drive connectors so it can read mail and update your Sheet.',
    zh: '在 Claude：把 Prompt 放進排程任務，並連接 Gmail 及 Google Drive connectors，讓它可讀取郵件及更新你的 Sheet。'
  },
  other: {
    en: 'Paste the prompt into any AI agent that can browse and edit Google Sheets, and schedule it daily.',
    zh: '把 Prompt 貼到任何可瀏覽及編輯 Google Sheets 的 AI agent，並設為每日執行。'
  }
};

/** Other pages can open a specific tab here, e.g. the Career page opens ② Where to look. */
export const AI_TAB_KEY = 'career_os_ai_tab';

export const AiPage: React.FC<{ onNavigate?: (m: ModuleId) => void }> = ({ onNavigate }) => {
  const { data, googleConnection, activeAtsKeywords, updateCareerProfile, refresh, sync, activeApplications, activeOpportunities, activeContacts } = useWorkspace();
  const lastPatrol = useLastPatrol();
  const isZh = data.settings.language === 'zh-HK';
  const [ai, setAi] = useState<AiSettings>(() => readAiSettings());
  const [sources, setSources] = useState<PatrolPersonalSources>(() => readPatrolSources());
  const [tab, setTab] = useState<'setup' | 'search' | 'score' | 'ai'>(() => {
    try {
      const t = sessionStorage.getItem(AI_TAB_KEY);
      sessionStorage.removeItem(AI_TAB_KEY);
      if (t === 'search' || t === 'score' || t === 'ai') return t;
    } catch {
      /* ignore */
    }
    return 'setup';
  });

  // Where to look is part of the profile (synced across devices); saved when a field loses focus.
  const savedSearch: PatrolSearchConfig = { ...DEFAULT_PATROL_SEARCH, ...(data.careerProfile.patrolSearch ?? {}) };
  const [search, setSearch] = useState<PatrolSearchConfig>(savedSearch);
  const commitSearch = (next: PatrolSearchConfig = search) => {
    if (JSON.stringify(next) !== JSON.stringify(savedSearch)) updateCareerProfile({ patrolSearch: next });
  };
  const preset = presetForLocation(data.careerProfile.preferredLocation || '');
  const loadPreset = () => {
    if (!preset) return;
    const merge = (cur: string, add: string[]) => Array.from(new Set([...splitList(cur), ...add])).join('\n');
    const next = { ...search, agencySites: merge(search.agencySites, preset.agencies), jobBoards: merge(search.jobBoards, preset.boards) };
    setSearch(next);
    commitSearch(next);
  };
  // The user's own 1-5 scale: blank levels keep the default wording.
  const [rubric, setRubric] = useState<ScoringRubric>(() => ({
    levels: [0, 1, 2, 3, 4].map((i) => data.careerProfile.scoringRubric?.levels?.[i] ?? ''),
    unknownPayMax: data.careerProfile.scoringRubric ? data.careerProfile.scoringRubric.unknownPayMax : DEFAULT_RUBRIC.unknownPayMax,
    recommendFrom: data.careerProfile.scoringRubric?.recommendFrom ?? DEFAULT_RUBRIC.recommendFrom
  }));
  const commitRubric = (next: ScoringRubric = rubric) => {
    if (JSON.stringify(next) !== JSON.stringify(data.careerProfile.scoringRubric)) updateCareerProfile({ scoringRubric: next });
  };
  const defaultLevels = isZh ? DEFAULT_RUBRIC.levels : DEFAULT_LEVELS_EN;
  const suggestedSearches = effectiveSearches({ ...data.careerProfile, patrolSearch: { ...search, keywordGroups: '' } });

  const setField = <K extends keyof PatrolPersonalSources>(k: K, v: PatrolPersonalSources[K]) => {
    const next = { ...sources, [k]: v };
    setSources(next);
    savePatrolSources(next);
  };

  const assistant = ai.provider === 'manual' ? ai.manualAssistant : ai.provider === 'anthropic' ? 'claude' : ai.provider === 'openai' ? 'chatgpt' : 'gemini';
  const prompt = useMemo(
    () =>
      buildPatrolPrompt({
        profile: { ...data.careerProfile, patrolSearch: search, scoringRubric: rubric },
        sources,
        spreadsheetId: googleConnection.spreadsheetId,
        atsKeywords: activeAtsKeywords.filter((k) => k.selected).map((k) => k.term),
        assistant,
        statuses: data.settings.applicationStatuses,
        settings: data.settings,
        accountEmail: googleConnection.userEmail
      }),
    [data.careerProfile, search, rubric, sources, googleConnection.spreadsheetId, googleConnection.userEmail, activeAtsKeywords, assistant, data.settings]
  );
  const tip = SCHEDULE_TIPS[assistant] ?? SCHEDULE_TIPS.other;
  const chatUrl = MANUAL_ASSISTANT_URLS[assistant as keyof typeof MANUAL_ASSISTANT_URLS];

  // How far back the patrol looks. Stored with the other patrol gates so it syncs.
  const maxDays = data.careerProfile.patrolGates.maxDaysPosted || 14;
  const setMaxDays = (days: number) => {
    if (days !== maxDays) updateCareerProfile({ patrolGates: { ...data.careerProfile.patrolGates, maxDaysPosted: days } });
  };
  const [handedOff, setHandedOff] = useState(false);
  // One click for beginners: copy the prompt, then open Gemini in a new tab.
  const copyAndOpen = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = prompt;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    try {
      localStorage.setItem('career_os_v5_patrol_copied', new Date().toISOString());
    } catch {
      /* ignore */
    }
    if (chatUrl) window.open(chatUrl, '_blank', 'noopener,noreferrer');
    setHandedOff(true);
  };
  const daysPicker = (
    <label className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
      {isZh ? '只搵最近' : 'Find jobs posted in the last'}
      <select
        value={maxDays}
        onChange={(e) => setMaxDays(Number(e.target.value))}
        className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
        aria-label={isZh ? '刊登日數' : 'Days since posted'}
      >
        {[...new Set([1, 3, 7, 14, 30, maxDays])].sort((a, b) => a - b).map((d) => (
          <option key={d} value={d}>
            {isZh ? `${d} 日` : d === 1 ? '1 day' : `${d} days`}
          </option>
        ))}
      </select>
      {isZh ? '內刊登嘅職位' : ''}
    </label>
  );

  const field = (k: Exclude<keyof PatrolPersonalSources, 'loginBehaviour'>, en: string, zh: string, ph: string) => (
    <label className="block text-xs font-medium text-slate-700">
      {isZh ? zh : en}
      <input
        type="text"
        value={sources[k]}
        onChange={(e) => setField(k, e.target.value)}
        placeholder={ph}
        className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
      />
    </label>
  );

  const area = (k: 'keywordGroups' | 'agencySites' | 'companySites' | 'jobBoards', en: string, zh: string, ph: string, hint?: string) => (
    <label className="block text-xs font-medium text-slate-700">
      {isZh ? zh : en}
      <textarea
        rows={k === 'keywordGroups' ? 5 : 3}
        value={search[k]}
        onChange={(e) => setSearch({ ...search, [k]: e.target.value })}
        onBlur={() => commitSearch()}
        placeholder={ph}
        className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
      />
      {hint && <span className="mt-1 block text-[11px] font-normal text-slate-500">{hint}</span>}
    </label>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{isZh ? 'AI 與每日巡檢' : 'AI & Daily Patrol'}</h1>
          <p className="text-sm text-slate-500">
            {isZh
              ? '使用你自己的 AI。Career OS 不提供、不代管、也看不到你的 AI 帳戶或 Key。'
              : 'Bring your own AI. Career OS never provides, proxies or sees your AI account or key.'}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" />
          BYO AI
        </span>
      </div>

      <div role="tablist" className="-mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {([
          ['setup', isZh ? '① 設定每日巡檢' : '① Set up the patrol'],
          ['search', isZh ? '② 搵職位範圍' : '② Where to look'],
          ['score', isZh ? '③ 評分準則' : '③ Scoring'],
          ['ai', isZh ? '④ 用邊個 AI' : '④ Which AI']
        ] as const).map(([id, text]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-full px-3.5 text-sm font-medium ${
              tab === id ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {text}
          </button>
        ))}
      </div>
      <p className="-mt-2 text-xs text-slate-500">
        {isZh
          ? '一般只需要做 ①。②、③ 已經按你嘅 CV 同目標職位預設好，想微調先改；改完記得返 ① 重新複製 Prompt 去 Gemini。'
          : 'Most people only need ①. ② and ③ are preset from your CV and target roles; if you change them, copy the prompt again in ① and update it in Gemini.'}
      </p>

      {tab === 'setup' && (
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="mb-4 text-xs text-slate-500">
          {isZh
            ? '由你的 Career OS 設定（目標職位、薪酬門檻、排除條件、ATS 關鍵字、Sheet ID）自動生成。你自己補充嘅來源只存喺呢個瀏覽器。'
            : 'Built from your Career OS settings (target roles, salary gate, exclusions, ATS keywords, Sheet ID). Anything you add yourself stays in this browser only.'}
        </p>
        <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">{daysPicker}</div>
        {!googleConnection.spreadsheetId && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {isZh ? '連接 Google 後，你的 Sheet ID 會自動加入 Prompt，AI 才能更新你的 Tracker。' : 'Connect Google so your Sheet ID is added to the prompt and your AI can update your tracker.'}
          </div>
        )}
        {(() => {
          const copyBtn = (
            <CopyButton
                  text={prompt}
                  label={isZh ? '複製巡檢 Prompt' : 'Copy patrol prompt'}
                  copiedLabel={isZh ? '已複製' : 'Copied'}
                  onCopied={() => {
                    try {
                      localStorage.setItem('career_os_v5_patrol_copied', new Date().toISOString());
                    } catch {
                      /* ignore */
                    }
                  }}
                />
          );
          const openLink = chatUrl && (
            <a
              href={chatUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {isZh ? `開啟 ${assistant === 'gemini' ? 'Gemini' : '我的 AI'}` : `Open ${assistant === 'gemini' ? 'Gemini' : 'my AI'}`}
            </a>
          );
          if (assistant !== 'gemini') {
            return (
              <>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {copyBtn}
                  {openLink}
                </div>
                <p className="mt-3 rounded-lg bg-indigo-50 px-3 py-2 text-xs leading-relaxed text-indigo-900">{isZh ? tip.zh : tip.en}</p>
              </>
            );
          }
          const oneClick = (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={copyAndOpen}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                <Sparkles className="h-4 w-4" />
                {isZh ? '一撳設定：複製並打開 Gemini' : 'Set up in Gemini (copies and opens it)'}
              </button>
              {handedOff && (
                <span className="text-xs font-medium text-emerald-700">
                  {isZh ? '已複製 ✓ Gemini 已喺新分頁打開' : 'Copied ✓ Gemini opened in a new tab'}
                </span>
              )}
            </div>
          );
          const steps: { title: string; body: string; action?: React.ReactNode }[] = [
            {
              title: isZh ? '撳下面個掣' : 'Tap the button below',
              body: isZh
                ? 'Career OS 會幫你複製好巡檢指示（已包括你嘅 CV 關鍵字、目標職位、Sheet 連結），再喺新分頁打開 Gemini。你唔使自己寫任何嘢。'
                : 'Career OS copies your patrol instructions (your CV keywords, target roles and Sheet link are already in them) and opens Gemini in a new tab. You do not need to write anything.',
              action: (
                <>
                  {oneClick}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    {isZh ? '或者分開做：' : 'Or do it separately:'}
                    {copyBtn}
                    {openLink}
                  </div>
                </>
              )
            },
            {
              title: isZh ? '第一次用：喺 Gemini 開啟 Gmail 同 Google Drive' : 'First time only: turn on Gmail and Google Drive in Gemini',
              body: isZh
                ? '用你連接 Career OS 嘅同一個 Google 帳戶登入 Gemini。撳左下角「設定」→「應用程式」，開啟 Gmail 同 Google Drive（Google Workspace）。咁 Gemini 先可以讀求職郵件同寫入你個 Sheet。'
                : 'Sign in to Gemini with the same Google account you use for Career OS. Click Settings (bottom left) → Apps, and turn on Gmail and Google Drive (Google Workspace). This lets Gemini read job emails and write to your Sheet.'
            },
            {
              title: isZh ? '貼上，然後送出' : 'Paste, then send',
              body: isZh
                ? '撳一下 Gemini 嘅輸入框，電腦按 Ctrl+V（Mac 按 ⌘+V），手機就長按 →「貼上」，再撳送出。Gemini 會即刻搵一次工，完成後喺 Sheet 嘅「Patrol Log」寫低結果，大約要幾分鐘。'
                : 'Click the Gemini message box and press Ctrl+V (⌘+V on a Mac), or long-press → Paste on a phone, then send. Gemini searches once straight away and writes the result to the Patrol Log tab of your Sheet. It takes a few minutes.'
            },
            {
              title: isZh ? '設定每日自動執行' : 'Make it run every day',
              body: isZh
                ? '喺同一個對話講「每日早上 8 點重複呢個任務」，或者喺回覆下面揀排程。之後可以喺 Gemini 設定 →「排程動作」睇到。'
                : 'In the same chat say "Repeat this every day at 8am", or schedule it from the reply. You can see it later under Scheduled actions in Gemini settings.'
            },
            {
              title: isZh ? '返嚟確認收到結果' : 'Come back and confirm it arrived',
              body: isZh ? '撳「即刻檢查」，Career OS 會讀你個 Sheet，睇吓有冇收到巡檢結果。' : 'Tap Check now. Career OS reads your Sheet and shows whether the patrol result arrived.'
            }
          ];
          return (
            <>
              <ol className="mt-4 space-y-3">
                {steps.map((st, i) => (
                  <li key={st.title} className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-semibold text-white">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-slate-900">{st.title}</div>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{st.body}</p>
                      {st.action && <div className="mt-2">{st.action}</div>}
                    </div>
                  </li>
                ))}
              </ol>
              {googleConnection.spreadsheetId && (
                <div className="mt-3 sm:pl-9">
                  <PatrolStatusCard isZh={isZh} run={lastPatrol} checking={sync.status === 'syncing'} onCheck={refresh} />
                </div>
              )}
            </>
          );
        })()}
        <div className="mt-5">
        {(() => {
          const companies = new Set(
            [...activeApplications, ...activeOpportunities].map((r) => r.company.trim()).filter(Boolean)
          );
          const people = new Set(
            [
              ...activeApplications.map((a) => a.agency?.trim() ?? ''),
              ...activeContacts.map((c) => c.fullName.trim())
            ].filter(Boolean)
          );
          const rows: { label: string; value: string }[] = [
            {
              label: isZh ? '郵箱' : 'Mailbox',
              value: googleConnection.userEmail
                ? isZh ? `${googleConnection.userEmail}（收件匣及寄件備份）` : `${googleConnection.userEmail} (inbox and sent)`
                : isZh ? '你登入 Gemini 嘅 Gmail' : 'The Gmail you use in Gemini'
            },
            {
              label: isZh ? '公司及 recruiter' : 'Companies and recruiters',
              value: isZh
                ? `每次由你個 Sheet 自動讀取（而家 ${companies.size} 間公司、${people.size} 個 recruiter／獵頭），另外會自己搵新嘅求職寄件人`
                : `Read from your Sheet on every run (now ${companies.size} companies, ${people.size} recruiters or agencies), plus any new job-related senders it finds`
            },
            {
              label: 'LinkedIn / JobsDB',
              value: isZh ? '讀佢哋寄去你 Gmail 嘅通知（申請狀態、recruiter 訊息），唔使登入' : 'Reads the notification emails they send to your Gmail, no sign-in needed'
            },
            {
              label: 'WhatsApp',
              value: isZh ? 'AI 讀唔到，喺 WhatsApp 撳「分享」去 Career OS 就得' : 'AI cannot read it. Share the message to Career OS from WhatsApp'
            }
          ];
          return (
            <div className="space-y-3">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                <div className="text-xs font-semibold text-emerald-900">{isZh ? '自動掃描範圍（唔使填）' : 'What it scans automatically (nothing to fill in)'}</div>
                <dl className="mt-2 space-y-1.5">
                  {rows.map((r) => (
                    <div key={r.label} className="grid gap-x-3 text-xs sm:grid-cols-[9rem_1fr]">
                      <dt className="font-medium text-slate-700">{r.label}</dt>
                      <dd className="text-slate-600">{r.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <details className="rounded-xl border border-slate-200 p-3">
                <summary className="cursor-pointer text-xs font-medium text-slate-700">
                  {isZh ? '有多過一個郵箱？（例如 Outlook、第二個 Gmail）' : 'More than one mailbox? (e.g. Outlook, a second Gmail)'}
                </summary>
                <div className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-600">
                  <p>
                    {isZh
                      ? 'Gemini 只讀到你登入嗰個 Gmail。將其他郵箱設定「自動轉寄」去呢個 Gmail，巡檢就會一齊掃，唔使逐個郵箱設定。只需要做一次：'
                      : 'Gemini can only read the Gmail you sign in with. Set your other mailboxes to forward to it and the patrol covers them all. One-time setup:'}
                  </p>
                  <ul className="list-disc space-y-1 pl-4">
                    <li>{isZh ? '第二個 Gmail：設定 →「轉寄和 POP/IMAP」→ 新增轉寄地址，填你主要嘅 Gmail。' : 'Second Gmail: Settings → Forwarding and POP/IMAP → Add a forwarding address.'}</li>
                    <li>{isZh ? 'Outlook / Hotmail：設定 → 郵件 →「轉寄」→ 開啟並填你主要嘅 Gmail。' : 'Outlook / Hotmail: Settings → Mail → Forwarding → turn on and enter your main Gmail.'}</li>
                    <li>{isZh ? 'Yahoo：免費版已取消自動轉寄，要用 Yahoo Mail Plus，或者喺 Yahoo 手動轉寄重要郵件。' : 'Yahoo: auto-forwarding needs Yahoo Mail Plus; otherwise forward important emails by hand.'}</li>
                    <li>{isZh ? '公司電郵：好多公司禁止轉寄出外，請先睇公司政策。' : 'Work email: many employers block forwarding outside. Check your policy first.'}</li>
                  </ul>
                </div>
              </details>
              <details className="rounded-xl border border-slate-200 p-3">
                <summary className="cursor-pointer text-xs font-medium text-slate-700">{isZh ? '自己補充（選填）' : 'Add your own (optional)'}</summary>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {field('emailAccounts', 'Other mailboxes forwarded to this Gmail', '已轉寄到呢個 Gmail 嘅其他郵箱', 'e.g. me@outlook.com, me2@gmail.com')}
          {field('chatSources', 'Chat apps to check (optional)', '要檢查的訊息 App（選填）', 'e.g. WhatsApp Web')}
          {field('recruiterNames', 'Extra recruiters', '額外 recruiter', 'e.g. Alex (Agency A), Sam')}
          {field('companiesToWatch', 'Extra companies to watch', '額外要留意嘅公司', 'e.g. Company A, Company B')}
          <div className="md:col-span-2">
            {field('portals', 'Job portals to check', '要檢查的求職平台', 'LinkedIn Jobs Tracker; Michael Page applied jobs; …')}
          </div>
          <label className="block text-xs font-medium text-slate-700 md:col-span-2">
            {isZh ? '遇到登入頁時' : 'When a site asks to sign in'}
            <select
              value={sources.loginBehaviour ?? 'ask'}
              onChange={(e) => setField('loginBehaviour', e.target.value as 'ask' | 'skip')}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="ask">{isZh ? '請我登入（適合我在場時執行的排程）' : 'Ask me to sign in (when I am around)'}</option>
              <option value="skip">{isZh ? '跳過該來源並記錄（適合無人看管的排程）' : 'Skip that source and log it (unattended runs)'}</option>
            </select>
          </label>
        </div>
              </details>
            </div>
          );
        })()}
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-medium text-slate-600">{isZh ? '預覽 Prompt' : 'Preview prompt'}</summary>
          <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">{prompt}</pre>
        </details>
      </section>
      )}
      {tab === 'search' && (
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="rounded-lg">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Search className="h-3.5 w-3.5 text-indigo-600" />
              {isZh ? '到哪裡找新職位' : 'Where to look for new jobs'}
            </h3>
            {preset && (
              <button
                type="button"
                onClick={loadPreset}
                className="rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
              >
                {isZh ? `加入常見${preset.labelZh}顧問公司及求職網站` : `Add common ${preset.label} recruiters and job boards`}
              </button>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="md:col-span-2 space-y-2">
              {(() => {
                const own = splitSearches(search.keywordGroups);
                const active = own.length ? own : suggestedSearches;
                return (
                  <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-indigo-900">
                        {isZh ? `巡檢會搜尋呢 ${active.length} 組` : `The patrol searches these ${active.length}`}
                        <span className="ml-1.5 font-normal text-indigo-700">
                          {own.length
                            ? isZh ? '（你自己填嘅搜尋字）' : '(your own searches)'
                            : isZh ? '（來自 Career 頁嘅目標職位）' : '(from your target roles on the Career page)'}
                        </span>
                      </div>
                      {onNavigate && (
                        <button
                          type="button"
                          onClick={() => onNavigate('career')}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-50"
                        >
                          {isZh ? '去 Career 頁揀職位' : 'Pick roles on the Career page'}
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                    {active.length ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {active.map((q) => (
                          <span key={q} className="rounded-full border border-indigo-200 bg-white px-2.5 py-0.5 text-[11px] text-indigo-800">
                            {q}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-2 text-[11px] text-amber-800">
                        {isZh ? '未有目標職位。去 Career 頁撳建議職位名稱就會出現喺度。' : 'No target roles yet. Pick suggested job titles on the Career page and they show up here.'}
                      </p>
                    )}
                    {own.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...search, keywordGroups: '' };
                          setSearch(next);
                          commitSearch(next);
                        }}
                        className="mt-2 text-[11px] font-medium text-indigo-700 underline"
                      >
                        {isZh ? '清除自己填嘅，改返用目標職位' : 'Clear mine and use my target roles again'}
                      </button>
                    )}
                  </div>
                );
              })()}
              <details open={splitSearches(search.keywordGroups).length > 0} className="rounded-lg border border-slate-200 p-3">
                <summary className="cursor-pointer text-xs font-medium text-slate-700">
                  {isZh ? '進階：自己改搜尋字' : 'Advanced: write your own searches'}
                </summary>
                <div className="mt-2">
                  {!splitSearches(search.keywordGroups).length && suggestedSearches.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSearch({ ...search, keywordGroups: suggestedSearches.join('\n') })}
                      className="mb-2 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
                    >
                      {isZh ? '由目標職位填入，再自己改' : 'Start from my target roles'}
                    </button>
                  )}
                  {area(
                    'keywordGroups',
                    'Searches to run (one per line)',
                    '要搜尋的關鍵字（每行一組）',
                    suggestedSearches.join('\n') || '"product manager"\n"product owner" OR "product lead"',
                    isZh
                      ? '有填嘅話會取代目標職位；留空就用目標職位。每組會喺 LinkedIn 及以下網站各搜一次。'
                      : 'Anything here replaces your target roles; leave it blank to use them. Each line is searched once on LinkedIn and the sites below.'
                  )}
                </div>
              </details>
            </div>
            <label className="block text-xs font-medium text-slate-700">
              {isZh ? '每組最少查看多少個結果' : 'Results to look at per search, at least'}
              <input
                type="number"
                min={10}
                step={5}
                value={search.resultsPerGroup}
                onChange={(e) => setSearch({ ...search, resultsPerGroup: Number(e.target.value) || 0 })}
                onBlur={() => commitSearch()}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </label>
            <label className="flex items-center gap-2 self-end pb-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={search.webSearchSupplement}
                onChange={(e) => {
                  const next = { ...search, webSearchSupplement: e.target.checked };
                  setSearch(next);
                  commitSearch(next);
                }}
                className="rounded border-slate-300"
              />
              {isZh ? '容許一般網頁搜尋作補充' : 'Allow general web search as a supplement'}
            </label>
            {area('agencySites', 'Recruitment agency sites', '顧問公司網站', 'Agency A\nAgency B')}
            {area('jobBoards', 'Other job boards', '其他求職網站', 'JobsDB\nIndeed')}
            <div className="md:col-span-2">
              {area(
                'companySites',
                'Employers whose careers sites to check',
                '要查看官網職位的公司',
                'Company A\nCompany B',
                isZh ? '你的 AI 會使用其官網的職位搜尋（不少使用 Workday 或 SuccessFactors）。' : 'Your AI uses each careers site\'s own search (many run on Workday or SuccessFactors).'
              )}
            </div>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            {isZh
              ? '巡檢會逐個來源記錄查看了多少個職位、多少個合資格；未能檢查的來源會列為 Not Checked。這裡的設定會隨你的 Google Sheet 一併同步。'
              : 'The patrol records how many jobs it looked at and how many qualified for each source; anything it could not check is listed as Not Checked. These settings sync with your Google Sheet.'}
          </p>
        </div>
      </section>
      )}
      {tab === 'score' && (
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="rounded-lg">
          <h3 className="mb-1 flex items-center gap-2 text-xs font-semibold text-slate-900">
            <Gauge className="h-3.5 w-3.5 text-indigo-600" />
            {isZh ? 'To Apply 評分準則（1–5）' : 'To Apply score (1-5)'}
          </h3>
          <p className="mb-3 text-[11px] text-slate-500">
            {isZh
              ? '你的 AI 巡檢及「應否申請？」評估都會按這個準則給每個職位打 1–5 分，並寫一句理由。留空則使用預設文字。'
              : 'Your AI patrol and the "Should I apply?" evaluation give each job a 1-5 score on this scale, with one sentence why. Blank levels use the default wording.'}
          </p>
          <div className="space-y-2">
            {[5, 4, 3, 2, 1].map((n) => (
              <label key={n} className="flex items-start gap-2 text-xs text-slate-700">
                <span className="mt-2 w-5 shrink-0 text-center font-semibold text-indigo-700">{n}</span>
                <input
                  type="text"
                  value={rubric.levels[n - 1]}
                  placeholder={defaultLevels[n - 1]}
                  onChange={(e) => {
                    const levels = [...rubric.levels];
                    levels[n - 1] = e.target.value;
                    setRubric({ ...rubric, levels });
                  }}
                  onBlur={() => commitRubric()}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
            ))}
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700">
              {isZh ? '薪酬或年假未知時最高' : 'Highest score while pay or leave is unknown'}
              <select
                value={rubric.unknownPayMax === null ? '' : String(rubric.unknownPayMax)}
                onChange={(e) => {
                  const next = { ...rubric, unknownPayMax: e.target.value === '' ? null : Number(e.target.value) };
                  setRubric(next);
                  commitRubric(next);
                }}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">{isZh ? '不設上限' : 'No cap'}</option>
                {[4, 3, 2].map((n) => (
                  <option key={n} value={n}>{isZh ? `${n} 分` : n}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {isZh ? '多少分或以上才建議申請' : 'Recommend applying from'}
              <select
                value={rubric.recommendFrom}
                onChange={(e) => {
                  const next = { ...rubric, recommendFrom: Number(e.target.value) };
                  setRubric(next);
                  commitRubric(next);
                }}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {[5, 4, 3].map((n) => (
                  <option key={n} value={n}>{isZh ? `${n} 分` : n}</option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </section>
      )}
      {tab === 'ai' && (
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Bot className="h-4 w-4 text-indigo-600" />
          {isZh ? '選擇你的 AI' : 'Choose your AI'}
        </h2>
        <AiSettingsPanel isZh={isZh} onChange={setAi} />
      </section>
      )}
    </div>
  );
};
