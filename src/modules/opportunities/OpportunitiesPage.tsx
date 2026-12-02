import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Scale,
  Sparkles,
  Trash2, ClipboardList } from 'lucide-react';
import { isRecommended, rubricFor } from '../../lib/scoring/rubric';
import { AtsFitEvaluation, LinkedInJobListing, Opportunity } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';
import { label } from '../../lib/i18n/labels';
import { evaluateJobAtsFit } from '../../lib/ats/atsEngine';
import { EmptyState } from '../../components/StateViews';
import { REVIEW_JOB_KEY } from '../cvreview/JobDescriptionInput';
import { LinkedInPanel } from './LinkedInPanel';
import { EvaluationBadge, JobEvaluationPanel } from './JobEvaluationPanel';
import { confirmSheet, toast } from '../../components/Feedback';
import { SelectBox, SelectButton, SelectionBar, useSelection } from '../../components/BulkSelect';
import { resolveDuplicate } from '../../components/duplicateFlow';
import { findApplicationDuplicate, findOpportunityDuplicate, OPPORTUNITY_MERGE_KEYS } from '../../lib/duplicates/duplicates';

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
    deleteMany,
    updateOpportunities,
    createApplication,
    updateApplication,
    recordPatrolLog
  } = useWorkspace();

  const isZh = data.settings.language === 'zh-HK';
  const sel = useSelection();
  const atsKeywords = activeAtsKeywords;
  const defaultCrawlerQuery =
    atsKeywords.filter((k) => k.selected).slice(0, 2).map((k) => k.term).join(' ') ||
    data.careerProfile.targetRoles ||
    'Technology Risk';

  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [showAdd, setShowAdd] = useState(activeOpportunities.length === 0);
  const [tab, setTab] = useState<'all' | 'Interested' | 'Evaluating' | 'Applied' | 'Archived'>('all');
  const [sortBy, setSortBy] = useState<'new' | 'fit' | 'eval'>('new');
  const rubric = useMemo(() => rubricFor(data.careerProfile, isZh), [data.careerProfile, isZh]);
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const addRef = useRef<HTMLDivElement | null>(null);
  const hasCv = data.cvVersions.some((c) => !c.deletedAt);
  const openAdd = () => {
    setShowAdd(true);
    setShowForm(false);
    window.setTimeout(() => addRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
  };
  const setOppStatus = (opp: Opportunity, status: Opportunity['status']) => {
    const prev = opp.status;
    updateOpportunity(opp.id, { status });
    toast({
      message: isZh ? (status === 'Archived' ? '已略過' : status === 'Interested' ? '已收藏' : '已更新') : status === 'Archived' ? 'Skipped' : status === 'Interested' ? 'Saved to shortlist' : 'Updated',
      actionLabel: isZh ? '復原' : 'Undo',
      onAction: () => updateOpportunity(opp.id, { status: prev })
    });
  };
  const [editingId, setEditingId] = useState<string | null>(null);

  const [form, setForm] = useState({
    company: '',
    jobTitle: '',
    opportunityType: data.settings.opportunityTypes[0] ?? 'Permanent',
    jobSource: data.settings.jobSources[0] ?? 'LinkedIn',
    location: 'Hong Kong',
    salaryRange: '',
    variablePay: '',
    requisitionId: '',
    canonicalUrl: '',
    status: 'Evaluating' as Opportunity['status'],
    notes: ''
  });

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: 0, Interested: 0, Evaluating: 0, Applied: 0, Archived: 0 };
    for (const o of activeOpportunities) {
      const st = o.linkedApplicationId ? 'Applied' : o.status;
      c[st] = (c[st] ?? 0) + 1;
      if (st !== 'Archived') c.all += 1;
    }
    return c;
  }, [activeOpportunities]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = activeOpportunities.filter((o) => {
      const st = o.linkedApplicationId ? 'Applied' : o.status;
      return tab === 'all' ? st !== 'Archived' : st === tab;
    });
    if (q)
      list = list.filter(
        (o) => o.company.toLowerCase().includes(q) || o.jobTitle.toLowerCase().includes(q) || o.id.toLowerCase().includes(q)
      );
    if (sortBy === 'eval')
      list = [...list].sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || (b.evaluation?.score ?? -1) - (a.evaluation?.score ?? -1));
    else if (sortBy === 'fit') list = [...list].sort((a, b) => (b.atsFitScore ?? -1) - (a.atsFitScore ?? -1));
    else list = [...list].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
    return list;
  }, [activeOpportunities, query, tab, sortBy]);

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
      variablePay: '',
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
      variablePay: opp.variablePay ?? '',
      requisitionId: opp.requisitionId ?? '',
      canonicalUrl: opp.canonicalUrl ?? '',
      status: opp.status,
      notes: opp.notes ?? ''
    });
    setShowForm(true);
    setShowAdd(false);
    window.setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      formRef.current?.querySelector('input')?.focus({ preventScroll: true });
    }, 30);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.company.trim() || !form.jobTitle.trim()) return;
    if (editingId) {
      updateOpportunity(editingId, form);
      toast(isZh ? '已儲存' : 'Saved');
    } else {
      const match = findOpportunityDuplicate(form, activeOpportunities);
      const out = await resolveDuplicate({
        match,
        incoming: form,
        keys: OPPORTUNITY_MERGE_KEYS,
        module: 'opportunities',
        isZh,
        title: ['This job is already saved', '這個職位已儲存']
      });
      if (out.action === 'cancel') return;
      if (out.action === 'open' && match) {
        setTab('all');
        setQuery(match.record.company);
      } else if (out.action === 'merged' && match) {
        updateOpportunity(match.record.id, out.patch as Partial<Opportunity>);
        toast(isZh ? '已合併到已儲存的職位' : 'Merged into the saved job');
      } else {
        createOpportunity(out.action === 'create' && out.duplicateOf ? { ...form, notes: [form.notes, `Possible duplicate of ${out.duplicateOf}`].filter(Boolean).join('\n') } : form);
        toast(isZh ? '已加入職位' : 'Job added');
      }
    }
    setShowForm(false);
    resetForm();
  };

  const handleConfirmApplied = async (opp: Opportunity) => {
    const ok = await confirmSheet({
      title: isZh ? '已在公司網站遞交申請？' : 'Applied on the company site?',
      body: isZh ? '我們會把它移到「申請追蹤」，並記錄今天為申請日期。' : 'We will move it to Applications and log today as the applied date.',
      confirmLabel: isZh ? '是，已申請' : 'Yes, I applied'
    });
    if (!ok) return;
    const existingApp = findApplicationDuplicate({ company: opp.company, jobTitle: opp.jobTitle, linkedOpportunityId: opp.id, requisitionId: opp.requisitionId }, activeApplications);
    if (existingApp) {
      // Already tracked (e.g. added by hand on the Applications page): link it instead of making a second one.
      updateOpportunity(opp.id, { status: 'Applied', linkedApplicationId: existingApp.record.id });
      if (!existingApp.record.linkedOpportunityId) updateApplication(existingApp.record.id, { linkedOpportunityId: opp.id }, false);
      toast(isZh ? `已連結到現有申請 ${existingApp.record.id}` : `Linked to your existing application ${existingApp.record.id}`);
      return;
    }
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
          <button
            type="button"
            onClick={() => (showAdd ? setShowAdd(false) : openAdd())}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            <span>{t.opportunities.newItem}</span>
          </button>
        </div>
      </div>

      {showAdd && (
        <div ref={addRef} className="scroll-mt-20">
          <LinkedInPanel />
          <button type="button" onClick={handleOpenNew} className="mt-1 min-h-[44px] px-1 text-xs font-medium text-slate-500 underline underline-offset-2">
            {isZh ? '沒有連結？手動填寫' : 'No link? Fill it in by hand'}
          </button>
        </div>
      )}

      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="flex w-max gap-1.5">
          {([
            ['all', isZh ? '全部' : 'All'],
            ['Interested', isZh ? '收藏' : 'Shortlist'],
            ['Evaluating', isZh ? '考慮中' : 'Considering'],
            ['Applied', isZh ? '已申請' : 'Applied'],
            ['Archived', isZh ? '已略過' : 'Skipped']
          ] as const).map(([id, text]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`min-h-[40px] whitespace-nowrap rounded-full px-3.5 text-sm font-medium ${
                tab === id ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-600'
              }`}
            >
              {text} <span className={tab === id ? 'text-slate-300' : 'text-slate-400'}>{counts[id] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-2">
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.common.searchPlaceholder}
          className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
        />
      </div>
      <SelectButton isZh={isZh} active={sel.selecting} onClick={sel.selecting ? sel.stop : sel.start} />
        {hasCv && (
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'new' | 'fit' | 'eval')}
            aria-label={isZh ? '排序' : 'Sort'}
            className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700"
          >
            <option value="new">{isZh ? '最新' : 'Newest'}</option>
            <option value="fit">{isZh ? 'CV 配對度' : 'Best match'}</option>
            <option value="eval">{isZh ? '評分（1–5）' : 'Score (1-5)'}</option>
          </select>
        )}
      </div>

      {showForm && (
        <form
          ref={formRef}
          onSubmit={handleSubmit}
          className="scroll-mt-20 space-y-3 rounded-xl border border-indigo-200 bg-white p-4 shadow-sm"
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
                  <option key={opt} value={opt}>{label(opt, isZh)}</option>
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
                  <option key={src} value={src}>{label(src, isZh)}</option>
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
                {isZh ? '花紅／佣金／約滿酬金' : 'Bonus / commission / gratuity'}
              </label>
              <input
                value={form.variablePay}
                onChange={(e) => setForm({ ...form, variablePay: e.target.value })}
                placeholder={isZh ? '例如：13 個月薪 + 表現花紅' : 'e.g. 10% annual bonus'}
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
              className={`flex flex-col justify-between rounded-xl border bg-white p-4 shadow-sm ${
                sel.selecting && sel.selected.has(opp.id) ? 'border-indigo-400 ring-1 ring-indigo-300' : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  {sel.selecting && (
                    <SelectBox checked={sel.selected.has(opp.id)} onChange={() => sel.toggle(opp.id)} label={`${opp.company} ${opp.jobTitle}`} />
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="hidden font-mono text-[11px] font-semibold text-indigo-600 sm:inline">
                        {opp.id}
                      </span>
                      {hasCv && typeof opp.atsFitScore === 'number' ? (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            opp.atsFitScore >= 70 ? 'bg-emerald-50 text-emerald-700' : opp.atsFitScore >= 45 ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {isZh ? 'CV 配對度' : 'CV match'} {opp.atsFitScore}
                        </span>
                      ) : !hasCv ? (
                        <span className="text-[11px] text-slate-400">{isZh ? '上傳 CV 後顯示配對度' : 'Upload a CV to see the match'}</span>
                      ) : null}
                      {opp.score !== undefined && (
                        <span
                          title={opp.scoreReason || undefined}
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            isRecommended(opp.score, rubric) ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {isZh ? '評分' : 'Score'} {opp.score}/5
                          {!isRecommended(opp.score, rubric) && (isZh ? ' · 不建議申請' : ' · not recommended')}
                        </span>
                      )}
                      {opp.evaluation && <EvaluationBadge evaluation={opp.evaluation} isZh={isZh} />}
                    </div>
                    <h3 className="text-base font-semibold text-slate-900">{opp.jobTitle}</h3>
                    <div className="text-sm text-slate-600">
                      {opp.company} · {opp.location}
                    </div>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {label(opp.status, isZh)}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-500">
                  <span>{label(opp.opportunityType, isZh)}</span>
                  <span>·</span>
                  <span>{label(opp.jobSource, isZh)}</span>
                  {opp.salaryRange && (
                    <>
                      <span>·</span>
                      <span>{data.settings.currency} {opp.salaryRange}</span>
                    </>
                  )}
                  {opp.variablePay && (
                    <>
                      <span>·</span>
                      <span>+ {opp.variablePay}</span>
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
                        <span>{isZh ? '打開職位' : 'Open job'}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </>
                  )}
                </div>

                {opp.notes && !/^\[(已驗證|公開推論)/.test(opp.notes) && (
                  <p className="mt-2 line-clamp-2 text-xs text-slate-600">{opp.notes}</p>
                )}
              </div>

              {!opp.linkedApplicationId && (
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setOppStatus(opp, opp.status === 'Interested' ? 'Evaluating' : 'Interested')}
                    className={`min-h-[36px] rounded-full px-3 text-xs font-medium ${opp.status === 'Interested' ? 'bg-indigo-600 text-white' : 'border border-slate-200 text-slate-600'}`}
                  >
                    {opp.status === 'Interested' ? (isZh ? '★ 已收藏' : '★ Shortlisted') : isZh ? '☆ 收藏' : '☆ Shortlist'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOppStatus(opp, opp.status === 'Archived' ? 'Evaluating' : 'Archived')}
                    className="min-h-[36px] rounded-full border border-slate-200 px-3 text-xs font-medium text-slate-600"
                  >
                    {opp.status === 'Archived' ? (isZh ? '取消略過' : 'Unskip') : isZh ? '略過' : 'Skip'}
                  </button>
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                {opp.linkedApplicationId ? (
                  <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('career-os:navigate', { detail: 'applications' }))} className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <Check className="h-3.5 w-3.5" /> {t.opportunities.linkedApp} →
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleConfirmApplied(opp)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    <span>{t.opportunities.convertToApp}</span>
                  </button>
                )}

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setEvaluatingId(evaluatingId === opp.id ? null : opp.id)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
                    title={isZh ? '評估是否值得申請' : 'Should I apply?'}
                  >
                    <Scale className="h-3.5 w-3.5" />
                    <span>{isZh ? '評估' : 'Evaluate'}</span>
                  </button>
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
                    aria-label={t.common.edit}
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const zh = data.settings.language === 'zh-HK';
                      if (await confirmSheet({ title: zh ? '刪除此職位？' : 'Delete this job?', confirmLabel: zh ? '刪除' : 'Delete', danger: true })) {
                        deleteOpportunity(opp.id);
                        toast({ message: zh ? '已刪除' : 'Deleted', actionLabel: zh ? '復原' : 'Undo', onAction: () => updateOpportunity(opp.id, { deletedAt: null } as never) });
                      }
                    }}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title={t.common.delete}
                    aria-label={t.common.delete}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {evaluatingId === opp.id && <JobEvaluationPanel opp={opp} onClose={() => setEvaluatingId(null)} />}
            </div>
          ))}
        </div>
      )}
      {sel.selecting && (
        <SelectionBar
          isZh={isZh}
          count={sel.selected.size}
          total={filtered.length}
          onSelectAll={() => sel.setSelected(new Set(filtered.map((o) => o.id)))}
          onClear={() => sel.setSelected(new Set())}
          onClose={sel.stop}
          actions={[
            {
              label: tab === 'Archived' ? (isZh ? '取消略過' : 'Unskip') : isZh ? '略過' : 'Skip',
              onClick: () => {
                const ids = [...sel.selected];
                updateOpportunities(ids, { status: tab === 'Archived' ? 'Evaluating' : 'Archived' });
                toast({ message: isZh ? `已更新 ${ids.length} 個職位` : `Updated ${ids.length} jobs` });
                sel.stop();
              }
            },
            {
              label: isZh ? '刪除' : 'Delete',
              danger: true,
              onClick: async () => {
                const ids = [...sel.selected];
                const ok = await confirmSheet({
                  title: isZh ? `刪除 ${ids.length} 個職位？` : `Delete ${ids.length} jobs?`,
                  body: isZh ? '你個 Google Sheet 亦會同步刪除。刪除後可以即刻撳「復原」。' : 'They are also removed from your Google Sheet. You can undo right after.',
                  confirmLabel: isZh ? '刪除' : 'Delete',
                  danger: true
                });
                if (!ok) return;
                const undo = deleteMany('opportunities', ids);
                toast({ message: isZh ? `已刪除 ${ids.length} 個職位` : `Deleted ${ids.length} jobs`, actionLabel: isZh ? '復原' : 'Undo', onAction: undo });
                sel.stop();
              }
            }
          ]}
        />
      )}
    </div>
  );
};
