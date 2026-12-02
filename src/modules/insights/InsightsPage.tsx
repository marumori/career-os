import React, { useMemo, useState } from 'react';
import { AlertTriangle, ChevronRight, Download, Info, X } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { label } from '../../lib/i18n/labels';
import { downloadText } from '../../components/CopyButton';
import { appendAuditEvent } from '../../lib/audit/auditService';
import { openApplication } from '../applications/ApplicationDetail';
import {
  applicationFacts,
  breakdown,
  BreakdownRow,
  Bucket,
  closeReasons,
  dataChecks,
  factsToCsv,
  funnel,
  headlines,
  payVsGate,
  Period,
  Rate,
  SMALL_SAMPLE,
  weeklyApplications
} from '../../lib/insights/insights';
import { describeSalaryGate } from '../../lib/gates/salaryGate';

const pctText = (r: Rate | null | undefined) => (r && r.pct !== null ? `${r.pct}%` : '—');

export const InsightsPage: React.FC = () => {
  const { data, activeEvidenceInbox } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const L = (en: string, zh: string) => (isZh ? zh : en);
  const [period, setPeriod] = useState<Period>('all');
  const [drill, setDrill] = useState<{ title: string; ids: string[]; jobs?: boolean } | null>(null);

  const facts = useMemo(() => applicationFacts(data, period), [data, period]);
  const stages = useMemo(() => funnel(data, facts), [data, facts]);
  const heads = useMemo(() => headlines(data, facts), [data, facts]);
  const byChannel = useMemo(() => breakdown(facts, (a) => a.applicationChannel), [facts]);
  const cvName = (id?: string) => data.cvVersions.find((c) => c.id === id)?.label ?? L('No CV recorded', '未記錄 CV');
  const byCv = useMemo(() => breakdown(facts, (a) => a.cvVersionId ?? ''), [facts]);
  const byAgency = useMemo(() => breakdown(facts, (a) => a.agency?.trim() ?? ''), [facts]);
  const reasons = useMemo(() => closeReasons(facts), [facts]);
  const weekly = useMemo(() => weeklyApplications(facts), [facts]);
  const pay = useMemo(() => payVsGate(data, facts), [data, facts]);
  const checks = useMemo(() => dataChecks(data, facts), [data, facts]);
  const CHECK: Record<string, [string, string]> = {
    noNextStep: ['Active, with nothing planned', '進行中但沒有下一步'],
    noLink: ['No job link', '沒有職位連結'],
    noInterviewNotes: ['Interview done, no notes', '已面試但未寫筆記'],
    noCloseReason: ['Closed, no reason written', '已結束但未寫原因']
  };
  const updateSources = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of activeEvidenceInbox) m.set(e.sourceChannel, (m.get(e.sourceChannel) ?? 0) + 1);
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [activeEvidenceInbox]);

  const n = facts.length;
  const STAGE: Record<string, [string, string, string, string]> = {
    saved: ['Saved jobs', '已儲存職位', 'Jobs you saved in Jobs.', '你在「職位」儲存的職位。'],
    applied: ['Applied', '已申請', 'Applications in this period. The rate counts only those made from a saved job.', '此期間的申請。轉換率只計由已儲存職位發出的申請。'],
    responded: ['Company replied', '公司有回覆', 'Status moved past Applied (not Withdrawn), or there was an interview. Same rule as the sheet Dashboard.', '狀態已不是 Applied（亦非 Withdrawn），或已有面試。與 Sheet 儀表板相同。'],
    interviewed: ['Reached interview', '獲得面試', 'Has at least one interview that was not cancelled, or status is Interviewing / Offer / Accepted.', '最少一個未取消的面試，或狀態為面試中 / Offer / 已接受。'],
    offer: ['Offer', 'Offer', 'Status is Offer or Accepted.', '狀態為 Offer 或已接受。']
  };
  const HEAD: Record<string, [string, string, string, string]> = {
    response: ['Response rate', '回覆率', 'Company replied ÷ applications', '公司有回覆 ÷ 申請數'],
    interview: ['Interview rate', '面試率', 'Reached interview ÷ applications', '獲得面試 ÷ 申請數'],
    offer: ['Offer rate', 'Offer 率', 'Offer ÷ applications', 'Offer ÷ 申請數'],
    followUps: ['Follow-ups due', '到期跟進', 'Open to-dos due today or earlier', '今日或之前到期的待辦'],
    quiet: [`Quiet ≥ ${data.settings.followUpUrgencyDays.urgent} days`, `${data.settings.followUpUrgencyDays.urgent} 日以上無消息`, 'Applied or Screening with no activity for that long', 'Applied 或 Screening 而且一段時間沒有活動']
  };

  const exportCsv = () => {
    downloadText(`career-os-insights-${new Date().toISOString().slice(0, 10)}.csv`, factsToCsv(facts, cvName), 'text/csv');
    appendAuditEvent({ eventType: 'EXPORT', action: 'Export insights (CSV)', module: 'insights', operation: 'insights.export', afterMetadata: { rows: facts.length, period } });
  };

  const SmallNote: React.FC<{ r?: Rate | null }> = ({ r }) =>
    r?.small ? (
      <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-700" title={L(`Fewer than ${SMALL_SAMPLE}: too few to read much into`, `少於 ${SMALL_SAMPLE} 個，樣本太少`)}>
        <AlertTriangle className="h-3 w-3" /> {L('small sample', '樣本少')}
      </span>
    ) : null;

  const BreakdownTable: React.FC<{ title: string; rows: BreakdownRow[]; name: (k: string) => string }> = ({ title, rows, name }) => (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-xs text-slate-500">{L('No applications in this period.', '此期間沒有申請。')}</p>
      ) : (
        <table className="mt-2 w-full text-xs">
          <thead>
            <tr className="text-left text-slate-400">
              <th className="py-1 font-medium" />
              <th className="py-1 text-right font-medium">n</th>
              <th className="py-1 text-right font-medium">{L('Replied', '回覆')}</th>
              <th className="py-1 text-right font-medium">{L('Interview', '面試')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-t border-slate-100">
                <td className="py-1.5">
                  <button type="button" onClick={() => setDrill({ title: name(r.key), ids: r.ids })} className="text-left font-medium text-slate-800 hover:text-indigo-700">
                    {name(r.key)}
                  </button>
                  {r.n < SMALL_SAMPLE && <span className="ml-1 text-[10px] text-amber-700">·{L('small', '樣本少')}</span>}
                </td>
                <td className="py-1.5 text-right font-mono text-slate-600">{r.n}</td>
                <td className="py-1.5 text-right font-mono text-slate-800">{pctText(r.response)}</td>
                <td className="py-1.5 text-right font-mono text-slate-800">{pctText(r.interview)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );

  const drillApps = drill && !drill.jobs ? data.applications.filter((a) => drill.ids.includes(a.id)) : [];
  const drillJobs = drill?.jobs ? data.opportunities.filter((o) => drill.ids.includes(o.id)) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{L('Insights', '數據洞察')}</h1>
          <p className="text-sm text-slate-500">{L('How your search is going, from your own records. Tap any number to see the applications behind it.', '根據你自己的紀錄，看看求職進度。點擊任何數字可查看背後的申請。')}</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label={L('Period', '期間')} className="min-h-[36px] rounded-lg border border-slate-200 px-2 text-xs">
            <option value="all">{L('All time', '全部')}</option>
            <option value="90">{L('Last 90 days', '最近 90 日')}</option>
            <option value="30">{L('Last 30 days', '最近 30 日')}</option>
          </select>
          <button type="button" onClick={exportCsv} disabled={!n} className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
        </div>
      </div>

      {n > 0 && n < SMALL_SAMPLE && (
        <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {L(`Only ${n} applications so far. Percentages move a lot with so few, so treat them as a rough guide.`, `目前只有 ${n} 個申請，百分比會大幅波動，只供參考。`)}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {heads.map((h) => (
          <button
            key={h.key}
            type="button"
            onClick={() => setDrill({ title: L(HEAD[h.key][0], HEAD[h.key][1]), ids: h.ids })}
            className="rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm hover:border-indigo-300"
          >
            <div className="text-[11px] font-medium text-slate-500">{L(HEAD[h.key][0], HEAD[h.key][1])}</div>
            <div className="mt-0.5 text-2xl font-bold tabular-nums tracking-tight text-slate-900">{h.rate ? pctText(h.rate) : h.count}</div>
            <div className="text-[10px] text-slate-400">{h.rate ? `${h.rate.num} / ${h.rate.den}` : L(HEAD[h.key][2], HEAD[h.key][3])}</div>
            <SmallNote r={h.rate} />
          </button>
        ))}
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-800">{L('Your funnel', '求職漏斗')}</h2>
        <ol className="mt-3 space-y-2">
          {stages.map((s) => {
            const top = Math.max(stages[1].count, 1);
            const width = s.key === 'saved' ? 100 : Math.max(4, Math.round((s.count / top) * 100));
            return (
              <li key={s.key}>
                <button type="button" onClick={() => setDrill({ title: L(STAGE[s.key][0], STAGE[s.key][1]), ids: s.ids, jobs: s.key === 'saved' })} className="group block w-full text-left">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800 group-hover:text-indigo-700">
                      {L(STAGE[s.key][0], STAGE[s.key][1])} <span className="font-mono text-slate-500">{s.count}</span>
                    </span>
                    {s.fromPrev && (
                      <span className="flex items-center gap-1.5 text-slate-500">
                        <SmallNote r={s.fromPrev} />
                        <span className="font-mono">{pctText(s.fromPrev)}</span>
                        <span className="text-[10px] text-slate-400">{L('of previous', '較上一步')}</span>
                      </span>
                    )}
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-slate-100">
                    <div className={`h-full rounded-full ${s.key === 'saved' ? 'bg-slate-300' : 'bg-indigo-600'}`} style={{ width: `${s.count ? width : 0}%` }} />
                  </div>
                  <p className="mt-0.5 flex items-start gap-1 text-[10px] text-slate-400">
                    <Info className="mt-px h-2.5 w-2.5 shrink-0" /> {L(STAGE[s.key][2], STAGE[s.key][3])}
                  </p>
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <BreakdownTable title={L('By application channel', '按申請渠道')} rows={byChannel} name={(k) => label(k, isZh)} />
        <BreakdownTable title={L('By CV version', '按 CV 版本')} rows={byCv} name={(k) => (k === '—' ? L('No CV recorded', '未記錄 CV') : cvName(k))} />
      </div>

      <BreakdownTable title={L('By recruitment agency', '按顧問公司')} rows={byAgency} name={(k) => (k === '—' ? L('No agency (direct)', '沒有經顧問公司') : k)} />

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-800">{L('Applications per week', '每週申請')}</h2>
          <div className="mt-3 flex h-24 items-end gap-1.5">
            {weekly.map((w) => {
              const top = Math.max(1, ...weekly.map((x) => x.count));
              return (
                <button
                  key={w.key}
                  type="button"
                  title={`${w.key}: ${w.count}`}
                  onClick={() => setDrill({ title: L(`Week of ${w.key}`, `${w.key} 當週`), ids: w.ids })}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                >
                  <span className="font-mono text-[10px] text-slate-500">{w.count || ''}</span>
                  <span className="w-full rounded-t bg-indigo-500" style={{ height: `${Math.round((w.count / top) * 100)}%`, minHeight: w.count ? 4 : 1 }} />
                  <span className="text-[9px] text-slate-400">{w.key.slice(5)}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-800">{L('Pay vs your gate', '薪酬對目標')}</h2>
          <p className="text-[11px] text-slate-400">{describeSalaryGate(data.careerProfile.patrolGates, isZh, data.settings.currency)}</p>
          {pay['not-set'].length === n && n > 0 ? (
            <p className="mt-2 text-xs text-slate-500">{L('Set a salary gate on your career page to see this.', '在「個人職涯與 CV」設定薪酬門檻後即可查看。')}</p>
          ) : (
            <ul className="mt-2 space-y-1 text-xs">
              {(
                [
                  ['pass', L('Meets the gate', '達門檻'), 'bg-emerald-500'],
                  ['unknown', L('Pay or leave not stated', '薪酬或年假未知'), 'bg-amber-400'],
                  ['below', L('Below the gate', '低於門檻'), 'bg-rose-500']
                ] as const
              ).map(([k, name, color]) => (
                <li key={k}>
                  <button type="button" onClick={() => setDrill({ title: name, ids: pay[k] })} className="flex w-full items-center gap-2 text-left hover:text-indigo-700">
                    <span className={`h-2 w-2 rounded-full ${color}`} />
                    <span className="flex-1">{name}</span>
                    <span className="font-mono text-slate-600">{pay[k].length}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-800">{L('Why applications ended', '拒絕、撤回原因')}</h2>
          {reasons.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">{L('No rejected or withdrawn applications in this period.', '此期間沒有被拒或撤回的申請。')}</p>
          ) : (
            <ul className="mt-2 space-y-1 text-xs">
              {reasons.map((r: Bucket) => (
                <li key={r.key}>
                  <button type="button" onClick={() => setDrill({ title: r.key === '—' ? L('No reason written', '未寫原因') : r.key, ids: r.ids })} className="flex w-full justify-between gap-2 text-left hover:text-indigo-700">
                    <span>{r.key === '—' ? L('No reason written', '未寫原因') : r.key}</span>
                    <span className="font-mono text-slate-600">{r.count}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-800">{L('Records to check', '資料待核對')}</h2>
          <p className="text-[11px] text-slate-400">{L('Tidy these so the numbers above stay right.', '整理以下紀錄，令上面的數字更準確。')}</p>
          <ul className="mt-2 space-y-1 text-xs">
            {checks.map((c) => (
              <li key={c.key}>
                <button type="button" disabled={!c.ids.length} onClick={() => setDrill({ title: L(CHECK[c.key][0], CHECK[c.key][1]), ids: c.ids })} className="flex w-full justify-between gap-2 text-left hover:text-indigo-700 disabled:text-slate-400">
                  <span>{L(CHECK[c.key][0], CHECK[c.key][1])}</span>
                  <span className={`font-mono ${c.ids.length ? 'text-amber-700' : 'text-slate-400'}`}>{c.ids.length}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-800">{L('Where your updates come from', '求職動態來源')}</h2>
        <p className="text-[11px] text-slate-400">{L('Messages saved in Job Updates, by where they arrived. This is not how you applied.', '按來源統計已儲存的訊息，並非申請渠道。')}</p>
        {updateSources.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">{L('No updates saved yet.', '暫時未有求職動態。')}</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2 text-xs">
            {updateSources.map(([src, c]) => (
              <li key={src} className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                {label(src, isZh)} <span className="font-mono text-slate-500">{c}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {drill && (
        <div className="fixed inset-0 z-[64] flex animate-fade items-end justify-center bg-slate-900/40 sm:items-center sm:p-4" onClick={() => setDrill(null)}>
          <div role="dialog" aria-modal="true" aria-label={drill.title} onClick={(e) => e.stopPropagation()} className="flex max-h-[80vh] w-full max-w-lg animate-sheet flex-col rounded-t-3xl bg-white shadow-2xl sm:animate-dialog sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 p-4">
              <h3 className="text-base font-semibold text-slate-900">
                {drill.title} <span className="font-mono text-sm text-slate-400">({drill.ids.length})</span>
              </h3>
              <button type="button" onClick={() => setDrill(null)} aria-label={L('Close', '關閉')} className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <ul className="divide-y divide-slate-100 overflow-y-auto px-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
              {drill.ids.length === 0 && <li className="p-4 text-center text-xs text-slate-500">{L('Nothing here.', '沒有紀錄。')}</li>}
              {drillApps.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => { setDrill(null); openApplication(a.id); }} className="flex min-h-[48px] w-full items-center gap-2 px-2 text-left text-sm hover:bg-slate-50">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-800">{a.jobTitle}</span>
                      <span className="block truncate text-xs text-slate-500">{a.company} · {label(a.status, isZh)}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                  </button>
                </li>
              ))}
              {drillJobs.map((o) => (
                <li key={o.id} className="flex min-h-[48px] items-center px-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-slate-800">{o.jobTitle}</span>
                    <span className="block truncate text-xs text-slate-500">{o.company}{o.linkedApplicationId ? ` · ${L('applied', '已申請')}` : ''}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
