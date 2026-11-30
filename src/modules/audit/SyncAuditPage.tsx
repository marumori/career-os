import React, { useMemo, useState } from 'react';
import { ChevronDown, Download, Search } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { EmptyState } from '../../components/StateViews';
import { downloadText } from '../../components/CopyButton';
import { appendAuditEvent } from '../../lib/audit/auditService';
import { AuditEvent } from '../../types';

const TYPES = ['ALL', 'CHANGES', 'CREATE', 'UPDATE', 'DELETE', 'SYNC', 'EXPORT', 'ERROR', 'REFRESH', 'READ'] as const;
type TypeFilter = (typeof TYPES)[number];

const csvCell = (v: unknown) => {
  const t = v === undefined || v === null ? '' : typeof v === 'string' ? v : JSON.stringify(v);
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

function toCsv(rows: AuditEvent[]): string {
  const head = ['auditId', 'timestamp', 'actor', 'eventType', 'action', 'module', 'recordId', 'result', 'errorCode', 'beforeMetadata', 'afterMetadata', 'correlationId'];
  return [head.join(','), ...rows.map((r) => head.map((h) => csvCell(r[h as keyof AuditEvent])).join(','))].join('\n');
}

const Meta: React.FC<{ label: string; value?: Record<string, unknown> }> = ({ label, value }) =>
  value && Object.keys(value).length ? (
    <div>
      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>
      <pre className="mt-0.5 whitespace-pre-wrap break-all rounded bg-slate-50 p-2 font-mono text-[11px] text-slate-700">{JSON.stringify(value, null, 1)}</pre>
    </div>
  ) : null;

export const SyncAuditPage: React.FC = () => {
  const { t, data } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const L = (en: string, zh: string) => (isZh ? zh : en);
  const [type, setType] = useState<TypeFilter>('CHANGES');
  const [module, setModule] = useState('ALL');
  const [failedOnly, setFailedOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  const modules = useMemo(() => Array.from(new Set(data.auditLogs.map((l) => l.module))).sort(), [data.auditLogs]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.auditLogs.filter((l) => {
      if (type === 'CHANGES' && !['CREATE', 'UPDATE', 'DELETE', 'RESTORE', 'SYNC', 'MIGRATION'].includes(l.eventType)) return false;
      if (type !== 'ALL' && type !== 'CHANGES' && l.eventType !== type) return false;
      if (module !== 'ALL' && l.module !== module) return false;
      if (failedOnly && l.result !== 'ERROR') return false;
      if (q && !`${l.action} ${l.recordId ?? ''} ${l.auditId}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data.auditLogs, type, module, failedOnly, query]);

  const exportRows = (format: 'csv' | 'json') => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'csv') downloadText(`career-os-audit-${stamp}.csv`, toCsv(rows), 'text/csv');
    else downloadText(`career-os-audit-${stamp}.json`, JSON.stringify(rows, null, 2), 'application/json');
    appendAuditEvent({ eventType: 'EXPORT', action: `Export audit log (${format.toUpperCase()})`, module: 'sync-audit', operation: 'audit.export', afterMetadata: { rows: rows.length, format } });
  };

  const typeLabel = (x: TypeFilter) => (x === 'ALL' ? L('All', '全部') : x === 'CHANGES' ? L('Changes', '資料改動') : x);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{t.audit.title}</h1>
        <p className="text-sm text-slate-500">{t.audit.subtitle}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs">
        <select value={type} onChange={(e) => setType(e.target.value as TypeFilter)} aria-label={L('Event type', '事件類型')} className="min-h-[36px] rounded-lg border border-slate-200 px-2">
          {TYPES.map((x) => (
            <option key={x} value={x}>{typeLabel(x)}</option>
          ))}
        </select>
        <select value={module} onChange={(e) => setModule(e.target.value)} aria-label={L('Module', '模組')} className="min-h-[36px] rounded-lg border border-slate-200 px-2">
          <option value="ALL">{L('All modules', '所有模組')}</option>
          {modules.map((m) => (
            <option key={m} value={m}>{t.modules[m as keyof typeof t.modules] ?? m}</option>
          ))}
        </select>
        <label className="flex min-h-[36px] items-center gap-1.5 px-1">
          <input type="checkbox" checked={failedOnly} onChange={(e) => setFailedOnly(e.target.checked)} className="accent-indigo-600" />
          {L('Failures only', '只看失敗')}
        </label>
        <div className="relative min-w-[160px] flex-1">
          <Search className="pointer-events-none absolute left-2 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={L('Record ID or action', '紀錄 ID 或動作')} className="min-h-[36px] w-full rounded-lg border border-slate-200 pl-7 pr-2" />
        </div>
        <button type="button" onClick={() => exportRows('csv')} className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 font-medium text-slate-700 hover:bg-slate-50">
          <Download className="h-3.5 w-3.5" /> CSV
        </button>
        <button type="button" onClick={() => exportRows('json')} className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 font-medium text-slate-700 hover:bg-slate-50">
          <Download className="h-3.5 w-3.5" /> JSON
        </button>
      </div>
      <p className="text-[11px] text-slate-400">
        {L(`${rows.length} of ${data.auditLogs.length} events on this device`, `此裝置 ${data.auditLogs.length} 個事件中的 ${rows.length} 個`)}
      </p>

      {rows.length === 0 ? (
        <EmptyState description={t.audit.empty} />
      ) : (
        <div className="space-y-2">
          {rows.slice(0, 300).map((log) => {
            const expanded = open === log.auditId;
            return (
              <div key={log.auditId} className={`rounded-xl border bg-white p-3.5 text-xs shadow-sm ${log.result === 'ERROR' ? 'border-rose-200' : 'border-slate-200'}`}>
                <button type="button" onClick={() => setOpen(expanded ? null : log.auditId)} className="flex w-full flex-wrap items-center justify-between gap-2 text-left">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={`rounded px-1.5 py-0.5 font-mono font-semibold ${log.result === 'ERROR' ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-700'}`}>{log.eventType}</span>
                    <span className="font-medium text-slate-800">{log.action}</span>
                    {log.recordId && <span className="font-mono text-slate-500">({log.recordId})</span>}
                    {log.actor !== 'user' && <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-700">{log.actor}</span>}
                  </span>
                  <span className="flex items-center gap-1 text-slate-400">
                    {new Date(log.timestamp).toLocaleString(isZh ? 'zh-HK' : 'en-GB')}
                    <ChevronDown className={`h-3.5 w-3.5 transition ${expanded ? 'rotate-180' : ''}`} />
                  </span>
                </button>
                {expanded && (
                  <div className="mt-2 space-y-2 border-t border-slate-100 pt-2">
                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
                      <span>{log.auditId}</span>
                      <span>{L('Module', '模組')}: {log.module}</span>
                      <span>{L('Source', '來源')}: {log.dataSource}</span>
                      <span>{L('Result', '結果')}: {log.result}{log.errorCode ? ` (${log.errorCode})` : ''}</span>
                      <span>{log.correlationId}</span>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Meta label={L('Before', '之前')} value={log.beforeMetadata} />
                      <Meta label={L('After', '之後')} value={log.afterMetadata} />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {rows.length > 300 && (
            <p className="text-center text-[11px] text-slate-400">{L('Showing the newest 300. Export to see all.', '只顯示最新 300 個，匯出可看全部。')}</p>
          )}
        </div>
      )}
    </div>
  );
};
