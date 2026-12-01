import React, { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { confirmSheet, toast } from '../../components/Feedback';
import { isPickerAvailable, pickExistingSpreadsheet } from '../../lib/google/oauth';
import { readSpreadsheetForImport } from '../../lib/google/sheetsSync';
import { localWorkspace } from '../../lib/storage/localWorkspace';
import { appendAuditEvent } from '../../lib/audit/auditService';
import { applyImport, FIELDS, guessMapping, guessTarget, ImportTab, ImportTarget, Mapping, parseCsv, planImport } from '../../lib/import/trackerImport';

interface TabState {
  tab: ImportTab;
  target: ImportTarget;
  mapping: Mapping;
}

const TARGETS: { key: ImportTarget; en: string; zh: string }[] = [
  { key: 'applications', en: 'Applications', zh: '申請' },
  { key: 'jobs', en: 'Jobs to apply for', zh: '待申請職位' },
  { key: 'interviews', en: 'Interviews', zh: '面試' },
  { key: 'questions', en: 'Interview questions', zh: '面試題目' },
  { key: 'skip', en: "Don't import", zh: '不匯入' }
];

const withGuess = (tab: ImportTab): TabState => {
  const target = guessTarget(tab);
  return { tab, target, mapping: target === 'skip' ? {} : guessMapping(tab.rows[0] ?? [], target) };
};

/**
 * One-off import from a tracker the user already keeps (a Google Sheet they pick, or CSV files).
 * Read only: the original is never changed.
 */
export const ImportTrackerPanel: React.FC = () => {
  const { data, googleConnection, refresh } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const L = (en: string, zh: string) => (isZh ? zh : en);
  const [pickerOk, setPickerOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sourceName, setSourceName] = useState('');
  const [tabs, setTabs] = useState<TabState[]>([]);

  useEffect(() => {
    let live = true;
    isPickerAvailable().then((ok) => live && setPickerOk(ok)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const plan = useMemo(() => planImport(tabs, data), [tabs, data]);
  const total = plan.applications.length + plan.jobs.length + plan.interviews.length + plan.questions.length;

  const fromGoogle = async () => {
    setBusy(true);
    try {
      const picked = await pickExistingSpreadsheet();
      if (!picked) return;
      const book = await readSpreadsheetForImport(picked.id);
      setSourceName(book.title);
      setTabs(book.tabs.filter((t) => t.rows.length > 1).map(withGuess));
    } catch (err) {
      toast({ message: err instanceof Error ? err.message : String(err), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const fromCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    const read = await Promise.all(
      files.filter((f) => f.size < 10 * 1024 * 1024).map(async (f) => ({ name: f.name.replace(/\.csv$/i, ''), rows: parseCsv(await f.text()) }))
    );
    setSourceName(files.map((f) => f.name).join(', '));
    setTabs(read.filter((t) => t.rows.length > 1).map(withGuess));
  };

  const setTarget = (i: number, target: ImportTarget) =>
    setTabs(tabs.map((t, j) => (j === i ? { ...t, target, mapping: target === 'skip' ? {} : guessMapping(t.tab.rows[0] ?? [], target) } : t)));
  const setColumn = (i: number, key: string, col: number) =>
    setTabs(tabs.map((t, j) => (j === i ? { ...t, mapping: { ...t.mapping, [key]: col } } : t)));

  const runImport = async () => {
    const ok = await confirmSheet({
      title: L('Import these records?', '匯入這些紀錄？'),
      body: L(
        `${plan.applications.length} applications, ${plan.jobs.length} jobs, ${plan.interviews.length} interviews and ${plan.questions.length} questions will be added. ${plan.duplicates} already in Career OS are left out. Your original tracker is not changed.`,
        `會加入 ${plan.applications.length} 個申請、${plan.jobs.length} 個待申請職位、${plan.interviews.length} 個面試及 ${plan.questions.length} 條題目。已在 Career OS 的 ${plan.duplicates} 項不會重複加入。原本的 tracker 不會被改動。`
      ),
      confirmLabel: L('Import', '匯入')
    });
    if (!ok) return;
    const res = applyImport(plan, localWorkspace);
    appendAuditEvent({ eventType: 'MIGRATION', action: 'Imported an existing tracker', module: 'integrations', operation: 'import.tracker', afterMetadata: { ...res, duplicates: plan.duplicates, skipped: plan.skipped } });
    refresh();
    setTabs([]);
    toast(L(`Imported ${total} records.`, `已匯入 ${total} 項紀錄。`));
  };

  return (
    <section id="import-tracker" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
        <FileSpreadsheet className="h-4 w-4 text-indigo-600" />
        {L('Bring in a tracker you already keep', '匯入你現有的求職 tracker')}
      </h2>
      <p className="mt-1 text-xs text-slate-500">
        {L(
          'Copies your applications, shortlisted jobs, interviews and interview questions into Career OS once. Any layout works: you choose which column is which. Your original is only read, never changed.',
          '把你現有的申請、待申請職位、面試及面試題目一次過複製到 Career OS。任何格式都可以：由你揀每一欄對應甚麼。原本的檔案只會被讀取，不會被改動。'
        )}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {googleConnection.connected && pickerOk && (
          <button type="button" onClick={fromGoogle} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white disabled:opacity-50">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSpreadsheet className="h-3.5 w-3.5" />}
            {L('Pick a Google Sheet', '揀一個 Google Sheet')}
          </button>
        )}
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
          <Upload className="h-3.5 w-3.5" />
          {L('Upload CSV files (one per tab)', '上載 CSV（每個分頁一個檔案）')}
          <input type="file" accept=".csv,text/csv" multiple onChange={fromCsv} className="hidden" />
        </label>
      </div>
      {!(googleConnection.connected && pickerOk) && (
        <p className="mt-2 text-[11px] text-slate-500">
          {L('In Google Sheets: File → Download → CSV, once for each tab you want to bring in.', '在 Google Sheets：檔案 → 下載 → CSV，每個要匯入的分頁下載一次。')}
        </p>
      )}

      {tabs.length > 0 && (
        <div className="mt-4 space-y-3">
          <p className="text-xs text-slate-600">
            {L('From', '來源')}: <span className="font-medium">{sourceName}</span>
          </p>
          {tabs.map((t, i) => {
            const headers = t.tab.rows[0] ?? [];
            return (
              <div key={`${t.tab.name}-${i}`} className="rounded-lg border border-slate-200 p-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-900">{t.tab.name}</span>
                  <span className="text-slate-400">{L(`${t.tab.rows.length - 1} rows`, `${t.tab.rows.length - 1} 列`)}</span>
                  <select value={t.target} onChange={(e) => setTarget(i, e.target.value as ImportTarget)} className="ml-auto rounded-lg border border-slate-200 px-2 py-1">
                    {TARGETS.map((x) => (
                      <option key={x.key} value={x.key}>{isZh ? x.zh : x.en}</option>
                    ))}
                  </select>
                </div>
                {t.target !== 'skip' && (
                  <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {FIELDS[t.target].map((f) => (
                      <label key={f.key} className="block text-[11px] text-slate-600">
                        {isZh ? f.zh : f.en}
                        {f.required && <span className="text-rose-600"> *</span>}
                        <select
                          value={t.mapping[f.key] ?? -1}
                          onChange={(e) => setColumn(i, f.key, Number(e.target.value))}
                          className={`mt-0.5 block w-full rounded-lg border px-2 py-1 text-xs ${f.required && (t.mapping[f.key] ?? -1) < 0 ? 'border-rose-300' : 'border-slate-200'}`}
                        >
                          <option value={-1}>{L('— not in this tab —', '— 這個分頁沒有 —')}</option>
                          {headers.map((h, c) => (
                            <option key={c} value={c}>{h || L(`Column ${c + 1}`, `第 ${c + 1} 欄`)}</option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
            <span className="text-slate-700">
              {L(
                `Will add ${plan.applications.length} applications, ${plan.jobs.length} jobs, ${plan.interviews.length} interviews, ${plan.questions.length} questions · ${plan.duplicates} already here · ${plan.skipped} rows missing a required field`,
                `將加入 ${plan.applications.length} 個申請、${plan.jobs.length} 個待申請職位、${plan.interviews.length} 個面試、${plan.questions.length} 條題目 · ${plan.duplicates} 項已存在 · ${plan.skipped} 列缺少必填欄位`
              )}
            </span>
            <div className="flex gap-2">
              <button type="button" onClick={() => setTabs([])} className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700">
                {L('Cancel', '取消')}
              </button>
              <button type="button" onClick={runImport} disabled={total === 0} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white disabled:opacity-40">
                {L('Import', '匯入')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
