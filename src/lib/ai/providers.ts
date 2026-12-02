import { appendAuditEvent } from '../audit/auditService';
/**
 * Bring-your-own AI.
 *
 * The user's API key is kept only in this browser (sessionStorage by default,
 * or localStorage if they tick "remember on this device"). Requests go straight
 * from the browser to the provider. Career OS never proxies, logs or syncs keys:
 * they are excluded from Sheets sync, Drive backups and JSON exports.
 *
 * "manual" mode needs no key at all: the dashboard builds the prompt and the
 * user pastes it into ChatGPT / Gemini / Claude themselves (e.g. as a
 * scheduled task), exactly like the original personal setup.
 */

export type AiProvider = 'manual' | 'gemini' | 'openai' | 'anthropic';
export type ManualAssistant = 'chatgpt' | 'gemini' | 'claude' | 'other';

export interface AiSettings {
  provider: AiProvider;
  /** Which chat app the user pastes prompts into (manual mode). */
  manualAssistant: ManualAssistant;
  model: string;
  rememberKey: boolean;
}

export const DEFAULT_MODELS: Record<Exclude<AiProvider, 'manual'>, string> = {
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4.1-mini',
  anthropic: 'claude-opus-5-5'
};

export const PROVIDER_LABELS: Record<AiProvider, string> = {
  manual: 'Copy & paste into my own AI chat (no key)',
  gemini: 'Google Gemini (API key from Google AI Studio)',
  openai: 'OpenAI (API key)',
  anthropic: 'Anthropic Claude (API key)'
};

export const KEY_HELP_URLS: Record<Exclude<AiProvider, 'manual'>, string> = {
  gemini: 'https://aistudio.google.com/app/apikey',
  openai: 'https://platform.openai.com/api-keys',
  anthropic: 'https://console.anthropic.com/settings/keys'
};

export const MANUAL_ASSISTANT_URLS: Record<ManualAssistant, string> = {
  chatgpt: 'https://chatgpt.com/',
  gemini: 'https://gemini.google.com/app',
  claude: 'https://claude.ai/new',
  other: ''
};

export const ASSISTANT_NAMES: Record<ManualAssistant, string> = {
  gemini: 'Gemini',
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  other: ''
};

/** The name of the AI chat the user pastes into, e.g. "Gemini". Empty for "other". */
export function assistantName(settings: AiSettings): string {
  if (settings.provider === 'gemini') return 'Gemini';
  if (settings.provider === 'openai') return 'ChatGPT';
  if (settings.provider === 'anthropic') return 'Claude';
  return ASSISTANT_NAMES[settings.manualAssistant];
}

const SETTINGS_KEY = 'career_os_v5_ai_settings';
const API_KEY_KEY = 'career_os_v5_ai_key';

export const DEFAULT_AI_SETTINGS: AiSettings = {
  provider: 'manual',
  // Career OS is built on Google (Sign-in, Sheets, Drive, Gmail), so Gemini is the default AI.
  // People who already picked another assistant keep their choice.
  manualAssistant: 'gemini',
  model: '',
  rememberKey: false
};

export function readAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? { ...DEFAULT_AI_SETTINGS, ...(JSON.parse(raw) as Partial<AiSettings>) } : DEFAULT_AI_SETTINGS;
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

export function saveAiSettings(patch: Partial<AiSettings>): AiSettings {
  const next = { ...readAiSettings(), ...patch };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  // Move the key between storages if the "remember" choice changed
  const key = readAiKey();
  if (key) saveAiKey(key, next.rememberKey);
  return next;
}

export function readAiKey(): string {
  try {
    return sessionStorage.getItem(API_KEY_KEY) || localStorage.getItem(API_KEY_KEY) || '';
  } catch {
    return '';
  }
}

export function saveAiKey(key: string, remember: boolean): void {
  try {
    sessionStorage.removeItem(API_KEY_KEY);
    localStorage.removeItem(API_KEY_KEY);
    if (!key) return;
    (remember ? localStorage : sessionStorage).setItem(API_KEY_KEY, key.trim());
  } catch {
    // ignore
  }
}

