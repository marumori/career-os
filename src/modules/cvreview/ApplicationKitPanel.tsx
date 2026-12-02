import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  FilePlus2,
  Loader2,
  Play,
  Trash2,
  XCircle
} from 'lucide-react';
import { CareerProfile, CvVersion } from '../../types';
import { CopyButton, downloadText } from '../../components/CopyButton';
import { toast } from '../../components/Feedback';
import { AiSettings, assistantName, effectiveModel, MANUAL_ASSISTANT_URLS, runAiPrompt } from '../../lib/ai/providers';
import {
  buildCoverLetterPrompt,
  buildSecondOpinionPrompt,
  buildTailorCvPrompt,
  extractKitDocument,
  KIT_SYSTEM,
  KitStep
} from '../../lib/prompts/applicationKit';
import { CheckResult, runApplicationChecks } from '../../lib/cv/applicationChecks';
import { ApplicationKit, deleteKit, findKit, newKit, readKits, saveKit } from '../../lib/storage/applicationKits';
import { readGoogleConnection } from '../../lib/google/oauth';
import { uploadCvFileToDrive } from '../../lib/google/driveSync';

const FIELD: Record<KitStep, 'tailoredCv' | 'coverLetter' | 'secondOpinion'> = {
  cv: 'tailoredCv',
  letter: 'coverLetter',
  review: 'secondOpinion'
};

function checkCopy(r: CheckResult, L: (en: string, zh: string) => string): { title: string; hint: string } {
  const n = r.items.length;
  switch (r.id) {
    case 'lifts':
      return r.level === 'ok'
        ? { title: L('No sentences copied from the job ad', '冇照抄 JD 句子'), hint: '' }
        : {
            title: L(`${n} phrase${n === 1 ? '' : 's'} copied from the job ad`, `有 ${n} 句照抄 JD（連續 5 個字或以上）`),
            hint: L(
              'Recruiters spot their own sentences. Keep the keywords, rewrite the rest in your words.',
              '招聘人員認得自己寫嘅句子，會覺得係抄。保留關鍵字，其餘用自己嘅說話重寫。'
            )
          };
    case 'numbers':
      return r.level === 'ok'
        ? { title: L('Every number is in your master CV', '所有數字都喺你原本 CV 搵到'), hint: '' }
        : {
            title: L(`${n} number${n === 1 ? '' : 's'} not in your master CV`, `有 ${n} 個數字喺你原本 CV 搵唔到`),
            hint: L(
              'The AI may have made these up. Delete them, or add the real figure to your master CV first.',
              '可能係 AI 作出嚟。冇根據就刪走；真係有，就先加返入主 CV。'
            )
          };
    case 'keywords': {
      const c = Number(r.meta?.covered ?? 0);
      const t = Number(r.meta?.total ?? 0);
      return {
        title: L(`Job ad keywords in the CV: ${c} of ${t}`, `JD 關鍵字覆蓋：${c} / ${t}`),
        hint:
          r.items.length > 0
            ? L('Missing below. Add one only if you really have it: never stuff keywords.', '下面係未出現嘅。真係做過先好加，唔好硬塞。')
            : ''
      };
    }
    case 'dashes':
      return r.level === 'ok'
        ? { title: L('No em-dashes', '冇長破折號'), hint: '' }
        : {
            title: L('Em-dashes (—) found', '有長破折號（—）'),
            hint: L('A common sign of AI writing. Use a comma or a full stop.', 'AI 寫嘢嘅明顯痕跡，改用逗號或句號。')
          };
    case 'cliches':
      return r.level === 'ok'
        ? { title: L('No cliches', '冇陳腔濫調'), hint: '' }
        : { title: L('Cliches found', '有陳腔濫調'), hint: L('Replace each with a specific example.', '每一句改成具體例子。') };
    case 'dates':
      return r.level === 'ok'
        ? { title: L('Date ranges are ATS-safe', '日期格式 ATS 讀得到'), hint: '' }
        : {
            title: L('Date ranges use a long dash', '日期範圍用咗長橫（–）'),
            hint: L(
              'Some ATS (e.g. Workday) only split on "-" and drop the date. Write 2019-2024.',
              '部分 ATS（例如 Workday）只認普通「-」，會讀漏日期。改成 2019-2024。'
            )
          };
    case 'future':
      return r.level === 'ok'
        ? { title: L('Unfinished courses are marked', '未完成課程已註明'), hint: '' }
        : {
            title: L('Future year without "expected"', '未來年份冇寫「預計」'),
            hint: L(
              'Write "In progress, expected <Month Year>", or a reader assumes you already finished.',
              '要寫「In progress, expected <月 年>」，否則人哋會當你已經畢業。'
            )
          };
    case 'placeholders':
      return r.level === 'ok'
        ? { title: L('No blanks left to fill', '冇未填嘅位'), hint: '' }
        : { title: L('Blanks left to fill', '仲有未填嘅位'), hint: L('Fill these in before sending.', '寄出前要填好。') };
    case 'length': {
      const c = Number(r.meta?.count ?? 0);
      const unit = r.meta?.unit === 'chars' ? L('characters', '字') : L('words', '字');
      const lo = r.meta?.lo;
      const hi = r.meta?.hi;
      return {
        title: L(`Cover letter: ${c} ${unit}`, `求職信：${c} ${unit}`),
        hint:
          r.level === 'ok'
            ? ''
            : r.level === 'fail'
              ? L(`Over one page. Aim for ${lo}-${hi}.`, `超過一頁。目標 ${lo}–${hi}。`)
              : L(`A little short. Aim for ${lo}-${hi}.`, `略短。目標 ${lo}–${hi}。`)
      };
    }
    case 'company':
      return r.level === 'ok'
        ? { title: L('Letter names the company', '求職信有提公司名'), hint: '' }
        : { title: L('Letter never names the company', '求職信冇提到公司名'), hint: L('Say why this company, specifically.', '講清楚點解係呢間公司。') };
  }
}

