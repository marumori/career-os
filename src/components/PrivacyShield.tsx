import React, { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';
import { readAppLock } from '../lib/security/appLock';

/**
 * One-tap privacy screen: covers the whole app (for screen sharing, or when
 * someone walks by). Stays on across reloads in this tab. With the app lock on,
 * showing the data again needs the owner's Google sign-in.
 */
const KEY = 'career_os_v7_hidden';
const EVENT = 'career-os:privacy';

export function isHidden(): boolean {
  try {
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setHidden(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(KEY, '1');
    else sessionStorage.removeItem(KEY);
    window.dispatchEvent(new CustomEvent(EVENT));
  } catch {
    /* ignore */
  }
}

function useHidden(): boolean {
  const [hidden, setState] = useState(() => isHidden());
  useEffect(() => {
    const on = () => setState(isHidden());
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return hidden;
}

export const HideButton: React.FC<{ isZh: boolean }> = ({ isZh }) => (
  <button
    type="button"
    onClick={() => setHidden(true)}
    aria-label={isZh ? '隱藏畫面' : 'Hide screen'}
    title={isZh ? '隱藏畫面（Shift + H）' : 'Hide screen (Shift + H)'}
    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-xs font-medium text-slate-600 hover:bg-slate-100"
  >
    <EyeOff className="h-4 w-4 text-slate-500" />
    <span className="hidden sm:inline">{isZh ? '隱藏' : 'Hide'}</span>
  </button>
);

export const PrivacyShield: React.FC = () => {
  const hidden = useHidden();
  const { data, reconnectAndSync, errorMessage } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const [busy, setBusy] = useState(false);

  // Shift + H hides from anywhere except while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
      if (e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'h') setHidden(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!hidden) return null;
  const needsSignIn = readAppLock();
  const show = async () => {
    if (!needsSignIn) return setHidden(false);
    setBusy(true);
    try {
      await reconnectAndSync();
      // reconnectAndSync reports errors itself; only the owner's sign-in marks this tab unlocked.
      if (sessionStorage.getItem('career_os_v7_unlocked') === '1') setHidden(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex animate-fade items-center justify-center bg-slate-100/70 p-4 backdrop-blur-2xl" data-testid="privacy-shield">
      <div className="w-full max-w-xs rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-600">
          <EyeOff className="h-5 w-5" />
        </span>
        <div className="mt-3 text-sm font-semibold text-slate-900">{isZh ? '畫面已隱藏' : 'Screen hidden'}</div>
        <button
          type="button"
          onClick={show}
          disabled={busy}
          className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          <Eye className="h-4 w-4" />
          {needsSignIn ? (isZh ? '用 Google 登入顯示' : 'Sign in with Google to show') : isZh ? '顯示' : 'Show'}
        </button>
        {needsSignIn && errorMessage && <p className="mt-2 text-xs text-rose-700">{errorMessage}</p>}
      </div>
    </div>
  );
};
