import { CareerProfile, PatrolSearchConfig, WorkspaceSettings } from '../../types';
import { SHEET_HEADERS, SHEET_TABS, UPDATE_SOURCES } from '../google/sheetsSync';
import { describeSalaryGate } from '../gates/salaryGate';
import { DEFAULT_PATROL_SEARCH } from '../storage/localWorkspace';
import { describeRubric, rubricFor } from '../scoring/rubric';

/**
 * Daily job-search patrol prompt template, for the user's own AI agent
 * (e.g. a ChatGPT scheduled task, Gemini scheduled action, or Claude task).
 *
 * The dashboard fills it from the user's own settings. Nothing personal is
 * hard-coded here; email accounts, recruiter names and portals are entered
 * by the user and stored only in their browser.
 */

export interface PatrolPersonalSources {
  emailAccounts: string;
  chatSources: string;
  portals: string;
  recruiterNames: string;
  companiesToWatch: string;
  /** At a sign-in page: ask the user to sign in, or skip that source and record it. */
  loginBehaviour?: 'ask' | 'skip';
}

export const DEFAULT_PATROL_SOURCES: PatrolPersonalSources = {
  emailAccounts: '',
  chatSources: '',
  portals: 'LinkedIn Jobs Tracker (Applied/Interview)',
  recruiterNames: '',
  companiesToWatch: '',
  loginBehaviour: 'ask'
};

const SOURCES_KEY = 'career_os_v5_patrol_sources';

export function readPatrolSources(): PatrolPersonalSources {
  try {
    const raw = localStorage.getItem(SOURCES_KEY);
    return raw ? { ...DEFAULT_PATROL_SOURCES, ...(JSON.parse(raw) as Partial<PatrolPersonalSources>) } : DEFAULT_PATROL_SOURCES;
  } catch {
    return DEFAULT_PATROL_SOURCES;
  }
}

export function savePatrolSources(next: PatrolPersonalSources): void {
  localStorage.setItem(SOURCES_KEY, JSON.stringify(next));
}

export interface PatrolPromptInput {
  profile: CareerProfile;
  sources: PatrolPersonalSources;
  spreadsheetId: string | null;
  atsKeywords: string[];
  assistant: string;
  statuses?: string[];
  /** Follow-up timing; when missing the follow-up section is left out. */
  settings?: WorkspaceSettings;
  /** The Google account connected to Career OS (the Gmail the patrol can read). */
  accountEmail?: string | null;
}

/** The follow-up section of the patrol prompt, from the user's per-status timing. */
export function buildFollowUpSection(settings: WorkspaceSettings): string {
  const closed = ['Rejected', 'Withdrawn', 'Accepted', 'Offer', 'On Hold'];
  const unit = settings.followUpWorkingDays ? '個工作日' : '日';
  const rules = settings.applicationStatuses
    .filter((st) => !closed.includes(st))
    .map((st) => {
      const r = settings.followUpRules?.find((x) => x.status === st);
      const days = r ? r.afterDays : settings.followUpUrgencyDays.warning || 7;
      return days > 0 ? `${st} 滿 ${days} ${unit}` : '';
    })
    .filter(Boolean);
  if (rules.length === 0) return '';
  const nextDay = settings.followUpWorkingDays ? '下一個工作日' : '明天';
  return `【跟進節奏】
- 只處理 Tracker 中 Next Step Date 空白的進行中申請：距 Last Update ${rules.join('、')}，就在 Next Step 寫具體跟進動作（向誰、經甚麼渠道），Next Step Date 填${nextDay}。
- 不處理：職位已關閉的申請、Fit 為 Low 的申請，以及 Next Step 或 Notes 已寫「不主動跟進」或「合併跟進」的申請。
${settings.rollOverdueFollowUps === false ? '' : `- 已過期的 Next Step Date：若本次巡檢沒有新消息，改為${nextDay}，並在 Next Step 註明「跟進中，未有回覆」。
`}- 只建議跟進，不發訊息。

`;
}

