import React, { useMemo, useState } from 'react';
import { Bookmark, ExternalLink, Laptop, Linkedin, ShieldCheck } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  buildLinkedInSearchUrl,
  buildSearchResultsBookmarklet,
  buildSingleJobBookmarklet
} from '../../lib/linkedin/linkedin';

/**
 * LinkedIn search that runs on the user's own laptop, in the browser where they
 * are already signed in to LinkedIn. Results come back into the dashboard via a
 * bookmarklet; nothing goes through the Career OS server.
 */
export const LinkedInPanel: React.FC = () => {
  const { data, activeAtsKeywords } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const selected = activeAtsKeywords.filter((k) => k.selected).map((k) => k.term);
  const firstRole = (data.careerProfile.targetRoles || '').split(/[,，]/)[0]?.trim();

  const [keywords, setKeywords] = useState(firstRole || selected.slice(0, 2).join(' '));
  const [location, setLocation] = useState(data.careerProfile.preferredLocation || 'Hong Kong');
  const [timeRange, setTimeRange] = useState('r1209600');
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
  const chips = [...roleChips, ...selected.slice(0, 8)].filter((v, i, a) => a.indexOf(v) === i);

  const dragHint = (e: React.MouseEvent) => {
    e.preventDefault();
    window.alert(
      isZh
        ? '把這個按鈕拖到瀏覽器的書籤列。之後在 LinkedIn 頁面點擊書籤即可匯入。'
        : 'Drag this button onto your bookmarks bar. Then click the bookmark while on LinkedIn to import.'
    );
  };

  return (
    <div className="rounded-xl border border-indigo-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <span className="rounded-lg bg-indigo-50 p-1.5 text-indigo-600">
            <Linkedin className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {isZh ? 'LinkedIn 職位搜尋（在你的電腦上進行）' : 'LinkedIn job search (runs on your laptop)'}
            </h2>
            <p className="text-xs text-slate-500">
              {isZh
                ? '在你已登入的瀏覽器打開 LinkedIn 搜尋，再用書籤把職位一鍵帶回儀表板並計算 ATS Fit。本站伺服器不會接觸 LinkedIn 或你的搜尋。'
                : 'Opens LinkedIn in your own signed-in browser, then one bookmark click brings the jobs back here with an ATS fit score. This site\'s server never touches LinkedIn or your searches.'}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
          <ShieldCheck className="h-3 w-3" /> {isZh ? '本機' : 'Local'}
        </span>
      </div>

      {chips.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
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

      <div className="mt-3 grid gap-2 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600">
          <div className="mb-1.5 font-semibold text-slate-800">{isZh ? '① 匯入整頁搜尋結果' : '① Import a whole results page'}</div>
          <p className="mb-2">
            {isZh
              ? '在 LinkedIn 搜尋結果頁向下捲動列表，再點此書籤：所有職位會帶回「職位機會」並計算 ATS Fit。'
              : 'On the LinkedIn results page, scroll the list, then click this bookmark: every job comes back into Opportunities with an ATS fit score.'}
          </p>
          <a
            href={searchBookmarklet}
            onClick={dragHint}
            className="inline-flex cursor-grab items-center gap-1 rounded-full bg-indigo-600 px-3 py-1 font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            <Bookmark className="h-3 w-3" />
            {isZh ? 'Career OS：匯入搜尋結果' : 'Career OS: import results'}
          </a>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600">
          <div className="mb-1.5 font-semibold text-slate-800">{isZh ? '② 匯入單一職位（含 JD）' : '② Import one job (with JD)'}</div>
          <p className="mb-2">
            {isZh
              ? '打開某個職位詳情時點此書籤，會連同 JD 文字一起匯入，ATS Fit 更準確。'
              : 'While viewing one job, click this bookmark to import it together with its description for a more accurate ATS fit.'}
          </p>
          <a
            href={jobBookmarklet}
            onClick={dragHint}
            className="inline-flex cursor-grab items-center gap-1 rounded-full bg-indigo-600 px-3 py-1 font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            <Bookmark className="h-3 w-3" />
            {isZh ? 'Career OS：存此職位' : 'Career OS: save this job'}
          </a>
        </div>
      </div>

      <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
        <Laptop className="h-3.5 w-3.5" />
        {isZh
          ? '書籤只適用於電腦瀏覽器。每日自動搜尋可交給你的 AI 巡檢（見「AI 與巡檢」）。'
          : 'Bookmarks work in a laptop browser. For automatic daily search, use your AI patrol (see AI & Patrol).'}
      </p>
    </div>
  );
};
