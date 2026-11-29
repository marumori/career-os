import React from 'react';
import { BarChart3, ShieldCheck, Info } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';

export const InsightsPage: React.FC = () => {
  const { activeOpportunities, activeApplications, activeInterviews, activeActions, activeEvidenceInbox, data } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';

  const oppCount = activeOpportunities.length;
  const appCount = activeApplications.length;
  const intCount = activeInterviews.length;
  const completedActions = activeActions.filter((a) => a.status === 'Completed').length;

  const oppToAppRate = oppCount > 0 ? Math.round((appCount / oppCount) * 100) : 0;
  const appToIntRate = appCount > 0 ? Math.round((intCount / appCount) * 100) : 0;
  const actionCompletionRate = activeActions.length > 0 ? Math.round((completedActions / activeActions.length) * 100) : 0;

  const statusCounts = activeApplications.reduce<Record<string, number>>((acc, a) => {
    acc[a.status] = (acc[a.status] ?? 0) + 1;
    return acc;
  }, {});

  const dataQualityScore = (() => {
    if (appCount === 0) return 100;
    const complete = activeApplications.filter((a) => a.company && a.jobTitle && a.appliedDate && a.status).length;
    return Math.round((complete / appCount) * 100);
  })();

  const cards = [
    {
      label: isZh ? '機會轉申請率' : 'Opportunity → Application Rate',
      value: `${oppToAppRate}%`,
      sample: `n = ${oppCount} opportunities / ${appCount} applications`,
      definition: isZh ? '有效申請數 ÷ 有效職位機會數' : 'Active Applications divided by Active Opportunities.'
    },
    {
      label: isZh ? '申請轉面試率' : 'Application → Interview Rate',
      value: `${appToIntRate}%`,
      sample: `n = ${appCount} applications / ${intCount} interviews`,
      definition: isZh ? '面試輪次數 ÷ 有效申請數' : 'Active Interview records divided by Active Applications.'
    },
    {
      label: isZh ? '行動完成率' : 'Action Completion Rate',
      value: `${actionCompletionRate}%`,
      sample: `n = ${completedActions} / ${activeActions.length} actions`,
      definition: isZh ? '已完成行動 ÷ 全部有效行動' : 'Completed Actions divided by Total Active Actions.'
    },
    {
      label: isZh ? '標準資料完整度' : 'Canonical Data Quality',
      value: `${dataQualityScore}%`,
      sample: `n = ${appCount} applications · ${activeEvidenceInbox.length} evidence items`,
      definition: isZh ? '包含完整公司、職位、日期與狀態的申請比例' : 'Share of applications with complete company, title, date, and status.'
    }
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{isZh ? '數據洞察 (Beta)' : 'Insights Beta'}</h1>
          <p className="text-sm text-slate-500">
            {isZh ? '完全基於標準工作空間資料計算，附指標定義、樣本數與資料品質指標。' : 'Computed strictly from canonical workspace records with metric definitions and sample sizes.'}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" />
          {isZh ? '標準資料來源' : 'Canonical Data Only'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">{c.label}</span>
              <BarChart3 className="h-4 w-4 text-indigo-500" />
            </div>
            <div className="text-2xl font-bold text-slate-900">{c.value}</div>
            <div className="font-mono text-[11px] text-slate-400">{c.sample}</div>
            <p className="flex items-start gap-1 text-[11px] text-slate-500 pt-1 border-t border-slate-100">
              <Info className="h-3 w-3 shrink-0 mt-0.5 text-slate-400" />
              {c.definition}
            </p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <h2 className="text-sm font-semibold text-slate-800">{isZh ? '申請狀態分佈 (Drilldown)' : 'Application Status Breakdown'}</h2>
        {Object.keys(statusCounts).length === 0 ? (
          <p className="text-sm text-slate-500">{isZh ? '尚無申請資料可分析。' : 'No application records available yet.'}</p>
        ) : (
          <div className="space-y-2">
            {Object.entries(statusCounts).map(([status, count]) => {
              const pct = appCount > 0 ? Math.round((count / appCount) * 100) : 0;
              return (
                <div key={status} className="space-y-1">
                  <div className="flex justify-between text-xs text-slate-700">
                    <span>{status}</span>
                    <span className="font-mono">{count} ({pct}%)</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full rounded-full bg-indigo-600" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
