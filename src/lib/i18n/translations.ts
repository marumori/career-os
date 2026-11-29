import { Language, ModuleId } from '../../types';

export interface Translations {
  appName: string;
  tagline: string;
  navSections: {
    start: string;
    find: string;
    track: string;
    profile: string;
    setup: string;
  };
  modules: Record<ModuleId, string>;
  mobileMore: string;
  workspaceStatus: {
    title: string;
    localMode: string;
    googleSheets: string;
    googleDrive: string;
    notConnected: string;
    lastRefresh: string;
  };
  localWarning: {
    title: string;
    body: string;
    badge: string;
  };
  common: {
    refresh: string;
    refreshing: string;
    add: string;
    save: string;
    cancel: string;
    edit: string;
    delete: string;
    confirmDelete: string;
    searchPlaceholder: string;
    emptyTitle: string;
    emptyDesc: string;
    loading: string;
    errorTitle: string;
    retry: string;
    notes: string;
    status: string;
    actions: string;
    all: string;
    phasePlanned: string;
  };
  overview: {
    title: string;
    subtitle: string;
    totalOpportunities: string;
    activeApplications: string;
    overdueActions: string;
    auditEvents: string;
    recentActions: string;
    quickStartTitle: string;
    quickStartDesc: string;
  };
  opportunities: {
    title: string;
    subtitle: string;
    newItem: string;
    company: string;
    jobTitle: string;
    type: string;
    source: string;
    location: string;
    salary: string;
    reqId: string;
    url: string;
    convertToApp: string;
    convertConfirm: string;
    linkedApp: string;
    ruleHint: string;
  };
  applications: {
    title: string;
    subtitle: string;
    newItem: string;
    company: string;
    jobTitle: string;
    appliedDate: string;
    channel: string;
    method: string;
    evidenceSource: string;
    lastActivity: string;
    updatedAt: string;
    urgency: string;
    urgencyNormal: string;
    urgencyWarning: string;
    urgencyUrgent: string;
    daysSinceActivity: string;
    linkedOpp: string;
  };
  actions: {
    title: string;
    subtitle: string;
    newItem: string;
    actionTitle: string;
    actionType: string;
    dueDate: string;
    priority: string;
    linkedRecord: string;
    overdue: string;
    markDone: string;
    reopen: string;
    snooze: string;
  };
  settings: {
    title: string;
    subtitle: string;
    language: string;
    timezone: string;
    currency: string;
    dateFormat: string;
    urgencyWarningDays: string;
    urgencyUrgentDays: string;
    saved: string;
    dataManagement: string;
    exportJson: string;
    exportDesc: string;
  };
  audit: {
    title: string;
    subtitle: string;
    empty: string;
  };
}

