import { CareerProfile } from '../../types';
import { SHEET_HEADERS, SHEET_TABS, UPDATE_SOURCES } from '../google/sheetsSync';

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
}

export const DEFAULT_PATROL_SOURCES: PatrolPersonalSources = {
  emailAccounts: '',
  chatSources: '',
  portals: 'LinkedIn Jobs Tracker (Applied/Interview)',
  recruiterNames: '',
  companiesToWatch: ''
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
}

const or = (v: string | undefined, fallback: string) => (v && v.trim() ? v.trim() : fallback);

export function buildPatrolPrompt({ profile, sources, spreadsheetId, atsKeywords, assistant, statuses: statusList }: PatrolPromptInput): string {
  const statuses = (statusList?.length ? statusList : ['Applied', 'Screening', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn']).join(' / ');
  const g = profile.patrolGates;
  const location = or(profile.preferredLocation, 'Hong Kong');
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
- 僅查看，不輸入密碼、不發訊息、不提交任何申請、不點擊送出/提交/付款等操作；遇登入頁或存取權限不足即停止該來源並記錄。
- 不開啟個人/銀行/帳單郵件及個人對話。郵件只搜尋求職相關內容。
- ${browserLine}
- Google Sheet ID: ${sheet}。任何寫入前先讀最新值，寫入後讀回核對；只修改本任務授權欄位。

【資料巡檢】
1) 求職郵件（收件匣及 Sent）：${or(sources.emailAccounts, '<填寫你的求職電郵帳戶 / add your job-search email accounts>')}。搜尋公司名${sources.companiesToWatch.trim() ? `（${sources.companiesToWatch.trim()}）` : ''}、interview、application、unfortunately、regret、invitation、recruiter 名等求職關鍵字；核對近14日已傳送 CV 的收件人、公司、職位、日期及退信狀態。
2) 訊息：${or(sources.chatSources, '（未設定，略過 / not set, skip）')}${sources.recruiterNames.trim() ? `：只搜尋已知 recruiter/公司對話（${sources.recruiterNames.trim()}），只讀取求職相關訊息。` : '。'}
3) 求職平台：${or(sources.portals, 'LinkedIn Jobs Tracker (Applied/Interview)')}。
遇登入或頁面無法載入即停止，不繞過驗證。

【職位搜尋及 ATS 評估】
- 搜尋${location}、最近 ${g.maxDaysPosted || 14} 日發布${g.permanentOnly ? '、永久' : ''}職位。
- 方向：${or(profile.targetRoles, '<目標職位 / target roles>')}${profile.headline ? `；個人定位：${profile.headline}` : ''}。
- 候選人 ATS keywords：${atsKeywords.length ? atsKeywords.join('、') : '<先在 Career OS 上傳 CV 以產生 / upload a CV in Career OS first>'}。
- Salary gate：${g.minSalaryHkd ? `月薪 ≥ ${g.minSalaryHkd}` : '未設定'}${g.minAnnualLeaveDays ? `；年假 ≥ ${g.minAnnualLeaveDays} 日` : ''}。薪酬或年假未公開，標示未知，不自行推算或當已符合門檻；可列作待判斷而非合格推薦。
- 排除職稱：${or(g.excludedTitles, '—')}。排除公司：${or(g.excludedCompanies, '—')}。排除條件：${or(g.excludedConditions, '—')}。逐職位判斷，不要一概排除整類公司。已在 Tracker 或 To Apply 的同/近同職位去重。
- ATS Fit：基於 CV/profile 與 JD 的實際詞彙逐項比對（職責、工具/控制框架、監管、跨部門、年資/職級、地區/語言、薪酬/年假）。計算 0–100 fit score，明確區分已具備、可轉移、缺口；不為迎合 ATS 捏造技能/經歷。高匹配（≥75/100）優先列入 To Apply。每個候選列出 JD 原文 ATS keywords、CV 已有對應詞、需補強/缺失詞、Fit rationale、監管/同業基準標籤及來源連結。

【Google Sheet 寫入】
Career OS Sheet 分頁（由 Career OS 建立；寫入前先讀第 1 列表頭，按表頭名稱寫入，不假設欄位/列號；不要改動 Dashboard 及隱藏的 _CareerOS 分頁；Tracker 的 Days Since Update 是公式欄，留空不寫）：
- ${SHEET_TABS.toApply}（${SHEET_HEADERS.toApply.join(' | ')}）：新推薦職位在末列追加。ID 留空（Career OS 會自動編號）；Priority 用 High（Fit ≥75）/Medium（55–74）/Low；Fit 填 0–100 數字；Gap / Note 寫缺口 keywords、薪酬/年假是否未知及來源標籤；Decision 留空。已存在同公司+同職位的列不要重複加入。
- ${SHEET_TABS.updates}（${SHEET_HEADERS.updates.join(' | ')}）：每個新發現的求職動態（郵件、訊息、平台狀態）追加一列。ID 留空；Received 用 yyyy-mm-dd；Source 用 ${UPDATE_SOURCES.join(' / ')}；Company、Role 照原文；Suggested Status 只可用：${statuses}；Matched ID 填 Tracker 內對應申請的 ID（不確定就留空）；Review 填 New；Excerpt 只寫與求職相關的 1–3 句摘要，不貼個人資料。同一封郵件不要重複加入。
- ${SHEET_TABS.tracker}（${SHEET_HEADERS.tracker.join(' | ')}）：只在有明確證據時更新現有列的 Status、Next Step、Next Step Date、Last Update（yyyy-mm-dd）及 Notes（註明來源）；新申請（例如郵件確認已申請但 Tracker 沒有）可追加一列，ID 留空。3 日內有面試時把 Next Step 設為面試準備並填日期。
- ${SHEET_TABS.interviews}（${SHEET_HEADERS.interviews.join(' | ')}）：新面試邀請追加一列，Application ID 填 Tracker ID，Date 用 yyyy-mm-dd HH:mm。
- ${SHEET_TABS.history}（${SHEET_HEADERS.history.join(' | ')}）：每次 Status 改動追加一列，Source 寫 AI Patrol + 證據來源。
- 只有有變動才寫；日期一律 yyyy-mm-dd 純文字。來源及判斷標籤使用 [已驗證：郵件/訊息/Portal]、[公開推論]、[待確認假設]。
- 不得在無相應 Sheets/browser 寫入工具、權限或環境時宣稱更新成功；可先整理候選及建議更新，並在報告標明未寫入。

【巡檢紀錄】
最後一步，在 ${SHEET_TABS.patrol} 分頁 append 一列並讀回確認：Run At（${location} 時間 yyyy-mm-dd HH:mm，純文字）| Result（完整/不完整/失敗）| Checked | Not Checked（未檢查來源及原因；無則 —）| Changes（本次寫入改動列數）| Summary。只 append 不修改舊列。

【報告】
- High-level summary：新增職位數、優先推薦數、更新列數、巡檢完整度、阻礙。
- 推薦列表：Company | Job Title | Fit score | 薪酬/年假 | ATS keyword gaps | Regulatory/peer benchmarks | Link | Tracker action。
- 狀態變更表：ID | Company | 舊→新 Status | Source | Next Step。
- 若無變化，簡報「本次巡檢無狀態變化」；仍完成 Patrol Log。`;
}
