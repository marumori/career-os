import React, { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, CheckCircle2, Circle, ExternalLink, FileText, Link2, Mail, Plus, Sparkles, UserPlus, X } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { label } from '../../lib/i18n/labels';
import { downloadText } from '../../components/CopyButton';
import { toast } from '../../components/Feedback';
import { icsFileName, interviewToGoogleCalendarUrl, interviewToIcs } from '../../lib/calendar/ics';
import { FollowUpMode, InterviewRecord, Opportunity } from '../../types';
import { EvaluationBadge, JobEvaluationPanel } from '../opportunities/JobEvaluationPanel';
import { useMarkApplied } from '../opportunities/markApplied';
import { REVIEW_JOB_KEY } from '../cvreview/JobDescriptionInput';

export const OPEN_APPLICATION_EVENT = 'career-os:open-application';

export type ProfileTab = 'overview' | 'jd' | 'match' | 'interviews' | 'people' | 'history';
interface ProfileTarget {
  kind: 'app' | 'job';
  id: string;
  tab?: ProfileTab;
}

/** Opens the job profile for one application from anywhere in the app. */
export const openApplication = (id: string, tab?: ProfileTab) =>
  window.dispatchEvent(new CustomEvent<ProfileTarget>(OPEN_APPLICATION_EVENT, { detail: { kind: 'app', id, tab } }));
/** Opens the job profile for a saved job (its application, once applied). */
export const openJob = (id: string, tab?: ProfileTab) =>
  window.dispatchEvent(new CustomEvent<ProfileTarget>(OPEN_APPLICATION_EVENT, { detail: { kind: 'job', id, tab } }));

const Section: React.FC<{ title: string; count?: number; action?: React.ReactNode; children: React.ReactNode }> = ({ title, count, action, children }) => (
  <section className="border-t border-slate-100 pt-4">
    <div className="mb-2 flex items-center justify-between gap-2">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {title}
        {count !== undefined && <span className="ml-1 text-slate-400">({count})</span>}
      </h3>
      {action}
    </div>
    {children}
  </section>
);

const smallBtn = 'inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50';

/**
 * One place for everything about an application: its status and history, the
 * job it came from, to-dos, interviews, people and messages.
 */
export const ApplicationDetailHost: React.FC = () => {
  const [target, setTarget] = useState<ProfileTarget | null>(null);
  useEffect(() => {
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent<ProfileTarget | string>).detail;
      setTarget(typeof d === 'string' ? { kind: 'app', id: d } : d);
    };
    window.addEventListener(OPEN_APPLICATION_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_APPLICATION_EVENT, onOpen);
  }, []);
  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setTarget(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target]);
  return target ? <JobProfile key={`${target.kind}-${target.id}`} target={target} onClose={() => setTarget(null)} /> : null;
};

const JOB_STATUSES: Opportunity['status'][] = ['Interested', 'Evaluating', 'Archived'];

/**
 * One profile per job: overview, the job description, how the CV matches, and,
 * once applied, interviews, people and messages, and history. Each in its own tab.
 */
