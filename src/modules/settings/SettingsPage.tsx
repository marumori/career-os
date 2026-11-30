import React, { useState } from 'react';
import { Download, Save, Upload } from 'lucide-react';
import { confirmSheet, toast } from '../../components/Feedback';
import { Language } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';

export const SettingsPage: React.FC = () => {
  const { t, data, updateSettings, exportSnapshot, previewSnapshot, restoreSnapshot } = useWorkspace();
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

  const L = (en: string, zh: string) => (data.settings.language === 'zh-HK' ? zh : en);
  const AREA: Record<string, string> = {
    opportunities: L('jobs', '職位'),
    applications: L('applications', '申請'),
    actions: L('to-dos', '待辦'),
    interviews: L('interviews', '面試'),
    contacts: L('contacts', '聯絡人'),
    careerEvidence: L('evidence items', '工作成就'),
    evidenceInbox: L('updates', '求職動態'),
    cvVersions: L('CVs', 'CV')
  };

  const handleRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error(L('This file is too large to be a Career OS backup.', '檔案太大，不像是 Career OS 備份。'));
      const raw = await file.text();
      const { exportedAt, counts } = previewSnapshot(raw);
      const summary = Object.entries(counts)
        .filter(([, n]) => n > 0)
        .map(([k, n]) => `${n} ${AREA[k] ?? k}`)
        .join(', ');
      const when = exportedAt ? new Date(exportedAt).toLocaleString(data.settings.language === 'zh-HK' ? 'zh-HK' : 'en-GB') : L('an unknown date', '不明日期');
      const ok = await confirmSheet({
        title: L('Restore this backup?', '還原這個備份？'),
        body: L(`Backup from ${when}: ${summary || 'no records'}.\nThe data in this browser now will be replaced. A copy is kept aside first.`, `${when} 的備份：${summary || '沒有紀錄'}。\n此瀏覽器內現有的資料會被取代，系統會先另存一份。`),
        confirmLabel: L('Restore', '還原'),
        danger: true
      });
      if (!ok) return;
      restoreSnapshot(raw);
      toast(L('Backup restored.', '已還原備份。'));
    } catch (err) {
      toast({ message: err instanceof Error ? err.message : String(err), tone: 'error' });
    }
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

        <div className="mt-5 border-t border-slate-100 pt-4">
          <h3 className="text-sm font-semibold text-slate-900">{L('Restore from a backup', '從備份還原')}</h3>
          <p className="mt-1 text-xs text-slate-500">
            {L(
              'Replaces the data in this browser with a backup file. What is here now is kept aside first. If Google Sheet sync is on, newer changes in your sheet are kept.',
              '用備份檔取代此瀏覽器內的資料，現有資料會先另存。如已開啟 Google Sheet 同步，Sheet 內較新的改動會保留。'
            )}
          </p>
          <label className="mt-3 inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <Upload className="h-4 w-4" />
            <span>{L('Choose backup file…', '選擇備份檔…')}</span>
            <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void handleRestore(e)} />
          </label>
        </div>
      </div>
    </div>
  );
};
