import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Edit2,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2
} from 'lucide-react';
import { LinkedInJobListing, Opportunity } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';
import { EmptyState, RefreshButton } from '../../components/StateViews';

export const OpportunitiesPage: React.FC = () => {
  const {
    t,
    data,
    activeOpportunities,
    createOpportunity,
    updateOpportunity,
    deleteOpportunity,
    createApplication
  } = useWorkspace();

  const isZh = data.settings.language === 'zh-HK';

  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // LinkedIn Live Job Crawler state
  const [liKeywords, setLiKeywords] = useState(
    data.careerProfile.targetRoles || 'Technology Risk'
  );
  const [liLocation, setLiLocation] = useState(
    data.careerProfile.preferredLocation || 'Hong Kong'
  );
  const [liTimeRange, setLiTimeRange] = useState('r604800'); // Past 7 days default
  const [liLoading, setLiLoading] = useState(false);
  const [liJobs, setLiJobs] = useState<LinkedInJobListing[]>([]);
  const [liError, setLiError] = useState<string | null>(null);
  const [liSearchUrl, setLiSearchUrl] = useState<string | null>(null);
  const [liHasSearched, setLiHasSearched] = useState(false);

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
      if (opp.requisitionId) set.add(opp.requisitionId);
      if (opp.canonicalUrl) set.add(opp.canonicalUrl.split('?')[0]);
    }
    return set;
  }, [activeOpportunities]);

  const handleCrawlLinkedIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liKeywords.trim()) return;
    setLiLoading(true);
    setLiError(null);
    setLiHasSearched(true);

    try {
      const params = new URLSearchParams({
        keywords: liKeywords.trim(),
        location: liLocation.trim() || 'Hong Kong',
        start: '0'
      });
      if (liTimeRange) params.set('f_TPR', liTimeRange);

      const res = await fetch(`/api/jobs/linkedin?${params.toString()}`, { cache: 'no-store' });
      const body = (await res.json()) as {
        ok?: boolean;
        jobs?: LinkedInJobListing[];
        searchUrl?: string;
        message?: string;
      };

      setLiSearchUrl(body.searchUrl ?? null);
      if (!body.ok) {
        setLiJobs([]);
        setLiError(body.message ?? 'Unable to fetch LinkedIn jobs right now.');
      } else {
        setLiJobs(body.jobs ?? []);
      }
    } catch (err) {
      setLiError(err instanceof Error ? err.message : 'Network error fetching LinkedIn jobs.');
      setLiJobs([]);
    } finally {
      setLiLoading(false);
    }
  };

  const handleSaveLinkedInJob = (job: LinkedInJobListing) => {
    createOpportunity({
      company: job.company,
      jobTitle: job.jobTitle,
      opportunityType: data.settings.opportunityTypes[0] ?? 'Permanent',
      jobSource: 'LinkedIn',
      location: job.location || liLocation || 'Hong Kong',
      salaryRange: job.salaryRange,
      requisitionId: `LI-${job.jobId}`,
      canonicalUrl: job.canonicalUrl,
      status: 'Evaluating',
      notes: job.postedDate ? `LinkedIn posted: ${job.postedDate}` : undefined
    });
  };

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
    const createdApp = createApplication({
      linkedOpportunityId: opp.id,
      company: opp.company,
      jobTitle: opp.jobTitle,
      requisitionId: opp.requisitionId,
      status: data.settings.applicationStatuses[0] ?? 'Applied',
      appliedDate: new Date().toISOString().slice(0, 10),
      applicationChannel: data.settings.applicationChannels[0] ?? 'Direct',
      applicationMethod: data.settings.applicationMethods[0] ?? 'Company Website',
      evidenceSource: data.settings.evidenceSources[0] ?? 'Manual Input',
      cvVersionId: primaryCv?.id,
      notes: opp.notes
    });
    if (createdApp) {
      updateOpportunity(opp.id, { status: 'Applied', linkedApplicationId: createdApp.id });
    }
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

      {/* LinkedIn Live Job Crawler */}
      <div className="rounded-xl border border-indigo-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-indigo-50 p-1.5 text-indigo-600">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {isZh ? 'LinkedIn 職缺即時爬蟲' : 'LinkedIn Live Job Crawler'}
              </h2>
              <p className="text-xs text-slate-500">
                {isZh
                  ? '直接從 LinkedIn 公開職缺頁抓取最新職位，免手動複製貼上。'
                  : 'Crawl live public LinkedIn job postings directly and save them in one click.'}
              </p>
            </div>
          </div>
          {liSearchUrl && (
            <a
              href={liSearchUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
            >
              <span>{isZh ? '在 LinkedIn 開啟搜尋' : 'Open on LinkedIn'}</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>

        <form onSubmit={handleCrawlLinkedIn} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-12">
          <input
            type="text"
            value={liKeywords}
            onChange={(e) => setLiKeywords(e.target.value)}
            placeholder={isZh ? '職位關鍵字（例：Technology Risk）' : 'Keywords (e.g. Technology Risk)'}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs sm:col-span-5"
          />
          <input
            type="text"
            value={liLocation}
            onChange={(e) => setLiLocation(e.target.value)}
            placeholder={isZh ? '地點（例：Hong Kong）' : 'Location (e.g. Hong Kong)'}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs sm:col-span-3"
          />
          <select
            value={liTimeRange}
            onChange={(e) => setLiTimeRange(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs sm:col-span-2"
          >
            <option value="">{isZh ? '任何時間' : 'Any time'}</option>
            <option value="r86400">{isZh ? '過去 24 小時' : 'Past 24h'}</option>
            <option value="r604800">{isZh ? '過去 7 天' : 'Past 7 days'}</option>
            <option value="r2592000">{isZh ? '過去 30 天' : 'Past 30 days'}</option>
          </select>
          <button
            type="submit"
            disabled={liLoading || !liKeywords.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 sm:col-span-2"
          >
            {liLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
            <span>{isZh ? '即時抓取' : 'Crawl Jobs'}</span>
          </button>
        </form>

        {liError && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <span>{liError}</span>
            {liSearchUrl && (
              <a
                href={liSearchUrl}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-indigo-700 underline"
              >
                {isZh ? '前往 LinkedIn 查看' : 'Open LinkedIn Search'}
              </a>
            )}
          </div>
        )}

        {liJobs.length > 0 && (
          <div className="mt-3 max-h-80 space-y-2 overflow-y-auto border-t border-slate-100 pt-3">
            <div className="text-[11px] font-medium text-slate-500">
              {isZh ? `共抓取到 ${liJobs.length} 個 LinkedIn 職缺：` : `Fetched ${liJobs.length} LinkedIn jobs:`}
            </div>
            {liJobs.map((job) => {
              const isSaved =
                savedJobKeys.has(`LI-${job.jobId}`) || savedJobKeys.has(job.canonicalUrl);
              return (
                <div
                  key={job.jobId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <a
                        href={job.canonicalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="truncate font-semibold text-slate-900 hover:text-indigo-600 hover:underline"
                      >
                        {job.jobTitle}
                      </a>
                      <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {job.company} · {job.location}
                      {job.postedDate ? ` · ${job.postedDate}` : ''}
                      {job.salaryRange ? ` · ${job.salaryRange}` : ''}
                    </div>
                  </div>
                  {isSaved ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
                      <Check className="h-3.5 w-3.5" />
                      <span>{isZh ? '已加入機會' : 'Saved'}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSaveLinkedInJob(job)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{isZh ? '加入職位機會' : 'Save Opportunity'}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {liHasSearched && !liLoading && !liError && liJobs.length === 0 && (
          <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
            {isZh ? '找不到符合條件的公開職缺，可嘗試放寬關鍵字或時間範圍。' : 'No public jobs matched. Try broader keywords or time range.'}
          </div>
        )}
      </div>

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
                    <span className="font-mono text-[11px] font-semibold text-indigo-600">
                      {opp.id}
                    </span>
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
