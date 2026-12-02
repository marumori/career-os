import React, { useState } from 'react';
import { Download, Save, Upload } from 'lucide-react';
import { confirmSheet, toast } from '../../components/Feedback';
import { Language } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';
import { label } from '../../lib/i18n/labels';

export const SettingsPage: React.FC = () => {
  const { t, data, updateSettings, exportSnapshot, previewSnapshot, restoreSnapshot } = useWorkspace();
  const [savedNotice, setSavedNotice] = useState(false);

  const [form, setForm] = useState({
    language: data.settings.language,
    timezone: data.settings.timezone,
    currency: data.settings.currency,
    dateFormat: data.settings.dateFormat,
    warningDays: data.settings.followUpUrgencyDays.warning,
    urgentDays: data.settings.followUpUrgencyDays.urgent,
    followUpRules: data.settings.followUpRules ?? [],
    followUpWorkingDays: data.settings.followUpWorkingDays ?? false,
    rollOverdueFollowUps: data.settings.rollOverdueFollowUps ?? true
  });
  // Statuses that can still go quiet; closed ones and Offer never get a reminder.
  const chaseable = data.settings.applicationStatuses.filter((st) => !['Rejected', 'Withdrawn', 'Accepted', 'Offer', 'On Hold'].includes(st));
  const ruleDays = (st: string) => form.followUpRules.find((r) => r.status === st)?.afterDays;
  const setRule = (st: string, v: string) => {
    const rest = form.followUpRules.filter((r) => r.status !== st);
    const n = Number(v);
    setForm({ ...form, followUpRules: v === '' ? rest : [...rest, { status: st, afterDays: Math.max(0, Math.round(n) || 0) }] });
  };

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
      },
      followUpRules: form.followUpRules,
      followUpWorkingDays: form.followUpWorkingDays,
      rollOverdueFollowUps: form.rollOverdueFollowUps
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
          className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-left text-xs font-medium text-indigo-700 hover:bg-indigo-50"
        >
          <span className="block">{data.settings.language === 'zh-HK' ? '重新設定 CV、目標職位同 AI' : 'Redo setup: CV, target roles, AI'}</span>
          <span className="block text-[11px] font-normal text-slate-500">
            {data.settings.language === 'zh-HK' ? '一步步重新行一次，已有資料唔會刪除' : 'Step by step again; nothing you saved is deleted'}
          </span>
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
              <option value="SGD">SGD</option>
              <option value="EUR">EUR</option>
              <option value="AUD">AUD</option>
              <option value="CAD">CAD</option>
              <option value="CNY">CNY</option>
              <option value="TWD">TWD</option>
              <option value="MYR">MYR</option>
              <option value="INR">INR</option>
              {!['HKD', 'USD', 'GBP', 'JPY', 'SGD', 'EUR', 'AUD', 'CAD', 'CNY', 'TWD', 'MYR', 'INR'].includes(form.currency) && <option value={form.currency}>{form.currency}</option>}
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

        <fieldset className="rounded-lg border border-slate-200 p-4">
          <legend className="px-1 text-xs font-semibold text-slate-800">{L('Follow-up timing', '跟進節奏')}</legend>
          <p className="mb-3 text-xs text-slate-500">
            {L(
              'How long to wait with no news before a follow-up is due, for each status. Leave blank to use the warning days above; 0 means never remind.',
              '每個狀態沒有消息多久後提醒你跟進。留空則使用上面的提醒日數；填 0 即不提醒。'
            )}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {chaseable.map((st) => (
              <label key={st} className="text-xs text-slate-700">
                <span className="mb-1 block">{label(st, data.settings.language === 'zh-HK')}</span>
                <span className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    value={ruleDays(st) ?? ''}
                    placeholder={String(form.warningDays)}
                    onChange={(e) => setRule(st, e.target.value)}
                    className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
                  />
                  <span className="text-slate-500">{form.followUpWorkingDays ? L('working days', '個工作日') : L('days', '日')}</span>
                </span>
              </label>
            ))}
          </div>
          <label className="mt-3 flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={form.followUpWorkingDays} onChange={(e) => setForm({ ...form, followUpWorkingDays: e.target.checked })} className="rounded border-slate-300" />
            {L('Count working days only (Mon to Fri)', '只計工作日（星期一至五）')}
          </label>
          <label className="mt-2 flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={form.rollOverdueFollowUps} onChange={(e) => setForm({ ...form, rollOverdueFollowUps: e.target.checked })} className="rounded border-slate-300" />
            {L('Move overdue automatic follow-ups to today, noting there is still no reply', '把已過期的自動跟進移到今天，並註明「仍未有回覆」')}
          </label>
        </fieldset>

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
