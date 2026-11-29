import React, { useState } from 'react';
import { Download, Save } from 'lucide-react';
import { Language } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';

export const SettingsPage: React.FC = () => {
  const { t, data, updateSettings, exportSnapshot } = useWorkspace();
  const [savedNotice, setSavedNotice] = useState(false);

  const [form, setForm] = useState({
    language: data.settings.language,
    timezone: data.settings.timezone,
    currency: data.settings.currency,
    dateFormat: data.settings.dateFormat,
    warningDays: data.settings.followUpUrgencyDays.warning,
    urgentDays: data.settings.followUpUrgencyDays.urgent
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      language: form.language as Language,
      timezone: form.timezone,
      currency: form.currency,
      dateFormat: form.dateFormat,
      followUpUrgencyDays: {
        warning: Number(form.warningDays) || 7,
        urgent: Number(form.urgentDays) || 14
      }
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  const handleExport = () => {
    const json = exportSnapshot();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `career-os-local-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.settings.title}</h1>
          <p className="text-sm text-slate-500">{t.settings.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event('career-os:open-setup'))}
          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
        >
          {data.settings.language === 'zh-HK' ? '重新執行設定精靈' : 'Run setup wizard'}
        </button>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {t.settings.language}
            </label>
            <select
              value={form.language}
              onChange={(e) => setForm({ ...form, language: e.target.value as Language })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="zh-HK">繁體中文 (香港)</option>
              <option value="en">English</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {t.settings.timezone}
            </label>
            <input
              value={form.timezone}
              onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {t.settings.currency}
            </label>
            <select
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="HKD">HKD</option>
              <option value="USD">USD</option>
              <option value="GBP">GBP</option>
              <option value="JPY">JPY</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {t.settings.dateFormat}
            </label>
            <select
              value={form.dateFormat}
              onChange={(e) =>
                setForm({ ...form, dateFormat: e.target.value as 'DD/MM/YYYY' | 'YYYY-MM-DD' })
              }
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="DD/MM/YYYY">DD/MM/YYYY</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {t.settings.urgencyWarningDays}
            </label>
            <input
              type="number"
              min={1}
              value={form.warningDays}
              onChange={(e) => setForm({ ...form, warningDays: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {t.settings.urgencyUrgentDays}
            </label>
            <input
              type="number"
              min={1}
              value={form.urgentDays}
              onChange={(e) => setForm({ ...form, urgentDays: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <div className="text-xs font-medium text-emerald-700">
            {savedNotice ? t.settings.saved : ''}
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <Save className="h-4 w-4" />
            <span>{t.common.save}</span>
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">{t.settings.dataManagement}</h2>
        <p className="mt-1 text-xs text-slate-500">{t.settings.exportDesc}</p>
        <button
          type="button"
          onClick={handleExport}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <Download className="h-4 w-4" />
          <span>{t.settings.exportJson}</span>
        </button>
      </div>
    </div>
  );
};
