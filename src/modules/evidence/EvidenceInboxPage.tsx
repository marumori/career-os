import React, { useMemo, useState } from 'react';
import { BellRing, CheckCircle2, ChevronDown, ClipboardPaste, RefreshCw, Sparkles, Trash2, Undo2, Wand2, X } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { EvidenceInboxItem } from '../../types';
import { canRunInApp, readAiSettings, runAiPrompt } from '../../lib/ai/providers';
import {
  buildUpdateExtractPrompt,
  ExtractedUpdate,
  extractUpdateFromText,
  parseExtractJson,
  readAutoApplyUpdates,
  saveAutoApplyUpdates,
  UPDATE_EXTRACT_SYSTEM
} from '../../lib/updates/updates';

const SOURCES: EvidenceInboxItem['sourceChannel'][] = ['Email', 'WhatsApp', 'LinkedIn', 'Job Portal', 'AI Patrol', 'Other'];

const openModule = (id: string) => window.dispatchEvent(new CustomEvent('career-os:navigate', { detail: id }));

/** 求職動態 / Job Updates: what recruiters, portals and your AI patrol tell you. */
export const EvidenceInboxPage: React.FC = () => {
  const {
    activeEvidenceInbox,
    activeApplications,
    createEvidenceInboxItem,
    updateEvidenceInboxItem,
    deleteEvidenceInboxItem,
    updateApplication,
    pullFromGoogleSheets,
    googleConnection,
    isSyncing,
    data
  } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const L = (en: string, zh: string) => (isZh ? zh : en);

  const [autoApply, setAutoApply] = useState(readAutoApplyUpdates);
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<ExtractedUpdate | null>(null);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const aiReady = canRunInApp(readAiSettings());

  const toReview = useMemo(
    () => activeEvidenceInbox.filter((e) => ['Unreviewed', 'Matched', 'Conflict'].includes(e.status)),
    [activeEvidenceInbox]
  );
  const done = useMemo(
    () => activeEvidenceInbox.filter((e) => !['Unreviewed', 'Matched', 'Conflict'].includes(e.status)),
    [activeEvidenceInbox]
  );
  const appById = (id?: string) => activeApplications.find((a) => a.id === id);

  const readMessage = async () => {
    if (!text.trim()) return;
    setReadError(null);
    const rules = extractUpdateFromText(text, activeApplications, isZh);
    if (!aiReady) {
      setDraft(rules);
      return;
    }
    setReading(true);
    try {
      const out = await runAiPrompt(UPDATE_EXTRACT_SYSTEM, buildUpdateExtractPrompt(text, activeApplications, data.settings.applicationStatuses));
      const ai = parseExtractJson(out);
      const valid = ai?.matchedApplicationId && appById(ai.matchedApplicationId) ? ai.matchedApplicationId : rules.matchedApplicationId;
      setDraft({ ...rules, ...(ai ?? {}), matchedApplicationId: valid, why: ai?.why || rules.why } as ExtractedUpdate);
    } catch (err) {
      setReadError(err instanceof Error ? err.message : String(err));
      setDraft(rules);
    } finally {
      setReading(false);
    }
  };

  const saveDraft = (applyNow: boolean) => {
    if (!draft) return;
    const app = appById(draft.matchedApplicationId);
    const willApply = applyNow && app && draft.suggestedStatus && draft.suggestedStatus !== app.status;
    createEvidenceInboxItem({
      sourceChannel: draft.source,
      sender: draft.sender || draft.source,
      subjectOrTitle: draft.subject || `${draft.company || 'Job'} update`,
      receivedAt: new Date().toISOString(),
      rawExcerpt: text.trim(),
      extractedCompany: draft.company || app?.company,
      extractedRole: draft.role || app?.jobTitle,
      suggestedStatus: draft.suggestedStatus || undefined,
      matchedApplicationId: app?.id,
      status: willApply ? 'Confirmed' : app ? 'Matched' : 'Unreviewed',
      previousStatus: willApply ? app?.status : undefined,
      confirmedAt: willApply ? new Date().toISOString() : null
    });
    if (willApply && app) updateApplication(app.id, { status: draft.suggestedStatus });
    setText('');
    setDraft(null);
  };

  const applyItem = (item: EvidenceInboxItem) => {
    const app = appById(item.matchedApplicationId);
    if (app && item.suggestedStatus && item.suggestedStatus !== app.status) {
      updateApplication(app.id, { status: item.suggestedStatus });
      updateEvidenceInboxItem(item.id, { status: 'Confirmed', previousStatus: app.status, confirmedAt: new Date().toISOString() });
    } else {
      updateEvidenceInboxItem(item.id, { status: 'Confirmed', confirmedAt: new Date().toISOString() });
    }
  };

  const undoItem = (item: EvidenceInboxItem) => {
    const app = appById(item.matchedApplicationId);
    if (app && item.previousStatus) updateApplication(app.id, { status: item.previousStatus });
    updateEvidenceInboxItem(item.id, { status: app ? 'Matched' : 'Unreviewed', autoApplied: false, previousStatus: undefined, confirmedAt: null });
  };

  const sourceBadge = (src: string) => (
    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">{src}</span>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{L('Job Updates', '求職動態')}</h1>
          <p className="text-sm text-slate-500">
            {L(
              'Replies from recruiters, interview invites, rejections and portal changes, in one place. Each one can update an application for you.',
              '獵頭回覆、面試邀請、拒絕信及平台狀態變化，集中一處。每則動態都可以幫你更新申請狀態。'
            )}
          </p>
        </div>
        <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
          {toReview.length} {L('to review', '則待處理')}
        </span>
      </div>

      {/* 1. Automatic */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="rounded-lg bg-emerald-50 p-1.5 text-emerald-600">
              <BellRing className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{L('Automatic: your AI patrol finds them', '自動：由你的 AI 巡檢收集')}</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                {googleConnection.spreadsheetId
                  ? L(
                      'Your daily AI patrol reads your job emails and portals and adds rows to the "Updates" tab of your Google Sheet. Career OS checks that tab when you open it and every 10 minutes.',
                      '你的每日 AI 巡檢會讀取求職郵件及平台，把動態寫入 Google Sheet 的「Updates」分頁。Career OS 開啟時及每 10 分鐘會自動檢查。'
                    )
                  : L('Connect Google first, so your AI patrol has a Sheet to write updates into.', '請先連接 Google，AI 巡檢才有 Sheet 可寫入動態。')}
              </p>
              {googleConnection.lastSyncAt && (
                <p className="mt-1 text-[11px] text-slate-400">
                  {L('Last checked', '上次檢查')}: {new Date(googleConnection.lastSyncAt).toLocaleString(isZh ? 'zh-HK' : 'en-GB')}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {googleConnection.spreadsheetId ? (
              <button
                type="button"
                onClick={() => void pullFromGoogleSheets()}
                disabled={isSyncing}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                {L('Check now', '立即檢查')}
              </button>
            ) : (
              <button type="button" onClick={() => openModule('integrations')} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white">
                {L('Connect Google', '連接 Google')}
              </button>
            )}
            <button type="button" onClick={() => openModule('ai')} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              {L('Set up AI patrol', '設定 AI 巡檢')}
            </button>
          </div>
        </div>
        <label className="mt-3 flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={autoApply}
            onChange={(e) => {
              setAutoApply(e.target.checked);
              saveAutoApplyUpdates(e.target.checked);
            }}
          />
          <span>
            {L(
              'When an update clearly matches one application, change its status automatically (you can undo it below).',
              '當動態明確對應某個申請時，自動更新其狀態（可在下方復原）。'
            )}
          </span>
        </label>
      </section>

      {/* 2. Paste a message */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <ClipboardPaste className="h-4 w-4 text-indigo-600" />
          {L('Got a message? Paste it', '收到訊息？直接貼上')}
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          {aiReady
            ? L('Your AI reads the company, role and new status for you.', '你的 AI 會幫你讀出公司、職位及新狀態。')
            : L('Career OS reads the company and status with simple rules. Add an AI key in "AI & Patrol" for smarter reading.', 'Career OS 會用簡單規則讀出公司及狀態；在「AI 與巡檢」加入 AI Key 可更準確。')}
        </p>
        <textarea
          rows={4}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setDraft(null);
          }}
          placeholder={L('Paste an email, WhatsApp message or portal notice…', '貼上電郵、WhatsApp 訊息或平台通知…')}
          className="mt-3 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void readMessage()}
            disabled={!text.trim() || reading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
          >
            {aiReady ? <Sparkles className="h-3.5 w-3.5" /> : <Wand2 className="h-3.5 w-3.5" />}
            {reading ? L('Reading…', '讀取中…') : L('Read it', '讀取')}
          </button>
          {!draft && (
            <button
              type="button"
              onClick={() =>
                setDraft({ source: 'Email', sender: '', subject: '', company: '', role: '', suggestedStatus: '', why: L('entered by hand', '手動輸入') })
              }
              className="text-xs font-medium text-slate-500 underline-offset-2 hover:underline"
            >
              {L('or fill it in by hand', '或手動填寫')}
            </button>
          )}
          {readError && <span className="text-xs text-rose-600">{readError}</span>}
        </div>

        {draft && (
          <div className="mt-3 space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/50 p-3">
            <p className="text-[11px] text-indigo-800">{draft.why}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <select
                value={draft.matchedApplicationId ?? ''}
                onChange={(e) => {
                  const a = appById(e.target.value);
                  setDraft({ ...draft, matchedApplicationId: a?.id, company: a?.company ?? draft.company, role: a?.jobTitle ?? draft.role });
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              >
                <option value="">{L('— Which application? —', '— 對應哪個申請？—')}</option>
                {activeApplications.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.company} · {a.jobTitle} ({a.status})
                  </option>
                ))}
              </select>
              <select
                value={draft.suggestedStatus}
                onChange={(e) => setDraft({ ...draft, suggestedStatus: e.target.value })}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              >
                <option value="">{L('— New status (optional) —', '— 新狀態（選填）—')}</option>
                {data.settings.applicationStatuses.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <input
                value={draft.company}
                onChange={(e) => setDraft({ ...draft, company: e.target.value })}
                placeholder={L('Company', '公司')}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              />
              <input
                value={draft.sender}
                onChange={(e) => setDraft({ ...draft, sender: e.target.value })}
                placeholder={L('From (recruiter / company)', '寄件人（獵頭 / 公司）')}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              />
              <input
                value={draft.subject}
                onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                placeholder={L('Subject', '主旨')}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              />
              <select
                value={draft.source}
                onChange={(e) => setDraft({ ...draft, source: e.target.value as ExtractedUpdate['source'] })}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              >
                {SOURCES.filter((x) => x !== 'AI Patrol').map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {draft.matchedApplicationId && draft.suggestedStatus && (
                <button
                  type="button"
                  onClick={() => saveDraft(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {L(`Save and set status to ${draft.suggestedStatus}`, `儲存並把狀態改為 ${draft.suggestedStatus}`)}
                </button>
              )}
              <button
                type="button"
                onClick={() => saveDraft(false)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {L('Save to review later', '儲存，稍後處理')}
              </button>
              <button type="button" onClick={() => setDraft(null)} className="rounded-lg px-2 py-2 text-xs text-slate-500">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 3. To review */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900">{L('To review', '待處理')}</h2>
        {toReview.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            {L('Nothing to review. New updates from your AI patrol will show up here.', '沒有待處理動態。AI 巡檢找到的新動態會顯示在這裏。')}
          </div>
        ) : (
          toReview.map((item) => {
            const app = appById(item.matchedApplicationId);
            return (
              <div key={item.id} className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                  {sourceBadge(item.sourceChannel)}
                  <span className="text-sm font-semibold text-slate-900">{item.subjectOrTitle}</span>
                  <span className="text-xs text-slate-400">
                    {item.sender} · {item.receivedAt.slice(0, 10)}
                  </span>
                </div>
                {item.rawExcerpt && item.rawExcerpt !== item.subjectOrTitle && (
                  <p className="mt-1.5 line-clamp-3 whitespace-pre-wrap text-xs text-slate-600">{item.rawExcerpt}</p>
                )}
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <select
                    value={item.matchedApplicationId ?? ''}
                    onChange={(e) => updateEvidenceInboxItem(item.id, { matchedApplicationId: e.target.value || undefined, status: e.target.value ? 'Matched' : 'Unreviewed' })}
                    className="max-w-[16rem] rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                  >
                    <option value="">{L('— Which application? —', '— 對應哪個申請？—')}</option>
                    {activeApplications.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.company} · {a.jobTitle}
                      </option>
                    ))}
                  </select>
                  <select
                    value={item.suggestedStatus ?? ''}
                    onChange={(e) => updateEvidenceInboxItem(item.id, { suggestedStatus: e.target.value || undefined })}
                    className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                  >
                    <option value="">{L('— Status —', '— 狀態 —')}</option>
                    {data.settings.applicationStatuses.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => applyItem(item)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {app && item.suggestedStatus && item.suggestedStatus !== app.status
                      ? L(`Update to ${item.suggestedStatus}`, `更新為 ${item.suggestedStatus}`)
                      : L('Done', '完成')}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateEvidenceInboxItem(item.id, { status: 'Dismissed' })}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                  >
                    {L('Not relevant', '不相關')}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* 4. Done */}
      {done.length > 0 && (
        <section>
          <button type="button" onClick={() => setShowDone((v) => !v)} className="flex items-center gap-1 text-xs font-semibold text-slate-500">
            <ChevronDown className={`h-3.5 w-3.5 transition ${showDone ? 'rotate-180' : ''}`} />
            {L(`Handled (${done.length})`, `已處理（${done.length}）`)}
          </button>
          {showDone && (
            <div className="mt-2 space-y-1.5">
              {done.map((item) => {
                const app = appById(item.matchedApplicationId);
                return (
                  <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
                    {sourceBadge(item.sourceChannel)}
                    <span className="font-medium text-slate-800">{item.subjectOrTitle}</span>
                    {app && item.previousStatus && (
                      <span className="text-slate-500">
                        {app.company}: {item.previousStatus} → {item.suggestedStatus}
                        {item.autoApplied ? ` · ${L('automatic', '自動')}` : ''}
                      </span>
                    )}
                    {item.status === 'Dismissed' && <span className="text-slate-400">{L('not relevant', '不相關')}</span>}
                    <span className="ml-auto flex gap-1">
                      {item.status === 'Confirmed' && item.previousStatus && (
                        <button type="button" onClick={() => undoItem(item)} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-slate-500 hover:bg-slate-100">
                          <Undo2 className="h-3 w-3" /> {L('Undo', '復原')}
                        </button>
                      )}
                      <button type="button" onClick={() => deleteEvidenceInboxItem(item.id)} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
