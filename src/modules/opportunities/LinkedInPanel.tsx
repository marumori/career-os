import React, { useMemo, useState } from 'react';
import { ArrowUp, Bookmark, Check, CheckCircle2, ChevronDown, ClipboardPaste, ExternalLink, Laptop, Plus, ShieldCheck, Sparkles } from 'lucide-react';
import { linkedInTimeRange, splitSearches } from '../../lib/prompts/patrol';
import { toast } from '../../components/Feedback';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  buildLinkedInSearchUrl,
  buildSearchResultsBookmarklet,
  buildSingleJobBookmarklet,
  guessFromJobUrl,
  saveSingleJob
} from '../../lib/linkedin/linkedin';

const SETUP_KEY = 'career_os_v5_linkedin_bookmark';

/**
 * LinkedIn search that runs on the user's own laptop, in the browser where they
 * are already signed in to LinkedIn. Results come back into the dashboard via a
 * bookmarklet; nothing goes through the Career OS server.
 */
export const LinkedInPanel: React.FC = () => {
  const { data, activeAtsKeywords, activeCvVersions, refresh } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const selected = activeAtsKeywords.filter((k) => k.selected).map((k) => k.term);
  const firstRole = (data.careerProfile.targetRoles || '').split(/[,，]/)[0]?.trim();

  const [keywords, setKeywords] = useState(
    splitSearches(data.careerProfile.patrolSearch?.keywordGroups)[0] || firstRole || selected.slice(0, 2).join(' ')
  );
  const [location, setLocation] = useState(data.careerProfile.preferredLocation || 'Hong Kong');
  const [timeRange, setTimeRange] = useState(() => {
    const r = linkedInTimeRange(data.careerProfile.patrolGates.maxDaysPosted || 14);
    return ['r86400', 'r604800', 'r1209600', 'r2592000'].includes(r) ? r : 'r1209600';
  });
  const [permanentOnly, setPermanentOnly] = useState(data.careerProfile.patrolGates.permanentOnly);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const searchBookmarklet = useMemo(() => buildSearchResultsBookmarklet(origin), [origin]);
  const jobBookmarklet = useMemo(() => buildSingleJobBookmarklet(origin), [origin]);
  const url = buildLinkedInSearchUrl({ keywords, location, timeRange, permanentOnly });

  const roleChips = (data.careerProfile.targetRoles || '')
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 5);
  const savedSearches = splitSearches(data.careerProfile.patrolSearch?.keywordGroups).slice(0, 8);
  const chips = [...savedSearches, ...roleChips, ...selected.slice(0, 8)].filter((v, i, a) => a.indexOf(v) === i);

  const [setupDone, setSetupDone] = useState(() => {
    try {
      return localStorage.getItem(SETUP_KEY) === 'done';
    } catch {
      return false;
    }
  });
  const [showSetup, setShowSetup] = useState(!setupDone);
  const [clickedInstead, setClickedInstead] = useState(false);
  const [mode, setMode] = useState<'bookmark' | 'paste'>(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches ? 'paste' : 'bookmark'
  );
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
  const shortcut = isMac ? '⌘ + Shift + B' : 'Ctrl + Shift + B';
  const L = (en: string, zh: string) => (isZh ? zh : en);

  const markSetupDone = (done: boolean) => {
    setSetupDone(done);
    setShowSetup(!done);
    try {
      localStorage.setItem(SETUP_KEY, done ? 'done' : '');
    } catch {
      /* ignore */
    }
  };

  // Clicking a bookmarklet on our own page does nothing useful: explain dragging instead.
  const dragHint = (e: React.MouseEvent) => {
    e.preventDefault();
    setClickedInstead(true);
  };

  // Paste-a-job fallback (works on any device, no bookmark needed).
  const [pTitle, setPTitle] = useState('');
  const [pCompany, setPCompany] = useState('');
  const [pUrl, setPUrl] = useState('');
  const [pLocation, setPLocation] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pResult, setPResult] = useState<string | null>(null);
  const [pSource, setPSource] = useState<string>('');
  const canReadClipboard = typeof navigator !== 'undefined' && Boolean(navigator.clipboard?.readText);
  const hasCv = activeCvVersions.length > 0;
  const onUrl = (raw: string) => {
    const link = /https?:\/\/\S+/.exec(raw)?.[0] ?? raw;
    setPUrl(link);
    const guess = guessFromJobUrl(link);
    setPSource(guess.source);
    if (guess.title && !pTitle) setPTitle(guess.title);
    if (guess.company && !pCompany) setPCompany(guess.company);
  };
  const canSave = Boolean(pTitle.trim() || /^https?:\/\//.test(pUrl.trim()));
  const savePasted = () => {
    if (!canSave) return;
    const res = saveSingleJob({
      title: pTitle.trim() || L('Job from link', '來自連結的職位'),
      company: pCompany.trim() || L('Company to fill in', '公司待補充'),
      url: pUrl,
      location: pLocation,
      description: pDesc,
      source: pSource || undefined
    });
    refresh();
    const msg =
      res.status === 'duplicate'
        ? L('This job is already saved.', '這個職位已經儲存。')
        : hasCv && pDesc.trim()
          ? L(`Saved. CV match ${res.score}/100.`, `已儲存，CV 配對度 ${res.score}/100。`)
          : L('Saved. Add the job description later for a CV match score.', '已儲存。之後加入 JD 就可以看到 CV 配對度。');
    setPResult(null);
    toast(msg);
    setPSource('');
    setPTitle('');
    setPCompany('');
    setPUrl('');
    setPLocation('');
    setPDesc('');
  };

  const stepNum = (n: number, done?: boolean) => (
    <span
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
        done ? 'bg-emerald-500 text-white' : 'bg-indigo-600 text-white'
      }`}
    >
      {done ? <Check className="h-3.5 w-3.5" /> : n}
    </span>
  );

  return (
    <div className="rounded-xl border border-indigo-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <span className="rounded-lg bg-indigo-50 p-1.5 text-indigo-600">
            <Plus className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {isZh ? '加入職位' : 'Add a job'}
            </h2>
            <p className="text-xs text-slate-500">
              {isZh
                ? '在 LinkedIn、JobsDB 或公司網站看到職位？貼上連結就可以儲存。'
                : 'Seen a job on LinkedIn, JobsDB or a company site? Paste the link to save it.'}
            </p>
          </div>
        </div>
        <span className="hidden items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 sm:inline-flex">
          <ShieldCheck className="h-3 w-3" /> {isZh ? '本機' : 'Local'}
        </span>
      </div>

      {/* How to bring the jobs back */}
      <div className="mt-3 flex gap-1 rounded-lg bg-slate-100 p-1 text-sm font-medium">
        <button
          type="button"
          onClick={() => setMode('paste')}
          className={`min-h-[40px] flex-1 whitespace-nowrap rounded-md px-2 ${mode === 'paste' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
        >
          {L('Paste a link', '貼上連結')}
        </button>
        <button
          type="button"
          onClick={() => setMode('bookmark')}
          className={`min-h-[40px] flex-1 whitespace-nowrap rounded-md px-2 ${mode === 'bookmark' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
        >
          {L('LinkedIn search (computer)', 'LinkedIn 搜尋（電腦）')}
        </button>
      </div>

      {mode === 'bookmark' && (
        <div className="mt-3 space-y-3">
          <div>
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setKeywords(c)}
              className="rounded-full border border-indigo-200 bg-indigo-50/70 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
            >
              {c}
            </button>
          ))}
        </div>
      )}

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-12">
        <input
          type="text"
          value={keywords}
          onChange={(e) => setKeywords(e.target.value)}
          placeholder={isZh ? '職位關鍵字' : 'Keywords'}
          className="rounded-lg border border-slate-200 px-3 py-2 text-xs sm:col-span-5"
        />
        <input
          type="text"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder={isZh ? '地點' : 'Location'}
          className="rounded-lg border border-slate-200 px-3 py-2 text-xs sm:col-span-3"
        />
        <select
          value={timeRange}
          onChange={(e) => setTimeRange(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs sm:col-span-2"
        >
          <option value="">{isZh ? '任何時間' : 'Any time'}</option>
          <option value="r86400">{isZh ? '過去 24 小時' : 'Past 24h'}</option>
          <option value="r604800">{isZh ? '過去 7 天' : 'Past 7 days'}</option>
          <option value="r1209600">{isZh ? '過去 14 天' : 'Past 14 days'}</option>
          <option value="r2592000">{isZh ? '過去 30 天' : 'Past 30 days'}</option>
        </select>
        <a
          href={keywords.trim() ? url : undefined}
          target="careeros-linkedin"
          rel="noreferrer noopener"
          aria-disabled={!keywords.trim()}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 sm:col-span-2 ${
            keywords.trim() ? '' : 'pointer-events-none opacity-40'
          }`}
        >
          <ExternalLink className="h-3.5 w-3.5" />
          {isZh ? '開啟 LinkedIn' : 'Open LinkedIn'}
        </a>
      </div>
      <label className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-slate-600">
        <input type="checkbox" checked={permanentOnly} onChange={(e) => setPermanentOnly(e.target.checked)} />
        {isZh ? '只看全職' : 'Full-time only'}
      </label>

          </div>
          {/* One-time setup */}
          <div className="rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setShowSetup((v) => !v)}
              className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
            >
              <span className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                {setupDone ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <Sparkles className="h-4 w-4 text-indigo-500" />}
                {setupDone
                  ? L('Import button added to your bookmarks bar', '已把匯入按鈕加到書籤列')
                  : L('First time only: add the import button to your browser (30 seconds)', '只需做一次：把匯入按鈕加到瀏覽器（約 30 秒）')}
              </span>
              <ChevronDown className={`h-4 w-4 text-slate-400 transition ${showSetup ? 'rotate-180' : ''}`} />
            </button>
            {showSetup && (
              <div className="space-y-3 border-t border-slate-100 px-3 pb-3 pt-3 text-xs text-slate-700">
                <div className="flex gap-2.5">
                  {stepNum(1)}
                  <div>
                    <div className="font-semibold text-slate-900">{L('Show your bookmarks bar', '顯示瀏覽器的書籤列')}</div>
                    <div className="mt-0.5 text-slate-500">
                      {L('Press', '按')} <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-800">{shortcut}</kbd>{' '}
                      {L(
                        'on your keyboard. A thin bar appears under the address bar (Chrome, Edge, Safari).',
                        '。網址列下方會出現一條細長的書籤列（Chrome、Edge、Safari 都適用）。'
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2.5">
                  {stepNum(2)}
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-900">{L('Drag this purple button up into that bar', '用滑鼠把下面紫色按鈕拖到書籤列')}</div>
                    <div className="mt-0.5 text-slate-500">
                      {L('Press and hold on it, move it up to the bookmarks bar, then let go. Do not click it here.', '按住按鈕不放，向上拖到書籤列再放手。不要在這裏直接點擊。')}
                    </div>
                    {/* Mock browser to show where it goes */}
                    <div className="mt-2 overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm" aria-hidden="true">
                      <div className="flex items-center gap-1.5 border-b border-slate-200 bg-slate-100 px-2 py-1.5">
                        <span className="h-2 w-2 rounded-full bg-rose-300" />
                        <span className="h-2 w-2 rounded-full bg-amber-300" />
                        <span className="h-2 w-2 rounded-full bg-emerald-300" />
                        <span className="ml-2 flex-1 truncate rounded bg-white px-2 py-0.5 text-[10px] text-slate-400">linkedin.com/jobs/search</span>
                      </div>
                      <div className="flex items-center gap-2 border-b border-dashed border-indigo-300 bg-indigo-50/60 px-2 py-1 text-[10px] text-slate-500">
                        <span>{L('Bookmarks bar', '書籤列')}</span>
                        <span className="inline-flex animate-pulse items-center gap-1 rounded-full border border-dashed border-indigo-400 px-2 py-0.5 font-semibold text-indigo-600">
                          <Bookmark className="h-2.5 w-2.5" /> {L('drop here', '放在這裏')}
                        </span>
                      </div>
                      <div className="flex flex-col items-center gap-1 px-2 py-3">
                        <ArrowUp className="h-4 w-4 animate-bounce text-indigo-500" />
                        <a
                          href={searchBookmarklet}
                          onClick={dragHint}
                          draggable
                          className="inline-flex cursor-grab items-center gap-1 rounded-full bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow active:cursor-grabbing"
                        >
                          <Bookmark className="h-3 w-3" />
                          {isZh ? 'Career OS：匯入搜尋結果' : 'Career OS: import results'}
                        </a>
                      </div>
                    </div>
                    {clickedInstead && (
                      <p className="mt-1.5 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                        {L('Almost: drag it instead of clicking. Hold the mouse button down on it and move it up to the bookmarks bar.', '差一點：請用拖曳而不是點擊。按住按鈕，向上拖到書籤列。')}
                      </p>
                    )}
                    <details className="mt-2 text-[11px] text-slate-500">
                      <summary className="cursor-pointer font-medium text-slate-600">
                        {L('Optional: a second button that saves one job with its full description', '選用：第二個按鈕，可連同完整 JD 儲存單一職位')}
                      </summary>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <a
                          href={jobBookmarklet}
                          onClick={dragHint}
                          draggable
                          className="inline-flex cursor-grab items-center gap-1 rounded-full bg-indigo-100 px-3 py-1 font-semibold text-indigo-700"
                        >
                          <Bookmark className="h-3 w-3" />
                          {isZh ? 'Career OS：存此職位' : 'Career OS: save this job'}
                        </a>
                        <span>{L('Use it on a single job page for a more accurate ATS fit and CV review.', '在單一職位頁使用，ATS Fit 及 CV 審閱會更準確。')}</span>
                      </div>
                    </details>
                  </div>
                </div>
                <div className="flex gap-2.5">
                  {stepNum(3, setupDone)}
                  <label className="flex items-center gap-2 font-semibold text-slate-900">
                    <input type="checkbox" checked={setupDone} onChange={(e) => markSetupDone(e.target.checked)} />
                    {L('I can see "Career OS: import results" in my bookmarks bar', '我已在書籤列看到「Career OS：匯入搜尋結果」')}
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Every time */}
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
            <div className="mb-2 text-xs font-semibold text-slate-900">{L('Each time you search', '每次搜尋')}</div>
            <ol className="grid gap-2 text-xs text-slate-700 sm:grid-cols-2 lg:grid-cols-4">
              {[
                [L('Search', '搜尋'), L('Press "Open LinkedIn" above. LinkedIn opens in a new tab with your search.', '按上方「開啟 LinkedIn」，會在新分頁打開你的搜尋結果。')],
                [L('Scroll the list', '捲動列表'), L('On LinkedIn, scroll the job list on the left all the way down, so every job on the page loads.', '在 LinkedIn 把左邊的職位列表一直向下捲到底，讓整頁職位都載入。')],
                [L('Click the bookmark', '點擊書籤'), L('Click "Career OS: import results" in your bookmarks bar.', '點擊書籤列上的「Career OS：匯入搜尋結果」。')],
                [L('Review here', '回來查看'), L('This tab comes back with every job and its ATS fit score. Next page? Repeat steps 2–3.', '這個分頁會顯示所有職位及 ATS Fit 分數。要下一頁？重複第 2–3 步。')]
              ].map(([title, body], i) => (
                <li key={title} className="flex gap-2 rounded-lg bg-white p-2.5 shadow-sm">
                  {stepNum(i + 1)}
                  <div>
                    <div className="font-semibold text-slate-900">{title}</div>
                    <div className="mt-0.5 leading-relaxed text-slate-500">{body}</div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <Laptop className="h-3.5 w-3.5" />
            {L(
              'Bookmarks work in a computer browser. On a phone, use "Paste a link".',
              '書籤只適用於電腦瀏覽器；手機請用「貼上連結」。'
            )}
          </p>
        </div>
      )}

      {mode === 'paste' && (
        <div className="mt-3 space-y-2.5">
          <div className="flex gap-2">
            <input
              type="url"
              inputMode="url"
              value={pUrl}
              onChange={(e) => onUrl(e.target.value)}
              placeholder={L('https://… job link', 'https://… 職位連結')}
              className="min-h-[44px] w-0 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            {canReadClipboard && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    onUrl((await navigator.clipboard.readText()).trim());
                  } catch {
                    /* the user declined, they can still paste by hand */
                  }
                }}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-sm font-medium text-indigo-700"
              >
                <ClipboardPaste className="h-4 w-4" />
                {L('Paste', '貼上')}
              </button>
            )}
          </div>
          {pSource && <p className="text-xs text-slate-500">{L(`Detected: ${pSource}`, `已識別：${pSource}`)}</p>}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input value={pTitle} onChange={(e) => setPTitle(e.target.value)} placeholder={L('Job title', '職位名稱')} className="min-h-[44px] rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <input value={pCompany} onChange={(e) => setPCompany(e.target.value)} placeholder={L('Company', '公司')} className="min-h-[44px] rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <details className="rounded-lg border border-slate-200" open={pDesc.length > 0}>
            <summary className="flex min-h-[44px] cursor-pointer items-center px-3 text-sm text-slate-600">
              {L('Add the job description (optional, makes the match accurate)', '加入 JD（選填，配對會更準確）')}
            </summary>
            <div className="space-y-2 px-3 pb-3">
              <textarea
                rows={5}
                value={pDesc}
                onChange={(e) => setPDesc(e.target.value)}
                placeholder={L('Open the job, select all the text, copy and paste it here.', '打開職位頁面，全選文字，複製後貼在這裏。')}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
              <input value={pLocation} onChange={(e) => setPLocation(e.target.value)} placeholder={L('Location (optional)', '地點（選填）')} className="min-h-[44px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </details>
          <button
            type="button"
            onClick={savePasted}
            disabled={!canSave}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-base font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 sm:w-auto"
          >
            <Plus className="h-4 w-4" />
            {L('Save job', '儲存職位')}
          </button>
          {pResult && <p className="text-sm text-emerald-700">{pResult}</p>}
        </div>
      )}
    </div>
  );
};
