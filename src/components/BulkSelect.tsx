import React, { useCallback, useState } from 'react';
import { CheckSquare, X } from 'lucide-react';

export function useSelection() {
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const stop = useCallback(() => {
    setSelecting(false);
    setSelected(new Set());
  }, []);
  return { selecting, start: () => setSelecting(true), stop, selected, toggle, setSelected };
}

export const SelectButton: React.FC<{ isZh: boolean; active: boolean; onClick: () => void }> = ({ isZh, active, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
      active ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
    }`}
  >
    <CheckSquare className="h-3.5 w-3.5" />
    {active ? (isZh ? '完成' : 'Done') : isZh ? '選擇' : 'Select'}
  </button>
);

/** Checkbox shown on each card while selecting. */
export const SelectBox: React.FC<{ checked: boolean; onChange: () => void; label: string }> = ({ checked, onChange, label }) => (
  <input type="checkbox" checked={checked} onChange={onChange} aria-label={label} className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600" />
);

export interface BulkAction {
  label: string;
  onClick: () => void;
  danger?: boolean;
}

export const SelectionBar: React.FC<{
  isZh: boolean;
  count: number;
  total: number;
  onSelectAll: () => void;
  onClear: () => void;
  onClose: () => void;
  actions: BulkAction[];
}> = ({ isZh, count, total, onSelectAll, onClear, onClose, actions }) => (
  <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 md:bottom-6" data-testid="selection-bar">
    <div className="flex w-full max-w-xl animate-sheet flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white/95 p-2.5 shadow-lg backdrop-blur">
      <button type="button" onClick={onClose} aria-label={isZh ? '取消選擇' : 'Cancel selection'} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100">
        <X className="h-4 w-4" />
      </button>
      <span className="text-sm font-medium tabular-nums text-slate-800">{isZh ? `已選 ${count} 項` : `${count} selected`}</span>
      <button type="button" onClick={count === total ? onClear : onSelectAll} className="text-xs font-medium text-indigo-600 hover:underline">
        {count === total ? (isZh ? '全部取消' : 'Clear') : isZh ? `全選（${total}）` : `Select all (${total})`}
      </button>
      <div className="ml-auto flex gap-2">
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            disabled={count === 0}
            onClick={a.onClick}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-40 ${
              a.danger ? 'bg-rose-600 text-white hover:bg-rose-700' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {a.label}
          </button>
        ))}
      </div>
    </div>
  </div>
);
