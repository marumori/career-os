import React, { useState } from 'react';
import { Calendar, CalendarPlus, Plus, Trash2, CheckCircle2, Clock } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { confirmSheet, toast } from '../../components/Feedback';
import { label } from '../../lib/i18n/labels';
import { InterviewRecord } from '../../types';
import { downloadText } from '../../components/CopyButton';
import { icsFileName, interviewToGoogleCalendarUrl, interviewToIcs } from '../../lib/calendar/ics';
import { openApplication } from '../applications/ApplicationDetail';
import { InterviewNotesPanel } from './InterviewNotesPanel';
import { QuestionBankSection } from './QuestionBankSection';

const IV_TYPE_ZH: Record<string, string> = {
  'HR Screening': 'HR 初步面試',
  'Hiring Manager': '部門主管',
  'Technical / Case': '技術 / 個案',
  Panel: '小組面試',
  'Executive / Final': '高層 / 最後一輪',
  Other: '其他'
};

const F: React.FC<{ label: string; wide?: boolean; children: React.ReactNode }> = ({ label: text, wide, children }) => (
  <label className={`block ${wide ? 'md:col-span-2' : ''}`}>
    <span className="mb-1 block text-xs font-medium text-slate-600">{text}</span>
    {children}
  </label>
);

export const InterviewsPage: React.FC = () => {
  const { activeInterviews, activeApplications, createInterview, updateInterview, updateApplication, deleteInterview, createAction, data } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';

  const [company, setCompany] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [linkedApplicationId, setLinkedApplicationId] = useState('');
  const [roundNumber, setRoundNumber] = useState(1);
  const [roundName, setRoundName] = useState('HR Screening');
  const [interviewType, setInterviewType] = useState<InterviewRecord['interviewType']>('HR Screening');
  const [scheduledAt, setScheduledAt] = useState(new Date().toISOString().slice(0, 16));
  const [interviewerNames, setInterviewerNames] = useState('');
  const [prepNotes, setPrepNotes] = useState('');
  const [showForm, setShowForm] = useState(false);
  const nowIso = new Date().toISOString().slice(0, 16);
  const upcoming = activeInterviews
    .filter((i) => (i.status === 'Scheduled' || i.status === 'Rescheduled') && i.scheduledAt >= nowIso.slice(0, 10))
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const upcomingIds = new Set(upcoming.map((i) => i.id));
  const past = activeInterviews.filter((i) => !upcomingIds.has(i.id)).sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt));
  const when = (iso: string) => {
    const d = new Date(iso);
    const days = Math.round((new Date(iso.slice(0, 10)).getTime() - new Date(nowIso.slice(0, 10)).getTime()) / 86_400_000);
    const rel = days === 0 ? (isZh ? '今日' : 'Today') : days === 1 ? (isZh ? '聽日' : 'Tomorrow') : days > 1 ? (isZh ? `${days} 日後` : `in ${days} days`) : '';
    return {
      day: d.toLocaleDateString(isZh ? 'zh-HK' : 'en-GB', { day: 'numeric' }),
      month: d.toLocaleDateString(isZh ? 'zh-HK' : 'en-GB', { month: 'short' }),
      time: d.toLocaleTimeString(isZh ? 'zh-HK' : 'en-GB', { hour: '2-digit', minute: '2-digit' }),
      rel
    };
  };

  const handleSelectApp = (appId: string) => {
    setLinkedApplicationId(appId);
    const app = activeApplications.find((a) => a.id === appId);
    if (app) {
      setCompany(app.company);
      setJobTitle(app.jobTitle);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!company.trim() || !jobTitle.trim()) return;
    createInterview({
      linkedApplicationId: linkedApplicationId || undefined,
      company: company.trim(),
      jobTitle: jobTitle.trim(),
      roundNumber,
      roundName: roundName.trim() || `Round ${roundNumber}`,
      interviewType,
      scheduledAt,
      interviewerNames: interviewerNames.trim() || undefined,
      status: 'Scheduled',
      prepNotes: prepNotes.trim() || undefined
    });
    const linked = activeApplications.find((a) => a.id === linkedApplicationId);
    if (linked && ['Applied', 'Viewed', 'Screening'].includes(linked.status)) {
      const prev = linked.status;
      updateApplication(linked.id, { status: 'Interviewing' });
      toast({
        message: isZh ? `已加入面試，${linked.company} 已改為「面試中」` : `Interview added. ${linked.company} moved to Interviewing.`,
        actionLabel: isZh ? '復原狀態' : 'Undo status',
        onAction: () => updateApplication(linked.id, { status: prev })
      });
    } else {
      toast(isZh ? '已加入面試' : 'Interview added');
    }
    setCompany('');
    setJobTitle('');
    setLinkedApplicationId('');
    setInterviewerNames('');
    setPrepNotes('');
    setShowForm(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{isZh ? '面試管理' : 'Interviews'}</h1>
          <p className="text-sm text-slate-500">
            {isZh ? '追蹤多輪面試進度、準備筆記與後續跟進。' : 'Track multi-round interviews, preparation notes, and follow-up actions.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          {isZh ? '新增面試' : 'Add interview'}
        </button>
      </div>

      {showForm && (
      <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <Plus className="h-4 w-4 text-indigo-600" />
          {isZh ? '新增面試輪次' : 'Add Interview Round'}
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 [&_input]:w-full [&_select]:w-full [&_input]:min-h-[44px] [&_select]:min-h-[44px]">
          <F label={isZh ? '哪個申請？' : 'Which application?'} wide>
            <select value={linkedApplicationId} onChange={(e) => handleSelectApp(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
              <option value="">{isZh ? '— 選擇申請（自動填公司及職位）—' : '— Pick one (fills company and role) —'}</option>
              {activeApplications.map((a) => (
                <option key={a.id} value={a.id}>{a.company} · {a.jobTitle}</option>
              ))}
            </select>
          </F>
          <F label={isZh ? '公司 *' : 'Company *'}>
            <input required value={company} onChange={(e) => setCompany(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </F>
          <F label={isZh ? '職位 *' : 'Role *'}>
            <input required value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </F>
          <F label={isZh ? '日期及時間' : 'Date and time'}>
            <input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" />
          </F>
          <F label={isZh ? '面試類型' : 'Interview type'}>
            <select value={interviewType} onChange={(e) => { setInterviewType(e.target.value as InterviewRecord['interviewType']); setRoundName(e.target.value); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
              {['HR Screening', 'Hiring Manager', 'Technical / Case', 'Panel', 'Executive / Final', 'Other'].map((t) => (
                <option key={t} value={t}>{isZh ? IV_TYPE_ZH[t] ?? t : t}</option>
              ))}
            </select>
          </F>
          <F label={isZh ? '第幾輪' : 'Round'}>
            <input type="number" inputMode="numeric" min={1} value={roundNumber} onChange={(e) => setRoundNumber(Number(e.target.value))} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </F>
          <F label={isZh ? '面試官（選填）' : 'Interviewer (optional)'}>
            <input value={interviewerNames} onChange={(e) => setInterviewerNames(e.target.value)} placeholder={isZh ? '例如：Finance Director' : 'e.g. Finance Director'} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </F>
          <F label={isZh ? '準備重點（選填）' : 'Prep notes (optional)'} wide>
            <input value={prepNotes} onChange={(e) => setPrepNotes(e.target.value)} placeholder={isZh ? '例如：準備 month-end close 例子' : 'e.g. prepare a month-end close example'} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </F>
        </div>
        <button type="submit" className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">
          <Calendar className="h-4 w-4" />
          {isZh ? '儲存面試記錄' : 'Save Interview'}
        </button>
      </form>
      )}

      {activeInterviews.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          {isZh ? '尚未有面試。撳「新增面試」，或者喺申請詳情入面加。' : 'No interviews yet. Tap Add interview, or add one from an application.'}
        </div>
      ) : (
        ([
          [isZh ? `即將面試（${upcoming.length}）` : `Coming up (${upcoming.length})`, upcoming],
          [isZh ? `過往面試（${past.length}）` : `Past (${past.length})`, past]
        ] as const).map(([heading, list]) =>
          list.length === 0 ? null : (
            <section key={heading} className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">{heading}</h2>
              {list.map((item) => (
            <div key={item.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="flex min-w-0 gap-3">
              {(() => {
                const w = when(item.scheduledAt);
                return (
                  <div className="flex w-14 shrink-0 flex-col items-center rounded-xl bg-indigo-50 py-1.5 text-indigo-700">
                    <span className="text-[11px] font-medium">{w.month}</span>
                    <span className="text-xl font-bold leading-none tabular-nums">{w.day}</span>
                    <span className="mt-0.5 text-[10px] tabular-nums">{w.time}</span>
                  </div>
                );
              })()}
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="hidden font-mono text-xs text-slate-400 sm:inline">{item.id}</span>
                  {item.linkedApplicationId ? (
                    <button type="button" onClick={() => openApplication(item.linkedApplicationId!, 'interviews')} className="line-clamp-2 text-left font-semibold text-slate-900 hover:text-indigo-700" title={`${item.company} · ${item.jobTitle}`}>
                      {item.company} · {item.jobTitle} <span className="text-indigo-600">›</span>
                    </button>
                  ) : (
                    <span className="line-clamp-2 font-semibold text-slate-900" title={`${item.company} · ${item.jobTitle}`}>{item.company} · {item.jobTitle}</span>
                  )}
                  {when(item.scheduledAt).rel && upcomingIds.has(item.id) && (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">{when(item.scheduledAt).rel}</span>
                  )}
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">R{item.roundNumber} · {item.interviewType}</span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {item.scheduledAt.replace('T', ' ')}</span>
                  {item.interviewerNames && <span>{item.interviewerNames}</span>}
                </div>
                {item.prepNotes && <p className="text-xs text-slate-600">{item.prepNotes}</p>}
              </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={item.status}
                  onChange={(e) => updateInterview(item.id, { status: e.target.value as InterviewRecord['status'] })}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium"
                >
                  {['Scheduled', 'Completed', 'Rescheduled', 'Cancelled', 'Passed', 'Rejected'].map((st) => (
                    <option key={st} value={st}>{label(st, isZh)}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => createAction({
                    title: `Follow up: ${item.company} (${item.roundName})`,
                    actionType: 'Follow Up',
                    priority: 'High',
                    status: 'Pending',
                    dueDate: new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10),
                    linkedRecordId: item.linkedApplicationId ?? item.id
                  })}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {isZh ? '建立跟進' : 'Add Follow-up'}
                </button>
                <a
                  href={interviewToGoogleCalendarUrl(item, data.settings.timezone || 'Asia/Hong_Kong')}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  {isZh ? '加到 Google 日曆' : 'Add to Google Calendar'}
                </a>
                <button
                  type="button"
                  onClick={() => downloadText(icsFileName(item), interviewToIcs(item, data.settings.timezone || 'Asia/Hong_Kong'), 'text/calendar')}
                  title={isZh ? '下載 .ics，給其他日曆 App' : 'Download .ics for other calendar apps'}
                  className="rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50"
                >
                  .ics
                </button>
                <button
                  type="button"
                  aria-label={isZh ? '刪除面試' : 'Delete interview'}
                  onClick={async () => {
                    if (await confirmSheet({ title: isZh ? '刪除呢場面試？' : 'Delete this interview?', confirmLabel: isZh ? '刪除' : 'Delete', danger: true })) deleteInterview(item.id);
                  }}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
            {(item.status !== 'Scheduled' || item.postNotes || item.scheduledAt.slice(0, 10) <= new Date().toISOString().slice(0, 10)) && <InterviewNotesPanel iv={item} />}
            </div>
              ))}
            </section>
          )
        )
      )}

      <QuestionBankSection />
    </div>
  );
};
