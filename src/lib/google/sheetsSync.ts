import {
  ActionItem,
  Application,
  AuditEvent,
  Opportunity,
  SyncResult,
  WorkspaceData,
  WorkspaceSettings
} from '../../types';
import { getValidAccessToken, saveGoogleConnection } from './oauth';

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';

const TABS = {
  opportunities: 'Opportunities',
  applications: 'Applications',
  actions: 'Actions',
  settings: 'Settings',
  auditLogs: 'AuditLogs'
} as const;

const HEADERS = {
  opportunities: [
    'id',
    'company',
    'jobTitle',
    'opportunityType',
    'jobSource',
    'requisitionId',
    'canonicalUrl',
    'location',
    'salaryRange',
    'status',
    'notes',
    'linkedApplicationId',
    'createdAt',
    'updatedAt',
    'deletedAt'
  ],
  applications: [
    'id',
    'linkedOpportunityId',
    'company',
    'jobTitle',
    'requisitionId',
    'status',
    'appliedDate',
    'applicationChannel',
    'applicationMethod',
    'evidenceSource',
    'cvVersionId',
    'notes',
    'lastActivityAt',
    'createdAt',
    'updatedAt',
    'deletedAt'
  ],
  actions: [
    'id',
    'title',
    'actionType',
    'priority',
    'status',
    'dueDate',
    'linkedRecordId',
    'notes',
    'createdAt',
    'updatedAt',
    'completedAt',
    'deletedAt'
  ],
  settings: ['key', 'value'],
  auditLogs: [
    'auditId',
    'timestamp',
    'actor',
    'eventType',
    'action',
    'module',
    'recordId',
    'operation',
    'result',
    'dataSource',
    'correlationId',
    'schemaVersion'
  ]
};

export function parseSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : trimmed;
}

async function sheetsFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const token = await getValidAccessToken();
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      ...(init?.headers ?? {})
    }
  });
  const body = (await res.json()) as { error?: { message?: string } } & T;
  if (!res.ok) {
    throw new Error(body.error?.message ?? `Google Sheets API error (${res.status})`);
  }
  return body;
}

async function ensureRequiredTabs(spreadsheetId: string): Promise<string> {
  const meta = await sheetsFetch<{
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  }>(`${SHEETS_API}/${spreadsheetId}?fields=properties.title,sheets.properties.title`);

  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title).filter(Boolean) as string[]
  );

  const missingTabs = Object.values(TABS).filter((name) => !existingTitles.has(name));
  if (missingTabs.length > 0) {
    await sheetsFetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        requests: missingTabs.map((title) => ({
          addSheet: { properties: { title } }
        }))
      })
    });
  }

  return meta.properties?.title ?? 'Career OS Workspace';
}

export async function findOrCreateCareerSpreadsheet(title = 'Career OS Workspace'): Promise<{
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  existed: boolean;
}> {
  const token = await getValidAccessToken();
  const q = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false"
  );
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=10&fields=files(id,name,webViewLink)`,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  if (listRes.ok) {
    const listBody = (await listRes.json()) as {
      files?: { id: string; name: string; webViewLink?: string }[];
    };
    const match = (listBody.files ?? []).find(
      (f) => f.name.toLowerCase() === title.toLowerCase()
    ) ?? listBody.files?.[0];

    if (match) {
      await ensureRequiredTabs(match.id);
      const spreadsheetUrl =
        match.webViewLink ?? `https://docs.google.com/spreadsheets/d/${match.id}/edit`;
      saveGoogleConnection({
        sheetsConnected: true,
        spreadsheetId: match.id,
        spreadsheetTitle: match.name,
        spreadsheetUrl
      });
      return {
        spreadsheetId: match.id,
        spreadsheetTitle: match.name,
        spreadsheetUrl,
        existed: true
      };
    }
  }

  const created = await createCareerSpreadsheet(title);
  return { ...created, existed: false };
}

export async function createCareerSpreadsheet(title = 'Career OS Workspace'): Promise<{
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
}> {
  const created = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
  }>(SHEETS_API, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: Object.values(TABS).map((tabTitle) => ({
        properties: { title: tabTitle }
      }))
    })
  });

  const result = {
    spreadsheetId: created.spreadsheetId,
    spreadsheetTitle: created.properties?.title ?? title,
    spreadsheetUrl: created.spreadsheetUrl
  };

  saveGoogleConnection({
    sheetsConnected: true,
    spreadsheetId: result.spreadsheetId,
    spreadsheetTitle: result.spreadsheetTitle,
    spreadsheetUrl: result.spreadsheetUrl
  });

  return result;
}

export async function bindExistingSpreadsheet(rawInput: string): Promise<{
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
}> {
  const spreadsheetId = parseSpreadsheetId(rawInput);
  if (!spreadsheetId) {
    throw new Error('Please enter a valid Google Sheet URL or Spreadsheet ID.');
  }

  const spreadsheetTitle = await ensureRequiredTabs(spreadsheetId);
  const spreadsheetUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;

  saveGoogleConnection({
    sheetsConnected: true,
    spreadsheetId,
    spreadsheetTitle,
    spreadsheetUrl
  });

  return { spreadsheetId, spreadsheetTitle, spreadsheetUrl };
}

