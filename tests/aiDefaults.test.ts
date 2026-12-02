import { describe, expect, it } from 'vitest';
import { assistantName, DEFAULT_AI_SETTINGS } from '../src/lib/ai/providers';

describe('AI defaults', () => {
  it('defaults to Gemini with no key needed', () => {
    expect(DEFAULT_AI_SETTINGS.provider).toBe('manual');
    expect(DEFAULT_AI_SETTINGS.manualAssistant).toBe('gemini');
    expect(assistantName(DEFAULT_AI_SETTINGS)).toBe('Gemini');
  });

  it('names the chat that matches the chosen assistant or API provider', () => {
    expect(assistantName({ ...DEFAULT_AI_SETTINGS, manualAssistant: 'chatgpt' })).toBe('ChatGPT');
    expect(assistantName({ ...DEFAULT_AI_SETTINGS, manualAssistant: 'other' })).toBe('');
    expect(assistantName({ ...DEFAULT_AI_SETTINGS, provider: 'anthropic' })).toBe('Claude');
  });
});
