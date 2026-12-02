import React, { useMemo, useState } from 'react';
import { Edit2, FileText, Plus, Search, Trash2 } from 'lucide-react';
import { Application } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';
import { label } from '../../lib/i18n/labels';

const STATUS_PILL: Record<string, string> = {
  Applied: 'bg-sky-100 text-sky-800',
  Viewed: 'bg-sky-100 text-sky-800',
  Screening: 'bg-indigo-100 text-indigo-800',
  Interviewing: 'bg-violet-100 text-violet-800',
  Offer: 'bg-emerald-100 text-emerald-800',
  Accepted: 'bg-emerald-600 text-white',
  Rejected: 'bg-rose-100 text-rose-700',
  Withdrawn: 'bg-slate-200 text-slate-600',
  'On Hold': 'bg-amber-100 text-amber-800'
};
import { daysSince, formatDateBySetting } from '../../lib/config/defaults';
import { EmptyState } from '../../components/StateViews';
import { confirmSheet, toast } from '../../components/Feedback';
import { SelectBox, SelectButton, SelectionBar, useSelection } from '../../components/BulkSelect';
import { resolveDuplicate } from '../../components/duplicateFlow';
import { openApplication } from './ApplicationDetail';
import { APPLICATION_MERGE_KEYS, findApplicationDuplicate } from '../../lib/duplicates/duplicates';

/** Set before navigating here to open the list filtered to one status (e.g. from Home). */
export const APPS_STATUS_FILTER_KEY = 'career_os_apps_status_filter';

function takeStatusFilter(): string {
  try {
    const v = sessionStorage.getItem(APPS_STATUS_FILTER_KEY) ?? '';
    sessionStorage.removeItem(APPS_STATUS_FILTER_KEY);
    return v;
  } catch {
    return '';
  }
}