function cell(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v);
}

export async function pushWorkspaceToSheets(
  spreadsheetId: string,
  data: WorkspaceData
): Promise<SyncResult> {
  await ensureRequiredTabs(spreadsheetId);

  const oppRows = [
    HEADERS.opportunities,
    ...data.opportunities.map((o) => [
      o.id,
      o.company,
      o.jobTitle,
      o.opportunityType,
      o.jobSource,
      cell(o.requisitionId),
      cell(o.canonicalUrl),
      o.location,
      cell(o.salaryRange),
      o.status,
      cell(o.notes),
      cell(o.linkedApplicationId),
      o.createdAt,
      o.updatedAt,
      cell(o.deletedAt)
    ])
  ];

  const appRows = [
    HEADERS.applications,
    ...data.applications.map((a) => [
      a.id,
      cell(a.linkedOpportunityId),
      a.company,
      a.jobTitle,
      cell(a.requisitionId),
      a.status,
      a.appliedDate,
      a.applicationChannel,
      a.applicationMethod,
      a.evidenceSource,
      cell(a.cvVersionId),
      cell(a.notes),
      a.lastActivityAt,
      a.createdAt,
      a.updatedAt,
      cell(a.deletedAt)
    ])
  ];

  const actionRows = [
    HEADERS.actions,
    ...data.actions.map((act) => [
      act.id,
      act.title,
      act.actionType,
      act.priority,
      act.status,
      act.dueDate,
      cell(act.linkedRecordId),
      cell(act.notes),
      act.createdAt,
      act.updatedAt,
      cell(act.completedAt),
      cell(act.deletedAt)
    ])
  ];

  const settingsRows = [
    HEADERS.settings,
    ['settings_json', JSON.stringify(data.settings)]
  ];

  const auditRows = [
    HEADERS.auditLogs,
    ...data.auditLogs.slice(0, 200).map((log: AuditEvent) => [
      log.auditId,
      log.timestamp,
      log.actor,
      log.eventType,
      log.action,
      log.module,
      cell(log.recordId),
      log.operation,
      log.result,
      log.dataSource,
      log.correlationId,
      log.schemaVersion
    ])
  ];

  await sheetsFetch(`${SHEETS_API}/${spreadsheetId}/values:batchClear`, {
    method: 'POST',
    body: JSON.stringify({
      ranges: [
        `${TABS.opportunities}!A:Z`,
        `${TABS.applications}!A:Z`,
        `${TABS.actions}!A:Z`,
        `${TABS.settings}!A:Z`,
        `${TABS.auditLogs}!A:Z`
      ]
    })
  });

  await sheetsFetch(`${SHEETS_API}/${spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'RAW',
      data: [
        { range: `${TABS.opportunities}!A1`, values: oppRows },
        { range: `${TABS.applications}!A1`, values: appRows },
        { range: `${TABS.actions}!A1`, values: actionRows },
        { range: `${TABS.settings}!A1`, values: settingsRows },
        { range: `${TABS.auditLogs}!A1`, values: auditRows }
      ]
    })
  });

  const syncedAt = new Date().toISOString();
  saveGoogleConnection({
    lastSyncAt: syncedAt,
    lastSyncDirection: 'push'
  });

  return {
    opportunitiesCount: data.opportunities.length,
    applicationsCount: data.applications.length,
    actionsCount: data.actions.length,
    syncedAt
  };
}

function rowsToObjects(rows: string[][] | undefined): Record<string, string>[] {
  if (!rows || rows.length < 2) return [];
  const [headerRow, ...bodyRows] = rows;
  return bodyRows
    .filter((r) => r.some((val) => val && val.trim() !== ''))
    .map((row) => {
      const obj: Record<string, string> = {};
      headerRow.forEach((key, idx) => {
        obj[key] = row[idx] ?? '';
      });
      return obj;
    });
}

export async function pullWorkspaceFromSheets(spreadsheetId: string): Promise<{
  opportunities: Opportunity[];
  applications: Application[];
  actions: ActionItem[];
  settings: Partial<WorkspaceSettings> | null;
  syncedAt: string;
}> {
  await ensureRequiredTabs(spreadsheetId);

  const ranges = [
    `${TABS.opportunities}!A:Z`,
    `${TABS.applications}!A:Z`,
    `${TABS.actions}!A:Z`,
    `${TABS.settings}!A:Z`
  ];
  const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
  const res = await sheetsFetch<{
    valueRanges?: { range?: string; values?: string[][] }[];
  }>(`${SHEETS_API}/${spreadsheetId}/values:batchGet?${query}`);

  const [oppRange, appRange, actRange, settingsRange] = res.valueRanges ?? [];

  const opportunities: Opportunity[] = rowsToObjects(oppRange?.values)
    .filter((r) => r.id)
    .map((r) => ({
      id: r.id,
      company: r.company || '',
      jobTitle: r.jobTitle || '',
      opportunityType: r.opportunityType || 'Permanent',
      jobSource: r.jobSource || 'LinkedIn',
      requisitionId: r.requisitionId || undefined,
      canonicalUrl: r.canonicalUrl || undefined,
      location: r.location || 'Hong Kong',
      salaryRange: r.salaryRange || undefined,
      status: (['Evaluating', 'Interested', 'Applied', 'Archived'].includes(r.status)
        ? r.status
        : 'Evaluating') as Opportunity['status'],
      notes: r.notes || undefined,
      linkedApplicationId: r.linkedApplicationId || undefined,
      createdAt: r.createdAt || new Date().toISOString(),
      updatedAt: r.updatedAt || new Date().toISOString(),
      deletedAt: r.deletedAt || null
    }));

  const applications: Application[] = rowsToObjects(appRange?.values)
    .filter((r) => r.id)
    .map((r) => ({
      id: r.id,
      linkedOpportunityId: r.linkedOpportunityId || undefined,
      company: r.company || '',
      jobTitle: r.jobTitle || '',
      requisitionId: r.requisitionId || undefined,
      status: r.status || 'Applied',
      appliedDate: r.appliedDate || new Date().toISOString().slice(0, 10),
      applicationChannel: r.applicationChannel || 'Direct',
      applicationMethod: r.applicationMethod || 'Company Website',
      evidenceSource: r.evidenceSource || 'Manual Input',
      cvVersionId: r.cvVersionId || undefined,
      notes: r.notes || undefined,
      lastActivityAt: r.lastActivityAt || r.updatedAt || new Date().toISOString(),
      createdAt: r.createdAt || new Date().toISOString(),
      updatedAt: r.updatedAt || new Date().toISOString(),
      deletedAt: r.deletedAt || null
    }));

  const actions: ActionItem[] = rowsToObjects(actRange?.values)
    .filter((r) => r.id)
    .map((r) => ({
      id: r.id,
      title: r.title || '',
      actionType: r.actionType || 'Follow Up',
      priority: (['High', 'Medium', 'Low'].includes(r.priority)
        ? r.priority
        : 'Medium') as ActionItem['priority'],
      status: (['Pending', 'Completed', 'Snoozed'].includes(r.status)
        ? r.status
        : 'Pending') as ActionItem['status'],
      dueDate: r.dueDate || new Date().toISOString().slice(0, 10),
      linkedRecordId: r.linkedRecordId || undefined,
      notes: r.notes || undefined,
      createdAt: r.createdAt || new Date().toISOString(),
      updatedAt: r.updatedAt || new Date().toISOString(),
      completedAt: r.completedAt || null,
      deletedAt: r.deletedAt || null
    }));

  let settings: Partial<WorkspaceSettings> | null = null;
  const settingsRows = rowsToObjects(settingsRange?.values);
  const settingsRow = settingsRows.find((r) => r.key === 'settings_json');
  if (settingsRow?.value) {
    try {
      settings = JSON.parse(settingsRow.value) as Partial<WorkspaceSettings>;
    } catch {
      settings = null;
    }
  }

  const syncedAt = new Date().toISOString();
  saveGoogleConnection({
    lastSyncAt: syncedAt,
    lastSyncDirection: 'pull'
  });

  return { opportunities, applications, actions, settings, syncedAt };
}

export async function appendPatrolLogToSheets(
  spreadsheetId: string,
  entry: {
    runAtHk: string;
    result: '完整' | '不完整' | '失敗';
    checked: string;
    notChecked: string;
    changes: number;
    summary: string;
  }
): Promise<void> {
  const meta = await sheetsFetch<{
    sheets?: { properties?: { title?: string } }[];
  }>(`${SHEETS_API}/${spreadsheetId}?fields=sheets.properties.title`);

  const hasPatrolTab = (meta.sheets ?? []).some((s) => s.properties?.title === 'Patrol Log');
  if (!hasPatrolTab) {
    await sheetsFetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        requests: [{ addSheet: { properties: { title: 'Patrol Log' } } }]
      })
    });
    await sheetsFetch(
      `${SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent('Patrol Log!A1:F1')}?valueInputOption=RAW`,
      {
        method: 'PUT',
        body: JSON.stringify({
          values: [['Run At', 'Result', 'Checked', 'Not Checked', 'Changes', 'Summary']]
        })
      }
    );
  }

  await sheetsFetch(
    `${SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent('Patrol Log!A:F')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      body: JSON.stringify({
        values: [
          [
            entry.runAtHk,
            entry.result,
            entry.checked,
            entry.notChecked,
            String(entry.changes),
            entry.summary
          ]
        ]
      })
    }
  );
}
