import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';

/**
 * App-wide feedback that feels native on an iPhone:
 *  - toast(): a short message above the tab bar, with an optional action (e.g. 復原)
 *  - confirmSheet(): a bottom sheet instead of the browser's grey confirm() box
 */

interface ToastInput {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: 'success' | 'info' | 'error';
}

interface ConfirmInput {
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
}

const TOAST_EVENT = 'career-os:toast';
const CONFIRM_EVENT = 'career-os:confirm';

export function toast(input: ToastInput | string): void {
  const detail = typeof input === 'string' ? { message: input } : input;
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail }));
}

export function confirmSheet(input: ConfirmInput): Promise<boolean> {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent(CONFIRM_EVENT, { detail: { ...input, resolve } }));
  });
}

export const FeedbackHost: React.FC = () => {
  const { syncNotice, clearSyncNotice, data } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const [current, setCurrent] = useState<(ToastInput & { id: number }) | null>(null);
  const [ask, setAsk] = useState<(ConfirmInput & { resolve: (v: boolean) => void }) | null>(null);
  const timer = useRef<number | null>(null);

  const show = useCallback((t: ToastInput) => {
    if (timer.current) window.clearTimeout(timer.current);
    setCurrent({ ...t, id: Date.now() });
    timer.current = window.setTimeout(() => setCurrent(null), t.onAction ? 6000 : 3800);
  }, []);

  useEffect(() => {
    const onToast = (e: Event) => show((e as CustomEvent<ToastInput>).detail);
    const onConfirm = (e: Event) => setAsk((e as CustomEvent<ConfirmInput & { resolve: (v: boolean) => void }>).detail);
    window.addEventListener(TOAST_EVENT, onToast);
    window.addEventListener(CONFIRM_EVENT, onConfirm);
    return () => {
      window.removeEventListener(TOAST_EVENT, onToast);
      window.removeEventListener(CONFIRM_EVENT, onConfirm);
    };
  }, [show]);

  // Workspace notices (imports, sync results…) appear as toasts on every page.
  useEffect(() => {
    if (!syncNotice) return;
    show({ message: syncNotice });
    clearSyncNotice();
  }, [syncNotice, clearSyncNotice, show]);

  const answer = (v: boolean) => {
    ask?.resolve(v);
    setAsk(null);
  };

  return (
    <>
      {current && (
        <div
          key={current.id}
          role="status"
          className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[60] mx-auto flex max-w-md animate-[toastIn_.22s_ease-out] items-center gap-3 rounded-2xl bg-slate-900/95 px-4 py-3 text-sm text-white shadow-xl backdrop-blur md:bottom-6"
        >
          <CheckCircle2 className={`h-5 w-5 shrink-0 ${current.tone === 'error' ? 'text-rose-400' : 'text-emerald-400'}`} />
          <span className="min-w-0 flex-1 leading-snug">{current.message}</span>
          {current.onAction && current.actionLabel && (
            <button
              type="button"
              onClick={() => {
                current.onAction?.();
                setCurrent(null);
              }}
              className="min-h-[36px] shrink-0 rounded-lg px-2 font-semibold text-indigo-300"
            >
              {current.actionLabel}
            </button>
          )}
          <button type="button" aria-label={isZh ? '關閉' : 'Close'} onClick={() => setCurrent(null)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {ask && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/40 sm:items-center" onClick={() => answer(false)}>
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm animate-[sheetUp_.22s_ease-out] rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5"
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />
            <h3 className="text-base font-semibold text-slate-900">{ask.title}</h3>
            {ask.body && <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{ask.body}</p>}
            <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
              <button
                type="button"
                onClick={() => answer(true)}
                className={`min-h-[48px] flex-1 rounded-xl px-4 text-base font-semibold text-white ${ask.danger ? 'bg-rose-600 active:bg-rose-700' : 'bg-indigo-600 active:bg-indigo-700'}`}
              >
                {ask.confirmLabel}
              </button>
              <button type="button" onClick={() => answer(false)} className="min-h-[48px] flex-1 rounded-xl bg-slate-100 px-4 text-base font-medium text-slate-700 active:bg-slate-200">
                {ask.cancelLabel ?? (isZh ? '取消' : 'Cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