const ICON = {
  ok: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />,
  warn: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />,
  fail: <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
};

export const ApplicationKitPanel: React.FC<{
  isZh: boolean;
  cv: CvVersion;
  jd: string;
  jobLabel: string;
  profile: CareerProfile;
  ai: AiSettings;
  inApp: boolean;
  onSaveCvVersion: (label: string, markdown: string) => Promise<void>;
}> = ({ isZh, cv, jd, jobLabel, profile, ai, inApp, onSaveCvVersion }) => {
  const L = (en: string, zh: string) => (isZh ? zh : en);
  const language = isZh ? 'zh-HK' : 'en';
  const [kit, setKit] = useState<ApplicationKit>(() => findKit(cv.id, jobLabel) ?? newKit(cv.id, cv.label, jobLabel));
  const [kits, setKits] = useState<ApplicationKit[]>(() => readKits());
  const [running, setRunning] = useState<KitStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const kitRef = useRef(kit);
  kitRef.current = kit;

  // Switching CV or job opens that pair's kit. A kit started before a job was chosen follows the job.
  useEffect(() => {
    const cur = kitRef.current;
    if (cur.cvId === cv.id && cur.jobLabel === jobLabel) return;
    const existing = findKit(cv.id, jobLabel);
    if (existing) setKit(existing);
    else if (cur.cvId === cv.id && !cur.jobLabel) setKit({ ...cur, jobLabel });
    else setKit(newKit(cv.id, cv.label, jobLabel));
  }, [cv.id, cv.label, jobLabel]);

  const update = (patch: Partial<ApplicationKit>) => {
    const next = saveKit({ ...kitRef.current, ...patch });
    setKit(next);
    setKits(readKits());
  };

  const tailoredDoc = useMemo(() => extractKitDocument(kit.tailoredCv, 'cv'), [kit.tailoredCv]);
  const letterDoc = useMemo(() => extractKitDocument(kit.coverLetter, 'letter'), [kit.coverLetter]);
  const company = jobLabel.includes(' @ ') ? jobLabel.split(' @ ')[1].replace(/\s*\(.*$/, '') : '';

  const base = { cv, profile, jobDescription: jd, jobLabel, language } as const;
  const prompts: Record<KitStep, string> = {
    cv: buildTailorCvPrompt(base),
    letter: buildCoverLetterPrompt({ ...base, tailoredCv: tailoredDoc }),
    review: buildSecondOpinionPrompt({ ...base, tailoredCv: tailoredDoc, coverLetter: letterDoc })
  };

  const checks = useMemo(
    () =>
      runApplicationChecks({
        posting: jd,
        masterCv: `${cv.markdown ?? ''}\n${profile.linkedinProfileMarkdown ?? ''}`,
        tailoredCv: kit.tailoredCv.trim() ? tailoredDoc : '',
        coverLetter: kit.coverLetter.trim() ? letterDoc : '',
        company,
        customTerms: profile.customAtsTerms
      }),
    [jd, cv.markdown, profile.linkedinProfileMarkdown, profile.customAtsTerms, kit.tailoredCv, kit.coverLetter, tailoredDoc, letterDoc, company]
  );
  const problems = checks.filter((c) => c.level !== 'ok').length;

  const run = async (step: KitStep) => {
    setRunning(step);
    setError(null);
    try {
      const out = await runAiPrompt(KIT_SYSTEM, prompts[step], ai, `cv.kit.${step}`);
      if (!out) throw new Error('The AI returned an empty answer.');
      update({ [FIELD[step]]: out });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'AI request failed.');
    } finally {
      setRunning(null);
    }
  };

  const fileBase = `${jobLabel || cv.label}`.replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 80);
  const bundle = () =>
    [
      `# ${jobLabel || cv.label}`,
      tailoredDoc && `## ${L('Tailored CV', '度身 CV')}\n\n${tailoredDoc}`,
      letterDoc && `## ${L('Cover letter', '求職信')}\n\n${letterDoc}`,
      kit.secondOpinion.trim() && `## ${L('Second opinion', '第二意見')}\n\n${kit.secondOpinion.trim()}`
    ]
      .filter(Boolean)
      .join('\n\n---\n\n');

  const saveToDrive = async () => {
    try {
      const up = await uploadCvFileToDrive(new File([bundle()], `Application - ${fileBase}.md`, { type: 'text/markdown' }));
      update({ driveUrl: up.webViewLink });
      toast(L('Saved to your Google Drive', '已存入你嘅 Google Drive'));
    } catch {
      setError(L('Could not save to Drive. Sign in to Google again and retry.', '存唔到去 Drive。請重新登入 Google 再試。'));
    }
  };

  const chatName = assistantName(ai) || 'AI';
  const assistantUrl = MANUAL_ASSISTANT_URLS[ai.manualAssistant];
  const noJd = !jd.trim();

  const steps: { id: KitStep; n: number; title: string; body: string; disabled?: string }[] = [
    {
      id: 'cv',
      n: 1,
      title: L('Tailor the CV to this job', '為呢份工度身改寫 CV'),
      body: L(
        'Requirement map, what changed and why, any stretch for you to decide, then the full CV. Only facts from your CV.',
        'AI 會對照職位要求、講清楚改咗乜同點解、列出要你決定嘅「誇大」位，最後俾你完整 CV。只用你 CV 入面嘅事實。'
      )
    },
    {
      id: 'letter',
      n: 2,
      title: L('Write the cover letter', '寫求職信'),
      body: L(
        'One page, 250-300 words, about what you will solve for them. It uses the tailored CV above so the two agree.',
        '一頁、250–300 字，講你會幫佢哋解決乜。會跟住上面嘅度身 CV 寫，兩份內容一致。'
      )
    },
    {
      id: 'review',
      n: 3,
      title: L('Get a second opinion', '攞第二意見'),
      body: L(
        'A fresh chat reads both drafts as the hiring manager: fact check, copied phrases, what to fix before sending.',
        '開個新對話，扮招聘經理睇兩份稿：核對事實、搵出照抄 JD 嘅句子、寄出前要改乜。'
      ),
      disabled: !kit.tailoredCv.trim() && !kit.coverLetter.trim() ? L('Do step 1 or 2 first.', '先做第 1 或第 2 步。') : undefined
    }
  ];

  const otherKits = kits.filter((k) => k.id !== kit.id);

  return (
    <div className="space-y-4" data-testid="application-kit">
      <p className="text-xs text-slate-500">
        {L(
          'Three steps, then send. Checks on the right update as you paste. Method adapted from the open-source ai-job-search project (MIT).',
          '三步完成，就可以寄出。右邊嘅檢查會隨住你貼上內容即時更新。方法改編自開源專案 ai-job-search（MIT）。'
        )}
      </p>
      {noJd && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {L('Choose or paste the job above first. Tailoring needs the job description.', '請先喺上面揀或者貼上職位。度身改寫一定要有職位描述。')}
        </div>
      )}
      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">{error}</div>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <ol className="min-w-0 space-y-3">
          {steps.map((s) => {
            const value = kit[FIELD[s.id]];
            const doc = s.id === 'cv' ? tailoredDoc : s.id === 'letter' ? letterDoc : '';
            const blocked = Boolean(s.disabled) || noJd;
            return (
              <li key={s.id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
                <div className="flex items-start gap-3">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                      value.trim() ? 'bg-emerald-100 text-emerald-700' : 'bg-indigo-50 text-indigo-700'
                    }`}
                  >
                    {value.trim() ? '✓' : s.n}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-slate-900">{s.title}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">{s.disabled && !value.trim() ? s.disabled : s.body}</p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {inApp && (
                        <button
                          type="button"
                          disabled={blocked || running !== null}
                          onClick={() => run(s.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          {running === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                          {running === s.id ? L('Working…', '處理緊…') : L(`Run with ${effectiveModel(ai)}`, `用 ${effectiveModel(ai)} 執行`)}
                        </button>
                      )}
                      {!blocked && (
                        <CopyButton
                          text={`${KIT_SYSTEM}\n\n${prompts[s.id]}`}
                          label={L(`Copy question for ${chatName}`, `複製問題，貼去 ${chatName}`)}
                          copiedLabel={L('Copied', '已複製')}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                            inApp ? 'border border-slate-300 text-slate-700 hover:bg-slate-50' : 'bg-indigo-600 text-white hover:bg-indigo-700'
                          }`}
                        />
                      )}
                      {!inApp && assistantUrl && !blocked && (
                        <a
                          href={assistantUrl}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {s.id === 'review' ? L(`Open a new ${chatName} chat`, `開新 ${chatName} 對話`) : L(`Open ${chatName}`, `打開 ${chatName}`)}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    {!blocked || value.trim() ? (
                      <textarea
                        value={value}
                        onChange={(e) => update({ [FIELD[s.id]]: e.target.value })}
                        rows={value.trim() ? 8 : 3}
                        aria-label={s.title}
                        placeholder={L(`Paste ${chatName}'s answer here. You can edit it.`, `將 ${chatName} 嘅回覆貼喺度，可以直接改。`)}
                        className="mt-2.5 block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                      />
                    ) : null}
                    {doc && value.trim() && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-slate-500">
                          {doc === value.trim()
                            ? L('Using the whole text.', '用緊成段文字。')
                            : L(`Found the ${s.id === 'cv' ? 'CV' : 'letter'} in the answer.`, `已由回覆抽出${s.id === 'cv' ? ' CV' : '求職信'}。`)}
                        </span>
                        {s.id === 'cv' && (
                          <button
                            type="button"
                            onClick={() => onSaveCvVersion(`${cv.label} for ${jobLabel || 'job'}`.slice(0, 90), doc)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-medium text-white hover:bg-emerald-700"
                          >
                            <FilePlus2 className="h-3.5 w-3.5" />
                            {L('Save as a CV version', '存做新 CV 版本')}
                          </button>
                        )}
                        <CopyButton
                          text={doc}
                          label={s.id === 'cv' ? L('Copy CV', '複製 CV') : L('Copy letter', '複製求職信')}
                          copiedLabel={L('Copied', '已複製')}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>

        <aside className="min-w-0 space-y-3 lg:sticky lg:top-4 lg:self-start">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="kit-checks">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">{L('Before you send', '寄出前檢查')}</h3>
              {checks.length > 0 && (
                <span className={`text-[11px] font-medium ${problems ? 'text-amber-700' : 'text-emerald-700'}`}>
                  {problems ? L(`${problems} to look at`, `${problems} 項要睇`) : L('All clear', '全部通過')}
                </span>
              )}
            </div>
            {checks.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                {L('Paste a tailored CV or cover letter and the checks run here instantly, with no AI.', '貼上度身 CV 或求職信，呢度會即時檢查，唔使用 AI。')}
              </p>
            ) : (
              <ul className="mt-2 space-y-2.5">
                {checks.map((r) => {
                  const c = checkCopy(r, L);
                  return (
                    <li key={r.id} className="flex items-start gap-2 text-xs">
                      {ICON[r.level]}
                      <div className="min-w-0">
                        <div className={r.level === 'ok' ? 'text-slate-600' : 'font-medium text-slate-900'}>{c.title}</div>
                        {c.hint && <div className="mt-0.5 text-slate-500">{c.hint}</div>}
                        {r.items.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {r.items.map((it) => (
                              <span key={it} className="max-w-full truncate rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700" title={it}>
                                {it}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {(tailoredDoc || letterDoc) && (
            <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-sm">
              <button
                type="button"
                onClick={() => downloadText(`Application - ${fileBase}.md`, bundle())}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> {L('Download all (.md)', '下載全套 (.md)')}
              </button>
              {readGoogleConnection().connected && (
                <button
                  type="button"
                  onClick={saveToDrive}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                >
                  <CloudUpload className="h-3.5 w-3.5" /> {L('Save to Drive', '存去 Drive')}
                </button>
              )}
              {kit.driveUrl && (
                <a href={kit.driveUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 px-1 py-1.5 font-medium text-indigo-600 hover:underline">
                  Drive <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {otherKits.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-sm">
              <div className="mb-1.5 font-semibold uppercase tracking-wide text-slate-500">{L('Earlier applications', '之前嘅申請文件')}</div>
              <ul className="space-y-1">
                {otherKits.slice(0, 8).map((k) => (
                  <li key={k.id} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        downloadText(
                          `Application - ${(k.jobLabel || k.cvLabel).replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 80)}.md`,
                          [
                            `# ${k.jobLabel || k.cvLabel}`,
                            k.tailoredCv.trim() && extractKitDocument(k.tailoredCv, 'cv'),
                            k.coverLetter.trim() && extractKitDocument(k.coverLetter, 'letter'),
                            k.secondOpinion.trim()
                          ]
                            .filter(Boolean)
                            .join('\n\n---\n\n')
                        )
                      }
                      className="inline-flex min-w-0 flex-1 items-center gap-1 truncate rounded px-1.5 py-1 text-left text-slate-700 hover:bg-slate-50"
                      title={L('Download', '下載')}
                    >
                      <Download className="h-3 w-3 shrink-0 text-slate-400" />
                      <span className="truncate">{k.jobLabel || k.cvLabel}</span>
                      <span className="ml-1 shrink-0 text-slate-400">{k.updatedAt.slice(5, 10)}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={L('Delete', '刪除')}
                      onClick={() => {
                        deleteKit(k.id);
                        setKits(readKits());
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
