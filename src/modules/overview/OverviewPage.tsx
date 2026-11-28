import React from 'react';
import { ArrowRight, Briefcase, CheckSquare, Compass, History } from 'lucide-react';
import { ModuleId } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';
import { formatDateBySetting } from '../../lib/config/defaults';
import { EmptyState, LoadingState, RefreshButton } from '../../components/StateViews';

export const OverviewPage: React.FC<{ onNavigate: (m: ModuleId) => void }> = ({ onNavigate }) => {
  const {
    t,
    data,
    refreshState,
    activeOpportunities,
    activeApplications,
    activeActions,
    overdueActionsCount
  } = useWorkspace();

  if (refreshState === 'loading' && data.auditLogs.length === 0) {
    return <LoadingState />;
  }

  const pendingActions = activeActions
    .filter((a) => a.status !== 'Completed')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 5);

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
      label: t.overview.overdueActions,
      value: overdueActionsCount,
      icon: CheckSquare,
      target: 'actions' as ModuleId,
      tone: overdueActionsCount > 0 ? 'text-rose-600 bg-rose-50' : 'text-slate-600 bg-slate-100'
    },
    {
      label: t.overview.auditEvents,
      value: data.auditLogs.length,
      icon: History,
      target: 'sync-audit' as ModuleId,
      tone: 'text-amber-600 bg-amber-50'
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

      <div className="rounded-xl border border-slate-200 bg-slate-100/70 p-4 text-xs text-slate-600">
        <div className="font-semibold text-slate-800">{t.overview.quickStartTitle}</div>
        <p className="mt-1">{t.overview.quickStartDesc}</p>
      </div>
    </div>
  );
};