/** "a, b\nc" → ['a', 'b', 'c'] */
export function splitList(v: string | undefined): string[] {
  return String(v ?? '')
    .split(/[\n,，;；]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** One search per line; commas stay inside a search (they are part of OR lists). */
export function splitSearches(v: string | undefined): string[] {
  return String(v ?? '')
    .split(/\n+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** The searches to run: the user's own, else one per target role. */
export function effectiveSearches(profile: CareerProfile): string[] {
  const own = splitSearches(profile.patrolSearch?.keywordGroups);
  if (own.length) return own;
  return splitList(profile.targetRoles).slice(0, 10).map((r) => `"${r.replace(/"/g, '')}"`);
}

/** LinkedIn's f_TPR value for "posted in the last N days". */
export function linkedInTimeRange(days: number): string {
  return `r${Math.max(1, Math.round(days || 14)) * 86400}`;
}

/** Starter lists people can load and then edit. Nothing is used until they save it. */
export const SOURCE_PRESETS: Record<string, { label: string; labelZh: string; agencies: string[]; boards: string[] }> = {
  'hong kong': {
    label: 'Hong Kong',
    labelZh: '香港',
    agencies: ['Michael Page', 'Hays', 'Robert Walters', 'Morgan McKinley', 'Randstad', 'Robert Half', 'Adecco', 'Gravitas', 'PERSOL'],
    boards: ['JobsDB', 'CTgoodjobs', 'Indeed']
  },
  singapore: {
    label: 'Singapore',
    labelZh: '新加坡',
    agencies: ['Michael Page', 'Hays', 'Robert Walters', 'Morgan McKinley', 'Randstad', 'Robert Half', 'Adecco', 'PERSOL Kelly'],
    boards: ['MyCareersFuture', 'JobStreet', 'Indeed']
  },
  'united kingdom': {
    label: 'United Kingdom',
    labelZh: '英國',
    agencies: ['Michael Page', 'Hays', 'Robert Walters', 'Morgan McKinley', 'Randstad', 'Robert Half', 'Harvey Nash'],
    boards: ['Indeed', 'Reed', 'Totaljobs']
  }
};

export function presetForLocation(location: string): (typeof SOURCE_PRESETS)[string] | null {
  const l = location.trim().toLowerCase();
  if (!l) return null;
  if (/hong\s*kong|香港|\bhk\b/.test(l)) return SOURCE_PRESETS['hong kong'];
  if (/singapore|新加坡/.test(l)) return SOURCE_PRESETS.singapore;
  if (/united kingdom|\buk\b|london|england/.test(l)) return SOURCE_PRESETS['united kingdom'];
  return null;
}

const or = (v: string | undefined, fallback: string) => (v && v.trim() ? v.trim() : fallback);

export function buildPatrolPrompt({ profile, sources, spreadsheetId, atsKeywords, assistant, statuses: statusList, settings, accountEmail }: PatrolPromptInput): string {
  const statuses = (statusList?.length ? statusList : ['Applied', 'Screening', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn']).join(' / ');
  const g = profile.patrolGates;
  const location = or(profile.preferredLocation, 'Hong Kong');
  const search: PatrolSearchConfig = { ...DEFAULT_PATROL_SEARCH, ...(profile.patrolSearch ?? {}) };
  const days = g.maxDaysPosted || 14;
  const searches = effectiveSearches(profile);
  const perGroup = Math.max(10, search.resultsPerGroup || 50);
  const agencies = splitList(search.agencySites);
  const companies = splitList(search.companySites);
  const boards = splitList(search.jobBoards);
  const sourceLines = [
    searches.length
      ? `- LinkedIn（主要來源）：地點 ${location}、最近 ${days} 日（f_TPR=${linkedInTimeRange(days)}）${g.permanentOnly ? '、Full-time' : ''}。以下每組關鍵字各搜一次，每組最少看 ${perGroup} 個結果（約首 ${Math.ceil(perGroup / 25)} 頁）：\n${searches.map((q, i) => `  ${i + 1}. ${q}`).join('\n')}`
      : '- LinkedIn：<先在 Career OS 設定目標職位或搜尋關鍵字 / set target roles or searches in Career OS first>',
    agencies.length
      ? `- 顧問公司網站：${agencies.join('、')}。在其${location}網站職位搜尋用上面的關鍵字，只看 ${days} 日內刊登。`
      : '',
    companies.length
      ? `- 公司官網：${companies.join('、')}。用官網職位搜尋（不少使用 Workday、SuccessFactors），關鍵字同上。`
      : '',
    boards.length ? `- 其他求職網站：${boards.join('、')}。關鍵字同上，只看 ${days} 日內刊登。` : '',
    search.webSearchSupplement
      ? `- WebSearch 只作補充，例如 site:myworkdayjobs.com "${location}" ${searches[0] ?? '"<keyword>"'}。不要以一般網頁搜尋結果代替以上來源。`
      : '- 不使用一般網頁搜尋。'
  ].filter(Boolean);
  const sourceList = sourceLines.join('\n');
  const extraTiers = (g.extraSalaryTiers ?? []).length > 0;
  const allTiersNote = extraTiers ? '（符合任何一個組合即可）' : '';
  const ask = (sources.loginBehaviour ?? 'ask') === 'ask';
  const loginLine = ask
    ? '遇登入頁或存取權限不足，暫停該來源並請使用者登入／授權；使用者未回應則記入 Not Checked，繼續其他來源。'
    : '遇登入頁或存取權限不足即停止該來源，記入 Not Checked 及原因，繼續其他來源。';
  const loginShort = ask ? '遇登入或頁面無法載入即請使用者登入，不繞過驗證。' : '遇登入或頁面無法載入即停止該來源並記錄，不繞過驗證。';
  const followUpSection = settings ? buildFollowUpSection(settings) : '';
  const questionSection = `【面試題庫】
- ${SHEET_TABS.interviews} 分頁的 Notes / Feedback 有新內容，而題目未在 ${SHEET_TABS.questions} 時，把對方問的每條問題追加到 ${SHEET_TABS.questions}（${SHEET_HEADERS.questions.join(' | ')}）。
- Added At 用 yyyy-mm-dd；ID 留空（Career OS 會自動編號）；Type 只用 Experience／Situational／Behavioural／HR／Motivation／Technical；Assessment 只用 Good／OK／Needs work／Not recorded；Source 寫「Interview notes <Interviews 的 ID> (<面試日期>)」。
- 只根據筆記內容，不虛構題目或答法；同一 Source 加同一 Question 已存在就跳過。寫入後讀回確認。

`;
  const rubric = rubricFor(profile, true);
  const scoringSection = `【To Apply 評分（1–5）】
- 每個新加入 ${SHEET_TABS.toApply} 的職位，及 Score 仍空白、Decision 仍空白的職位，都要在 Score 填 1–5 整數，在 Score Reason 寫一句理由（職能、職級、缺口、未知項）。不改 Decision。
- 準則：${describeRubric(rubric)}。
${rubric.unknownPayMax !== null ? `- 薪酬或年假未知時最高 ${rubric.unknownPayMax} 分。\n` : ''}- 可參考 ATS Fit 分數，但以上述準則為準。低於 ${rubric.recommendFrom} 分在報告標明「不建議申請」。

`;
  const sheet = spreadsheetId ?? '<連接 Google 後自動填入 / filled in after you connect Google>';
  const browserLine =
    assistant === 'chatgpt'
      ? '優先使用 ChatGPT 內置 browser / agent（如本次排程具備且已連接）；若沒有結果，用 Chrome browser。兩者均不可用則不得假裝檢查，列為 Not Checked。'
      : assistant === 'gemini'
        ? '使用 Gemini 可用的 Google 擴充功能（Gmail / Drive / Sheets）及瀏覽功能；不可用的來源不得假裝檢查，列為 Not Checked。'
        : assistant === 'claude'
          ? '使用 Claude 已連接的 connectors（Gmail / Google Drive / Sheets）及瀏覽器工具；不可用的來源不得假裝檢查，列為 Not Checked。'
          : '只使用你實際具備的瀏覽器 / connector 工具；不可用的來源不得假裝檢查，列為 Not Checked。';

  return `每日求職狀態巡檢及職位推薦（${location}）。以使用者最新 CV、LinkedIn profile（若可讀取已連接/公開頁面）及近期職涯資料作為基準，建立/更新 ATS keyword mapping，推薦高匹配職位並自主更新 Google Sheet Tracker。不得假設可存取未提供的 CV/LinkedIn；若不可讀，使用可用的既有職涯資料，明確標示缺失及不作虛構。

【安全及執行限制】
- 僅查看，不輸入密碼、不發訊息、不提交任何申請、不點擊送出/提交/付款等操作；${loginLine}
- 不開啟個人/銀行/帳單郵件及個人對話。郵件只搜尋求職相關內容。
- ${browserLine}
- Google Sheet ID: ${sheet}。任何寫入前先讀最新值，寫入後讀回核對；只修改本任務授權欄位。

【資料巡檢】
0) 自動建立搜尋名單（不需使用者手填）：先讀 ${SHEET_TABS.tracker} 及 ${SHEET_TABS.toApply} 的 Company、Contact、Agency 欄，以及 ${SHEET_TABS.updates} 近 60 日的 From，整理出要留意的公司、recruiter、獵頭公司及其電郵網域${sources.companiesToWatch.trim() || sources.recruiterNames.trim() ? `；另加使用者補充：${[sources.companiesToWatch.trim(), sources.recruiterNames.trim()].filter(Boolean).join('、')}` : ''}。之後各步驟都用這份名單搜尋。
1) 求職郵件（收件匣及 Sent）：${or(sources.emailAccounts, accountEmail ? `${accountEmail}（連接 Career OS 的 Gmail）` : '你可讀取的 Gmail')}。使用者可能把其他郵箱（第二個 Gmail、Outlook、公司或學校電郵）自動轉寄到這個 Gmail：轉寄郵件一樣要檢查，以原寄件人及原收件郵箱為準。搜尋第 0 步名單內的公司、recruiter 及網域，加上 interview、application、unfortunately、regret、invitation、offer、assessment 等求職關鍵字；名單以外但明顯是求職相關的新寄件人（獵頭、HR、ATS 系統如 Workday／SuccessFactors／Greenhouse）亦要納入，並在報告列出新發現的寄件人。核對近14日已傳送 CV 的收件人、公司、職位、日期及退信狀態。
2) 訊息：${or(sources.chatSources, 'WhatsApp／WeChat 等無法自動讀取，略過（使用者會用 Career OS 的分享功能加入）')}${sources.chatSources.trim() ? '：只搜尋第 0 步名單內的 recruiter／公司對話，只讀取求職相關訊息。' : '。'}
3) 求職平台：${or(sources.portals, 'LinkedIn Jobs Tracker (Applied/Interview)')}。
4) 平台通知郵件（毋須登入平台，亦適用於無法登入 LinkedIn 的排程 AI）：在同一郵箱搜尋 LinkedIn（寄件人含 linkedin.com，例如 jobs-noreply、messages-noreply、inmail-hit-reply）及其他求職網站的通知，讀取「申請已遞交／已被查看／狀態更新」、recruiter 訊息或 InMail 提醒，按公司及職位配對 Tracker；不能確定是哪個申請就把 Matched ID 留空，交由使用者確認。通知只有摘要時照摘要記錄，不猜測全文。
${loginShort}

【職位搜尋及 ATS 評估】
- 搜尋${location}、最近 ${days} 日發布${g.permanentOnly ? '、永久' : ''}職位。
- 方向：${or(profile.targetRoles, '<目標職位 / target roles>')}${profile.headline ? `；個人定位：${profile.headline}` : ''}。
- 候選人 ATS keywords：${atsKeywords.length ? atsKeywords.join('、') : '<先在 Career OS 上傳 CV 以產生 / upload a CV in Career OS first>'}。
- Salary gate：${describeSalaryGate(g, true, settings?.currency ?? '')}${allTiersNote}。薪酬或年假未公開，標示未知，不自行推算或當已符合門檻；可列作待判斷而非合格推薦。
- 排除職稱：${or(g.excludedTitles, '—')}。排除公司：${or(g.excludedCompanies, '—')}。排除條件：${or(g.excludedConditions, '—')}。逐職位判斷，不要一概排除整類公司。已在 Tracker 或 To Apply 的同/近同職位去重。
- ATS Fit：基於 CV/profile 與 JD 的實際詞彙逐項比對（職責、工具/控制框架、監管、跨部門、年資/職級、地區/語言、薪酬/年假）。計算 0–100 fit score，明確區分已具備、可轉移、缺口；不為迎合 ATS 捏造技能/經歷。高匹配（≥75/100）優先列入 To Apply。每個候選列出 JD 原文 ATS keywords、CV 已有對應詞、需補強/缺失詞、Fit rationale、監管/同業基準標籤及來源連結。

【職位來源清單（每次必掃）】
${sourceList}
- 遇登入頁、驗證或封鎖：記入 Not Checked，不繞過；其他來源照常掃描。

【掃描覆蓋紀錄】
- Patrol Log 的 Checked 欄逐個來源寫掃描數字，例如「LinkedIn ${searches.length} 組／看了 N 個／合資格 N」「<顧問公司> 看了 N 個／合資格 N」。
- 報告列出：掃描總數、去重後新職位數、因排除條件剔除數（按原因：職稱／公司／條件／薪酬門檻／非永久／已在 Tracker 或 To Apply）、加入 To Apply 數。

【Google Sheet 寫入】
Career OS Sheet 分頁（由 Career OS 建立；寫入前先讀第 1 列表頭，按表頭名稱寫入，不假設欄位/列號；不要改動 Dashboard 及隱藏的 _CareerOS 分頁；Tracker 的 Days Since Update 是公式欄，留空不寫）：
- ${SHEET_TABS.toApply}（${SHEET_HEADERS.toApply.join(' | ')}）：新推薦職位在末列追加。ID 留空（Career OS 會自動編號）；Priority 用 High（Fit ≥75）/Medium（55–74）/Low；Fit 填 0–100 數字；Gap / Note 寫缺口 keywords、薪酬/年假是否未知及來源標籤；Decision 留空；Score 及 Score Reason 按【To Apply 評分】填寫；Bonus / Commission 只寫 JD 明確提及的 bonus、gratuity、commission、13 個月薪等，沒有提及就留空。已存在同公司+同職位的列不要重複加入。
- ${SHEET_TABS.updates}（${SHEET_HEADERS.updates.join(' | ')}）：每個新發現的求職動態（郵件、訊息、平台狀態）追加一列。ID 留空；Received 用 yyyy-mm-dd；Source 用 ${UPDATE_SOURCES.join(' / ')}；Company、Role 照原文；Suggested Status 只可用：${statuses}；Matched ID 填 Tracker 內對應申請的 ID（不確定就留空）；Review 填 New；Excerpt 只寫與求職相關的 1–3 句摘要，不貼個人資料。同一封郵件不要重複加入。
- ${SHEET_TABS.tracker}（${SHEET_HEADERS.tracker.join(' | ')}）：只在有明確證據時更新現有列的 Status、Next Step、Next Step Date、Last Update（yyyy-mm-dd）及 Notes（註明來源）；新申請（例如郵件確認已申請但 Tracker 沒有）可追加一列，ID 留空。3 日內有面試時把 Next Step 設為面試準備並填日期。經顧問公司的申請在 Agency 寫顧問公司名；申請結束（Rejected／Withdrawn）時在 Close Reason 寫原因（例如 公司拒絕、職位關閉、退信、自己撤回）。
- ${SHEET_TABS.interviews}（${SHEET_HEADERS.interviews.join(' | ')}）：新面試邀請追加一列，Application ID 填 Tracker ID，Date 用 yyyy-mm-dd HH:mm。
- ${SHEET_TABS.history}（${SHEET_HEADERS.history.join(' | ')}）：每次 Status 改動追加一列，Source 寫 AI Patrol + 證據來源。
- 只有有變動才寫；日期一律 yyyy-mm-dd 純文字。來源及判斷標籤使用 [已驗證：郵件/訊息/Portal]、[公開推論]、[待確認假設]。
- 不得在無相應 Sheets/browser 寫入工具、權限或環境時宣稱更新成功；可先整理候選及建議更新，並在報告標明未寫入。

${scoringSection}${followUpSection}${questionSection}【巡檢紀錄】
最後一步，在 ${SHEET_TABS.patrol} 分頁 append 一列並讀回確認：Run At（${location} 時間 yyyy-mm-dd HH:mm，純文字）| Result（完整/不完整/失敗）| Checked | Not Checked（未檢查來源及原因；無則 —）| Changes（本次寫入改動列數）| Summary。全部資料來源均實際檢查方可「完整」；任一來源未檢查即「不完整」；Sheet 讀取或寫入失敗即「失敗」。只 append 不修改舊列；若無法 append，在報告明示。

【報告】
- High-level summary：新增職位數、優先推薦數、更新列數、巡檢完整度、阻礙。
- 掃描覆蓋：各來源掃描數、去重後新職位數、按原因剔除數、加入 To Apply 數；Not Checked 來源及原因。
- 推薦列表：Company | Job Title | Score（1–5）| Fit score | 薪酬/年假 | ATS keyword gaps | Regulatory/peer benchmarks | Link | Tracker action。
- 狀態變更表：ID | Company | 舊→新 Status | Source | Next Step。
- 若無變化，簡報「本次巡檢無狀態變化」及 Dashboard 的 Total／Active／Interviewing 數值；仍完成 Patrol Log。`;
}
