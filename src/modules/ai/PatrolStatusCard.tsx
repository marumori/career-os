import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, XCircle } from 'lucide-react';
import { PatrolRun, patrolHealth, patrolRunTime, readLastPatrol } from '../../lib/patrol/patrolStatus';

/** The last patrol run on this device; updates when a sync brings a newer one. */
export function useLastPatrol(): PatrolRun | null {
  const [run, setRun] = useState<PatrolRun | null>(() => readLastPatrol());
  useEffect(() => {
    const onUpdate = () => setRun(readLastPatrol());
    window.addEventListener('career-os:patrol-updated', onUpdate);
    return () => window.removeEventListener('career-os:patrol-updated', onUpdate);
  }, []);
  return run;
}

function ago(runAt: string, isZh: boolean): string {
  const h = Math.max(0, Math.round((Date.now() - patrolRunTime(runAt)) / 3600_000));
  if (h < 1) return isZh ? '啱啱' : 'just now';
  if (h < 48) return isZh ? `${h} 小時前` : `${h}h ago`;
  const d = Math.round(h / 24);
  return isZh ? `${d} 日前` : `${d} days ago`;
}

/**
 * Says whether the daily AI patrol is really running, based on the last row it
 * wrote to the Sheet's Patrol Log, and offers a check (sync now).
 */
export const PatrolStatusCard: React.FC<{
  isZh: boolean;
  run: PatrolRun | null;
  checking?: boolean;
  onCheck: () => void;
  onFix?: () => void;
}> = ({ isZh, run, checking, onCheck, onFix }) => {
  const L = (en: string, zh: string) => (isZh ? zh : en);
  const health = patrolHealth(run);

  const view = {
    never: {
      icon: Clock,
      tone: 'border-slate-200 bg-white',
      iconTone: 'bg-slate-100 text-slate-500',
      title: L('No patrol result yet', '仲未收到巡檢結果'),
      body: L(
        'Once Gemini runs the patrol, it writes a row to your Sheet\'s Patrol Log and it shows up here.',
        'Gemini 跑完巡檢會喺 Sheet 嘅「Patrol Log」寫一行，呢度就會顯示。'
      )
    },
    ok: {
      icon: CheckCircle2,
      tone: 'border-emerald-200 bg-emerald-50/50',
      iconTone: 'bg-emerald-100 text-emerald-700',
      title: L('Daily patrol is running', '每日巡檢運作正常'),
      body: ''
    },
    incomplete: {
      icon: AlertTriangle,
      tone: 'border-amber-200 bg-amber-50/60',
      iconTone: 'bg-amber-100 text-amber-700',
      title: L('Last patrol was incomplete', '上次巡檢唔完整'),
      body: ''
    },
    failed: {
      icon: XCircle,
      tone: 'border-rose-200 bg-rose-50/60',
      iconTone: 'bg-rose-100 text-rose-700',
      title: L('Last patrol failed', '上次巡檢失敗'),
      body: L(
        'Open Gemini and check that the Google Workspace extension (Gmail, Drive) is still on.',
        '打開 Gemini，檢查 Google Workspace 擴充（Gmail、Drive）係咪仲開住。'
      )
    },
    stale: {
      icon: AlertTriangle,
      tone: 'border-amber-200 bg-amber-50/60',
      iconTone: 'bg-amber-100 text-amber-700',
      title: L('The patrol seems to have stopped', '巡檢好似停咗'),
      body: L(
        'No result for over a day. Check the scheduled action in Gemini is still on.',
        '超過一日冇結果。請檢查 Gemini 嘅排程動作係咪仲開住。'
      )
    }
  }[health];

  const Icon = view.icon;
  const detail =
    run && (health === 'ok' || health === 'incomplete')
      ? [
          L(`${run.changes} update${run.changes === 1 ? '' : 's'}`, `${run.changes} 項更新`),
          health === 'incomplete' && run.notChecked ? L(`not checked: ${run.notChecked}`, `未檢查：${run.notChecked}`) : run.summary
        ]
          .filter(Boolean)
          .join(' · ')
      : view.body;

  return (
    <div className={`flex items-start gap-3 rounded-2xl border p-4 shadow-sm ${view.tone}`} data-testid="patrol-status">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${view.iconTone}`}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm font-semibold text-slate-900">{view.title}</span>
          {run && (
            <span className="text-[11px] text-slate-500">
              {L('Last run', '上次')} {run.runAt} · {ago(run.runAt, isZh)}
            </span>
          )}
        </div>
        {detail && <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{detail}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onCheck}
            disabled={checking}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            {checking ? L('Checking…', '檢查緊…') : L('Check now', '即刻檢查')}
          </button>
          {onFix && health !== 'ok' && (
            <button
              type="button"
              onClick={onFix}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
            >
              {health === 'never' ? L('Set up the patrol', '設定巡檢') : L('How to fix', '點樣修正')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