export const ApplicationsPage: React.FC = () => {
  const {
    t,
    data,
    activeApplications,
    activeOpportunities,
    activeCvVersions,
    updateOpportunity,
    createLinkedOpportunity,
    createApplication,
    updateApplication,
    deleteApplication,
    deleteMany
  } = useWorkspace();

  const isZh = data.settings.language === 'zh-HK';
  const sel = useSelection();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(takeStatusFilter);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const primaryCvId = activeCvVersions.find((c) => c.isPrimary)?.id ?? '';

  const [form, setForm] = useState({
    company: '',
    jobTitle: '',
    linkedOpportunityId: '',
    cvVersionId: primaryCvId,
    status: data.settings.applicationStatuses[0] ?? 'Applied',
    appliedDate: new Date().toISOString().slice(0, 10),
    applicationChannel: data.settings.applicationChannels[0] ?? 'Direct',
    applicationMethod: data.settings.applicationMethods[0] ?? 'Company Website',
    evidenceSource: data.settings.evidenceSources[0] ?? 'Manual Input',
    notes: ''
  });

  const cvMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const cv of activeCvVersions) {
      map.set(cv.id, cv.label);
    }
    return map;
  }, [activeCvVersions]);

  // Offers side by side: pay lives on the linked job, so edits here update that job.
  const offers = useMemo(
    () =>
      activeApplications
        .filter((a) => a.status === 'Offer' || a.status === 'Accepted')
        .map((a) => ({ app: a, job: activeOpportunities.find((o) => o.id === a.linkedOpportunityId) })),
    [activeApplications, activeOpportunities]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = statusFilter ? activeApplications.filter((a) => a.status === statusFilter) : activeApplications;
    if (!q) return base;
    return base.filter(
      (a) =>
        a.company.toLowerCase().includes(q) ||
        a.jobTitle.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q)
    );
  }, [activeApplications, query, statusFilter]);

  const resetForm = () => {
    setEditingId(null);
    setForm({
      company: '',
      jobTitle: '',
      linkedOpportunityId: '',
      cvVersionId: primaryCvId,
      status: data.settings.applicationStatuses[0] ?? 'Applied',
      appliedDate: new Date().toISOString().slice(0, 10),
      applicationChannel: data.settings.applicationChannels[0] ?? 'Direct',
      applicationMethod: data.settings.applicationMethods[0] ?? 'Company Website',
      evidenceSource: data.settings.evidenceSources[0] ?? 'Manual Input',
      notes: ''
    });
  };

  const handleEdit = (app: Application) => {
    setEditingId(app.id);
    setForm({
      company: app.company,
      jobTitle: app.jobTitle,
      linkedOpportunityId: app.linkedOpportunityId ?? '',
      cvVersionId: app.cvVersionId ?? '',
      status: app.status,
      appliedDate: app.appliedDate,
      applicationChannel: app.applicationChannel,
      applicationMethod: app.applicationMethod,
      evidenceSource: app.evidenceSource,
      notes: app.notes ?? ''
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.company.trim() || !form.jobTitle.trim()) return;
    const payload = {
      ...form,
      linkedOpportunityId: form.linkedOpportunityId.trim() || undefined,
      cvVersionId: form.cvVersionId.trim() || undefined
    };
    if (editingId) {
      updateApplication(editingId, payload);
    } else {
      const match = findApplicationDuplicate(payload, activeApplications);
      const out = await resolveDuplicate({
        match,
        incoming: payload,
        keys: APPLICATION_MERGE_KEYS,
        module: 'applications',
        isZh,
        title: ['You already track this application', '你已在追蹤這個申請']
      });
      if (out.action === 'cancel') return;
      if (out.action === 'open' && match) setQuery(match.record.id);
      else if (out.action === 'merged' && match) {
        updateApplication(match.record.id, out.patch as Partial<Application>);
        toast(isZh ? '已合併到現有申請' : 'Merged into the existing application');
      } else {
        createApplication(
          out.action === 'create' && out.duplicateOf ? { ...payload, notes: [payload.notes, `Possible duplicate of ${out.duplicateOf}`].filter(Boolean).join('\n') } : payload
        );
      }
    }
    setShowForm(false);
    resetForm();
  };

  const getUrgencyBadge = (app: Application) => {
    if (['Rejected', 'Withdrawn', 'Accepted'].includes(app.status)) return null;
    const days = daysSince(app.lastActivityAt);
    const { warning, urgent } = data.settings.followUpUrgencyDays;
    if (days >= urgent) {
      return (
        <span className="whitespace-nowrap rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">
          {t.applications.urgencyUrgent} ({days} {t.applications.daysSinceActivity})
        </span>
      );
    }
    if (days >= warning) {
      return (
        <span className="whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
          {t.applications.urgencyWarning} ({days} {t.applications.daysSinceActivity})
        </span>
      );
    }
    // On track needs no badge, only a quiet "last update" note.
    const zh = data.settings.language === 'zh-HK';
    return (
      <span className="whitespace-nowrap text-[11px] text-slate-400">
        {days <= 0 ? (zh ? '今日有更新' : 'Updated today') : zh ? `${days} 日前更新` : `Updated ${days}d ago`}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.applications.title}</h1>
          <p className="text-sm text-slate-500">{t.applications.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowForm(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-indigo-700 sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            <span>{t.applications.newItem}</span>
          </button>
        </div>
      </div>

      <div className="flex gap-2">
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.common.searchPlaceholder}
          className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
        />
      </div>
      <SelectButton isZh={isZh} active={sel.selecting} onClick={sel.selecting ? sel.stop : sel.start} />
      </div>
      {statusFilter && (
        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500">{isZh ? '只顯示：' : 'Showing only:'}</span>
          <button type="button" onClick={() => setStatusFilter('')} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 font-medium text-indigo-700 hover:bg-indigo-100">
            {label(statusFilter, isZh)} <span aria-hidden>×</span>
            <span className="sr-only">{isZh ? '清除篩選' : 'Clear filter'}</span>
          </button>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-xl border border-indigo-200 bg-white p-4 shadow-sm"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.applications.company} *
              </label>
              <input
                required
                value={form.company}
                onChange={(e) => setForm({ ...form, company: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.applications.jobTitle} *
              </label>
              <input
                required
                value={form.jobTitle}
                onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.common.status}
              </label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                {data.settings.applicationStatuses.map((s) => (
                  <option key={s} value={s}>{label(s, isZh)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.applications.appliedDate}
              </label>
              <input
                type="date"
                value={form.appliedDate}
                onChange={(e) => setForm({ ...form, appliedDate: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <details className="rounded-lg border border-slate-200">
            <summary className="flex min-h-[44px] cursor-pointer items-center px-3 text-sm text-slate-600">{isZh ? '更多資料（選填）' : 'More details (optional)'}</summary>
            <div className="grid grid-cols-1 gap-3 px-3 pb-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.applications.channel}
              </label>
              <select
                value={form.applicationChannel}
                onChange={(e) => setForm({ ...form, applicationChannel: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                {data.settings.applicationChannels.map((c) => (
                  <option key={c} value={c}>{label(c, isZh)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.applications.method}
              </label>
              <select
                value={form.applicationMethod}
                onChange={(e) => setForm({ ...form, applicationMethod: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                {data.settings.applicationMethods.map((m) => (
                  <option key={m} value={m}>{label(m, isZh)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.applications.evidenceSource}
              </label>
              <select
                value={form.evidenceSource}
                onChange={(e) => setForm({ ...form, evidenceSource: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                {data.settings.evidenceSources.map((src) => (
                  <option key={src} value={src}>{label(src, isZh)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {isZh ? '使用的 CV 版本 (選填)' : 'CV Version Used (Optional)'}
              </label>
              <select
                value={form.cvVersionId}
                onChange={(e) => setForm({ ...form, cvVersionId: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="">{isZh ? '— 未指定 CV —' : '— None —'}</option>
                {activeCvVersions.map((cv) => (
                  <option key={cv.id} value={cv.id}>
                    {cv.id} · {cv.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.applications.linkedOpp}
              </label>
              <select
                value={form.linkedOpportunityId}
                onChange={(e) => setForm({ ...form, linkedOpportunityId: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">{isZh ? '— 無 —' : '— None —'}</option>
                {activeOpportunities.map((o) => (
                  <option key={o.id} value={o.id}>{o.company} · {o.jobTitle}</option>
                ))}
              </select>
            </div>
            </div>
          </details>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {t.common.notes}
            </label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white"
            >
              {t.common.save}
            </button>
          </div>
        </form>
      )}

      {offers.length > 0 && (
        <section className="rounded-xl border border-emerald-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            {offers.length > 1 ? (isZh ? `比較 ${offers.length} 個 Offer` : `Compare ${offers.length} offers`) : isZh ? '你的 Offer' : 'Your offer'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {isZh ? '底薪及花紅／佣金記錄在對應職位，在此修改會同步到 Google Sheet。' : 'Pay is kept on the linked job; changes here sync to your Google Sheet.'}
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs text-slate-500">
                  <th className="py-2 pr-3 font-medium">{isZh ? '公司／職位' : 'Company / role'}</th>
                  <th className="py-2 pr-3 font-medium">{isZh ? '底薪' : 'Base pay'}</th>
                  <th className="py-2 pr-3 font-medium">{isZh ? '花紅／佣金' : 'Bonus / commission'}</th>
                  <th className="py-2 font-medium">{isZh ? '地點' : 'Location'}</th>
                </tr>
              </thead>
              <tbody>
                {offers.map(({ app, job }) => (
                  <tr key={app.id} className="border-b border-slate-50 align-top last:border-0">
                    <td className="max-w-[16rem] py-2 pr-3">
                      <button type="button" onClick={() => openApplication(app.id)} title={app.company} className="line-clamp-2 text-left font-medium text-slate-900 hover:text-indigo-700">
                        {app.company}
                      </button>
                      <div className="line-clamp-2 text-xs text-slate-500" title={app.jobTitle}>{app.jobTitle}{app.status === 'Accepted' ? (isZh ? ' · 已接受' : ' · accepted') : ''}</div>
                    </td>
                    {job ? (
                      <>
                        <td className="py-2 pr-3">
                          <input
                            key={`pay-${job.id}-${job.updatedAt}`}
                            defaultValue={job.salaryRange ?? ''}
                            onBlur={(e) => e.target.value !== (job.salaryRange ?? '') && updateOpportunity(job.id, { salaryRange: e.target.value || undefined })}
                            placeholder={isZh ? '例如 HK$55,000 / 月' : 'e.g. HK$55,000 / month'}
                            aria-label={isZh ? `${app.company} 底薪` : `${app.company} base pay`}
                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
                          />
                        </td>
                        <td className="py-2 pr-3">
                          <input
                            key={`bonus-${job.id}-${job.updatedAt}`}
                            defaultValue={job.variablePay ?? ''}
                            onBlur={(e) => e.target.value !== (job.variablePay ?? '') && updateOpportunity(job.id, { variablePay: e.target.value || undefined })}
                            placeholder={isZh ? '例如 13 糧 + 2 個月花紅' : 'e.g. 13th month + 2 months bonus'}
                            aria-label={isZh ? `${app.company} 花紅` : `${app.company} bonus`}
                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
                          />
                        </td>
                        <td className="py-2 text-slate-700">{job.location || '—'}</td>
                      </>
                    ) : (
                      <td colSpan={3} className="py-2">
                        <button
                          type="button"
                          onClick={() => createLinkedOpportunity(app.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {isZh ? '記錄薪酬' : 'Record the pay'}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {filtered.length === 0 ? (
        query.trim() || statusFilter ? (
          <EmptyState
            title={isZh ? '冇符合嘅申請' : 'No matching applications'}
            description={isZh ? '試吓改搜尋字眼，或者清除篩選。' : 'Try other words, or clear the filter.'}
            action={
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setStatusFilter('');
                }}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {isZh ? '清除搜尋同篩選' : 'Clear search and filter'}
              </button>
            }
          />
        ) : (
          <EmptyState
            title={isZh ? '仲未有申請' : 'No applications yet'}
            description={
              isZh
                ? '喺「職位」撳「我已申請」，申請就會自動出現喺度；或者撳上面「新增申請」。'
                : 'Tap "I applied" on a job and it shows up here, or use "New application" above.'
            }
            action={
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('career-os:navigate', { detail: 'opportunities' }))}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                {isZh ? '去職位' : 'Go to jobs'}
              </button>
            }
          />
        )
      ) : (
        <div className="space-y-3">
          {filtered.map((app) => (
            <div
              key={app.id}
              className={`rounded-xl border bg-white p-4 shadow-sm transition-colors duration-200 hover:border-slate-300 ${
                sel.selecting && sel.selected.has(app.id) ? 'border-indigo-400 ring-1 ring-indigo-300' : 'border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                {sel.selecting && (
                  <SelectBox checked={sel.selected.has(app.id)} onChange={() => sel.toggle(app.id)} label={`${app.company} ${app.jobTitle}`} />
                )}
                <div className={sel.selecting ? 'min-w-0 flex-1' : undefined}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="hidden font-mono text-xs font-semibold text-indigo-600 sm:inline">{app.id}</span>
                    {app.linkedOpportunityId && (
                      <span className="hidden font-mono text-[11px] text-slate-400 sm:inline">
                        ← {app.linkedOpportunityId}
                      </span>
                    )}
                    {app.cvVersionId && (
                      <span className="inline-flex items-center gap-1 rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[11px] font-medium text-sky-700">
                        <FileText className="h-3 w-3" />
                        {cvMap.get(app.cvVersionId) ?? app.cvVersionId}
                      </span>
                    )}
                  </div>
                  <button type="button" onClick={() => openApplication(app.id)} className="block text-left">
                    <h3 className="text-base font-semibold text-slate-900 hover:text-indigo-700">{app.jobTitle}</h3>
                    <div className="text-sm text-slate-600">{app.company} <span className="text-xs font-medium text-indigo-600">· {isZh ? '詳情' : 'Details'} ›</span></div>
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {getUrgencyBadge(app)}
                  <select
                    value={app.status}
                    aria-label={isZh ? '更改狀態' : 'Change status'}
                    onChange={(e) => {
                      const prev = app.status;
                      updateApplication(app.id, { status: e.target.value });
                      toast({ message: isZh ? `已更新為「${label(e.target.value, true)}」` : `Moved to ${e.target.value}`, actionLabel: isZh ? '復原' : 'Undo', onAction: () => updateApplication(app.id, { status: prev }) });
                    }}
                    className={`min-h-[36px] appearance-none rounded-full border-0 px-3.5 py-1 text-xs font-semibold ${STATUS_PILL[app.status] ?? 'bg-slate-100 text-slate-700'}`}
                  >
                    {data.settings.applicationStatuses.map((s) => (
                      <option key={s} value={s}>{label(s, isZh)}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                  <div className="flex gap-1">
                    <dt className="text-slate-400">{t.applications.channel}</dt>
                    <dd className="text-slate-700">{label(app.applicationChannel, isZh)}</dd>
                  </div>
                  <div className="flex gap-1">
                    <dt className="text-slate-400">{t.applications.method}</dt>
                    <dd className="text-slate-700">{label(app.applicationMethod, isZh)}</dd>
                  </div>
                  <div className="flex gap-1">
                    <dt className="text-slate-400">{t.applications.evidenceSource}</dt>
                    <dd className="text-slate-700">{app.evidenceSource}</dd>
                  </div>
                  <div className="flex gap-1">
                    <dt className="text-slate-400">{t.applications.appliedDate}</dt>
                    <dd className="text-slate-700">{formatDateBySetting(app.appliedDate, data.settings.dateFormat)}</dd>
                  </div>
                  <div className="flex gap-1">
                    <dt className="text-slate-400">{t.applications.lastActivity}</dt>
                    <dd className="text-slate-700">{formatDateBySetting(app.lastActivityAt, data.settings.dateFormat)}</dd>
                  </div>
                </dl>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleEdit(app)}
                    aria-label={isZh ? '編輯' : 'Edit'}
                    title={isZh ? '編輯' : 'Edit'}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const zh = data.settings.language === 'zh-HK';
                      if (await confirmSheet({ title: zh ? '刪除此申請？' : 'Delete this application?', confirmLabel: zh ? '刪除' : 'Delete', danger: true })) {
                        deleteApplication(app.id);
                        toast({ message: zh ? '已刪除' : 'Deleted', actionLabel: zh ? '復原' : 'Undo', onAction: () => updateApplication(app.id, { deletedAt: null } as never) });
                      }
                    }}
                    aria-label={isZh ? '刪除' : 'Delete'}
                    title={isZh ? '刪除' : 'Delete'}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {sel.selecting && (
        <SelectionBar
          isZh={isZh}
          count={sel.selected.size}
          total={filtered.length}
          onSelectAll={() => sel.setSelected(new Set(filtered.map((a) => a.id)))}
          onClear={() => sel.setSelected(new Set())}
          onClose={sel.stop}
          actions={[
            {
              label: isZh ? '標記已撤回' : 'Mark withdrawn',
              onClick: () => {
                const ids = [...sel.selected];
                ids.forEach((id) => updateApplication(id, { status: 'Withdrawn' }));
                toast({ message: isZh ? `已將 ${ids.length} 個申請標記為已撤回` : `Marked ${ids.length} applications withdrawn` });
                sel.stop();
              }
            },
            {
              label: isZh ? '刪除' : 'Delete',
              danger: true,
              onClick: async () => {
                const ids = [...sel.selected];
                const ok = await confirmSheet({
                  title: isZh ? `刪除 ${ids.length} 個申請？` : `Delete ${ids.length} applications?`,
                  body: isZh ? '你個 Google Sheet 亦會同步刪除。刪除後可以即刻撳「復原」。' : 'They are also removed from your Google Sheet. You can undo right after.',
                  confirmLabel: isZh ? '刪除' : 'Delete',
                  danger: true
                });
                if (!ok) return;
                const undo = deleteMany('applications', ids);
                toast({ message: isZh ? `已刪除 ${ids.length} 個申請` : `Deleted ${ids.length} applications`, actionLabel: isZh ? '復原' : 'Undo', onAction: undo });
                sel.stop();
              }
            }
          ]}
        />
      )}
    </div>
  );
};
