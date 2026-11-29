import React, { useMemo, useState } from 'react';
import { Bot, CalendarClock, ShieldCheck } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { CopyButton } from '../../components/CopyButton';
import { AiSettingsPanel } from './AiSettingsPanel';
import { AiSettings, MANUAL_ASSISTANT_URLS, readAiSettings } from '../../lib/ai/providers';
import { buildPatrolPrompt, PatrolPersonalSources, readPatrolSources, savePatrolSources } from '../../lib/prompts/patrol';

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

export const AiPage: React.FC = () => {
  const { data, googleConnection, activeAtsKeywords } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const [ai, setAi] = useState<AiSettings>(() => readAiSettings());
  const [sources, setSources] = useState<PatrolPersonalSources>(() => readPatrolSources());

  const setField = (k: keyof PatrolPersonalSources, v: string) => {
    const next = { ...sources, [k]: v };
    setSources(next);
    savePatrolSources(next);
  };

  const assistant = ai.provider === 'manual' ? ai.manualAssistant : ai.provider === 'anthropic' ? 'claude' : ai.provider === 'openai' ? 'chatgpt' : 'gemini';
  const prompt = useMemo(
    () =>
      buildPatrolPrompt({
        profile: data.careerProfile,
        sources,
        spreadsheetId: googleConnection.spreadsheetId,
        atsKeywords: activeAtsKeywords.filter((k) => k.selected).map((k) => k.term),
        assistant,
        statuses: data.settings.applicationStatuses
      }),
    [data.careerProfile, sources, googleConnection.spreadsheetId, activeAtsKeywords, assistant, data.settings.applicationStatuses]
  );
  const tip = SCHEDULE_TIPS[assistant] ?? SCHEDULE_TIPS.other;
  const chatUrl = MANUAL_ASSISTANT_URLS[assistant as keyof typeof MANUAL_ASSISTANT_URLS];

  const field = (k: keyof PatrolPersonalSources, en: string, zh: string, ph: string) => (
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

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Bot className="h-4 w-4 text-indigo-600" />
          {isZh ? '1. 選擇你的 AI' : '1. Choose your AI'}
        </h2>
        <AiSettingsPanel isZh={isZh} onChange={setAi} />
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-900">
          <CalendarClock className="h-4 w-4 text-indigo-600" />
          {isZh ? '2. 每日求職巡檢 Prompt' : '2. Daily job-search patrol prompt'}
        </h2>
        <p className="mb-4 text-xs text-slate-500">
          {isZh
            ? '由你的 Career OS 設定（目標職位、薪酬門檻、排除條件、ATS 關鍵字、Sheet ID）自動生成。以下個人來源只存在此瀏覽器。'
            : 'Built from your Career OS settings (target roles, salary gate, exclusions, ATS keywords, Sheet ID). The personal sources below are stored only in this browser.'}
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          {field('emailAccounts', 'Job-search email accounts', '求職電郵帳戶', 'e.g. Gmail me@gmail.com / Yahoo …')}
          {field('chatSources', 'Chat apps to check (optional)', '要檢查的訊息 App（選填）', 'e.g. WhatsApp Web')}
          {field('recruiterNames', 'Known recruiters (optional)', '已知 recruiter（選填）', 'e.g. Coco, Steven')}
          {field('companiesToWatch', 'Companies to watch in email (optional)', '郵件內要留意的公司（選填）', 'e.g. Company A, Company B')}
          <div className="md:col-span-2">
            {field('portals', 'Job portals to check', '要檢查的求職平台', 'LinkedIn Jobs Tracker; Michael Page applied jobs; …')}
          </div>
        </div>
        {!googleConnection.spreadsheetId && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {isZh ? '連接 Google 後，你的 Sheet ID 會自動加入 Prompt，AI 才能更新你的 Tracker。' : 'Connect Google so your Sheet ID is added to the prompt and your AI can update your tracker.'}
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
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
          {chatUrl && (
            <a
              href={chatUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {isZh ? '開啟我的 AI' : 'Open my AI'}
            </a>
          )}
        </div>
        <p className="mt-3 rounded-lg bg-indigo-50 px-3 py-2 text-xs leading-relaxed text-indigo-900">{isZh ? tip.zh : tip.en}</p>
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-medium text-slate-600">{isZh ? '預覽 Prompt' : 'Preview prompt'}</summary>
          <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">{prompt}</pre>
        </details>
      </section>
    </div>
  );
};
