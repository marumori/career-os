import React, { useState } from 'react';
import { ExternalLink, Loader2, Sparkles } from 'lucide-react';
import { InterviewRecord } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';
import { CopyButton } from '../../components/CopyButton';
import { toast } from '../../components/Feedback';
import { canRunInApp, MANUAL_ASSISTANT_URLS, readAiSettings, runAiPrompt } from '../../lib/ai/providers';
import {
  buildQuestionExtractPrompt,
  ExtractedQuestion,
  isDuplicateQuestion,
  parseQuestionExtract,
  QUESTION_EXTRACT_SYSTEM,
  sourceForInterview
} from '../../lib/questions/questions';

/**
 * Notes written after an interview, and turning them into question-bank entries
 * with the user's own AI (in the app with a key, or copy and paste).
 */
export const InterviewNotesPanel: React.FC<{ iv: InterviewRecord }> = ({ iv }) => {
  const { data, updateInterview, createQuestion } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const L = (en: string, zh: string) => (isZh ? zh : en);
  const ai = readAiSettings();
  const inApp = canRunInApp(ai);
  const [notes, setNotes] = useState(iv.postNotes ?? '');
  const [running, setRunning] = useState(false);
  const [pasted, setPasted] = useState('');
  const [error, setError] = useState<string | null>(null);
  const existing = (data.questions ?? []).filter((q) => !q.deletedAt && q.interviewId === iv.id);

  const saveNotes = () => {
    if ((iv.postNotes ?? '') !== notes) updateInterview(iv.id, { postNotes: notes || undefined });
  };
  const current = { ...iv, postNotes: notes };
  const prompt = buildQuestionExtractPrompt(current, isZh);

  const addAll = (list: ExtractedQuestion[] | null) => {
    if (!list) {
      setError(L('Could not find the JSON list of questions in the answer.', '答案中找不到題目的 JSON 列表。'));
      return false;
    }
    const source = sourceForInterview(iv);
    const seen = [...(data.questions ?? [])];
    let added = 0;
    for (const q of list) {
      const rec = {
        ...q,
        interviewId: iv.id,
        applicationId: iv.linkedApplicationId,
        company: iv.company,
        interviewDate: iv.scheduledAt.slice(0, 10),
        source
      };
      if (isDuplicateQuestion(rec, seen)) continue;
      createQuestion(rec);
      seen.push({ ...rec, id: '', createdAt: '', updatedAt: '' });
      added++;
    }
    setError(null);
    toast(added ? L(`${added} questions added to your question bank.`, `已加入 ${added} 條題目到面試題庫。`) : L('No new questions: they are already in your question bank.', '沒有新題目：已在面試題庫內。'));
    return true;
  };

  const run = async () => {
    saveNotes();
    setRunning(true);
    try {
      addAll(parseQuestionExtract(await runAiPrompt(QUESTION_EXTRACT_SYSTEM, prompt, ai, 'interview.questions')));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI request failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-2 border-t border-slate-100 pt-3">
      <label className="block text-xs font-medium text-slate-600">
        {L('Notes after the interview: what they asked, how you answered, how it went', '面試後筆記：對方問了甚麼、你怎樣答、感覺如何')}
        <textarea
          rows={4}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={saveNotes}
          placeholder={L('Q: Tell me about a time… A: I… (went well / could be sharper)', '問：講一次你… 答：我… （答得好／可以更具體）')}
          className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {existing.length > 0 && <span className="text-slate-500">{L(`${existing.length} in question bank`, `題庫已有 ${existing.length} 條`)}</span>}
        {notes.trim() &&
          (inApp ? (
            <button
              type="button"
              onClick={run}
              disabled={running}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              {L('Turn into question bank entries', '整理成面試題庫')}
            </button>
          ) : (
            <>
              <CopyButton text={prompt} label={L('Copy prompt for my AI', '複製提示給我的 AI')} copiedLabel={L('Copied', '已複製')} />
              <a href={MANUAL_ASSISTANT_URLS[ai.manualAssistant]} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-slate-700 hover:bg-slate-50">
                {L('Open my AI', '開啟我的 AI')} <ExternalLink className="h-3 w-3" />
              </a>
            </>
          ))}
      </div>
      {notes.trim() && !inApp && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <textarea
            rows={2}
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            placeholder={L("Paste your AI's answer here", '在這裡貼上 AI 的答案')}
            className="block w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-[11px]"
          />
          <button
            type="button"
            disabled={!pasted.trim()}
            onClick={() => addAll(parseQuestionExtract(pasted)) && setPasted('')}
            className="shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
          >
            {L('Add to question bank', '加入題庫')}
          </button>
        </div>
      )}
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
};
