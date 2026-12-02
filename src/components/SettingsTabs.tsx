import React from 'react';
import { ModuleId } from '../types';
import { useWorkspace } from '../hooks/useWorkspace';

export const SETTINGS_SECTIONS: ModuleId[] = ['settings', 'integrations', 'sync-audit'];

/** Settings, Google & sync, and the audit log live under one "Settings" entry in the nav. */
export const SettingsTabs: React.FC<{ active: ModuleId; onSelect: (m: ModuleId) => void }> = ({ active, onSelect }) => {
  const { t } = useWorkspace();
  return (
    <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
      {SETTINGS_SECTIONS.map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={active === id}
          onClick={() => onSelect(id)}
          className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium sm:text-sm ${
            active === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {t.modules[id]}
        </button>
      ))}
    </div>
  );
};
