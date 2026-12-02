import React, { useState } from 'react';
import { ExternalLink, KeyRound, Trash2 } from 'lucide-react';
import {
  AiProvider,
  AiSettings,
  clearAiKey,
  DEFAULT_MODELS,
  KEY_HELP_URLS,
  ManualAssistant,
  readAiKey,
  readAiSettings,
  saveAiKey,
  saveAiSettings
} from '../../lib/ai/providers';

const PROVIDERS: { id: AiProvider; en: string; zh: string; hintEn: string; hintZh: string }[] = [
  {
    id: 'manual',
    en: 'Use my own AI chat (no key)',
    zh: '用我自己的 AI 對話（無需 Key）',
    hintEn: 'Career OS writes the prompt, you paste it into the Gemini app (or schedule it there). Free, simplest, and works in Hong Kong.',
    hintZh: 'Career OS 幫你寫好 Prompt，你貼到 Gemini App（或在那邊設為排程任務）。免費、最簡單，香港可用。'
  },
  {
    id: 'gemini',
    en: 'Gemini API key',
    zh: 'Gemini API Key',
    hintEn: 'Runs reviews inside the dashboard. Not available in Hong Kong: Google AI Studio and the Gemini API are not offered there.',
    hintZh: '在儀表板內直接執行。香港暫不可用：Google 未向香港開放 AI Studio 及 Gemini API。'
  },
  {
    id: 'openai',
    en: 'OpenAI API key',
    zh: 'OpenAI API Key',
    hintEn: 'Pay-as-you-go key from platform.openai.com. OpenAI does not support Hong Kong.',
    hintZh: '來自 platform.openai.com 的按量付費 Key。OpenAI 不支援香港。'
  },
  {
    id: 'anthropic',
    en: 'Claude API key',
    zh: 'Claude API Key',
    hintEn: 'Pay-as-you-go key from the Anthropic Console. Anthropic does not support Hong Kong.',
    hintZh: '來自 Anthropic Console 的按量付費 Key。Anthropic 不支援香港。'
  }
];

const ASSISTANTS: { id: ManualAssistant; label: string }[] = [
  { id: 'gemini', label: 'Gemini' },
  { id: 'chatgpt', label: 'ChatGPT' },
  { id: 'claude', label: 'Claude' },
  { id: 'other', label: 'Other' }
];

export const AiSettingsPanel: React.FC<{ isZh: boolean; onChange?: (s: AiSettings) => void }> = ({ isZh, onChange }) => {
  const [settings, setSettings] = useState<AiSettings>(() => readAiSettings());
  const [keyInput, setKeyInput] = useState('');
  const [hasKey, setHasKey] = useState(() => Boolean(readAiKey()));

  const update = (patch: Partial<AiSettings>) => {
    const next = saveAiSettings(patch);
    setSettings(next);
    onChange?.(next);
  };

  const saveKey = () => {
    if (!keyInput.trim()) return;
    saveAiKey(keyInput, settings.rememberKey);
    setKeyInput('');
    setHasKey(true);
    onChange?.(settings);
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-2">
        {PROVIDERS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => update({ provider: p.id, model: '' })}
            className={`rounded-xl border p-3 text-left transition ${
              settings.provider === p.id ? 'border-indigo-400 bg-indigo-50 ring-1 ring-indigo-300' : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="text-sm font-semibold text-slate-900">{isZh ? p.zh : p.en}</div>
            <div className="mt-0.5 text-xs text-slate-500">{isZh ? p.hintZh : p.hintEn}</div>
          </button>
        ))}
      </div>

      {settings.provider === 'manual' ? (
        <div>
          <div className="text-xs font-medium text-slate-700">{isZh ? '你用哪個 AI？' : 'Which AI do you use?'}</div>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {ASSISTANTS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => update({ manualAssistant: a.id })}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                  settings.manualAssistant === a.id ? 'border-indigo-400 bg-indigo-50 text-indigo-800' : 'border-slate-200 text-slate-600'
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>
          {(settings.manualAssistant === 'chatgpt' || settings.manualAssistant === 'claude') && (
            <p className="mt-2 text-xs text-amber-700">
              {isZh
                ? '注意：ChatGPT 及 Claude 均未正式支援香港，使用 VPN 可能導致帳戶被停用。香港用戶建議使用 Gemini。'
                : 'Heads up: ChatGPT and Claude are not officially available in Hong Kong, and using a VPN can get an account suspended. Gemini is recommended in Hong Kong.'}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 text-xs font-medium text-slate-700">
              {isZh ? 'API Key（只存在你的瀏覽器）' : 'API key (stays in your browser only)'}
              <input
                type="password"
                autoComplete="off"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder={hasKey ? (isZh ? '已保存 •••••• （輸入以更換）' : 'Saved •••••• (type to replace)') : 'sk-… / AIza…'}
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
              />
            </label>
            <button
              type="button"
              onClick={saveKey}
              disabled={!keyInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {isZh ? '保存 Key' : 'Save key'}
            </button>
            {hasKey && (
              <button
                type="button"
                onClick={() => {
                  clearAiKey();
                  setHasKey(false);
                  onChange?.(settings);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {isZh ? '移除' : 'Remove'}
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <a
              href={KEY_HELP_URLS[settings.provider]}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline"
            >
              {isZh ? '取得 API Key' : 'Get an API key'} <ExternalLink className="h-3 w-3" />
            </a>
            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <input
                type="checkbox"
                checked={settings.rememberKey}
                onChange={(e) => update({ rememberKey: e.target.checked })}
              />
              {isZh ? '在此裝置記住（否則關閉分頁即清除）' : 'Remember on this device (otherwise cleared when the tab closes)'}
            </label>
          </div>
          <label className="block text-xs font-medium text-slate-700">
            {isZh ? '模型（可留空用預設）' : 'Model (leave blank for default)'}
            <input
              type="text"
              value={settings.model}
              onChange={(e) => update({ model: e.target.value })}
              placeholder={DEFAULT_MODELS[settings.provider]}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
            />
          </label>
          <p className="text-[11px] leading-relaxed text-slate-500">
            {isZh
              ? 'Key 不會同步到 Google Sheets、Drive 備份或匯出檔；請求由你的瀏覽器直接發送到 AI 供應商，本站伺服器看不到。'
              : 'Your key is never synced to Google Sheets, Drive backups or exports. Requests go straight from your browser to the AI provider; this site\'s server never sees them.'}
          </p>
        </div>
      )}
    </div>
  );
};
