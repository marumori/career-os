import React, { useState } from 'react';
import { ExternalLink, Loader2, Play, Save } from 'lucide-react';
import { rubricFor, toApplyScore } from '../../lib/scoring/rubric';
import { JobEvaluation, Opportunity } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';
import { CopyButton } from '../../components/CopyButton';
import { MarkdownView } from '../../components/MarkdownView';
import { toast } from '../../components/Feedback';
import { canRunInApp, effectiveModel, MANUAL_ASSISTANT_URLS, readAiSettings, runAiPrompt } from '../../lib/ai/providers';
import {
  buildJobEvaluationChatPrompt,
  buildJobEvaluationPrompt,
  DECISION_LABELS,
  DIMENSIONS,
  JOB_EVALUATION_SYSTEM,
  parseJobEvaluation
} from '../../lib/evaluation/jobEvaluation';

const DECISION_STYLES: Record<JobEvaluation['decision'], string> = {
  Apply: 'bg-emerald-100 text-emerald-800',
  Consider: 'bg-amber-100 text-amber-800',
  'Research first': 'bg-sky-100 text-sky-800',
  Skip: 'bg-rose-100 text-rose-700'
};

export const EvaluationBadge: React.FC<{ evaluation: JobEvaluation; isZh: boolean }> = ({ evaluation, isZh }) => (
  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${DECISION_STYLES[evaluation.decision]}`}>
    {evaluation.score.toFixed(1)}/5 · {isZh ? DECISION_LABELS[evaluation.decision].zh : DECISION_LABELS[evaluation.decision].en}
  </span>
);

const IMPORTANCE_ZH: Record<string, string> = { critical: '必要', high: '重要', meaningful: '一般', preferred: '加分', low_signal: '次要' };
const MATCH_ICON: Record<string, string> = { strong: '✅', partial: '⚠️', missing: '❌' };

export const JobEvaluationPanel: React.FC<{ opp: Opportunity; onClose: () => void }> = ({ opp, onClose }) => {
  const { data, primaryCv, updateOpportunity } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const ai = readAiSettings();
  const inApp = canRunInApp(ai);
  const cv = primaryCv?.markdown ? primaryCv : data.cvVersions.find((c) => !c.deletedAt && c.markdown) ?? null;
  const input = { job: opp, cv, profile: data.careerProfile, language: data.settings.language };

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pasted, setPasted] = useState('');
  const [showReport, setShowReport] = useState(false);
  const evaluation = opp.evaluation;

  const save = (output: string, provider: string, model?: string): boolean => {
    const parsed = parseJobEvaluation(output, { provider, model });
    if (!parsed) {
      setError(
        isZh
          ? '找不到答案最後的 JSON 摘要（需要包含 "score"）。請要求 AI 按提示在結尾輸出 JSON。'
          : 'Could not find the JSON summary (with a "score") at the end of the answer. Ask the AI to finish with the JSON block from the prompt.'
      );
      return false;
    }
    // The evaluation also sets the To Apply score on the user's own scale.
    const rubric = rubricFor(data.careerProfile, isZh);
    const payUnknown = parsed.dimensions.find((d) => d.key === 'comp')?.evidence === 'unknown';
    const listScore = parsed.hardStops.length ? 1 : toApplyScore(parsed.listScore ?? parsed.score, payUnknown, rubric);
    updateOpportunity(opp.id, { evaluation: parsed, score: listScore, scoreReason: parsed.listScoreReason || parsed.verdict || undefined });
    toast(isZh ? `已評估：${parsed.score.toFixed(1)}/5` : `Evaluated: ${parsed.score.toFixed(1)}/5`);
    setError(null);
    return true;
  };

  const handleRun = async () => {
    setRunning(true);
    setError(null);
    try {
      const out = await runAiPrompt(JOB_EVALUATION_SYSTEM, buildJobEvaluationPrompt(input), ai, 'job.evaluate');
      if (!out) throw new Error('The AI returned an empty answer.');
      save(out, ai.provider, effectiveModel(ai));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI request failed.');
    } finally {
      setRunning(false);
    }
  };

  const assistantUrl = MANUAL_ASSISTANT_URLS[ai.manualAssistant];

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-indigo-100 bg-indigo-50/40 p-3 text-xs text-slate-700">
      <div className="flex items-center justify-between gap-2">
        <div className="font-semibold text-slate-900">{isZh ? '值得申請嗎？' : 'Should I apply?'}</div>
        <button type="button" onClick={onClose} className="min-h-[32px] px-2 text-slate-500 underline underline-offset-2">
          {isZh ? '收起' : 'Close'}
        </button>
      </div>

      {!cv && (
        <p className="text-amber-700">
          {isZh ? '未有 CV 文字，CV 配對會顯示為「未知」。請先在「個人職涯與 CV」上傳 CV。' : 'No CV text yet, so CV match will be unknown. Upload a CV in My Career first.'}
        </p>
      )}
      {!opp.jobDescription?.trim() && (
        <p className="text-slate-500">
          {isZh ? '此職位未有 JD 全文，評估會較粗略。可編輯職位或用書籤重新擷取。' : 'No full job description saved for this job, so the evaluation will be rougher.'}
        </p>
      )}

      {evaluation && (
        <div className="space-y-2 rounded-lg bg-white p-3">
          <div className="flex flex-wrap items-center gap-2">
            <EvaluationBadge evaluation={evaluation} isZh={isZh} />
            <span className="text-[11px] text-slate-400">
              {evaluation.evaluatedAt.slice(0, 10)} · {evaluation.provider}
              {evaluation.model ? ` · ${evaluation.model}` : ''}
            </span>
          </div>
          {evaluation.verdict && <p className="text-sm text-slate-800">{evaluation.verdict}</p>}
          {evaluation.hardStops.length > 0 && (
            <p className="text-rose-700">
              {isZh ? '硬性障礙：' : 'Hard stop: '}
              {evaluation.hardStops.join('; ')}
            </p>
          )}
          {evaluation.legitimacy !== 'high' && (
            <p className="text-sky-800">
              {evaluation.legitimacy === 'suspicious'
                ? isZh ? '職位真實性存疑，申請前先查證。' : 'This posting looks doubtful. Check it is real before applying.'
                : isZh ? '職位真實性有些疑點。' : 'Some doubts about this posting.'}{' '}
              {evaluation.legitimacyNote}
            </p>
          )}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
            {DIMENSIONS.map((d) => {
              const dim = evaluation.dimensions.find((x) => x.key === d.key);
              return (
                <div key={d.key} className="rounded-md border border-slate-100 px-2 py-1.5" title={dim?.note}>
                  <div className="text-[10px] text-slate-500">{isZh ? d.zh : d.en}</div>
                  <div className="font-semibold text-slate-900">{dim?.score != null ? `${dim.score}/5` : isZh ? '未知' : 'Unknown'}</div>
                </div>
              );
            })}
          </div>
          {evaluation.gaps.length > 0 && (
            <div>
              <div className="mb-1 font-medium text-slate-900">{isZh ? '差距及補救' : 'Gaps and how to cover them'}</div>
              <ul className="space-y-1.5">
                {evaluation.gaps.map((g, i) => (
                  <li key={i}>
                    <span>{MATCH_ICON[g.match]} </span>
                    <span className="font-medium">{g.requirement}</span>
                    <span className="text-slate-400"> · {isZh ? IMPORTANCE_ZH[g.importance] : g.importance.replace('_', ' ')}</span>
                    {g.mitigation && <div className="pl-5 text-slate-600">{g.mitigation}</div>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {evaluation.report && (
            <button type="button" onClick={() => setShowReport((v) => !v)} className="min-h-[32px] font-medium text-indigo-600 underline underline-offset-2">
              {showReport ? (isZh ? '隱藏完整報告' : 'Hide full report') : isZh ? '看完整報告' : 'Show full report'}
            </button>
          )}
          {showReport && <MarkdownView markdown={evaluation.report} className="max-h-96 overflow-auto rounded border border-slate-100 p-2" />}
        </div>
      )}

      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900">{error}</div>}

      {inApp ? (
        <button
          type="button"
          disabled={running}
          onClick={handleRun}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-indigo-600 px-3 font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
          {evaluation ? (isZh ? '重新評估' : 'Evaluate again') : isZh ? '用我的 AI 評估' : 'Evaluate with my AI'}
        </button>
      ) : (
        <div className="space-y-2">
          <p>
            {isZh
              ? '1. 複製提示，貼到你自己的 AI 對話。2. 把完整答案貼回下面並儲存。'
              : '1. Copy the prompt into your own AI chat. 2. Paste the whole answer below and save.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={buildJobEvaluationChatPrompt(input)} label={isZh ? '複製評估提示' : 'Copy evaluation prompt'} copiedLabel={isZh ? '已複製' : 'Copied'} />
            {assistantUrl && (
              <a href={assistantUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700">
                {isZh ? '打開 AI' : 'Open my AI'} <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          <textarea
            rows={4}
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            placeholder={isZh ? '在此貼上 AI 的完整答案（包括最後的 JSON）' : "Paste the AI's full answer here (including the JSON at the end)"}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
          />
          <button
            type="button"
            disabled={!pasted.trim()}
            onClick={() => {
              if (save(pasted, 'manual', ai.manualAssistant)) setPasted('');
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-indigo-600 px-3 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" /> {isZh ? '儲存評估' : 'Save evaluation'}
          </button>
        </div>
      )}
      <p className="text-[10px] text-slate-400">
        {isZh ? '評分方法改編自開源專案 career-ops（MIT）。4.0 分以上才建議申請；最終由你決定。' : 'Method adapted from the open-source career-ops project (MIT). Apply is suggested from 4.0; you always decide.'}
      </p>
    </div>
  );
};
