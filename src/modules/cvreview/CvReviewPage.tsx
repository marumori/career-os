import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from '../../components/Feedback';
import { ClipboardList, Download, ExternalLink, FilePlus2, Loader2, Play, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { CvReview, ModuleId } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';
import { CopyButton, downloadText } from '../../components/CopyButton';
import { MarkdownView } from '../../components/MarkdownView';
import { buildCvReviewPrompt, CV_REVIEW_SYSTEM, extractRewrittenCv } from '../../lib/prompts/cvReview';
import {
  canRunInApp,
  effectiveModel,
  MANUAL_ASSISTANT_URLS,
  readAiSettings,
  assistantName,
  runAiPrompt
} from '../../lib/ai/providers';
import { deleteCvReview, readCvReviews, saveCvReview, updateCvReview } from '../../lib/storage/cvReviews';
import { readGoogleConnection } from '../../lib/google/oauth';
import { uploadCvFileToDrive } from '../../lib/google/driveSync';
import { hasReviewDraft, JobDescriptionInput, REVIEW_JOB_KEY } from './JobDescriptionInput';
import { ApplicationKitPanel } from './ApplicationKitPanel';

const ANSWER_KEY = 'career_os_v5_review_answer_draft';
const TAB_KEY = 'career_os_v7_cv_tab';
type CvTab = 'kit' | 'review';

function initialTab(): CvTab {
  try {
    // Arriving from a job ("Tailor CV") opens the application kit.
    if (sessionStorage.getItem(REVIEW_JOB_KEY)) return 'kit';
    return sessionStorage.getItem(TAB_KEY) === 'review' ? 'review' : 'kit';
  } catch {
    return 'kit';
  }
}

export const CvReviewPage: React.FC<{ onNavigate: (m: ModuleId) => void }> = ({ onNavigate }) => {
  const { data, activeCvVersions, primaryCv, addCvFromFile, activeOpportunities } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const ai = readAiSettings();
  const inApp = canRunInApp(ai);

  const reviewable = useMemo(() => activeCvVersions.filter((c) => c.markdown && c.markdown.trim()), [activeCvVersions]);
  const [tab, setTabRaw] = useState<CvTab>(initialTab);
  const setTab = (t: CvTab) => {
    setTabRaw(t);
    try {
      sessionStorage.setItem(TAB_KEY, t);
    } catch {
      /* ignore */
    }
  };
  const [cvId, setCvId] = useState<string>(primaryCv?.markdown ? primaryCv.id : reviewable[0]?.id ?? '');
  const [jd, setJd] = useState('');
  const [pasted, setPastedRaw] = useState(() => {
    try {
      return localStorage.getItem(ANSWER_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const setPasted = (v: string) => {
    setPastedRaw(v);
    try {
      if (v) localStorage.setItem(ANSWER_KEY, v.slice(0, 60000));
      else localStorage.removeItem(ANSWER_KEY);
    } catch {
      /* ignore */
    }
  };
  useEffect(() => {
    if (pasted || hasReviewDraft()) toast(isZh ? '已還原你剛才的內容' : 'Restored what you had entered');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const savedRef = useRef<HTMLDivElement | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reviews, setReviews] = useState<CvReview[]>(() => readCvReviews());
  const [openReviewId, setOpenReviewId] = useState<string | null>(reviews[0]?.id ?? null);

  useEffect(() => {
    if (!cvId && reviewable[0]) setCvId(reviewable[0].id);
  }, [cvId, reviewable]);

  const cv = reviewable.find((c) => c.id === cvId) ?? null;
  const jdTitle = useMemo(() => {
    const first = jd.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
    if (!first || first.length > 90 || /^job link:/i.test(first)) return '';
    return first.replace(/^(job title|title|職位)[:：]\s*/i, '');
  }, [jd]);
  const prompt = cv
    ? buildCvReviewPrompt({ cv, profile: data.careerProfile, jobDescription: jd, language: data.settings.language, targetTitle: jdTitle })
    : '';
  const fullPromptForChat = `${CV_REVIEW_SYSTEM}\n\n${prompt}`;
  const openReview = reviews.find((r) => r.id === openReviewId) ?? null;

  const persist = async (output: string, provider: string, model?: string) => {
    if (!cv) return;
    let review = saveCvReview({
      cvId: cv.id,
      cvLabel: cv.label,
      provider,
      model,
      targetRoles: jdTitle || data.careerProfile.targetRoles,
      jobLabel: jdTitle || undefined,
      output
    });
    if (readGoogleConnection().connected) {
      try {
        const up = await uploadCvFileToDrive(
          new File([output], `CV Review - ${cv.label} - ${review.createdAt.slice(0, 10)}.md`, { type: 'text/markdown' })
        );
        updateCvReview(review.id, { driveFileId: up.id, driveUrl: up.webViewLink });
        review = { ...review, driveFileId: up.id, driveUrl: up.webViewLink };
      } catch {
        // stays local
      }
    }
    const list = readCvReviews();
    setReviews(list);
    setOpenReviewId(review.id);
    toast(
      isZh
        ? `已保存審閱結果${review.driveUrl ? '（本機及你的 Google Drive）' : '（此裝置）'}`
        : `Review saved${review.driveUrl ? ' on this device and in your Google Drive' : ' on this device'}`
    );
    window.setTimeout(() => savedRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  const handleRun = async () => {
    if (!cv) return;
    setRunning(true);
    setError(null);
    setNotice(null);
    try {
      const out = await runAiPrompt(CV_REVIEW_SYSTEM, prompt, ai, 'cv.review');
      if (!out) throw new Error('The AI returned an empty answer.');
      await persist(out, ai.provider, effectiveModel(ai));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI request failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleSavePasted = async () => {
    if (!pasted.trim()) return;
    await persist(pasted.trim(), 'manual', ai.manualAssistant);
    setPasted('');
  };

  const handleSaveRewritten = async (review: CvReview) => {
    const md = extractRewrittenCv(review.output);
    if (!md) return;
    const label = `${review.cvLabel} (reviewed ${review.createdAt.slice(0, 10)})`;
    const res = await addCvFromFile(new File([md], `${label}.md`, { type: 'text/markdown' }), {
      label,
      makePrimary: false
    });
    if (res.cv) {
      setNotice(
        isZh
          ? `已把改寫後 CV 存為新版本「${label}」。可在「個人職涯與 CV」設為主履歷。`
          : `Saved the rewritten CV as a new version "${label}". Set it as Default in My Career when you're happy with it.`
      );
    }
  };

  const saveCvVersion = async (label: string, md: string) => {
    const res = await addCvFromFile(new File([md], `${label}.md`, { type: 'text/markdown' }), { label, makePrimary: false });
    if (res.cv) {
      toast(isZh ? `已存為新 CV 版本「${label}」` : `Saved as a new CV version "${label}"`);
    }
  };

  const assistantUrl = MANUAL_ASSISTANT_URLS[ai.manualAssistant];
  const chatName = assistantName(ai);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{isZh ? 'CV 及求職信' : 'CV & cover letter'}</h1>
          <p className="text-sm text-slate-500">
            {isZh
              ? '揀 CV 同職位，然後度身改寫 CV、寫求職信，或者由 HR 角度審閱成份 CV。'
              : 'Pick a CV and a job, then tailor the CV, write the cover letter, or get a full HR review of the CV.'}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" />
          {isZh ? '用你自己的 AI' : 'Your own AI'}
        </span>
      </div>

      {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{notice}</div>}
      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">{error}</div>}

      {reviewable.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
          <p>{isZh ? '先上傳一份 CV（PDF / DOCX / MD），系統會轉成 Markdown 供審閱。' : 'Upload a CV (PDF / DOCX / MD) first. It is converted to Markdown for review.'}</p>
          <button
            type="button"
            onClick={() => onNavigate('career')}
            className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            {isZh ? '前往上傳 CV' : 'Go to upload CV'}
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700">
              {isZh ? '選擇 CV 版本' : 'CV version'}
              <select
                value={cvId}
                onChange={(e) => setCvId(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {reviewable.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.isPrimary ? '★ ' : ''}
                    {c.label}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-[11px] font-normal text-slate-500">
                {jdTitle
                  ? isZh
                    ? `目標職位：${jdTitle}`
                    : `Target job: ${jdTitle}`
                  : isZh
                    ? `目標方向：${data.careerProfile.targetRoles || '（未設定，AI 會由 CV 推斷）'}`
                    : `Target roles: ${data.careerProfile.targetRoles || '(not set, the AI will infer from the CV)'}`}
              </span>
            </label>
            <JobDescriptionInput isZh={isZh} jobs={activeOpportunities} inApp={inApp} onChange={setJd} />
          </div>

          <div role="tablist" className="mt-5 flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
            {(
              [
                ['kit', isZh ? '度身 CV 及求職信' : 'Tailor CV & letter'],
                ['review', isZh ? '全面審閱 CV' : 'Full CV review']
              ] as [CvTab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`flex-1 rounded-md px-3 py-1.5 font-medium ${tab === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'kit' && cv && (
            <div className="mt-4">
              <ApplicationKitPanel
                isZh={isZh}
                cv={cv}
                jd={jd}
                jobLabel={jdTitle}
                profile={data.careerProfile}
                ai={ai}
                inApp={inApp}
                onSaveCvVersion={saveCvVersion}
              />
            </div>
          )}

          {tab === 'review' && (
          <>
          <p className="mt-4 text-xs text-slate-500">
            {isZh
              ? '由 HR 及招聘經理角度睇：20 個合適職銜、ATS 關鍵字、十秒扣分位、逐步修改，同改寫好嘅一頁 CV。'
              : '20 matching job titles, ATS keywords, 10-second red flags, step-by-step fixes, tools & skills gap, and a rewritten one-page CV.'}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {inApp ? (
              <button
                type="button"
                disabled={running || !cv}
                onClick={handleRun}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                <span>
                  {running
                    ? isZh
                      ? '審閱中…（可能需時 1–2 分鐘）'
                      : 'Reviewing… (can take 1–2 minutes)'
                    : isZh
                      ? `用我的 ${effectiveModel(ai)} 審閱`
                      : `Review with my ${effectiveModel(ai)}`}
                </span>
              </button>
            ) : null}
            <CopyButton
              text={fullPromptForChat}
              label={isZh ? `複製問題，貼到 ${chatName || '你的 AI'}` : `Copy the question for ${chatName || 'your AI'}`}
              copiedLabel={isZh ? '已複製' : 'Copied'}
            />
            {assistantUrl && (
              <a
                href={assistantUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>{isZh ? '開啟我的 AI 對話' : 'Open my AI chat'}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => onNavigate('ai')}
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              {isZh ? 'AI 設定' : 'AI settings'}
            </button>
          </div>

          {!inApp && (
            <div className="mt-4">
              <label className="block text-xs font-medium text-slate-700">
                {isZh ? `把 ${chatName || 'AI'} 的回覆貼在這裡保存` : `Paste ${chatName ? `${chatName}'s` : 'the AI'} answer here to save it`}
                <textarea
                  value={pasted}
                  onChange={(e) => setPasted(e.target.value)}
                  rows={5}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </label>
              <button
                type="button"
                disabled={!pasted.trim()}
                onClick={handleSavePasted}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{isZh ? '保存審閱結果' : 'Save review'}</span>
              </button>
            </div>
          )}
          </>
          )}
        </div>
      )}

      {tab === 'review' && reviews.length > 0 && (
        <div ref={savedRef} className="grid scroll-mt-20 gap-4 lg:grid-cols-[240px_1fr]">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{isZh ? '審閱紀錄' : 'Past reviews'}</div>
            {reviews.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setOpenReviewId(r.id)}
                className={`block w-full rounded-lg border px-3 py-2 text-left text-xs ${
                  r.id === openReviewId ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 font-medium text-slate-800">
                  <ClipboardList className="h-3.5 w-3.5 text-indigo-500" />
                  <span className="truncate">{r.jobLabel || r.cvLabel}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  {isZh ? `${r.createdAt.slice(0, 10)} 審閱` : `Reviewed ${r.createdAt.slice(0, 10)}`}
                  {r.jobLabel ? ` · ${r.cvLabel}` : ''}
                </div>
              </button>
            ))}
          </div>
          {openReview && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-3">
                {extractRewrittenCv(openReview.output) && (
                  <button
                    type="button"
                    onClick={() => handleSaveRewritten(openReview)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    <span>{isZh ? '把改寫後 CV 存為新版本' : 'Save rewritten CV as new version'}</span>
                  </button>
                )}
                <CopyButton
                  text={openReview.output}
                  label={isZh ? '複製' : 'Copy'}
                  copiedLabel={isZh ? '已複製' : 'Copied'}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                />
                <button
                  type="button"
                  onClick={() => downloadText(`CV Review - ${openReview.cvLabel}.md`, openReview.output)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>.md</span>
                </button>
                {openReview.driveUrl && (
                  <a
                    href={openReview.driveUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                  >
                    Drive <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    deleteCvReview(openReview.id);
                    const list = readCvReviews();
                    setReviews(list);
                    setOpenReviewId(list[0]?.id ?? null);
                  }}
                  className="ml-auto inline-flex items-center gap-1 text-xs text-rose-600 hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {isZh ? '刪除' : 'Delete'}
                </button>
              </div>
              <MarkdownView markdown={openReview.output} className="mt-3 space-y-1" />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
