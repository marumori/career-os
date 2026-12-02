import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  Bot,
  Briefcase,
  CalendarClock,
  Check,
  CheckSquare,
  ClipboardList,
  Compass,
  FileText,
  Plug,
  ShieldCheck
} from 'lucide-react';
import { ModuleId } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';
import { formatDateBySetting } from '../../lib/config/defaults';
import { LoadingState } from '../../components/StateViews';
import { readCvReviews } from '../../lib/storage/cvReviews';
import { label } from '../../lib/i18n/labels';
import { quietApplications } from '../../lib/automation/automation';
import { openApplication } from '../applications/ApplicationDetail';
import { APPS_STATUS_FILTER_KEY } from '../applications/ApplicationsPage';
import { PatrolStatusCard, useLastPatrol } from '../ai/PatrolStatusCard';
import { useSheetAccess } from '../integrations/SecurityCard';
import { isPrivate } from '../../lib/google/sheetSecurity';

const ACTIVE_STATUSES = ['Applied', 'Viewed', 'Screening', 'Interviewing', 'Offer', 'Rejected'];

/**
 * Home: a guided hub. It shows where the user is in the job-search journey
 * (set up → find → tailor CV → apply & track → automate), the one next step,
 * and what needs attention today.
 */
export const OverviewPage: React.FC<{ onNavigate: (m: ModuleId) => void }> = ({ onNavigate }) => {
  const {
    data,
    refreshState,
    googleConnection,
    activeOpportunities,
    activeApplications,
    activeActions,
    activeCvVersions,
    activeInterviews,
    activeEvidenceInbox,
    overdueActionsCount,
    oauthConfigured,
    createAction,
    refresh,
    sync
  } = useWorkspace();
  const lastPatrol = useLastPatrol();
  const sheetAccess = useSheetAccess();
  const [showPath, setShowPath] = useState(false);
  const isZh = data.settings.language === 'zh-HK';
  const L = (en: string, zh: string) => (isZh ? zh : en);

  const reviewsCount = useMemo(() => readCvReviews().length, []);
  const patrolReady = useMemo(() => {
    try {
      return Boolean(lastPatrol) || Boolean(localStorage.getItem('career_os_v5_patrol_copied')) || activeEvidenceInbox.some((e) => e.sourceChannel === 'AI Patrol');
    } catch {
      return false;
    }
  }, [activeEvidenceInbox, lastPatrol]);

  const quiet = useMemo(() => quietApplications(data).slice(0, 3), [data]);

  if (refreshState === 'loading' && data.auditLogs.length === 0) return <LoadingState />;

  const hasCv = activeCvVersions.length > 0;
  const hasGoogle = googleConnection.connected && Boolean(googleConnection.spreadsheetId);
  const jobsToDecide = activeOpportunities.filter((o) => (o.status === 'Evaluating' || o.status === 'Interested') && !o.linkedApplicationId);
  const updatesToReview = activeEvidenceInbox.filter((e) => ['Unreviewed', 'Matched', 'Conflict'].includes(e.status));
  const now = Date.now();
  const upcomingInterviews = activeInterviews
    .filter((i) => i.status === 'Scheduled' || i.status === 'Rescheduled')
    .filter((i) => {
      const t = new Date(i.scheduledAt).getTime();
      return t >= now - 3600_000 && t <= now + 7 * 86400_000;
    })
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const pendingActions = activeActions
    .filter((a) => a.status !== 'Completed')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 5);

  const journey: { done: boolean; title: string; desc: string; cta: string; target: ModuleId | 'setup'; icon: React.ComponentType<{ className?: string }> }[] = [
    {
      done: hasCv && (hasGoogle || !oauthConfigured),
      title: L('Set up', '設定'),
      desc: hasCv
        ? hasGoogle
          ? L('CV, ATS keywords and your Google Sheet are ready.', 'CV、ATS 關鍵字及 Google Sheet 已準備好。')
          : L('Connect Google so your data is saved in your own Drive.', '連接 Google，資料會存到你自己的 Drive。')
        : oauthConfigured ? L('Upload your CV and connect Google. Takes about 3 minutes.', '上傳 CV 並連接 Google，約 3 分鐘。') : L('Upload your CV. Takes about 2 minutes.', '上傳你的 CV，約 2 分鐘。'),
      cta: hasCv ? L('Connect Google', '連接 Google') : L('Upload my CV', '上傳我的 CV'),
      target: hasCv ? 'integrations' : 'setup',
      icon: Plug
    },
    {
      done: activeOpportunities.length > 0,
      title: L('Find jobs', '找職位'),
      desc: L('Save jobs from LinkedIn or JobsDB and see how well your CV matches.', '從 LinkedIn 或 JobsDB 儲存職位，看看你的 CV 有幾吻合。'),
      cta: L('Find jobs', '找職位'),
      target: 'opportunities',
      icon: Compass
    },
    {
      done: reviewsCount > 0,
      title: L('Tailor your CV', '改寫 CV'),
      desc: L('Get an HR review of your CV and a rewrite for the job you want.', '由 HR 角度審閱 CV，並按目標職位改寫。'),
      cta: L('Review my CV', '審閱 CV'),
      target: 'cv-review',
      icon: ClipboardList
    },
    {
      done: activeApplications.length > 0,
      title: L('Apply & track', '申請與追蹤'),
      desc: L('Mark jobs as applied and keep every status and next step in one list.', '把職位標記為已申請，所有狀態及下一步集中一處。'),
      cta: L('Track applications', '追蹤申請'),
      target: activeApplications.length ? 'applications' : 'opportunities',
      icon: Briefcase
    },
    {
      done: patrolReady,
      title: L('Automate', '自動化'),
      desc: L('Let your own AI check your job emails daily and update your sheet.', '讓你自己的 AI 每日檢查求職郵件並更新 Sheet。'),
      cta: L('Set up daily check', '設定每日檢查'),
      target: 'ai',
      icon: Bot
    }
  ];
  const nextIdx = journey.findIndex((j) => !j.done);
  const compact = activeApplications.length > 0 || activeOpportunities.length > 0;
  const doneCount = journey.filter((j) => j.done).length;
  const go = (target: ModuleId | 'setup') =>
    target === 'setup' ? window.dispatchEvent(new Event('career-os:open-setup')) : onNavigate(target);

  const today = [
    {
      count: updatesToReview.length,
      label: L('updates to review', '則求職動態待處理'),
      hint: L('Replies, interview invites, rejections', '回覆、面試邀請、拒絕信'),
      target: 'evidence' as ModuleId,
      icon: BellRing,
      tone: 'text-indigo-600 bg-indigo-50'
    },
    {
      count: overdueActionsCount,
      label: L('follow-ups due', '個跟進已到期'),
      hint: L('Things you planned to do', '你計劃要做的事'),
      target: 'actions' as ModuleId,
      icon: CheckSquare,
      tone: overdueActionsCount ? 'text-rose-600 bg-rose-50' : 'text-slate-500 bg-slate-100'
    },
    {
      count: upcomingInterviews.length,
      label: L('interviews in 7 days', '個面試（7 日內）'),
      hint: upcomingInterviews[0] ? `${upcomingInterviews[0].company} · ${new Date(upcomingInterviews[0].scheduledAt).toLocaleString(isZh ? 'zh-HK' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : L('Nothing scheduled', '未有安排'),
      target: 'interviews' as ModuleId,
      icon: CalendarClock,
      tone: 'text-amber-600 bg-amber-50'
    },
    {
      count: jobsToDecide.length,
      label: L('jobs to decide on', '個職位待決定'),
      hint: L('Apply, shortlist or skip', '申請、收藏或略過'),
      target: 'opportunities' as ModuleId,
      icon: Compass,
      tone: 'text-emerald-600 bg-emerald-50'
    }
  ];

  const pipeline = ACTIVE_STATUSES.map((st) => ({ st, n: activeApplications.filter((a) => a.status === st).length }));

  return (
    <div className="flex flex-col gap-6">
      <div className="order-0">
        <h1 className="keep-mobile text-xl font-bold text-slate-900">
          {data.careerProfile.fullName ? L(`Hi ${data.careerProfile.fullName.split(' ')[0]}`, `${data.careerProfile.fullName}，你好`) : L('Your job search', '你的求職進度')}
        </h1>
        <p className="text-sm text-slate-500">
          {nextIdx === -1
            ? L('Everything is set up. Here is what needs you today.', '全部已設定好。以下是今天要處理的事。')
            : compact
              ? L('Here is what needs you today.', '以下是今天要處理的事。')
              : L(`Step ${nextIdx + 1} of 5: ${journey[nextIdx].title}.`, `第 ${nextIdx + 1} / 5 步：${journey[nextIdx].title}。`)}
        </p>
      </div>

      {/* Today */}
      <section className={compact ? 'order-1' : 'order-3'}>
        <h2 className="mb-2 text-sm font-semibold text-slate-900">{L('Today', '今天')}</h2>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {today.map((c) => {
            const Icon = c.icon;
            return (
              <button
                key={c.target}
                type="button"
                onClick={() => onNavigate(c.target)}
                className="rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm transition-[border-color,box-shadow,transform] duration-200 ease-out hover:border-indigo-200 hover:shadow"
              >
                <div className="flex items-center gap-2">
                  <span className={`rounded-lg p-1.5 ${c.tone}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="text-2xl font-bold tabular-nums tracking-tight text-slate-900">{c.count}</span>
                </div>
                <div className="mt-1.5 text-xs font-medium text-slate-800">{c.label}</div>
                <div className="truncate text-[11px] text-slate-400">{c.hint}</div>
              </button>
            );
          })}
        </div>
      </section>

      {hasGoogle && sheetAccess && !isPrivate(sheetAccess) && (
        <button
          type="button"
          onClick={() => onNavigate('integrations')}
          className="order-1 flex w-full items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-left shadow-sm"
        >
          <ShieldCheck className="h-5 w-5 shrink-0 text-rose-600" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-rose-900">{L('Someone else can reach your Career OS Sheet', '有其他人可以存取你嘅 Career OS Sheet')}</span>
            <span className="block text-xs text-rose-800">{L('Open Data security to see who and fix it.', '去「資料安全」睇係邊個，同埋點樣修正。')}</span>
          </span>
          <ArrowRight className="h-4 w-4 text-rose-600" />
        </button>
      )}

      {hasGoogle && patrolReady && (
        <section className={compact ? 'order-2' : 'order-3'}>
          <PatrolStatusCard
            isZh={isZh}
            run={lastPatrol}
            checking={sync.status === 'syncing'}
            onCheck={refresh}
            onFix={() => onNavigate('ai')}
          />
        </section>
      )}

      <div className="order-2 flex flex-col items-start gap-2 [&>*]:w-full">
      {/* Journey */}
      {nextIdx !== -1 && compact && !showPath ? (
        <button type="button" onClick={() => go(journey[nextIdx].target)} className="flex w-full items-center gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 text-left shadow-sm">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white">{React.createElement(journey[nextIdx].icon, { className: 'h-4 w-4' })}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-medium text-indigo-700">{L(`Next step · ${doneCount}/5 done`, `下一步 · 已完成 ${doneCount}/5`)}</span>
            <span className="block text-sm font-semibold text-slate-900">{journey[nextIdx].cta}</span>
          </span>
          <ArrowRight className="h-4 w-4 text-indigo-600" />
        </button>
      ) : nextIdx === -1 && compact ? null : (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">{L('Your path', '你的求職路線')}</h2>
          <span className="text-xs font-medium text-slate-500">
            {doneCount}/5 {L('done', '完成')}
          </span>
        </div>
        <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-indigo-600 transition-all duration-500" style={{ width: `${(doneCount / 5) * 100}%` }} />
        </div>
        <ol className="grid gap-2 md:grid-cols-5">
          {journey.map((j, i) => {
            const Icon = j.icon;
            const isNext = i === nextIdx;
            return (
              <li
                key={j.title}
                className={`flex gap-3 rounded-xl border p-3 md:flex-col md:gap-2 ${
                  isNext ? 'border-indigo-300 bg-indigo-50/60 ring-1 ring-indigo-200' : j.done ? 'border-emerald-100 bg-emerald-50/40' : 'border-slate-200'
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                    j.done ? 'bg-emerald-500 text-white' : isNext ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  {j.done ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900">
                    {i + 1}. {j.title}
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{j.desc}</p>
                  {(isNext || !j.done) && (
                    <button
                      type="button"
                      onClick={() => go(j.target)}
                      className={`mt-2 inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                        isNext ? 'bg-indigo-600 text-white hover:bg-indigo-700' : 'text-indigo-600 hover:bg-indigo-50'
                      }`}
                    >
                      {j.cta} <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
      )}
      {compact && nextIdx !== -1 && (
        <button type="button" onClick={() => setShowPath((v) => !v)} className="!w-auto text-xs font-medium text-slate-500 underline underline-offset-2">
          {showPath ? L('Hide steps', '收起步驟') : L('See all 5 steps', '查看全部 5 個步驟')}
        </button>
      )}
      </div>

      <div className="order-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Pipeline */}
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">{L('Applications in progress', '進行中的申請')}</h2>
            <button type="button" onClick={() => onNavigate('applications')} className="text-xs font-medium text-indigo-600 hover:underline">
              {L('Open tracker', '打開追蹤表')}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-center sm:grid-cols-6">
            {pipeline.map((p, i) => (
              <button
                key={p.st}
                type="button"
                disabled={!p.n}
                onClick={() => {
                  try {
                    sessionStorage.setItem(APPS_STATUS_FILTER_KEY, p.st);
                  } catch {
                    /* ignore */
                  }
                  onNavigate('applications');
                }}
                aria-label={L(`${p.n} ${p.st}: show them`, `${p.n} 個${label(p.st, true)}：顯示`)}
                className="rounded-lg bg-slate-50 px-1 py-2.5 hover:bg-indigo-50 disabled:cursor-default disabled:hover:bg-slate-50"
              >
                <div className={`text-lg font-bold tabular-nums ${p.n ? 'text-slate-900' : 'text-slate-300'}`}>{p.n}</div>
                <div className="truncate text-[11px] text-slate-500">
                  {i > 0 && <span className="mr-0.5 text-slate-300">›</span>}
                  {label(p.st, isZh)}
                </div>
              </button>
            ))}
          </div>
          {googleConnection.spreadsheetUrl && (
            <a
              href={googleConnection.spreadsheetUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-indigo-600"
            >
              <FileText className="h-3.5 w-3.5" /> {L('Open my Google Sheet', '打開我的 Google Sheet')}
            </a>
          )}
        </section>

        {/* Next actions */}
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">{L('Coming up', '即將要做')}</h2>
            <button type="button" onClick={() => onNavigate('actions')} className="text-xs font-medium text-indigo-600 hover:underline">
              {L('All follow-ups', '所有跟進')}
            </button>
          </div>
          {pendingActions.length === 0 ? (
            <p className="rounded-lg bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
              {L('Nothing planned. A follow-up is added for you each time you apply.', '暫時沒有計劃。每次申請後，系統會自動加入跟進提醒。')}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {pendingActions.map((act) => {
                const overdue = act.dueDate < new Date().toISOString().slice(0, 10);
                return (
                  <li key={act.id}>
                    <button
                      type="button"
                      onClick={() => {
                        const appId = act.linkedRecordId && (activeApplications.find((a) => a.id === act.linkedRecordId)?.id ?? activeInterviews.find((i) => i.id === act.linkedRecordId)?.linkedApplicationId);
                        if (appId) openApplication(appId);
                        else onNavigate('actions');
                      }}
                      className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg px-1 py-2 text-left text-xs hover:bg-slate-50"
                    >
                      <span className="truncate font-medium text-slate-800">{act.title}</span>
                      <span className={`shrink-0 ${overdue ? 'font-semibold text-rose-600' : 'text-slate-500'}`}>
                        {formatDateBySetting(act.dueDate, data.settings.dateFormat)} ›
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {quiet.length > 0 && (
            <div className="mt-3 border-t border-slate-100 pt-3">
              <h3 className="text-xs font-semibold text-slate-700">{L('Quiet for a while', '一段時間沒有消息')}</h3>
              <ul className="mt-1 divide-y divide-slate-100">
                {quiet.map(({ app, days }) => (
                  <li key={app.id} className="flex items-center gap-2 py-1.5 text-xs">
                    <button type="button" onClick={() => openApplication(app.id)} className="min-w-0 flex-1 truncate text-left font-medium text-slate-800 hover:text-indigo-700">
                      {app.company} · {app.jobTitle}
                      <span className="ml-1 font-normal text-slate-400">{L(`${days} days`, `${days} 日`)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        createAction({
                          title: `Follow up: ${app.jobTitle} @ ${app.company}`,
                          actionType: 'Follow Up',
                          priority: 'High',
                          status: 'Pending',
                          dueDate: new Date().toISOString().slice(0, 10),
                          linkedRecordId: app.id
                        })
                      }
                      className="min-h-[32px] shrink-0 rounded-lg bg-indigo-50 px-2 font-medium text-indigo-700"
                    >
                      {L('Follow up today', '今日跟進')}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      <p className="order-5 flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-400">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {L(
          'Your data stays in this browser and in your own Google Drive. Career OS never receives it.',
          '你的資料只存在此瀏覽器及你自己的 Google Drive，Career OS 不會收到。'
        )}
      </p>
    </div>
  );
};
