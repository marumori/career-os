import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { ActionItem } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';
import { formatDateBySetting } from '../../lib/config/defaults';
import { EmptyState, RefreshButton } from '../../components/StateViews';

export const ActionsPage: React.FC = () => {
  const { t, data, activeActions, createAction, updateAction, deleteAction } = useWorkspace();
  const [showForm, setShowForm] = useState(false);
  const [filterStatus, setFilterStatus] = useState<'ALL' | ActionItem['status']>('ALL');

  const [form, setForm] = useState({
    title: '',
    actionType: data.settings.actionTypes[0] ?? 'Follow Up',
    priority: 'Medium' as ActionItem['priority'],
    status: 'Pending' as ActionItem['status'],
    dueDate: new Date().toISOString().slice(0, 10),
    linkedRecordId: '',
    notes: ''
  });

  const today = new Date().toISOString().slice(0, 10);

  const filtered = useMemo(() => {
    const list =
      filterStatus === 'ALL'
        ? activeActions
        : activeActions.filter((a) => a.status === filterStatus);
    return [...list].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [activeActions, filterStatus]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    createAction({
      ...form,
      linkedRecordId: form.linkedRecordId.trim() || undefined
    });
    setShowForm(false);
    setForm({
      title: '',
      actionType: data.settings.actionTypes[0] ?? 'Follow Up',
      priority: 'Medium',
      status: 'Pending',
      dueDate: new Date().toISOString().slice(0, 10),
      linkedRecordId: '',
      notes: ''
    });
  };

  const handleSnooze = (act: ActionItem) => {
    const base = new Date(act.dueDate || today);
    base.setDate(base.getDate() + 2);
    updateAction(act.id, {
      status: 'Snoozed',
      dueDate: base.toISOString().slice(0, 10)
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.actions.title}</h1>
          <p className="text-sm text-slate-500">{t.actions.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <RefreshButton />
          <button
            type="button"
            onClick={() => setShowForm((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-indigo-700 sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            <span>{t.actions.newItem}</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['ALL', 'Pending', 'Snoozed', 'Completed'] as const).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilterStatus(status)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              filterStatus === status
                ? 'bg-indigo-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {status === 'ALL' ? t.common.all : status}
          </button>
        ))}
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-xl border border-indigo-200 bg-white p-4 shadow-sm"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.actions.actionTitle} *
              </label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.actions.actionType}
              </label>
              <select
                value={form.actionType}
                onChange={(e) => setForm({ ...form, actionType: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                {data.settings.actionTypes.map((type) => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.actions.dueDate}
              </label>
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.actions.priority}
              </label>
              <select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value as ActionItem['priority'] })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.actions.linkedRecord}
              </label>
              <input
                value={form.linkedRecordId}
                onChange={(e) => setForm({ ...form, linkedRecordId: e.target.value })}
                placeholder="APP-000001 / OPP-000001"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white"
            >
              {t.common.save}
            </button>
          </div>
        </form>
      )}

      {filtered.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((act) => {
            const isOverdue = act.status !== 'Completed' && act.dueDate < today;
            return (
              <div
                key={act.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4 shadow-sm ${
                  isOverdue ? 'border-rose-200' : 'border-slate-200'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-indigo-600">{act.id}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                      {act.actionType}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500">{act.priority}</span>
                    {isOverdue && (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                        {t.actions.overdue}
                      </span>
                    )}
                  </div>
                  <div
                    className={`mt-1 text-sm font-semibold ${
                      act.status === 'Completed' ? 'text-slate-400 line-through' : 'text-slate-900'
                    }`}
                  >
                    {act.title}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {t.actions.dueDate}: {formatDateBySetting(act.dueDate, data.settings.dateFormat)}
                    {act.linkedRecordId ? ` · ${act.linkedRecordId}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {act.status !== 'Completed' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => updateAction(act.id, { status: 'Completed' })}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{t.actions.markDone}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSnooze(act)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        <span>{t.actions.snooze}</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => updateAction(act.id, { status: 'Pending' })}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{t.actions.reopen}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(t.common.confirmDelete)) {
                        deleteAction(act.id);
                      }
                    }}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
