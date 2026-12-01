/**
 * Stored values stay in English (they are what the Google Sheet and AI prompts use).
 * This only changes what a 繁中 reader sees on screen.
 */
const ZH: Record<string, string> = {
  // application statuses
  Applied: '已申請',
  Viewed: '已被查看',
  Screening: '篩選中',
  Interviewing: '面試中',
  Offer: 'Offer',
  Accepted: '已接受',
  Rejected: '不獲取錄',
  Withdrawn: '已撤回',
  'On Hold': '暫停',
  // opportunity statuses
  Evaluating: '考慮中',
  Interested: '已收藏',
  Archived: '已略過',
  // job types
  Permanent: '長工',
  Contract: '合約',
  Secondment: '借調',
  'Advisory / Fractional': '顧問 / 兼職',
  // sources / channels / methods
  'Company Website': '公司網站',
  'Recruiter Outreach': '獵頭聯絡',
  Referral: '內部推薦',
  Other: '其他',
  Direct: '直接申請',
  'Recruiter Referral': '獵頭推薦',
  'Internal Referral': '內部推薦',
  'Job Board': '求職網站',
  Email: '電郵',
  'LinkedIn Easy Apply': 'LinkedIn 快速申請',
  'Recruiter Portal': '獵頭平台',
  'Manual Input': '手動輸入',
  // action types / statuses
  'Follow Up': '跟進',
  'Prepare CV': '準備 CV',
  'Submit Application': '遞交申請',
  'Interview Prep': '面試準備',
  'Thank You Note': '感謝信',
  'Recruiter Reply': '回覆獵頭',
  'Research Company': '研究公司',
  Pending: '待辦',
  Completed: '已完成',
  Snoozed: '稍後',
  // interviews
  Scheduled: '已安排',
  Rescheduled: '已改期',
  Cancelled: '已取消',
  Passed: '通過'
};

export function label(value: string | undefined, zh: boolean): string {
  if (!value) return '';
  return zh ? ZH[value] ?? value : value;
}