export function clearAiKey(): void {
  saveAiKey('', false);
}

export function canRunInApp(settings: AiSettings = readAiSettings()): boolean {
  return settings.provider !== 'manual' && Boolean(readAiKey());
}

export function effectiveModel(settings: AiSettings): string {
  if (settings.provider === 'manual') return '';
  return settings.model.trim() || DEFAULT_MODELS[settings.provider];
}

async function callGemini(model: string, key: string, system: string, prompt: string): Promise<string> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }]
      })
    }
  );
  const body = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    error?: { message?: string; status?: string };
  };
  if (!res.ok) {
    const msg = body.error?.message ?? `Gemini error ${res.status}`;
    if (/location|region|not supported/i.test(msg)) {
      throw new Error(`${msg} — Gemini API may not be available in your region. Use "Copy & paste" mode with the Gemini app instead.`);
    }
    throw new Error(msg);
  }
  return (body.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
}

async function callOpenAI(model: string, key: string, system: string, prompt: string): Promise<string> {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt }
      ]
    })
  });
  const body = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
    error?: { message?: string };
  };
  if (!res.ok) throw new Error(body.error?.message ?? `OpenAI error ${res.status}`);
  return (body.choices?.[0]?.message?.content ?? '').trim();
}

async function callAnthropic(model: string, key: string, system: string, prompt: string): Promise<string> {
  // Loaded on demand so the SDK isn't in the main bundle.
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // The user's own key, used directly from their own browser.
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
  try {
    const stream = client.beta.messages.stream({
      model,
      max_tokens: 32000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'high' },
      system,
      messages: [{ role: 'user', content: prompt }]
    });
    const message = await stream.finalMessage();
    if (message.stop_reason === 'refusal') {
      throw new Error('Claude declined this request. Try rephrasing, or use another provider.');
    }
    return message.content
      .map((b) => (b.type === 'text' ? b.text : ''))
      .join('')
      .trim();
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new Error('Your Anthropic API key was rejected. Check it in AI settings.');
    if (err instanceof Anthropic.RateLimitError) throw new Error('Anthropic rate limit reached. Wait a minute and try again.');
    if (err instanceof Anthropic.APIError) throw new Error(`Anthropic API error ${err.status ?? ''}: ${err.message}`);
    throw err;
  }
}

/** Runs a prompt with the user's own AI provider, directly from the browser. Every send is audited (no content). */
export async function runAiPrompt(
  system: string,
  prompt: string,
  settings: AiSettings = readAiSettings(),
  purpose = 'ai.prompt'
): Promise<string> {
  if (settings.provider === 'manual') {
    throw new Error('Copy & paste mode: copy the prompt and run it in your own AI chat.');
  }
  const key = readAiKey();
  if (!key) throw new Error('Add your API key in AI settings first.');
  const model = effectiveModel(settings);
  const meta = { provider: settings.provider, model, purpose, characters: system.length + prompt.length };
  try {
    const out =
      settings.provider === 'gemini'
        ? await callGemini(model, key, system, prompt)
        : settings.provider === 'openai'
          ? await callOpenAI(model, key, system, prompt)
          : await callAnthropic(model, key, system, prompt);
    appendAuditEvent({ eventType: 'EXPORT', action: `Sent to ${settings.provider} (${purpose})`, module: 'ai', operation: purpose, afterMetadata: meta });
    return out;
  } catch (err) {
    appendAuditEvent({
      eventType: 'ERROR',
      action: `AI request failed (${purpose})`,
      module: 'ai',
      operation: purpose,
      result: 'ERROR',
      errorCode: 'AI_REQUEST_FAILED',
      afterMetadata: { ...meta, message: err instanceof Error ? err.message.slice(0, 120) : 'unknown' }
    });
    throw err;
  }
}