const JobProfile: React.FC<{ target: ProfileTarget; onClose: () => void }> = ({ target, onClose }) => {
  const {
    data,
    updateOpportunity,
    activeContacts,
    updateApplication,
    createAction,
    updateAction,
    createInterview,
    updateInterview,
    updateContact,
    createContact
  } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const L = (en: string, zh: string) => (isZh ? zh : en);
  const markApplied = useMarkApplied();
  const opp = target.kind === 'job' ? data.opportunities.find((o) => o.id === target.id && !o.deletedAt) : undefined;
  const appId = target.kind === 'app' ? target.id : opp?.linkedApplicationId;
  const app = appId ? data.applications.find((a) => a.id === appId && !a.deletedAt) : undefined;
  const job = opp ?? (app?.linkedOpportunityId ? data.opportunities.find((o) => o.id === app.linkedOpportunityId && !o.deletedAt) : undefined);
  const [tab, setTab] = useState<ProfileTab>(target.tab ?? 'overview');
  const [notes, setNotes] = useState(app?.notes ?? job?.notes ?? '');
  const [jdDraft, setJdDraft] = useState('');
  const [showEval, setShowEval] = useState(false);
  const [ivWhen, setIvWhen] = useState('');
  const [ivRound, setIvRound] = useState('');
  const [showIvForm, setShowIvForm] = useState(false);
  const [newPerson, setNewPerson] = useState({ name: '', email: '' });
  const [showPersonForm, setShowPersonForm] = useState(false);

  const linked = useMemo(() => {
    if (!app) return { interviews: [], actions: [], contacts: [], otherContacts: [], updates: [], job, cv: undefined, history: [] };
    const interviews = data.interviews.filter((i) => !i.deletedAt && i.linkedApplicationId === app.id).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
    const ivIds = new Set(interviews.map((i) => i.id));
    const actions = data.actions
      .filter((a) => !a.deletedAt && a.linkedRecordId && (a.linkedRecordId === app.id || ivIds.has(a.linkedRecordId)))
      .sort((a, b) => Number(a.status === 'Completed') - Number(b.status === 'Completed') || a.dueDate.localeCompare(b.dueDate));
    const contacts = activeContacts.filter((c) => c.linkedApplicationIds?.includes(app.id));
    const otherContacts = activeContacts
      .filter((c) => !c.linkedApplicationIds?.includes(app.id))
      .sort((a, b) => Number(b.company.toLowerCase() === app.company.toLowerCase()) - Number(a.company.toLowerCase() === app.company.toLowerCase()));
    const updates = data.evidenceInbox.filter((e) => !e.deletedAt && e.matchedApplicationId === app.id).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
    const cv = data.cvVersions.find((c) => c.id === app.cvVersionId);
    const history = data.auditLogs
      .filter((l) => l.recordId === app.id && (l.eventType === 'CREATE' || (l.afterMetadata && 'status' in l.afterMetadata)))
      .slice(0, 20);
    return { interviews, actions, contacts, otherContacts, updates, job, cv, history };
  }, [app, job, data, activeContacts]);

  if (!app && !job) return null;
  // Helpers below that touch the application only run on tabs shown when it exists.
  const a0 = app!;
  const fmtDate = (iso: string) => new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(isZh ? 'zh-HK' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const fmtWhen = (iso: string) => new Date(iso).toLocaleString(isZh ? 'zh-HK' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const today = new Date().toISOString().slice(0, 10);

  const setStatus = (status: string) => {
    const prev = a0.status;
    updateApplication(a0.id, { status });
    toast({ message: L(`Moved to ${status}`, `已更新為「${label(status, true)}」`), actionLabel: L('Undo', '復原'), onAction: () => updateApplication(a0.id, { status: prev }) });
  };

  const addFollowUp = () => {
    createAction({
      title: `Follow up: ${a0.jobTitle} @ ${a0.company}`,
      actionType: 'Follow Up',
      priority: 'Medium',
      status: 'Pending',
      dueDate: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10),
      linkedRecordId: a0.id
    });
    toast(L('Follow-up added for 3 days from now.', '已加入 3 日後的跟進。'));
  };

  const addInterview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ivWhen) return;
    createInterview({
      linkedApplicationId: a0.id,
      company: a0.company,
      jobTitle: a0.jobTitle,
      roundNumber: linked.interviews.length + 1,
      roundName: ivRound.trim() || L(`Round ${linked.interviews.length + 1}`, `第 ${linked.interviews.length + 1} 輪`),
      interviewType: linked.interviews.length === 0 ? 'HR Screening' : 'Hiring Manager',
      scheduledAt: ivWhen,
      status: 'Scheduled'
    });
    setIvWhen('');
    setIvRound('');
    setShowIvForm(false);
  };

  const ics = (iv: InterviewRecord) => downloadText(icsFileName(iv), interviewToIcs(iv, data.settings.timezone || 'Asia/Hong_Kong'), 'text/calendar');

  const linkContact = (contactId: string) => {
    const c = activeContacts.find((x) => x.id === contactId);
    if (!c) return;
    updateContact(c.id, { linkedApplicationIds: [...(c.linkedApplicationIds ?? []), a0.id] });
  };
  const unlinkContact = (contactId: string) => {
    const c = activeContacts.find((x) => x.id === contactId);
    if (!c) return;
    updateContact(c.id, { linkedApplicationIds: (c.linkedApplicationIds ?? []).filter((x) => x !== a0.id) });
  };
  const addPerson = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPerson.name.trim()) return;
    createContact({
      fullName: newPerson.name.trim(),
      email: newPerson.email.trim() || undefined,
      company: a0.company,
      relationshipType: 'Recruiter',
      linkedApplicationIds: [a0.id]
    });
    setNewPerson({ name: '', email: '' });
    setShowPersonForm(false);
  };

  const statusLine = (meta?: Record<string, unknown>) => (meta && typeof meta.status === 'string' ? label(meta.status, isZh) : '');

  const tabs: { id: ProfileTab; label: string; count?: number }[] = [
    { id: 'overview', label: L('Overview', '概覽') },
    { id: 'jd', label: L('Job description', '職位描述') },
    { id: 'match', label: L('CV match', 'CV 配對') },
    ...(app
      ? ([
          { id: 'interviews', label: L('Interviews', '面試'), count: linked.interviews.length },
          { id: 'people', label: L('People & messages', '聯絡人及訊息'), count: linked.contacts.length + linked.updates.length },
          { id: 'history', label: L('History', '紀錄') }
        ] as { id: ProfileTab; label: string; count?: number }[])
      : [])
  ];
  const title = app?.jobTitle ?? job!.jobTitle;
  const company = app?.company ?? job!.company;
  const statusText = app ? label(app.status, isZh) : label(job!.status, isZh);

  const reviewCv = () => {
    if (!job) return;
    try {
      sessionStorage.setItem(REVIEW_JOB_KEY, job.id);
    } catch {
      /* ignore */
    }
    onClose();
    window.dispatchEvent(new CustomEvent('career-os:navigate', { detail: 'cv-review' }));
  };

  return (
    <div className="fixed inset-0 z-[65] flex animate-fade items-end justify-center bg-slate-900/40 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${title} @ ${company}`}
        onClick={(e) => e.stopPropagation()}
        className="flex h-[92vh] w-full max-w-2xl animate-sheet flex-col rounded-t-3xl bg-white shadow-2xl sm:h-[85vh] sm:animate-dialog sm:rounded-2xl"
      >
        <div className="border-b border-slate-100 px-5 pt-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[11px] text-slate-400">{[job?.id, app?.id].filter(Boolean).join(' · ')}</p>
              <h2 className="keep-mobile line-clamp-3 text-lg font-bold leading-tight text-slate-900" title={title}>{title}</h2>
              <p className="flex flex-wrap items-center gap-x-2 text-sm text-slate-600">
                {company}
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">{statusText}</span>
                {job?.atsFitScore !== undefined && <span className="text-[11px] text-slate-500">CV {job.atsFitScore}/100</span>}
              </p>
            </div>
            <button type="button" onClick={onClose} aria-label={L('Close', '關閉')} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div role="tablist" className="-mx-5 mt-3 flex gap-1 overflow-x-auto px-5">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`shrink-0 border-b-2 px-2.5 pb-2.5 pt-1 text-sm font-medium ${
                  tab === t.id ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.label}
                {t.count ? <span className="ml-1 rounded-full bg-slate-100 px-1.5 text-[11px] text-slate-500">{t.count}</span> : null}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          {tab === 'overview' && app && (
            <>
          <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <label className="col-span-2 sm:col-span-1">
              <span className="mb-1 block text-slate-500">{L('Status', '狀態')}</span>
              <select value={app.status} onChange={(e) => setStatus(e.target.value)} className="min-h-[40px] w-full rounded-lg border border-slate-200 px-2 text-sm font-medium">
                {data.settings.applicationStatuses.map((s) => (
                  <option key={s} value={s}>{label(s, isZh)}</option>
                ))}
              </select>
            </label>
            <div>
              <span className="mb-1 block text-slate-500">{L('Applied', '申請日期')}</span>
              <span className="text-sm text-slate-800">{fmtDate(app.appliedDate)}</span>
            </div>
            <div>
              <span className="mb-1 block text-slate-500">{L('Channel', '渠道')}</span>
              <span className="text-sm text-slate-800">{label(app.applicationChannel, isZh)}</span>
            </div>
            <div>
              <span className="mb-1 block text-slate-500">CV</span>
              <span className="text-sm text-slate-800">{linked.cv?.label ?? L('Not set', '未指定')}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <label>
              <span className="mb-1 block text-slate-500">{L('Recruitment agency (if any)', '顧問公司（如有）')}</span>
              <input
                key={`agency-${app.id}`}
                defaultValue={app.agency ?? ''}
                onBlur={(e) => e.target.value.trim() !== (app.agency ?? '') && updateApplication(app.id, { agency: e.target.value.trim() || undefined }, false)}
                placeholder={L('e.g. Michael Page', '例如 Michael Page')}
                className="min-h-[40px] w-full rounded-lg border border-slate-200 px-2 text-sm"
              />
            </label>
            {['Rejected', 'Withdrawn'].includes(app.status) && (
              <label>
                <span className="mb-1 block text-slate-500">{L('Why it ended', '結束原因')}</span>
                <input
                  key={`reason-${app.id}`}
                  list="career-os-close-reasons"
                  defaultValue={app.closeReason ?? ''}
                  onBlur={(e) => e.target.value.trim() !== (app.closeReason ?? '') && updateApplication(app.id, { closeReason: e.target.value.trim() || undefined }, false)}
                  placeholder={L('e.g. Role closed', '例如 職位已關閉')}
                  className="min-h-[40px] w-full rounded-lg border border-slate-200 px-2 text-sm"
                />
                <datalist id="career-os-close-reasons">
                  {(isZh
                    ? ['公司拒絕（未有面試）', '面試後被拒', '職位已關閉', '薪酬不符', '自己撤回', 'CV 退信']
                    : ['Rejected before interview', 'Rejected after interview', 'Role closed', 'Pay did not fit', 'I withdrew', 'CV bounced']
                  ).map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
              </label>
            )}
          </div>

          <Section
            title={L('Next steps', '下一步')}
            count={linked.actions.filter((a) => a.status !== 'Completed').length}
            action={
              <button type="button" onClick={addFollowUp} className={smallBtn}>
                <Plus className="h-3.5 w-3.5" /> {L('Follow-up', '跟進')}
              </button>
            }
          >
            <label className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              {L('Follow-up reminders', '跟進提醒')}
              <select
                value={app.followUpMode ?? 'normal'}
                onChange={(e) => updateApplication(app.id, { followUpMode: e.target.value as FollowUpMode }, false)}
                className="min-h-[32px] rounded-lg border border-slate-200 px-2 text-xs"
              >
                <option value="normal">{L('Remind me when it goes quiet', '沒有消息時提醒我')}</option>
                <option value="combined">{L('Followed up together with another application', '與其他申請合併跟進')}</option>
                <option value="none">{L('Do not chase this one', '不主動跟進')}</option>
              </select>
            </label>
            {linked.actions.length === 0 ? (
              <p className="text-xs text-slate-400">{L('Nothing planned.', '暫時沒有計劃。')}</p>
            ) : (
              <ul className="space-y-1">
                {linked.actions.slice(0, 8).map((a) => {
                  const done = a.status === 'Completed';
                  const overdue = !done && a.dueDate < today;
                  return (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() => updateAction(a.id, { status: done ? 'Pending' : 'Completed' })}
                        className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-1 text-left text-sm hover:bg-slate-50"
                      >
                        {done ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> : <Circle className="h-4 w-4 shrink-0 text-slate-300" />}
                        <span className={`min-w-0 flex-1 ${done ? 'text-slate-400 line-through' : 'text-slate-800'}`}>{a.title}</span>
                        <span className={`shrink-0 text-xs ${overdue ? 'font-semibold text-rose-600' : 'text-slate-400'}`}>{fmtDate(a.dueDate)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          <Section title={L('Notes', '備註')}>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => app && notes !== (app.notes ?? '') && updateApplication(app.id, { notes }, false)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </Section>

            </>
          )}

          {tab === 'overview' && !app && job && (
            <>
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
                <div className="text-sm font-semibold text-slate-900">{L('Not applied yet', '未申請')}</div>
                <p className="mt-0.5 text-xs text-slate-600">
                  {L('When you have applied on the company site, tap below. It moves to Applications with today as the applied date.', '喺公司網站遞交咗申請之後撳下面，佢會搬去「申請追蹤」，申請日期記做今日。')}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={() => void markApplied(job)} className="inline-flex min-h-[40px] items-center rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white hover:bg-indigo-700">
                    {L('I applied', '我已申請')}
                  </button>
                  {job.canonicalUrl && (
                    <a href={job.canonicalUrl} target="_blank" rel="noopener noreferrer" className={smallBtn}>
                      {L('Open job post', '打開職位連結')} <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
              <label className="block text-xs">
                <span className="mb-1 block text-slate-500">{L('Status', '狀態')}</span>
                <select
                  value={job.status === 'Applied' ? 'Evaluating' : job.status}
                  onChange={(e) => updateOpportunity(job.id, { status: e.target.value as Opportunity['status'] })}
                  className="min-h-[40px] w-full rounded-lg border border-slate-200 px-2 text-sm font-medium sm:w-60"
                >
                  {JOB_STATUSES.map((st) => (
                    <option key={st} value={st}>{label(st, isZh)}</option>
                  ))}
                </select>
              </label>
              <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                {[
                  [L('Salary', '薪酬'), job.salaryRange],
                  [L('Bonus / commission', '花紅／佣金'), job.variablePay],
                  [L('Location', '地點'), job.location],
                  [L('Source', '來源'), job.jobSource],
                  [L('Saved', '儲存日期'), fmtDate(job.createdAt)]
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-slate-500">{k}</dt>
                    <dd className="text-sm text-slate-800">{v || '—'}</dd>
                  </div>
                ))}
              </dl>
          <Section title={L('Notes', '備註')}>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => notes !== (job.notes ?? '') && updateOpportunity(job.id, { notes })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </Section>

            </>
          )}

          {tab === 'jd' && (
            job ? (
              <div className="space-y-3">
                <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                  {[
                    [L('Salary', '薪酬'), job.salaryRange],
                    [L('Bonus / commission', '花紅／佣金'), job.variablePay],
                    [L('Location', '地點'), job.location],
                    [L('Type', '類型'), job.opportunityType]
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-slate-500">{k}</dt>
                      <dd className="text-sm text-slate-800">{v || '—'}</dd>
                    </div>
                  ))}
                </dl>
                {job.canonicalUrl && (
                  <a href={job.canonicalUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600">
                    <Link2 className="h-3.5 w-3.5" /> {L('Original job post', '原本職位連結')} <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {job.jobDescription ? (
                  <div className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-sm leading-relaxed text-slate-800">{job.jobDescription}</div>
                ) : (
                  <div className="space-y-2 rounded-xl border border-dashed border-slate-300 p-3">
                    <p className="text-xs text-slate-600">{L('No job description saved yet. Paste it here so the CV match and evaluation are accurate.', '未儲存職位描述。喺度貼上，CV 配對同評估會準確啲。')}</p>
                    <textarea rows={6} value={jdDraft} onChange={(e) => setJdDraft(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" placeholder={L('Paste the job description', '貼上職位描述')} />
                    <button
                      type="button"
                      disabled={!jdDraft.trim()}
                      onClick={() => {
                        updateOpportunity(job.id, { jobDescription: jdDraft.trim() });
                        setJdDraft('');
                        toast(L('Job description saved', '已儲存職位描述'));
                      }}
                      className="min-h-[40px] rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white disabled:opacity-40"
                    >
                      {L('Save', '儲存')}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-slate-500">{L('This application is not linked to a saved job, so there is no job description.', '呢個申請冇連結已儲存職位，所以未有職位描述。')}</p>
            )
          )}

          {tab === 'match' && (
            job ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="text-3xl font-bold tabular-nums text-slate-900">{job.atsFitScore ?? '—'}<span className="text-base font-medium text-slate-400">/100</span></div>
                  <div className="text-xs text-slate-500">{L('How well your CV matches this job (ATS keywords)', '你嘅 CV 同呢份工嘅吻合度（ATS 關鍵字）')}</div>
                </div>
                {(job.atsMatchedKeywords?.length ?? 0) > 0 && (
                  <div>
                    <div className="mb-1 text-xs font-semibold text-emerald-700">{L('Already in your CV', 'CV 已經有')}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {job.atsMatchedKeywords!.map((k) => <span key={k} className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800">{k}</span>)}
                    </div>
                  </div>
                )}
                {(job.atsMissingKeywords?.length ?? 0) > 0 && (
                  <div>
                    <div className="mb-1 text-xs font-semibold text-amber-700">{L('Missing from your CV', 'CV 未有')}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {job.atsMissingKeywords!.map((k) => <span key={k} className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">{k}</span>)}
                    </div>
                  </div>
                )}
                {job.score !== undefined && (
                  <div className="rounded-lg bg-slate-50 p-3 text-sm">
                    <span className="font-semibold text-slate-900">{L('To Apply score', 'To Apply 評分')} {job.score}/5</span>
                    {job.scoreReason && <p className="mt-0.5 text-xs text-slate-600">{job.scoreReason}</p>}
                  </div>
                )}
                {job.evaluation && !showEval && (
                  <div className="rounded-lg border border-slate-200 p-3 text-sm">
                    <EvaluationBadge evaluation={job.evaluation} isZh={isZh} />
                    <p className="mt-1.5 text-slate-700">{job.evaluation.verdict}</p>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setShowEval((v) => !v)} className={smallBtn}>
                    <Sparkles className="h-3.5 w-3.5" /> {job.evaluation ? L('Evaluate again', '再評估一次') : L('Should I apply?', '應唔應該申請？')}
                  </button>
                  <button type="button" onClick={reviewCv} className={smallBtn}>
                    <FileText className="h-3.5 w-3.5" /> {L('Tailor CV & cover letter', '度身 CV 同求職信')}
                  </button>
                </div>
                {showEval && <JobEvaluationPanel opp={job} onClose={() => setShowEval(false)} />}
              </div>
            ) : (
              <p className="text-sm text-slate-500">{L('Link this application to a saved job to see the CV match.', '將呢個申請連結到已儲存職位，就會見到 CV 配對。')}</p>
            )
          )}

          {tab === 'interviews' && app && (
          <Section
            title={L('Interviews', '面試')}
            count={linked.interviews.length}
            action={
              <button type="button" onClick={() => setShowIvForm((v) => !v)} className={smallBtn}>
                <Plus className="h-3.5 w-3.5" /> {L('Interview', '面試')}
              </button>
            }
          >
            {showIvForm && (
              <form onSubmit={addInterview} className="mb-2 flex flex-wrap items-end gap-2 rounded-lg border border-indigo-100 bg-indigo-50/40 p-2.5 text-xs">
                <label className="flex-1">
                  <span className="mb-1 block text-slate-600">{L('When', '時間')}</span>
                  <input type="datetime-local" required value={ivWhen} onChange={(e) => setIvWhen(e.target.value)} className="min-h-[40px] w-full rounded-lg border border-slate-200 px-2 text-sm" />
                </label>
                <label className="flex-1">
                  <span className="mb-1 block text-slate-600">{L('Round (optional)', '輪次（選填）')}</span>
                  <input value={ivRound} onChange={(e) => setIvRound(e.target.value)} placeholder={L('e.g. HR call', '例如：HR 電話')} className="min-h-[40px] w-full rounded-lg border border-slate-200 px-2 text-sm" />
                </label>
                <button type="submit" className="min-h-[40px] rounded-lg bg-indigo-600 px-3 font-medium text-white">{L('Add', '加入')}</button>
              </form>
            )}
            {linked.interviews.length === 0 ? (
              !showIvForm && <p className="text-xs text-slate-400">{L('No interviews yet.', '暫時未有面試。')}</p>
            ) : (
              <ul className="space-y-1.5">
                {linked.interviews.map((iv) => (
                  <li key={iv.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-100 px-2.5 py-2 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="font-medium text-slate-800">{iv.roundName}</span>
                      <span className="block text-xs text-slate-500">{fmtWhen(iv.scheduledAt)}{iv.locationOrLink ? ` · ${iv.locationOrLink}` : ''}</span>
                    </span>
                    <select
                      value={iv.status}
                      onChange={(e) => updateInterview(iv.id, { status: e.target.value as InterviewRecord['status'] })}
                      aria-label={L('Interview result', '面試結果')}
                      className="min-h-[36px] rounded-lg border border-slate-200 px-1.5 text-xs"
                    >
                      {['Scheduled', 'Completed', 'Rescheduled', 'Cancelled', 'Passed', 'Rejected'].map((st) => (
                        <option key={st} value={st}>{label(st, isZh)}</option>
                      ))}
                    </select>
                    <a
                      href={interviewToGoogleCalendarUrl(iv, data.settings.timezone || 'Asia/Hong_Kong')}
                      target="_blank"
                      rel="noreferrer noopener"
                      className={smallBtn}
                      title={L('Add to Google Calendar', '加到 Google 日曆')}
                    >
                      <CalendarPlus className="h-3.5 w-3.5" /> <span className="hidden sm:inline">{L('Google Calendar', 'Google 日曆')}</span>
                    </a>
                    <button type="button" onClick={() => ics(iv)} className={smallBtn} title={L('Download .ics for other calendar apps', '下載 .ics，給其他日曆 App')}>
                      .ics
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          )}

          {tab === 'people' && app && (
            <>
          <Section
            title={L('People', '聯絡人')}
            count={linked.contacts.length}
            action={
              <button type="button" onClick={() => setShowPersonForm((v) => !v)} className={smallBtn}>
                <UserPlus className="h-3.5 w-3.5" /> {L('Person', '聯絡人')}
              </button>
            }
          >
            {showPersonForm && (
              <form onSubmit={addPerson} className="mb-2 flex flex-wrap items-end gap-2 rounded-lg border border-indigo-100 bg-indigo-50/40 p-2.5 text-xs">
                <input required value={newPerson.name} onChange={(e) => setNewPerson({ ...newPerson, name: e.target.value })} placeholder={L('Name', '姓名')} className="min-h-[40px] flex-1 rounded-lg border border-slate-200 px-2 text-sm" />
                <input type="email" value={newPerson.email} onChange={(e) => setNewPerson({ ...newPerson, email: e.target.value })} placeholder={L('Email (optional)', '電郵（選填）')} className="min-h-[40px] flex-1 rounded-lg border border-slate-200 px-2 text-sm" />
                <button type="submit" className="min-h-[40px] rounded-lg bg-indigo-600 px-3 font-medium text-white">{L('Add', '加入')}</button>
                {linked.otherContacts.length > 0 && (
                  <select value="" onChange={(e) => { linkContact(e.target.value); setShowPersonForm(false); }} className="min-h-[40px] w-full rounded-lg border border-slate-200 px-2 text-sm">
                    <option value="">{L('…or link someone already in Contacts', '…或連結現有聯絡人')}</option>
                    {linked.otherContacts.map((c) => (
                      <option key={c.id} value={c.id}>{c.fullName} · {c.company}</option>
                    ))}
                  </select>
                )}
              </form>
            )}
            {linked.contacts.length === 0 ? (
              !showPersonForm && <p className="text-xs text-slate-400">{L('No one linked yet. Recruiters who message you are added when you save their message.', '暫時沒有。儲存招聘人員的訊息時會自動加入。')}</p>
            ) : (
              <ul className="space-y-1">
                {linked.contacts.map((c) => (
                  <li key={c.id} className="flex min-h-[40px] items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="font-medium text-slate-800">{c.fullName}</span>
                      <span className="text-xs text-slate-500"> · {label(c.relationshipType, isZh)} · {c.company}</span>
                    </span>
                    {c.email && (
                      <a href={`mailto:${c.email}`} className={smallBtn} aria-label={L(`Email ${c.fullName}`, `電郵 ${c.fullName}`)}>
                        <Mail className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <button type="button" onClick={() => unlinkContact(c.id)} className="min-h-[36px] px-1.5 text-xs text-slate-400 hover:text-rose-600">
                      {L('Unlink', '取消連結')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title={L('Messages', '訊息')} count={linked.updates.length}>
            {linked.updates.length === 0 ? (
              <p className="text-xs text-slate-400">{L('No messages saved for this application.', '這個申請未有已儲存的訊息。')}</p>
            ) : (
              <ul className="space-y-1">
                {linked.updates.slice(0, 6).map((u) => (
                  <li key={u.id} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate text-slate-800">{u.subjectOrTitle}</span>
                    {u.suggestedStatus && <span className="shrink-0 rounded bg-slate-100 px-1.5 text-[11px] text-slate-600">{label(u.suggestedStatus, isZh)}</span>}
                    <span className="shrink-0 text-xs text-slate-400">{fmtDate(u.receivedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

            </>
          )}

          {tab === 'history' && app && (
            linked.history.length > 0 ? (
            <Section title={L('History', '紀錄')}>
              <ol className="space-y-1 text-xs text-slate-500">
                {linked.history.map((h) => (
                  <li key={h.auditId} className="flex gap-2">
                    <span className="w-24 shrink-0 text-slate-400">{fmtDate(h.timestamp)}</span>
                    <span>
                      {h.eventType === 'CREATE'
                        ? L('Application added', '加入申請')
                        : `${statusLine(h.beforeMetadata) || '—'} → ${statusLine(h.afterMetadata)}`}
                      {h.actor !== 'user' && <span className="ml-1 text-indigo-500">({h.actor === 'sync' ? L('from sheet', '來自 Sheet') : L('automatic', '自動')})</span>}
                    </span>
                  </li>
                ))}
              </ol>
            </Section>
          
            ) : (
              <p className="text-sm text-slate-500">{L('No changes recorded yet.', '暫時未有紀錄。')}</p>
            )
          )}
        </div>
      </div>
    </div>
  );
};
