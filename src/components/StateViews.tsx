import React from 'react';
import { AlertCircle, Inbox, Loader2, RefreshCw } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';

export const RefreshButton: React.FC = () => {
  const { refresh, refreshState, t } = useWorkspace();
  const isLoading = refreshState === 'loading';

  return (
    <button
      type="button"
      onClick={refresh}
      disabled={isLoading}
      aria-label={t.common.refresh}
      title={t.common.refresh}
      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60 sm:text-sm"
    >
      <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
      <span className="hidden sm:inline">{isLoading ? t.common.refreshing : t.common.refresh}</span>
    </button>
  );
};

export const LoadingState: React.FC = () => {
  const { t } = useWorkspace();
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white py-14 text-slate-500">
      <Loader2 className="mb-2 h-6 w-6 animate-spin text-indigo-600" />
      <p className="text-sm">{t.common.loading}</p>
    </div>
  );
};

export const ErrorBanner: React.FC<{ message: string; onRetry?: () => void }> = ({
  message,
  onRetry
}) => {
  const { t } = useWorkspace();
  return (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-900">
      <div className="flex items-center gap-2 text-sm">
        <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
        <div>
          <span className="font-semibold">{t.common.errorTitle}: </span>
          <span>{message}</span>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
        >
          {t.common.retry}
        </button>
      )}
    </div>
  );
};

export const EmptyState: React.FC<{
  title?: string;
  description?: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => {
  const { t } = useWorkspace();
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <Inbox className="mb-3 h-8 w-8 text-slate-400" />
      <h3 className="text-sm font-semibold text-slate-800">{title ?? t.common.emptyTitle}</h3>
      <p className="mt-1 max-w-md text-xs text-slate-500 sm:text-sm">
        {description ?? t.common.emptyDesc}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
};
