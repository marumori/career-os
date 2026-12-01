import React, { useMemo, useState } from 'react';
import { BookOpen, Plus, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { AnswerAssessment, InterviewQuestion, QuestionType } from '../../types';
import { ASSESSMENT_ZH, ASSESSMENTS, isDuplicateQuestion, QUESTION_TYPES, TYPE_ZH } from '../../lib/questions/questions';

const ASSESSMENT_STYLE: Record<AnswerAssessment, string> = {
  Good: 'bg-emerald-50 text-emerald-700',
  OK: 'bg-amber-50 text-amber-700',
  'Needs work': 'bg-rose-50 text-rose-700',
  'Not recorded': 'bg-slate-100 text-slate-500'
};

/** Every question interviewers asked, filterable, with a better answer to practise. */
export const QuestionBankSection: React.FC = () => {
  const { data, createQuestion, updateQuestion, deleteQuestion } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const L = (en: string, zh: string) => (isZh ? zh : en);
  const tLabel = (t: QuestionType) => (isZh ? TYPE_ZH[t] : t);
  const aLabel = (a: AnswerAssessment) => (isZh ? ASSESSMENT_ZH[a] : a);

  const all = useMemo(
    () => (data.questions ?? []).filter((q) => !q.deletedAt).sort((a, b) => b.interviewDate.localeCompare(a.interviewDate) || b.createdAt.localeCompare(a.createdAt)),
    [data.questions]
  );
  const [type, setType] = useState<'' | QuestionType>('');
  const [assessment, setAssessment] = useState<'' | AnswerAssessment>('');
  const [query, setQuery] = useState('');
  const shown = all.filter(
    (q) =>
      (!type || q.type === type) &&
      (!assessment || q.assessment === assessment) &&
      (!query.trim() || `${q.question} ${q.company} ${q.betterAnswer}`.toLowerCase().includes(query.trim().toLowerCase()))
  );

  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ company: '', question: '', type: 'Experience' as QuestionType });
  const add = () => {
    if (!draft.question.trim()) return;
    const rec = {
      company: draft.company.trim(),
      interviewDate: new Date().toISOString().slice(0, 10),
      question: draft.question.trim(),
      type: draft.type,
      howIAnswered: '',
      assessment: 'Not recorded' as AnswerAssessment,
      betterAnswer: '',
      source: 'Added by hand'
    };
    if (!isDuplicateQuestion(rec, all)) createQuestion(rec);
    setDraft({ ...draft, question: '' });
  };

  const field = (q: InterviewQuestion, k: 'howIAnswered' | 'betterAnswer', title: string) => (
    <label className="block text-[11px] font-medium text-slate-500">
      {title}
      <textarea
        rows={2}
        defaultValue={q[k]}
        onBlur={(e) => e.target.value !== q[k] && updateQuestion(q.id, { [k]: e.target.value })}
        className="mt-0.5 block w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-normal text-slate-800"
      />
    </label>
  );

  return (
    <section id="question-bank" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <BookOpen className="h-4 w-4 text-indigo-600" />
          {L('Question bank', '面試題庫')}
          <span className="text-xs font-normal text-slate-500">{all.length}</span>
        </h2>
        <button type="button" onClick={() => setAdding((v) => !v)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50">
          <Plus className="h-3.5 w-3.5" /> {L('Add a question', '加入題目')}
        </button>
      </div>
      <p className="mb-3 text-xs text-slate-500">
        {L(
          'Built from your interview notes (above) and your AI patrol. Practise the ones marked "needs work" before the next round.',
          '由上面的面試筆記及你的 AI 巡檢整理。下一輪面試前，先練習標示為「需補強」的題目。'
        )}
      </p>

      {adding && (
        <div className="mb-3 grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-6">
          <input value={draft.company} onChange={(e) => setDraft({ ...draft, company: e.target.value })} placeholder={L('Company', '公司')} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs sm:col-span-1" />
          <input value={draft.question} onChange={(e) => setDraft({ ...draft, question: e.target.value })} placeholder={L('Question', '題目')} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs sm:col-span-3" />
          <select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as QuestionType })} className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs">
            {QUESTION_TYPES.map((t) => <option key={t} value={t}>{tLabel(t)}</option>)}
          </select>
          <button type="button" onClick={add} disabled={!draft.question.trim()} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40">
            {L('Add', '加入')}
          </button>
        </div>
      )}

      {all.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2 text-xs">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={L('Search', '搜尋')} className="min-w-[140px] flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5" />
          <select value={type} onChange={(e) => setType(e.target.value as QuestionType | '')} className="rounded-lg border border-slate-200 px-2 py-1.5">
            <option value="">{L('All types', '全部類型')}</option>
            {QUESTION_TYPES.map((t) => <option key={t} value={t}>{tLabel(t)}</option>)}
          </select>
          <select value={assessment} onChange={(e) => setAssessment(e.target.value as AnswerAssessment | '')} className="rounded-lg border border-slate-200 px-2 py-1.5">
            <option value="">{L('Any result', '全部評估')}</option>
            {ASSESSMENTS.map((a) => <option key={a} value={a}>{aLabel(a)}</option>)}
          </select>
        </div>
      )}

      {all.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
          {L('No questions yet. Write notes after an interview and turn them into questions.', '暫時沒有題目。面試後寫下筆記，再整理成題目。')}
        </p>
      ) : (
        <ul className="space-y-2">
          {shown.map((q) => (
            <li key={q.id} className="rounded-lg border border-slate-200">
              <details>
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-3 py-2 text-xs">
                  <span className="font-medium text-slate-900">{q.question}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{tLabel(q.type)}</span>
                  <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${ASSESSMENT_STYLE[q.assessment]}`}>{aLabel(q.assessment)}</span>
                  <span className="text-[11px] text-slate-400">{q.company} · {q.interviewDate}</span>
                </summary>
                <div className="space-y-2 border-t border-slate-100 px-3 py-2">
                  {field(q, 'howIAnswered', L('How I answered', '我的答法'))}
                  {field(q, 'betterAnswer', L('Better answer', '更好的答法'))}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <select value={q.type} onChange={(e) => updateQuestion(q.id, { type: e.target.value as QuestionType })} className="rounded-lg border border-slate-200 px-2 py-1">
                      {QUESTION_TYPES.map((t) => <option key={t} value={t}>{tLabel(t)}</option>)}
                    </select>
                    <select value={q.assessment} onChange={(e) => updateQuestion(q.id, { assessment: e.target.value as AnswerAssessment })} className="rounded-lg border border-slate-200 px-2 py-1">
                      {ASSESSMENTS.map((a) => <option key={a} value={a}>{aLabel(a)}</option>)}
                    </select>
                    <span className="text-[11px] text-slate-400">{q.source}</span>
                    <button type="button" onClick={() => deleteQuestion(q.id)} title={L('Delete', '刪除')} className="ml-auto rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