export const TRANSLATIONS: Record<Language, Translations> = {
  'zh-HK': {
    appName: 'Career OS',
    tagline: '私人職涯工作空間',
    navSections: {
      start: '開始',
      find: '① 找職位',
      track: '② 申請與跟進',
      profile: '我的資料',
      setup: '連接與設定'
    },
    modules: {
      overview: '首頁',
      opportunities: '職位',
      applications: '申請追蹤',
      actions: '待辦跟進',
      interviews: '面試管理',
      contacts: '聯絡人',
      career: '個人職涯與 CV',
      'cv-review': 'CV 審閱',
      ai: 'AI 與每日巡檢',
      insights: '統計分析',
      evidence: '求職動態',
      integrations: 'Google 與同步',
      'sync-audit': '審計紀錄',
      settings: '設定'
    },
    mobileMore: '更多',
    workspaceStatus: {
      title: 'Workspace 狀態',
      localMode: 'Local Workspace',
      googleSheets: 'Google Sheets',
      googleDrive: 'Google Drive',
      notConnected: '未連接',
      lastRefresh: '最後讀取'
    },
    localWarning: {
      title: 'Local Workspace 離線暫存模式',
      body: '資料目前僅儲存在本機瀏覽器，不會自動同步至其他裝置。清除瀏覽器資料可能導致紀錄遺失；連接你自己的 Google Sheets 即可在手機及電腦同步並備份；本站伺服器不會儲存任何資料。',
      badge: 'Zero-Custody'
    },
    common: {
      refresh: '重新整理',
      refreshing: '讀取中...',
      add: '新增',
      save: '儲存',
      cancel: '取消',
      edit: '編輯',
      delete: '刪除',
      confirmDelete: '確定要軟刪除此紀錄？原始 Record ID 將被保留且不會重用。',
      searchPlaceholder: '搜尋公司、職位或 ID...',
      emptyTitle: '暫無紀錄',
      emptyDesc: '點擊右上角按鈕新增第一筆資料。',
      loading: '正在讀取資料...',
      errorTitle: '資料操作發生錯誤',
      retry: '重試',
      notes: '備註',
      status: '狀態',
      actions: '操作',
      all: '全部',
      phasePlanned: '此模組預定於後續 Phase 實作'
    },
    overview: {
      title: '求職總覽',
      subtitle: '掌握職位機會、正式申請與跟進行動。',
      totalOpportunities: '職位機會 (OPP)',
      activeApplications: '正式申請 (APP)',
      overdueActions: '逾期跟進 (ACT)',
      auditEvents: '審計事件 (AUD)',
      recentActions: '即將到期 / 逾期的行動',
      quickStartTitle: '快速開始',
      quickStartDesc: '所有核心紀錄皆使用獨立 Record ID（OPP / APP / ACT）並遵循 Zero-Custody 原則。'
    },
    opportunities: {
      title: '職位機會 (Opportunities)',
      subtitle: '收集值得考慮的職位。保存機會不會自動建立正式申請。',
      newItem: '新增機會',
      company: '公司名稱',
      jobTitle: '職位名稱',
      type: '職位類型',
      source: '來源渠道',
      location: '地點',
      salary: '薪酬範圍 (HKD / 月)',
      reqId: 'Requisition ID (選填)',
      url: '職位連結 (選填)',
      convertToApp: '確認已提交申請',
      convertConfirm: '確認你已在外部正式提交此職位申請？系統將建立一筆獨立的 APP 紀錄並連結此 OPP。',
      linkedApp: '已連結申請',
      ruleHint: '規則：Opportunity ≠ Application，僅在確認正式提交申請後才建立 Application。'
    },
    applications: {
      title: '正式申請 (Applications)',
      subtitle: '管理已正式提交的申請。申請渠道、方法與證據來源獨立紀錄。',
      newItem: '新增申請',
      company: '公司名稱',
      jobTitle: '職位名稱',
      appliedDate: '正式申請日期',
      channel: '申請渠道 (Channel)',
      method: '申請方法 (Method)',
      evidenceSource: '證據來源 (Evidence Source)',
      lastActivity: '最後實質活動',
      updatedAt: '資料修改時間',
      urgency: '跟進緊急度',
      urgencyNormal: '正常',
      urgencyWarning: '需留意',
      urgencyUrgent: '急需跟進',
      daysSinceActivity: '天前活動',
      linkedOpp: '關聯機會 ID (選填)'
    },
    actions: {
      title: '待辦跟進 (My Actions)',
      subtitle: '管理具體求職任務與到期日（與 Application Urgency 分開計算）。',
      newItem: '新增行動',
      actionTitle: '行動內容',
      actionType: '行動類型',
      dueDate: '到期日',
      priority: '優先次序',
      linkedRecord: '關聯紀錄 ID (APP / OPP)',
      overdue: '已逾期',
      markDone: '完成',
      reopen: '重開',
      snooze: '延後 2 天'
    },
    settings: {
      title: '系統設定',
      subtitle: 'Configuration over Code — 自訂語言、時區、貨幣與跟進門檻。',
      language: '顯示語言',
      timezone: '時區',
      currency: '預設貨幣',
      dateFormat: '日期格式',
      urgencyWarningDays: 'Application 需留意門檻 (天)',
      urgencyUrgentDays: 'Application 急需跟進門檻 (天)',
      saved: '設定已儲存並寫入 Audit Log。',
      dataManagement: '資料管理 (Local Workspace)',
      exportJson: '匯出 JSON 快照',
      exportDesc: '主動匯出本機 Workspace 完整資料作備份（將記錄一筆 EXPORT 審計事件）。'
    },
    audit: {
      title: '審計紀錄 (Sync & Audit Log)',
      subtitle: '記錄所有實際資料讀取、新增、修改、軟刪除、手動 Refresh 與匯出操作。純頁面切換不會寫入紀錄。',
      empty: '暫無審計事件。'
    }
  },
  en: {
    appName: 'Career OS',
    tagline: 'Private Personal Career Workspace',
    navSections: {
      start: 'START',
      find: '① FIND JOBS',
      track: '② APPLY & TRACK',
      profile: 'MY PROFILE',
      setup: 'CONNECT & SETTINGS'
    },
    modules: {
      overview: 'Home',
      opportunities: 'Jobs',
      applications: 'Applications',
      actions: 'My Actions',
      interviews: 'Interviews',
      contacts: 'Contacts',
      career: 'My Career',
      'cv-review': 'CV Review',
      ai: 'AI & Patrol',
      insights: 'Insights',
      evidence: 'Job Updates',
      integrations: 'Google & Sync',
      'sync-audit': 'Sync Audit',
      settings: 'Settings'
    },
    mobileMore: 'More',
    workspaceStatus: {
      title: 'Workspace Status',
      localMode: 'Local Workspace',
      googleSheets: 'Google Sheets',
      googleDrive: 'Google Drive',
      notConnected: 'Not connected',
      lastRefresh: 'Last Refresh'
    },
    localWarning: {
      title: 'Local Workspace Mode',
      body: 'Data is stored only in this browser and does not auto-sync across devices. Clearing browser data may cause loss. Connect your own Google Sheets to sync between phone and laptop and keep a backup. This site’s server never stores your data.',
      badge: 'Zero-Custody'
    },
    common: {
      refresh: 'Refresh',
      refreshing: 'Loading...',
      add: 'Add',
      save: 'Save',
      cancel: 'Cancel',
      edit: 'Edit',
      delete: 'Delete',
      confirmDelete: 'Soft-delete this record? The Record ID will remain preserved and never reused.',
      searchPlaceholder: 'Search company, role, or ID...',
      emptyTitle: 'No records yet',
      emptyDesc: 'Use the button above to create your first record.',
      loading: 'Loading workspace data...',
      errorTitle: 'Something went wrong',
      retry: 'Retry',
      notes: 'Notes',
      status: 'Status',
      actions: 'Actions',
      all: 'All',
      phasePlanned: 'Scheduled for upcoming phase'
    },
    overview: {
      title: 'Overview',
      subtitle: 'Track opportunities, formal applications, and follow-up actions.',
      totalOpportunities: 'Opportunities (OPP)',
      activeApplications: 'Applications (APP)',
      overdueActions: 'Overdue Actions (ACT)',
      auditEvents: 'Audit Events (AUD)',
      recentActions: 'Upcoming & Overdue Actions',
      quickStartTitle: 'Quick start',
      quickStartDesc: 'Canonical Record IDs (OPP / APP / ACT) and Zero-Custody Local Workspace are active.'
    },
    opportunities: {
      title: 'Opportunities',
      subtitle: 'Capture roles worth evaluating. Saving an Opportunity does not create an Application.',
      newItem: 'New Opportunity',
      company: 'Company',
      jobTitle: 'Job Title',
      type: 'Opportunity Type',
      source: 'Job Source',
      location: 'Location',
      salary: 'Salary Range (HKD / Monthly)',
      reqId: 'Requisition ID (Optional)',
      url: 'Canonical Job URL (Optional)',
      convertToApp: 'Confirm Submitted',
      convertConfirm: 'Confirm you have formally submitted this application externally? A separate APP record will be created and linked.',
      linkedApp: 'Linked Application',
      ruleHint: 'Rule: Opportunity ≠ Application. Create an Application only after confirming submission.'
    },
    applications: {
      title: 'Applications',
      subtitle: 'Manage submitted applications. Channel, Method, and Evidence Source are stored independently.',
      newItem: 'New Application',
      company: 'Company',
      jobTitle: 'Job Title',
      appliedDate: 'Applied Date',
      channel: 'Application Channel',
      method: 'Application Method',
      evidenceSource: 'Evidence Source',
      lastActivity: 'Last Activity',
      updatedAt: 'Updated At',
      urgency: 'Urgency',
      urgencyNormal: 'Normal',
      urgencyWarning: 'Watch',
      urgencyUrgent: 'Urgent',
      daysSinceActivity: 'd since activity',
      linkedOpp: 'Linked Opportunity ID (Optional)'
    },
    actions: {
      title: 'My Actions',
      subtitle: 'Manage follow-up tasks and due dates separately from Application Urgency.',
      newItem: 'New Action',
      actionTitle: 'Action Title',
      actionType: 'Action Type',
      dueDate: 'Due Date',
      priority: 'Priority',
      linkedRecord: 'Linked Record ID (APP / OPP)',
      overdue: 'Overdue',
      markDone: 'Complete',
      reopen: 'Reopen',
      snooze: 'Snooze +2d'
    },
    settings: {
      title: 'Settings',
      subtitle: 'Configuration over Code — manage language, timezone, currency, and urgency thresholds.',
      language: 'Language',
      timezone: 'Timezone',
      currency: 'Currency',
      dateFormat: 'Date Format',
      urgencyWarningDays: 'Application Watch Threshold (Days)',
      urgencyUrgentDays: 'Application Urgent Threshold (Days)',
      saved: 'Settings saved and recorded in Audit Log.',
      dataManagement: 'Data Management (Local Workspace)',
      exportJson: 'Export JSON Snapshot',
      exportDesc: 'Export your local workspace data for backup (records an EXPORT audit event).'
    },
    audit: {
      title: 'Sync & Audit Log',
      subtitle: 'Logs actual READ, CREATE, UPDATE, DELETE, manual REFRESH, and EXPORT events. UI navigation is never logged.',
      empty: 'No audit events recorded yet.'
    }
  }
};
