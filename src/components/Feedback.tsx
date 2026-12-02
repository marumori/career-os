import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';
import type { MergeField } from '../lib/duplicates/duplicates';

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

export interface DuplicateInput {
  title: string;
  /** One line naming the record already saved. */
  existingLabel: string;
  /** Why it looks like the same thing. */
  reason: string;
  fields: MergeField[];
  fieldLabel: (key: string) => string;
  /** Offer "Save anyway" (hidden when saving a second copy makes no sense). */
  allowSaveAnyway?: boolean;
}
export interface DuplicateAnswer {
  choice: 'merge' | 'save' | 'open' | 'cancel';
  fields: string[];
}

const TOAST_EVENT = 'career-os:toast';
const DUP_EVENT = 'career-os:duplicate';
const CONFIRM_EVENT = 'career-os:confirm';

export function toast(input: ToastInput | string): void {
  const detail = typeof input === 'string' ? { message: input } : input;
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail }));
}

let hostMounted = false;

export function confirmSheet(input: ConfirmInput): Promise<boolean> {
  // Before the app shell is on screen (e.g. during setup) fall back to the browser's own box.
  if (!hostMounted) return Promise.resolve(window.confirm([input.title, input.body].filter(Boolean).join('\n\n')));
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent(CONFIRM_EVENT, { detail: { ...input, resolve } }));
  });
}

/** Asks what to do when a new record looks like one already saved. */
export function duplicateSheet(input: DuplicateInput): Promise<DuplicateAnswer> {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent(DUP_EVENT, { detail: { ...input, resolve } }));
  });
}

const DuplicateDialog: React.FC<{ ask: DuplicateInput & { resolve: (a: DuplicateAnswer) => void }; isZh: boolean; done: () => void }> = ({ ask, isZh, done }) => {
  const L = (en: string, zh: string) => (isZh ? zh : en);
  const [chosen, setChosen] = useState<string[]>(ask.fields.filter((f) => f.kind !== 'conflict').map((f) => f.key));
  const answer = (choice: DuplicateAnswer['choice']) => {
    ask.resolve({ choice, fields: choice === 'merge' ? chosen : [] });
    done();
  };
  const toggle = (k: string) => setChosen((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]));
  const short = (v: string) => (v.length > 60 ? `${v.slice(0, 60)}…` : v) || L('(empty)', '（空白）');
  return (
    <div className="fixed inset-0 z-[70] flex animate-fade items-end justify-center bg-slate-900/40 sm:items-center" onClick={() => answer('cancel')}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ask.title}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-md animate-sheet sm:animate-dialog overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5"
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />
        <h3 className="text-base font-semibold text-slate-900">{ask.title}</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          <span className="font-medium text-slate-800">{ask.existingLabel}</span> · {ask.reason}
        </p>
        {ask.fields.length > 0 ? (
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{L('Merge adds these to the saved record', '合併會把以下資料加到已儲存的紀錄')}</p>
            <ul className="mt-2 space-y-1.5">
              {ask.fields.map((f) => (
                <li key={f.key}>
                  <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 p-2 text-xs">
                    <input type="checkbox" className="mt-0.5 accent-indigo-600" checked={chosen.includes(f.key)} onChange={() => toggle(f.key)} />
                    <span className="min-w-0">
                      <span className="font-medium text-slate-800">{ask.fieldLabel(f.key)}</span>
                      <span className="ml-1 text-slate-400">
                        {f.kind === 'fill' ? L('fill in', '補上') : f.kind === 'append' ? L('add to notes', '加到備註') : L('replace', '取代')}
                      </span>
                      <span className="block break-words text-slate-500">
                        {f.kind === 'conflict' && <><s>{short(f.existing)}</s> → </>}
                        {short(f.incoming)}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-500">{L('Nothing new to add: the saved record already has these details.', '沒有新資料：已儲存的紀錄已包含這些內容。')}</p>
        )}
        <div className="mt-5 flex flex-col gap-2">
          {ask.fields.length > 0 && (
            <button type="button" onClick={() => answer('merge')} disabled={chosen.length === 0} className="min-h-[48px] rounded-xl bg-indigo-600 px-4 text-base font-semibold text-white active:bg-indigo-700 disabled:opacity-50">
              {L('Merge into saved record', '合併到已儲存的紀錄')}
            </button>
          )}
          <button type="button" onClick={() => answer('open')} className={`min-h-[48px] rounded-xl px-4 text-base font-medium ${ask.fields.length ? 'bg-slate-100 text-slate-700' : 'bg-indigo-600 font-semibold text-white'}`}>
            {L('Open saved record', '打開已儲存的紀錄')}
          </button>
          {ask.allowSaveAnyway !== false && (
            <button type="button" onClick={() => answer('save')} className="min-h-[44px] rounded-xl px-4 text-sm font-medium text-slate-600 active:bg-slate-100">
              {L('Save as a separate record anyway', '仍然另存一筆')}
            </button>
          )}
          <button type="button" onClick={() => answer('cancel')} className="min-h-[44px] rounded-xl px-4 text-sm text-slate-500">
            {L('Cancel', '取消')}
          </button>
        </div>
      </div>
    </div>
  );
};

export const FeedbackHost: React.FC = () => {
  const { syncNotice, clearSyncNotice, data } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const [current, setCurrent] = useState<(ToastInput & { id: number }) | null>(null);
  const [ask, setAsk] = useState<(ConfirmInput & { resolve: (v: boolean) => void }) | null>(null);
  const [dup, setDup] = useState<(DuplicateInput & { resolve: (a: DuplicateAnswer) => void }) | null>(null);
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
    const onDup = (e: Event) => setDup((e as CustomEvent<DuplicateInput & { resolve: (a: DuplicateAnswer) => void }>).detail);
    window.addEventListener(CONFIRM_EVENT, onConfirm);
    window.addEventListener(DUP_EVENT, onDup);
    hostMounted = true;
    return () => {
      hostMounted = false;
      window.removeEventListener(DUP_EVENT, onDup);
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
          className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[75] mx-auto flex max-w-md animate-toast items-center gap-3 rounded-2xl bg-slate-900/95 px-4 py-3 text-sm text-white shadow-xl backdrop-blur md:bottom-6"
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

      {dup && <DuplicateDialog key={dup.title + dup.existingLabel} ask={dup} isZh={isZh} done={() => setDup(null)} />}

      {ask && (
        <div className="fixed inset-0 z-[70] flex animate-fade items-end justify-center bg-slate-900/40 sm:items-center" onClick={() => answer(false)}>
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm animate-sheet sm:animate-dialog rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5"
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />
            <h3 className="text-base font-semibold text-slate-900">{ask.title}</h3>
            {ask.body && <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-line text-slate-600">{ask.body}</p>}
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
