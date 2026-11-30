import React, { useEffect, useMemo, useState } from 'react';
import { Briefcase, ClipboardPaste, FileUp, Link2, Loader2 } from 'lucide-react';
import { Opportunity } from '../../types';
import { convertCvToMarkdown } from '../../lib/cv/toMarkdown';

type Mode = 'saved' | 'paste' | 'link' | 'file';

export const REVIEW_JOB_KEY = 'career_os_v5_review_job';

/**
 * Where the target job description comes from: a saved job, pasted text,
 * a link (your AI chat opens it), or a PDF / Word / text file.
 * Everything is read in the browser; nothing goes to the Career OS server.
 */
const DRAFT_KEY = 'career_os_v5_review_jd_draft';
type Draft = { mode: Mode; jobId: string; text: string; url: string };
function readDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}
export function hasReviewDraft(): boolean {
  const d = readDraft();
  return Boolean(d && (d.text.trim() || d.url.trim()));
}

export const JobDescriptionInput: React.FC<{
  isZh: boolean;
  jobs: Opportunity[];
  inApp: boolean;
  onChange: (jd: string) => void;
}> = ({ isZh, jobs, inApp, onChange }) => {
  const L = (en: string, zh: string) => (isZh ? zh : en);
  const withJd = useMemo(() => jobs.filter((j) => !j.deletedAt), [jobs]);
  // Draft survives switching to ChatGPT and back (iOS may reload the tab).
  const draft = useMemo(() => readDraft(), []);
  const [mode, setMode] = useState<Mode>(() => {
    try {
      return sessionStorage.getItem(REVIEW_JOB_KEY) ? 'saved' : draft?.mode ?? 'paste';
    } catch {
      return 'paste';
    }
  });
  const [jobId, setJobId] = useState<string>(() => {
    try {
      const v = sessionStorage.getItem(REVIEW_JOB_KEY) ?? '';
      sessionStorage.removeItem(REVIEW_JOB_KEY);
      return v || draft?.jobId || '';
    } catch {
      return '';
    }
  });
  const [text, setText] = useState(draft?.text ?? '');
  const [url, setUrl] = useState(draft?.url ?? '');
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ mode, jobId, text: text.slice(0, 20000), url }));
    } catch {
      /* ignore */
    }
  }, [mode, jobId, text, url]);
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const job = withJd.find((j) => j.id === jobId);

  useEffect(() => {
    if (mode === 'saved') {
      if (!job) return onChange('');
      const head = `${job.jobTitle} @ ${job.company}${job.location ? ` (${job.location})` : ''}${job.canonicalUrl ? `\n${job.canonicalUrl}` : ''}`;
      onChange(job.jobDescription ? `${head}\n\n${job.jobDescription}` : `${head}\n\n(Only the title is saved for this job. If you can open the link, read the full description first.)`);
    } else if (mode === 'link') {
      const u = url.trim();
      onChange(u ? `Job link: ${u}\nOpen this link and read the full job description before reviewing. If you cannot open it, say so clearly and review against my target roles instead.` : '');
    } else {
      onChange(text);
    }
  }, [mode, job, url, text, onChange]);

  const readFile = async (file: File) => {
    setBusy(true);
    setErr(null);
    try {
      const res = await convertCvToMarkdown(file);
      setText(res.markdown);
      setFileName(file.name);
      setMode('file');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const tabs: { id: Mode; icon: React.ReactNode; label: string }[] = [
    { id: 'saved', icon: <Briefcase className="h-3.5 w-3.5" />, label: L('Saved job', '已存職位') },
    { id: 'paste', icon: <ClipboardPaste className="h-3.5 w-3.5" />, label: L('Paste text', '貼上文字') },
    { id: 'link', icon: <Link2 className="h-3.5 w-3.5" />, label: L('Link', '連結') },
    { id: 'file', icon: <FileUp className="h-3.5 w-3.5" />, label: 'PDF / Word' }
  ];

  return (
    <div className="text-xs">
      <div className="font-medium text-slate-700">{L('Target job (optional, makes the review specific)', '目標職位（選填，令審閱更有針對性）')}</div>
      <div className="mt-1.5 flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setMode(t.id)}
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1.5 font-medium ${
              mode === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-2">
        {mode === 'saved' &&
          (withJd.length === 0 ? (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-500">
              {L('No saved jobs yet. Save one from Jobs (LinkedIn bookmark or "Paste a job").', '未有已存職位。可在「職位」用 LinkedIn 書籤或「貼上職位」儲存。')}
            </p>
          ) : (
            <>
              <select value={jobId} onChange={(e) => setJobId(e.target.value)} className="block w-full rounded-lg border border-slate-300 px-3 py-2">
                <option value="">{L('— Choose a job —', '— 選擇職位 —')}</option>
                {withJd.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.jobDescription ? '📄 ' : ''}
                    {j.jobTitle} @ {j.company}
                    {j.atsFitScore !== undefined ? ` · ${j.atsFitScore}/100` : ''}
                  </option>
                ))}
              </select>
              {job && !job.jobDescription && (
                <p className="mt-1 text-[11px] text-amber-700">
                  {L(
                    'Only the title is saved for this job. For a sharper review, paste the description or save it with the "save this job" bookmark.',
                    '這個職位只存了職稱。想審閱更準，可貼上 JD，或用「存此職位」書籤儲存。'
                  )}
                </p>
              )}
            </>
          ))}

        {mode === 'paste' && (
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            className="block w-full rounded-lg border border-slate-300 px-3 py-2"
            placeholder={L('Paste the job description…', '貼上職位描述（JD）…')}
          />
        )}

        {mode === 'link' && (
          <>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.linkedin.com/jobs/view/…"
              className="block w-full rounded-lg border border-slate-300 px-3 py-2"
            />
            <p className={`mt-1 text-[11px] ${inApp ? 'text-amber-700' : 'text-slate-500'}`}>
              {inApp
                ? L(
                    'An API key cannot open web pages. For a link, switch to "Copy prompt" below and use your AI chat (ChatGPT, Gemini or Claude can open links), or paste the text instead.',
                    'API Key 無法打開網頁。用連結的話，請在下方用「複製 Prompt」貼到你的 AI 對話（ChatGPT、Gemini、Claude 可打開連結），或改為貼上文字。'
                  )
                : L('Your AI chat opens the link and reads the job description itself.', '你的 AI 對話會自行打開連結並讀取 JD。')}
            </p>
          </>
        )}

        {mode === 'file' && (
          <div className="space-y-2">
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 font-medium text-slate-600 hover:bg-slate-100">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
              {fileName || L('Choose a PDF, Word (.docx) or text file', '選擇 PDF、Word（.docx）或文字檔')}
              <input
                type="file"
                accept=".pdf,.docx,.md,.markdown,.txt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void readFile(f);
                  e.target.value = '';
                }}
              />
            </label>
            {text && (
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} className="block w-full rounded-lg border border-slate-300 px-3 py-2" />
            )}
          </div>
        )}
        {err && <p className="mt-1 text-[11px] text-rose-600">{err}</p>}
      </div>
    </div>
  );
};
