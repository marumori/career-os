import React from 'react';
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  CheckSquare,
  Circle,
  Compass,
  FileText,
  History,
  Plug
} from 'lucide-react';
import { ModuleId } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';
import { formatDateBySetting } from '../../lib/config/defaults';
import { EmptyState, LoadingState, RefreshButton } from '../../components/StateViews';

export const OverviewPage: React.FC<{ onNavigate: (m: ModuleId) => void }> = ({ onNavigate }) => {
  const {
    t,
    data,
    refreshState,
    googleConnection,
    activeOpportunities,
    activeApplications,
    activeActions,
    activeCvVersions,
    overdueActionsCount
  } = useWorkspace();

  const isZh = data.settings.language === 'zh-HK';

  if (refreshState === 'loading' && data.auditLogs.length === 0) {
    return <LoadingState />;
  }

  const pendingActions = activeActions
    .filter((a) => a.status !== 'Completed')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 5);

  const onboardingSteps = [
    {
      done: googleConnection.connected && googleConnection.sheetsConnected,
      title: isZh ? '1. 連接 Google 帳戶並建立試算表' : '1. Connect Google & Create Sheet',
      desc: isZh
        ? '開啟雲端同步與 Google Drive 備份，換裝置也不遺失資料。'
        : 'Enable cloud sync and Google Drive backups across devices.',
      cta: isZh ? '前往外部整合' : 'Open Integrations',
      target: 'integrations' as ModuleId,
      icon: Plug
    },
    {
      done: activeCvVersions.length > 0,
      title: isZh ? '2. 上傳 CV 至 Google Drive 或掛接履歷' : '2. Upload or Link Your First CV',
      desc: isZh
        ? '建立 CV 版本庫（CV-001），投遞申請時可直接記錄使用版本。'
        : 'Build your CV registry so every application tracks which CV you sent.',
      cta: isZh ? '前往個人職涯與 CV' : 'Open My Career & CV',
      target: 'career' as ModuleId,
      icon: FileText
    },
    {
      done: activeOpportunities.length > 0,
      title: isZh ? '3. 透過輔助搜尋或手動新增第一個職位機會' : '3. Capture Your First Opportunity',
      desc: isZh
        ? '輸入關鍵字進行公開職缺輔助搜尋，或手動貼上職位資訊並一鍵收藏到工作空間。'
        : 'Use assisted public job search or manual capture to save roles in one click.',
      cta: isZh ? '前往職位機會' : 'Open Opportunities',
      target: 'opportunities' as ModuleId,
      icon: Compass
    }
  ];

  const completedOnboardingCount = onboardingSteps.filter((s) => s.done).length;

  const cards = [
    {
      label: t.overview.totalOpportunities,
      value: activeOpportunities.length,
      icon: Compass,
      target: 'opportunities' as ModuleId,
      tone: 'text-indigo-600 bg-indigo-50'
    },
    {
      label: t.overview.activeApplications,
      value: activeApplications.length,
      icon: Briefcase,
      target: 'applications' as ModuleId,
      tone: 'text-emerald-600 bg-emerald-50'
    },
    {
      label: isZh ? 'CV 版本庫 (CV)' : 'CV Versions (CV)',
      value: activeCvVersions.length,
      icon: FileText,
      target: 'career' as ModuleId,
      tone: 'text-sky-600 bg-sky-50'
    },
    {
      label: t.overview.overdueActions,
      value: overdueActionsCount,
      icon: CheckSquare,
      target: 'actions' as ModuleId,
      tone: overdueActionsCount > 0 ? 'text-rose-600 bg-rose-50' : 'text-slate-600 bg-slate-100'
    }
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.overview.title}</h1>
          <p className="text-sm text-slate-500">{t.overview.subtitle}</p>
        </div>
        <RefreshButton />
      </div>

      {/* 3-Step Guided Onboarding */}
      {completedOnboardingCount < onboardingSteps.length && (
        <div className="rounded-xl border border-indigo-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {isZh ? '快速開始指南（3 步啟用 Career OS）' : 'Getting Started (3 Steps to Launch Career OS)'}
              </h2>
              <p className="text-xs text-slate-500">
                {isZh
                  ? '完成這三步後即可管理職位機會、投遞進度並同步到你的 Google Sheets。'
                  : 'Complete these 3 steps to capture opportunities and sync with Google Sheets.'}
              </p>
            </div>
            <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
              {completedOnboardingCount} / {onboardingSteps.length} {isZh ? '已完成' : 'Done'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {onboardingSteps.map((step) => (
              <div
                key={step.title}
                className={`flex flex-col justify-between rounded-xl border p-3.5 transition ${
                  step.done
                    ? 'border-emerald-200 bg-emerald-50/50'
                    : 'border-slate-200 bg-slate-50/60 hover:border-indigo-300'
                }`}
              >
                <div>
                  <div className="flex items-start gap-2">
                    {step.done ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <div>
                      <div className="text-xs font-semibold text-slate-900">{step.title}</div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{step.desc}</p>
                    </div>
                  </div>
                </div>

                <div className="mt-3">
                  {step.done ? (
                    <span className="text-[11px] font-semibold text-emerald-700">
                      {isZh ? '已完成 ✓' : 'Completed ✓'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate(step.target)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                    >
                      <span>{step.cta}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate(card.target)}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-indigo-300"
            >
              <div className="flex items-center justify-between">
                <span className={`rounded-lg p-2 ${card.tone}`}>
                  <Icon className="h-4 w-4" />
                </span>
                <ArrowRight className="h-4 w-4 text-slate-300" />
              </div>
              <div className="mt-4">
                <div className="text-2xl font-bold text-slate-900">{card.value}</div>
                <div className="mt-0.5 text-xs text-slate-500">{card.label}</div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">{t.overview.recentActions}</h2>
          <button
            type="button"
            onClick={() => onNavigate('actions')}
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            {t.modules.actions} →
          </button>
        </div>
        {pendingActions.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="divide-y divide-slate-100">
            {pendingActions.map((act) => (
              <div key={act.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <div className="truncate font-medium text-slate-800">{act.title}</div>
                  <div className="text-xs text-slate-500">
                    {act.id} · {act.actionType}
                    {act.linkedRecordId ? ` · ${act.linkedRecordId}` : ''}
                  </div>
                </div>
                <div className="shrink-0 text-right text-xs text-slate-600">
                  {formatDateBySetting(act.dueDate, data.settings.dateFormat)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-100/70 p-4 text-xs text-slate-600">
        <div>
          <div className="font-semibold text-slate-800">
            {isZh ? '審計與同步紀錄 (Zero-Custody)' : 'Audit & Sync Log (Zero-Custody)'}
          </div>
          <p className="mt-0.5">
            {isZh
              ? `目前共記錄 ${data.auditLogs.length} 筆操作事件。`
              : `${data.auditLogs.length} workspace audit events recorded.`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('sync-audit')}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <History className="h-3.5 w-3.5" />
          <span>{t.modules['sync-audit']}</span>
        </button>
      </div>
    </div>
  );
};
