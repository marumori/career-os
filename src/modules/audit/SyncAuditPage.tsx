import React from 'react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { EmptyState, RefreshButton } from '../../components/StateViews';

export const SyncAuditPage: React.FC = () => {
  const { t, data } = useWorkspace();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.audit.title}</h1>
          <p className="text-sm text-slate-500">{t.audit.subtitle}</p>
        </div>
        <RefreshButton />
      </div>

      {data.auditLogs.length === 0 ? (
        <EmptyState description={t.audit.empty} />
      ) : (
        <div className="space-y-2">
          {data.auditLogs.map((log) => (
            <div
              key={log.auditId}
              className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold text-indigo-600">{log.auditId}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-700">
                    {log.eventType}
                  </span>
                  <span className="font-medium text-slate-800">{log.action}</span>
                  {log.recordId && (
                    <span className="font-mono text-slate-500">({log.recordId})</span>
                  )}
                </div>
                <span className="text-slate-400">
                  {new Date(log.timestamp).toLocaleString()}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] text-slate-500">
                <span>Module: {log.module}</span>
                <span>Result: {log.result}</span>
                <span>Correlation: {log.correlationId}</span>
                <span>Schema: v{log.schemaVersion}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
