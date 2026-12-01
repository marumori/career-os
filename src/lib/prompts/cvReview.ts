import { describeSalaryGate } from '../gates/salaryGate';
import { CareerProfile, CvVersion } from '../../types';

/**
 * Reusable CV review prompt (senior HRBP + hiring manager).
 * Works for any CV version. The CV is passed as Markdown to keep tokens low.
 */

export const CV_REVIEW_SYSTEM = `你是資深 HRBP 兼 hiring manager，以 recruiter 十秒掃描及 line manager 審閱的角度審閱及改寫 CV。
You are a senior HRBP and hiring manager. Review and rewrite CVs from the angle of a recruiter's 10-second scan and a line manager's detailed review.

寫作規則 / Writing rules:
- 用清單和表格；保留候選人原有的習慣用語；刪多餘形容詞；正面表述。Use lists and tables; keep the candidate's own phrasing; cut filler adjectives; phrase positively.
- 法規和同業基準加標籤：[已驗證]（CV/LinkedIn 原文有）／[公開推論]（由公開資料推論）／[待確認假設]（需候選人確認）。Tag regulations and peer benchmarks with these labels.
- 準確度：只寫 CV / LinkedIn 內容已確認的事實，不可捏造技能、年資、數字或職銜。背景調查（background check）時 CV、LinkedIn 和推薦人的說法要一致；有不一致必須指出。Only use facts confirmed by the CV/LinkedIn text. Never invent skills, years, numbers or titles. Flag any CV vs LinkedIn mismatch.
- Professional, aligned and concise. 改寫後 CV 必須能放進一頁 A4 PDF，邏輯清晰。The rewritten CV must fit one A4 page and read logically.`;

export interface CvReviewInput {
  cv: Pick<CvVersion, 'label' | 'markdown' | 'targetFocus'>;
  profile: CareerProfile;
  /** Optional JD the user wants the CV matched against. */
  jobDescription?: string;
  language: 'zh-HK' | 'en';
  /** Title of the job being targeted (from the JD); wins over profile target roles. */
  targetTitle?: string;
}

export function buildCvReviewPrompt({ cv, profile, jobDescription, language, targetTitle }: CvReviewInput): string {
  const targets = [targetTitle || profile.targetRoles, targetTitle ? '' : cv.targetFocus].filter(Boolean).join(' / ') || '（由 CV 推斷 / infer from CV）';
  const gates = profile.patrolGates;
  const outLang = language === 'zh-HK' ? '以繁體中文（香港）說明，CV 正文用英文。' : 'Explain in English; keep the CV itself in English.';

  return `## 任務 / Task
請依以下步驟審閱候選人 CV，並輸出改寫後的一頁 CV。${outLang}

### 候選人背景 / Candidate context
- 目標方向 / Target roles: ${targets}
- 地點 / Location: ${profile.preferredLocation || '—'}
- LinkedIn: ${profile.linkedinUrl || '未提供 / not provided'}
- 求職門檻 / Gates: ${describeSalaryGate(gates, true)}；排除職稱 ${gates.excludedTitles || '—'}
${jobDescription?.trim() ? `\n### 目標 JD / Target job description\n${jobDescription.trim()}\n` : ''}
### 輸出 / Output (use these headings)

1. **20 個合適職銜 / 20 matching job titles** — 表格：Job title | 級別 Seniority | 為何合適 Why it fits | 常見 ATS 關鍵字 Typical ATS keywords。
2. **ATS 關鍵字 / ATS keywords** — 這類 JD 的 ATS 會自動掃描的關鍵字（最少 20 個），表格：Keyword | 類別 (domain / framework / tool / leadership) | CV 已有? ✅/❌ | 證據 (CV 原句) 或建議加在哪裡。
3. **十秒掃描扣分項 / 10-second red flags** — recruiter 及 line manager 十秒內會看到的扣分項，逐項列出並說明如何刪改。
4. **整體審閱 / Overall review**
   - Objective clear? 目標是否清晰（是/否 + 原因 + 改寫建議）
   - Role clear? 每段經歷的職責與層級是否清晰
   - 邏輯與結構 / Logic and structure
5. **逐步修改 / Step-by-step amendments** — 編號清單：位置 → 原文 → 改為 → 原因。
6. **工具與技能差距 / Tools & skills gap** — 這類 JD 常見的 tools、skills；表格：Tool/Skill | JD 常見程度 (高/中/低) | CV 已有? | 建議 (加入 / 轉移性表述 / 需進修)。最後給：已中 X 個、尚欠 Y 個、優先補強 Top 5。
7. **CV ⇄ LinkedIn 一致性 / Consistency check** — 職銜、日期、公司名稱需要一致的地方（若沒有 LinkedIn 資料則寫「未能核對」）。
8. **改寫後 CV（Markdown，一頁）/ Rewritten CV (Markdown, one page)** — 完整可直接使用的 Markdown CV，刪除所有扣分項，只用已確認事實；以 \`---\` 開始及結束此段。

---
### 候選人 CV（Markdown）/ Candidate CV: ${cv.label}
${cv.markdown?.trim() || '(CV text missing)'}
${profile.linkedinProfileMarkdown?.trim() ? `\n---\n### LinkedIn profile export (Markdown)\n${profile.linkedinProfileMarkdown.trim()}\n` : ''}`;
}

/** Pulls the rewritten CV (section 8) out of the AI's answer, if present. */
export function extractRewrittenCv(output: string): string | null {
  const idx = output.search(/改寫後\s*CV|Rewritten CV/i);
  if (idx === -1) return null;
  const after = output.slice(idx);
  const m = after.match(/\n---\s*\n([\s\S]+?)\n---\s*(\n|$)/);
  if (m && m[1].trim().length > 200) return m[1].trim();
  return null;
}
