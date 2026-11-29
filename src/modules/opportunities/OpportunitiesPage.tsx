import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ClipboardCheck,
  Edit2,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2, ClipboardList } from 'lucide-react';
import { AtsFitEvaluation, LinkedInJobListing, Opportunity } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';
import { evaluateJobAtsFit } from '../../lib/ats/atsEngine';
import { EmptyState, RefreshButton } from '../../components/StateViews';
import { REVIEW_JOB_KEY } from '../cvreview/JobDescriptionInput';
import { LinkedInPanel } from './LinkedInPanel';

function formatHongKongTimestamp(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

export const OpportunitiesPage: React.FC = () => {
  const {
    t,
    data,
    activeOpportunities,
    activeApplications,
    activeAtsKeywords,
    isSyncing,
    createOpportunity,
    updateOpportunity,
    deleteOpportunity,
    createApplication,
    recordPatrolLog
  } = useWorkspace();

  const isZh = data.settings.language === 'zh-HK';
  const atsKeywords = activeAtsKeywords;
  const defaultCrawlerQuery =
    atsKeywords.filter((k) => k.selected).slice(0, 2).map((k) => k.term).join(' ') ||
    data.careerProfile.targetRoles ||
    'Technology Risk';

  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [form, setForm] = useState({
    company: '',
    jobTitle: '',
    opportunityType: data.settings.opportunityTypes[0] ?? 'Permanent',
    jobSource: data.settings.jobSources[0] ?? 'LinkedIn',
    location: 'Hong Kong',
    salaryRange: '',
    requisitionId: '',
    canonicalUrl: '',
    status: 'Evaluating' as Opportunity['status'],
    notes: ''
  });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return activeOpportunities;
    return activeOpportunities.filter(
      (o) =>
        o.company.toLowerCase().includes(q) ||
        o.jobTitle.toLowerCase().includes(q) ||
        o.id.toLowerCase().includes(q)
    );
  }, [activeOpportunities, query]);

  const savedJobKeys = useMemo(() => {
    const set = new Set<string>();
    for (const opp of activeOpportunities) {
      if (opp.requisitionId) set.add(opp.requisitionId.toLowerCase());
      if (opp.canonicalUrl) set.add(opp.canonicalUrl.split('?')[0].toLowerCase());
      set.add(`${opp.company.toLowerCase()}::${opp.jobTitle.toLowerCase()}`);
    }
    for (const app of activeApplications) {
      if (app.requisitionId) set.add(app.requisitionId.toLowerCase());
      set.add(`${app.company.toLowerCase()}::${app.jobTitle.toLowerCase()}`);
    }
    return set;
  }, [activeOpportunities, activeApplications]);

  const resetForm = () => {
    setEditingId(null);
    setForm({
      company: '',
      jobTitle: '',
      opportunityType: data.settings.opportunityTypes[0] ?? 'Permanent',
      jobSource: data.settings.jobSources[0] ?? 'LinkedIn',
      location: 'Hong Kong',
      salaryRange: '',
      requisitionId: '',
      canonicalUrl: '',
      status: 'Evaluating',
      notes: ''
    });
  };

  const handleOpenNew = () => {
    resetForm();
    setShowForm(true);
  };

  const handleEdit = (opp: Opportunity) => {
    setEditingId(opp.id);
    setForm({
      company: opp.company,
      jobTitle: opp.jobTitle,
      opportunityType: opp.opportunityType,
      jobSource: opp.jobSource,
      location: opp.location,
      salaryRange: opp.salaryRange ?? '',
      requisitionId: opp.requisitionId ?? '',
      canonicalUrl: opp.canonicalUrl ?? '',
      status: opp.status,
      notes: opp.notes ?? ''
    });
    setShowForm(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.company.trim() || !form.jobTitle.trim()) return;
    if (editingId) {
      updateOpportunity(editingId, form);
    } else {
      createOpportunity(form);
    }
    setShowForm(false);
    resetForm();
  };

  const handleConfirmApplied = (opp: Opportunity) => {
    if (!window.confirm(t.opportunities.convertConfirm)) return;
    const primaryCv = data.cvVersions.find((c) => !c.deletedAt && c.isPrimary);
    const inferredChannel =
      opp.jobSource === 'LinkedIn' || opp.jobSource === 'JobsDB'
        ? 'Job Board'
        : opp.jobSource === 'Recruiter Outreach'
          ? 'Recruiter Referral'
          : opp.jobSource === 'Referral'
            ? 'Internal Referral'
            : data.settings.applicationChannels[0] ?? 'Direct';
    const inferredMethod =
      opp.jobSource === 'LinkedIn'
        ? 'LinkedIn Easy Apply'
        : data.settings.applicationMethods[0] ?? 'Company Website';
    const createdApp = createApplication({
      linkedOpportunityId: opp.id,
      company: opp.company,
      jobTitle: opp.jobTitle,
      requisitionId: opp.requisitionId,
      status: data.settings.applicationStatuses[0] ?? 'Applied',
      appliedDate: new Date().toISOString().slice(0, 10),
      applicationChannel: inferredChannel,
      applicationMethod: inferredMethod,
      evidenceSource:
        opp.jobSource === 'LinkedIn' ? 'LinkedIn' : data.settings.evidenceSources[0] ?? 'Manual Input',
      cvVersionId: primaryCv?.id,
      notes: opp.notes
    });
    if (createdApp) {
      updateOpportunity(opp.id, { status: 'Applied', linkedApplicationId: createdApp.id });
    }
  };

  const renderFitBadge = (fit: AtsFitEvaluation) => {
    if (fit.tier === 'excluded') {
      return (
        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
          {isZh ? '已排除' : 'Excluded'} ({fit.score})
        </span>
      );
    }
    if (fit.tier === 'priority') {
      return (
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
          ATS {fit.score}/100 · {isZh ? '優先推薦' : 'Priority'}
        </span>
      );
    }
    if (fit.tier === 'consider') {
      return (
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
          ATS {fit.score}/100
        </span>
      );
    }
    return (
      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">
        ATS {fit.score}/100
      </span>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.opportunities.title}</h1>
          <p className="text-sm text-slate-500">{t.opportunities.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <RefreshButton />
          <button
            type="button"
            onClick={handleOpenNew}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-indigo-700 sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            <span>{t.opportunities.newItem}</span>
          </button>
        </div>
      </div>

      <LinkedInPanel />

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.common.searchPlaceholder}
          className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
        />
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-xl border border-indigo-200 bg-white p-4 shadow-sm"
        >
          <div className="text-xs font-medium text-indigo-700">{t.opportunities.ruleHint}</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.opportunities.company} *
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
                {t.opportunities.jobTitle} *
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
                {t.opportunities.type}
              </label>
              <select
                value={form.opportunityType}
                onChange={(e) => setForm({ ...form, opportunityType: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                {data.settings.opportunityTypes.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.opportunities.source}
              </label>
              <select
                value={form.jobSource}
                onChange={(e) => setForm({ ...form, jobSource: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                {data.settings.jobSources.map((src) => (
                  <option key={src} value={src}>{src}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.opportunities.location}
              </label>
              <input
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.opportunities.salary}
              </label>
              <input
                value={form.salaryRange}
                onChange={(e) => setForm({ ...form, salaryRange: e.target.value })}
                placeholder="e.g. 65,000 - 75,000"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.opportunities.reqId}
              </label>
              <input
                value={form.requisitionId}
                onChange={(e) => setForm({ ...form, requisitionId: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.opportunities.url}
              </label>
              <input
                type="url"
                value={form.canonicalUrl}
                onChange={(e) => setForm({ ...form, canonicalUrl: e.target.value })}
                placeholder="https://..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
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
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
            >
              {t.common.save}
            </button>
          </div>
        </form>
      )}

      {filtered.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filtered.map((opp) => (
            <div
              key={opp.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-indigo-600">
                        {opp.id}
                      </span>
                      {typeof opp.atsFitScore === 'number' && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          ATS {opp.atsFitScore}/100
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-semibold text-slate-900">{opp.jobTitle}</h3>
                    <div className="text-sm text-slate-600">
                      {opp.company} · {opp.location}
                    </div>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {opp.status}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-500">
                  <span>{opp.opportunityType}</span>
                  <span>·</span>
                  <span>{opp.jobSource}</span>
                  {opp.salaryRange && (
                    <>
                      <span>·</span>
                      <span>{data.settings.currency} {opp.salaryRange}</span>
                    </>
                  )}
                  {opp.canonicalUrl && (
                    <>
                      <span>·</span>
                      <a
                        href={opp.canonicalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-indigo-600 hover:underline"
                      >
                        <span>URL</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </>
                  )}
                </div>

                {opp.notes && (
                  <p className="mt-2 line-clamp-2 text-xs text-slate-600">{opp.notes}</p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                {opp.linkedApplicationId ? (
                  <span className="font-mono text-xs font-medium text-emerald-700">
                    {t.opportunities.linkedApp}: {opp.linkedApplicationId}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleConfirmApplied(opp)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    <span>{t.opportunities.convertToApp}</span>
                  </button>
                )}

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        sessionStorage.setItem(REVIEW_JOB_KEY, opp.id);
                      } catch {
                        /* ignore */
                      }
                      window.dispatchEvent(new CustomEvent('career-os:navigate', { detail: 'cv-review' }));
                    }}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
                    title={data.settings.language === 'zh-HK' ? '按此職位改寫 CV' : 'Tailor my CV to this job'}
                  >
                    <ClipboardList className="h-3.5 w-3.5" />
                    <span>{data.settings.language === 'zh-HK' ? '改寫 CV' : 'Tailor CV'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEdit(opp)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                    title={t.common.edit}
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(t.common.confirmDelete)) {
                        deleteOpportunity(opp.id);
                      }
                    }}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title={t.common.delete}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
