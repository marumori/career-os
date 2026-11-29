import React, { useState } from 'react';
import { Inbox, CheckCircle2, AlertTriangle, Trash2, Plus } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { EvidenceInboxItem } from '../../types';

export const EvidenceInboxPage: React.FC = () => {
  const { activeEvidenceInbox, activeApplications, createEvidenceInboxItem, updateEvidenceInboxItem, deleteEvidenceInboxItem, updateApplication, data } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';

  const [sourceChannel, setSourceChannel] = useState<EvidenceInboxItem['sourceChannel']>('Manual Email');
  const [sender, setSender] = useState('');
  const [subjectOrTitle, setSubjectOrTitle] = useState('');
  const [rawExcerpt, setRawExcerpt] = useState('');
  const [extractedCompany, setExtractedCompany] = useState('');
  const [suggestedStatus, setSuggestedStatus] = useState('Interviewing');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sender.trim() || !rawExcerpt.trim()) return;
    const matchedApp = activeApplications.find(
      (a) => extractedCompany && a.company.toLowerCase().includes(extractedCompany.trim().toLowerCase())
    );
    createEvidenceInboxItem({
      sourceChannel,
      sender: sender.trim(),
      subjectOrTitle: subjectOrTitle.trim() || `${sourceChannel} from ${sender.trim()}`,
      receivedAt: new Date().toISOString(),
      rawExcerpt: rawExcerpt.trim(),
      extractedCompany: extractedCompany.trim() || undefined,
      suggestedStatus: suggestedStatus || undefined,
      matchedApplicationId: matchedApp?.id,
      status: matchedApp ? 'Matched' : 'Unreviewed'
    });
    setSender('');
    setSubjectOrTitle('');
    setRawExcerpt('');
    setExtractedCompany('');
  };

  const handleConfirmUpdate = (item: EvidenceInboxItem) => {
    if (item.matchedApplicationId && item.suggestedStatus) {
      updateApplication(item.matchedApplicationId, { status: item.suggestedStatus });
    }
    updateEvidenceInboxItem(item.id, { status: 'Confirmed', confirmedAt: new Date().toISOString() });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{isZh ? '證據收件匣與核對' : 'Evidence Inbox'}</h1>
          <p className="text-sm text-slate-500">
            {isZh ? '手動記錄 Email、WhatsApp 與 LinkedIn 訊息證據，經你確認後再更新申請狀態。' : 'Capture manual Email, WhatsApp, and LinkedIn evidence with user-confirmed status updates.'}
          </p>
        </div>
        <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
          {activeEvidenceInbox.length} {isZh ? '筆證據' : 'items'}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <Plus className="h-4 w-4 text-indigo-600" />
          {isZh ? '手動收錄證據' : 'Manual Evidence Capture'}
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <select value={sourceChannel} onChange={(e) => setSourceChannel(e.target.value as EvidenceInboxItem['sourceChannel'])} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
            {['Manual Email', 'Manual WhatsApp', 'LinkedIn Assisted', 'Other'].map((ch) => (
              <option key={ch} value={ch}>{ch}</option>
            ))}
          </select>
          <input required value={sender} onChange={(e) => setSender(e.target.value)} placeholder={isZh ? '寄件人 / 獵頭 *' : 'Sender *'} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          <input value={extractedCompany} onChange={(e) => setExtractedCompany(e.target.value)} placeholder={isZh ? '公司名稱 (自動比對申請)' : 'Company (auto-match)'} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          <input value={subjectOrTitle} onChange={(e) => setSubjectOrTitle(e.target.value)} placeholder={isZh ? '主旨 / 標題' : 'Subject / Title'} className="rounded-lg border border-slate-200 px-3 py-2 text-sm md:col-span-2" />
          <select value={suggestedStatus} onChange={(e) => setSuggestedStatus(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
            {data.settings.applicationStatuses.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
          <textarea required rows={2} value={rawExcerpt} onChange={(e) => setRawExcerpt(e.target.value)} placeholder={isZh ? '貼上訊息摘要 *' : 'Paste message excerpt *'} className="rounded-lg border border-slate-200 px-3 py-2 text-sm md:col-span-3" />
        </div>
        <button type="submit" className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">
          <Inbox className="h-4 w-4" />
          {isZh ? '加入收件匣' : 'Add to Evidence Inbox'}
        </button>
      </form>

      <div className="space-y-3">
        {activeEvidenceInbox.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            {isZh ? '收件匣目前為空。' : 'Evidence Inbox is empty.'}
          </div>
        ) : (
          activeEvidenceInbox.map((item) => (
            <div key={item.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-slate-400">{item.id}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">{item.sourceChannel}</span>
                  <span className="font-semibold text-slate-900">{item.subjectOrTitle}</span>
                  <span className={`rounded px-2 py-0.5 text-xs font-medium ${item.status === 'Confirmed' ? 'bg-emerald-50 text-emerald-700' : item.status === 'Conflict' ? 'bg-amber-50 text-amber-700' : 'bg-indigo-50 text-indigo-700'}`}>
                    {item.status}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={item.matchedApplicationId ?? ''}
                    onChange={(e) => updateEvidenceInboxItem(item.id, { matchedApplicationId: e.target.value || undefined, status: e.target.value ? 'Matched' : 'Unreviewed' })}
                    className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                  >
                    <option value="">{isZh ? '-- 選擇關聯申請 --' : '-- Match Application --'}</option>
                    {activeApplications.map((a) => (
                      <option key={a.id} value={a.id}>{a.id} · {a.company}</option>
                    ))}
                  </select>
                  {item.status !== 'Confirmed' && (
                    <button
                      type="button"
                      onClick={() => handleConfirmUpdate(item)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {isZh ? '確認並更新狀態' : 'Confirm Update'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => updateEvidenceInboxItem(item.id, { status: 'Conflict' })}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-700"
                    title="Flag Conflict"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" onClick={() => deleteEvidenceInboxItem(item.id)} className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-500">{item.sender} · {item.suggestedStatus ? `Suggested: ${item.suggestedStatus}` : ''}</p>
              <p className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700 whitespace-pre-wrap">{item.rawExcerpt}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
