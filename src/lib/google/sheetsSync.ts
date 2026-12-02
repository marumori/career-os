/**
 * Career OS Google Sheet, v2 layout.
 *
 * A small, human-readable tracker modelled on a real job seeker's sheet:
 *
 *   Dashboard       KPI formulas only (read-only)
 *   Tracker         one row per application (you, or your AI patrol, can edit it)
 *   To Apply        shortlisted jobs; set Decision to Applied / Shortlist / Skip
 *   Updates         recruiter emails, portal changes, etc. Your AI patrol appends rows here
 *   Interviews      one row per interview round
 *   Status History  every status change (app + AI)
 *   Patrol Log      one row per AI patrol run
 *   _CareerOS       hidden. Full JSON copy so another device can restore everything
 *
 * Sync is a three-way merge: rows that differ from what Career OS last wrote
 * were edited in the sheet (by you or your AI) and win; everything else keeps
 * the newest local copy. Nothing is sent to the Career OS server.
 */
import { latestPatrolRun, PatrolRun } from '../patrol/patrolStatus';
import {
  ActionItem,
  Application,
  AuditEvent,
  CareerProfile,
  ContactRecord,
  CvVersion,
  EvidenceInboxItem,
  InterviewQuestion,
  InterviewRecord,
  Opportunity,
  SyncResult,
  WorkspaceData,
  WorkspaceSettings
} from '../../types';
import { generateRecordId, stableRecordId } from '../ids/idGenerator';
import { ASSESSMENTS, isDuplicateQuestion, normaliseAssessment, normaliseType, QUESTION_TYPES } from '../questions/questions';
import { getValidAccessToken, saveGoogleConnection } from './oauth';
import { pullWorkspaceFromSheets as readLegacyWorkspace } from './sheetsLegacy';
export { appendPatrolLogToSheets } from './sheetsLegacy';

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const SCHEMA = '2';

export const SHEET_TABS = {
  dashboard: 'Dashboard',
  tracker: 'Tracker',
  toApply: 'To Apply',
  updates: 'Updates',
  interviews: 'Interviews',
  questions: 'Question Bank',
  history: 'Status History',
  patrol: 'Patrol Log',
  audit: 'Audit Log',
  system: '_CareerOS'
} as const;

export const SHEET_HEADERS = {
  tracker: [
    'ID', 'Company', 'Job Title', 'Status', 'Next Step', 'Next Step Date', 'Applied Date',
    'Last Update', 'Days Since Update', 'Channel', 'Contact', 'Location', 'Salary (HK$/月)',
    'Fit', 'Job Link', 'Notes', 'Agency', 'Close Reason', 'Bonus / Commission'
  ],
  toApply: ['ID', 'Priority', 'Job Title', 'Company', 'Location', 'Fit', 'Salary', 'Job Link', 'Gap / Note', 'Decision', 'Added', 'Score', 'Score Reason', 'Bonus / Commission'],
  updates: ['ID', 'Received', 'Source', 'From', 'Subject', 'Company', 'Role', 'Suggested Status', 'Matched ID', 'Review', 'Excerpt'],
  interviews: ['ID', 'Application ID', 'Company', 'Job Title', 'Round', 'Type', 'Date', 'Status', 'Notes / Feedback'],
  questions: ['Added At', 'ID', 'Company', 'Interview Date', 'Question', 'Type', 'How I Answered', 'Assessment', 'Better Answer', 'Source'],
  history: ['Date', 'ID', 'Company', 'From', 'To', 'Source', 'Detail'],
  patrol: ['Run At', 'Result', 'Checked', 'Not Checked', 'Changes', 'Summary'],
  audit: ['Audit ID', 'Time', 'Actor', 'Type', 'Action', 'Module', 'Record ID', 'Result', 'Error', 'Before', 'After', 'Correlation'],
  system: ['key', 'value']
};

export const DECISIONS = ['Shortlist', 'Applied', 'Skip'];
export const REVIEW_STATES = ['New', 'Applied', 'Dismissed'];
export const UPDATE_SOURCES = ['Email', 'WhatsApp', 'LinkedIn', 'Job Portal', 'AI Patrol', 'Other'];

// ---------------------------------------------------------------- helpers

export function parseSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : trimmed;
}

async function sheetsFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const token = await getValidAccessToken();
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init?.headers ?? {}) }
  });
  const body = (await res.json()) as { error?: { message?: string } } & T;
  if (!res.ok) throw new Error(body.error?.message ?? `Google Sheets API error (${res.status})`);
  return body;
}

const q = (tab: string) => `'${tab.replace(/'/g, "''")}'`;
const s = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const day = (iso?: string | null): string => (iso ? String(iso).slice(0, 10) : '');
const norm = (v: string) => v.trim().toLowerCase();

interface SheetMeta {
  title: string;
  tabs: Map<string, number>;
}

async function readMeta(spreadsheetId: string): Promise<SheetMeta> {
  const meta = await sheetsFetch<{
    properties?: { title?: string };
    sheets?: { properties?: { title?: string; sheetId?: number } }[];
  }>(`${SHEETS_API}/${spreadsheetId}?fields=properties.title,sheets.properties(title,sheetId)`);
  const tabs = new Map<string, number>();
  for (const sh of meta.sheets ?? []) {
    if (sh.properties?.title !== undefined) tabs.set(sh.properties.title, sh.properties.sheetId ?? 0);
  }
  return { title: meta.properties?.title ?? 'Career OS Workspace', tabs };
}

/**
 * Make sure every v2 tab exists. Refuses to take over a sheet that already has
 * its own "Tracker" tab but was not created by Career OS, so a personal tracker
 * is never overwritten.
 */
async function ensureWorkspaceTabs(spreadsheetId: string): Promise<SheetMeta> {
  let meta = await readMeta(spreadsheetId);
  if (meta.tabs.has(SHEET_TABS.tracker) && !meta.tabs.has(SHEET_TABS.system)) {
    throw new Error(
      'This Google Sheet already has its own "Tracker" tab that Career OS did not create. To keep it safe, Career OS will not write to it. Create a new Career OS sheet instead, then use "Bring in a tracker you already keep" on the Google page to copy your rows in (your old sheet is only read).'
    );
  }
  const order = Object.values(SHEET_TABS);
  const missing = order.filter((t) => !meta.tabs.has(t));
  if (missing.length === 0) return meta;

  await sheetsFetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: missing.map((title) => ({
        addSheet: {
          properties: {
            title,
            index: order.indexOf(title),
            hidden: title === SHEET_TABS.system,
            gridProperties: title === SHEET_TABS.dashboard ? { hideGridlines: true } : { frozenRowCount: 1 }
          }
        }
      }))
    })
  });
  meta = await readMeta(spreadsheetId);
  await formatNewTabs(spreadsheetId, meta, missing);
  return meta;
}

async function formatNewTabs(spreadsheetId: string, meta: SheetMeta, added: string[]): Promise<void> {
  const requests: unknown[] = [];
  const headerFmt = (title: string) => {
    const sheetId = meta.tabs.get(title);
    if (sheetId === undefined) return;
    requests.push({
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
        cell: { userEnteredFormat: { textFormat: { bold: true }, backgroundColor: { red: 0.93, green: 0.94, blue: 1 } } },
        fields: 'userEnteredFormat(textFormat,backgroundColor)'
      }
    });
  };
  const dropdown = (title: string, col: number, values: string[]) => {
    const sheetId = meta.tabs.get(title);
    if (sheetId === undefined) return;
    requests.push({
      setDataValidation: {
        range: { sheetId, startRowIndex: 1, startColumnIndex: col, endColumnIndex: col + 1 },
        rule: {
          condition: { type: 'ONE_OF_LIST', values: values.map((v) => ({ userEnteredValue: v })) },
          strict: false,
          showCustomUi: true
        }
      }
    });
  };
  for (const t of added) if (t !== SHEET_TABS.dashboard && t !== SHEET_TABS.system) headerFmt(t);
  if (added.includes(SHEET_TABS.toApply)) dropdown(SHEET_TABS.toApply, 9, DECISIONS);
  if (added.includes(SHEET_TABS.questions)) {
    dropdown(SHEET_TABS.questions, 5, QUESTION_TYPES);
    dropdown(SHEET_TABS.questions, 7, ASSESSMENTS);
  }
  if (added.includes(SHEET_TABS.updates)) {
    dropdown(SHEET_TABS.updates, 2, UPDATE_SOURCES);
    dropdown(SHEET_TABS.updates, 9, REVIEW_STATES);
  }
  if (requests.length) {
    await sheetsFetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({ requests })
    });
  }
}

/** Status dropdown on Tracker uses the user's own status list. */
async function applyStatusDropdown(spreadsheetId: string, meta: SheetMeta, statuses: string[]): Promise<void> {
  const sheetId = meta.tabs.get(SHEET_TABS.tracker);
  if (sheetId === undefined) return;
  await sheetsFetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          setDataValidation: {
            range: { sheetId, startRowIndex: 1, startColumnIndex: 3, endColumnIndex: 4 },
            rule: {
              condition: { type: 'ONE_OF_LIST', values: statuses.map((v) => ({ userEnteredValue: v })) },
              strict: false,
              showCustomUi: true
            }
          }
        }
      ]
    })
  });
}

// ------------------------------------------------------- create / bind sheet

export async function findOrCreateCareerSpreadsheet(title = 'Career OS Workspace'): Promise<{
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  existed: boolean;
}> {
  const token = await getValidAccessToken();
  const query = encodeURIComponent(`mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`);
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=modifiedTime desc&pageSize=20&fields=files(id,name,webViewLink)`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (listRes.ok) {
    const listBody = (await listRes.json()) as { files?: { id: string; name: string; webViewLink?: string }[] };
    const match = (listBody.files ?? []).find((f) => f.name.toLowerCase() === title.toLowerCase());
    if (match) {
      await ensureWorkspaceTabs(match.id);
      const spreadsheetUrl = match.webViewLink ?? `https://docs.google.com/spreadsheets/d/${match.id}/edit`;
      saveGoogleConnection({ sheetsConnected: true, spreadsheetId: match.id, spreadsheetTitle: match.name, spreadsheetUrl });
      return { spreadsheetId: match.id, spreadsheetTitle: match.name, spreadsheetUrl, existed: true };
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
  const created = await sheetsFetch<{ spreadsheetId: string; spreadsheetUrl: string; properties?: { title?: string } }>(
    SHEETS_API,
    {
      method: 'POST',
      body: JSON.stringify({
        properties: { title, locale: 'en_GB', timeZone: 'Asia/Hong_Kong' },
        sheets: [{ properties: { title: SHEET_TABS.dashboard, gridProperties: { hideGridlines: true } } }]
      })
    }
  );
  await ensureWorkspaceTabs(created.spreadsheetId);
  const result = {
    spreadsheetId: created.spreadsheetId,
    spreadsheetTitle: created.properties?.title ?? title,
    spreadsheetUrl: created.spreadsheetUrl
  };
  saveGoogleConnection({ sheetsConnected: true, ...result });
  return result;
}

export async function bindExistingSpreadsheet(rawInput: string): Promise<{
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
}> {
  const spreadsheetId = parseSpreadsheetId(rawInput);
  if (!spreadsheetId) throw new Error('Please enter a valid Google Sheet URL or Spreadsheet ID.');
  const meta = await ensureWorkspaceTabs(spreadsheetId);
  const spreadsheetUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
  saveGoogleConnection({ sheetsConnected: true, spreadsheetId, spreadsheetTitle: meta.title, spreadsheetUrl });
  return { spreadsheetId, spreadsheetTitle: meta.title, spreadsheetUrl };
}

// ------------------------------------------------------------- row builders

type Row = string[];

const STATUS_ALIASES: Record<string, string> = {
  interview: 'Interviewing',
  interviewing: 'Interviewing',
  viewed: 'Screening',
  screening: 'Screening',
  'in review': 'Screening',
  applied: 'Applied',
  offer: 'Offer',
  accepted: 'Accepted',
  rejected: 'Rejected',
  declined: 'Rejected',
  withdrawn: 'Withdrawn',
  closed: 'Withdrawn',
  'on hold': 'On Hold'
};

export function normaliseStatus(raw: string, known: string[]): string {
  const v = raw.trim();
  if (!v) return '';
  const exact = known.find((k) => norm(k) === norm(v));
  if (exact) return exact;
  return STATUS_ALIASES[norm(v)] ?? v;
}

export function priorityFromFit(fit?: number): string {
  if (fit === undefined || Number.isNaN(fit)) return '';
  if (fit >= 75) return 'High';
  if (fit >= 55) return 'Medium';
  return 'Low';
}

function nextStepFor(appId: string, actions: ActionItem[]): ActionItem | undefined {
  return actions
    .filter((a) => !a.deletedAt && a.status === 'Pending' && a.linkedRecordId === appId)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
}

function contactFor(appId: string, contacts: ContactRecord[]): string {
  return contacts
    .filter((c) => !c.deletedAt && (c.linkedApplicationIds ?? []).includes(appId))
    .map((c) => c.fullName)
    .join(', ');
}

function trackerRow(a: Application, d: WorkspaceData): Row {
  const opp = d.opportunities.find((o) => o.id === a.linkedOpportunityId);
  const next = nextStepFor(a.id, d.actions);
  return [
    a.id, a.company, a.jobTitle, a.status, s(next?.title), day(next?.dueDate), day(a.appliedDate),
    day(a.lastActivityAt), '', a.applicationChannel, contactFor(a.id, d.contacts ?? []), s(opp?.location),
    s(opp?.salaryRange), opp?.atsFitScore !== undefined ? String(opp.atsFitScore) : '', s(opp?.canonicalUrl), s(a.notes),
    s(a.agency), s(a.closeReason), s(opp?.variablePay)
  ];
}

function questionRow(x: InterviewQuestion): Row {
  return [day(x.createdAt), x.id, x.company, s(x.interviewDate), x.question, x.type, s(x.howIAnswered), x.assessment, s(x.betterAnswer), s(x.source)];
}

function toApplyRow(o: Opportunity): Row {
  const gaps = (o.atsMissingKeywords ?? []).slice(0, 6).join(', ');
  return [
    o.id, priorityFromFit(o.atsFitScore), o.jobTitle, o.company, o.location,
    o.atsFitScore !== undefined ? String(o.atsFitScore) : '', s(o.salaryRange), s(o.canonicalUrl),
    s(o.notes) || (gaps ? `Gaps: ${gaps}` : ''), o.status === 'Interested' ? 'Shortlist' : '', day(o.createdAt),
    o.score !== undefined ? String(o.score) : '', s(o.scoreReason), s(o.variablePay)
  ];
}

const REVIEW_FROM_STATUS: Record<EvidenceInboxItem['status'], string> = {
  Unreviewed: 'New',
  Matched: 'New',
  Conflict: 'New',
  Duplicate: 'Dismissed',
  Confirmed: 'Applied',
  Dismissed: 'Dismissed'
};

function updatesRow(e: EvidenceInboxItem): Row {
  return [
    e.id, day(e.receivedAt), e.sourceChannel, e.sender, e.subjectOrTitle, s(e.extractedCompany), s(e.extractedRole),
    s(e.suggestedStatus), s(e.matchedApplicationId), REVIEW_FROM_STATUS[e.status] ?? 'New', e.rawExcerpt.slice(0, 1500)
  ];
}

function interviewRow(i: InterviewRecord): Row {
  return [
    i.id, s(i.linkedApplicationId), i.company, i.jobTitle, i.roundName, i.interviewType,
    s(i.scheduledAt).slice(0, 16).replace('T', ' '), i.status, s(i.postNotes || i.prepNotes)
  ];
}

function historyFromAudit(logs: AuditEvent[], apps: Application[]): Row[] {
  const rows: Row[] = [];
  for (const log of logs) {
    if (log.module !== 'applications' || !log.recordId) continue;
    const from = s(log.beforeMetadata?.status);
    const to = s(log.afterMetadata?.status);
    if (log.eventType === 'CREATE' && to) {
      const app = apps.find((a) => a.id === log.recordId);
      rows.push([day(log.timestamp), log.recordId, s(app?.company), '', to, 'Career OS', log.action]);
    } else if (from && to && from !== to) {
      const app = apps.find((a) => a.id === log.recordId);
      rows.push([day(log.timestamp), log.recordId, s(app?.company), from, to, 'Career OS', log.action]);
    }
  }
  return rows;
}

// ------------------------------------------------------------- audit log

/** Change history kept in the sheet, so it survives a cleared browser and is shared by your devices. READ events stay local. */
const MAX_SHEET_AUDIT_ROWS = 2000;

function auditRow(e: AuditEvent): Row {
  return [
    e.auditId, e.timestamp, e.actor, e.eventType, e.action, e.module, s(e.recordId), e.result, s(e.errorCode),
    e.beforeMetadata ? JSON.stringify(e.beforeMetadata) : '', e.afterMetadata ? JSON.stringify(e.afterMetadata) : '', e.correlationId
  ];
}

function auditFromRows(values: Row[] | undefined): AuditEvent[] {
  const json = (v: string) => {
    if (!v) return undefined;
    try {
      return JSON.parse(v) as Record<string, unknown>;
    } catch {
      return undefined;
    }
  };
  return rowsToRecords(values)
    .filter((r) => r['Audit ID'] && r['Time'])
    .map((r) => ({
      auditId: r['Audit ID'],
      timestamp: r['Time'],
      actor: (r['Actor'] || 'user') as AuditEvent['actor'],
      eventType: (r['Type'] || 'SYSTEM') as AuditEvent['eventType'],
      action: r['Action'],
      module: (r['Module'] || 'overview') as AuditEvent['module'],
      recordId: r['Record ID'] || undefined,
      operation: r['Action'],
      result: r['Result'] === 'ERROR' ? 'ERROR' : 'SUCCESS',
      dataSource: 'google_sheets',
      correlationId: r['Correlation'],
      beforeMetadata: json(r['Before']),
      afterMetadata: json(r['After']),
      errorCode: r['Error'] || undefined,
      schemaVersion: '1.0.0'
    }));
}

// ------------------------------------------------------- dashboard formulas

function dashboardValues(active: string[], quietDays = 14): Row[] {
  const T = q(SHEET_TABS.tracker);
  const A = q(SHEET_TABS.toApply);
  const U = q(SHEET_TABS.updates);
  const list = `{${active.map((x) => `"${x.replace(/"/g, '')}"`).join(',')}}`;
  const total = `COUNTA(${T}!B2:B)`;
  return [
    ['求職儀表板  Job Search Dashboard'],
    [`="更新 Updated: "&TEXT(NOW(),"yyyy-mm-dd hh:mm")`],
    [''],
    ['KPI', '數值 Value', '定義 Definition'],
    ['Total', `=${total}`, 'Tracker 內所有申請 · all applications'],
    ['Active', `=SUM(COUNTIF(${T}!D2:D,${list}))`, '仍在進行中 · still in progress'],
    ['Interviewing', `=COUNTIF(${T}!D2:D,"Interviewing")`, '面試中 · interviewing'],
    ['Offer', `=COUNTIF(${T}!D2:D,"Offer")+COUNTIF(${T}!D2:D,"Accepted")`, '已收 Offer · offers'],
    ['Rejected', `=COUNTIF(${T}!D2:D,"Rejected")`, '公司拒絕 · rejected'],
    ['Withdrawn', `=COUNTIF(${T}!D2:D,"Withdrawn")`, '你主動撤回 · you withdrew'],
    ['Response rate', `=IFERROR(TEXT((${total}-COUNTIF(${T}!D2:D,"Applied")-COUNTIF(${T}!D2:D,"Withdrawn"))/${total},"0%"),"—")`, '公司有回覆的申請 ÷ Total（不計 Applied 及 Withdrawn）· replied ÷ all'],
    ['Follow-ups due', `=SUMPRODUCT((${T}!F2:F<>"")*(${T}!F2:F<=TEXT(TODAY(),"yyyy-mm-dd")))`, '下一步日期已到 · next step due'],
    [`Quiet ≥ ${quietDays} days`, `=SUMPRODUCT((${T}!I2:I<>"")*(N(+${T}!I2:I)>=${quietDays})*ISNUMBER(MATCH(${T}!D2:D,{"Applied","Viewed","Screening"},0)))`, `超過 ${quietDays} 日沒有更新 · no news for ${quietDays}+ days`],
    ['To review', `=COUNTA(${A}!C2:C)`, 'To Apply 待決定 · jobs waiting for a decision'],
    ['New updates', `=COUNTIFS(${U}!E2:E,"<>",${U}!J2:J,"<>Applied",${U}!J2:J,"<>Dismissed")`, 'Updates 未處理 · updates to review']
  ];
}

// --------------------------------------------------------- system snapshot

const CHUNK = 40000;

export interface Snapshot {
  opportunities?: Opportunity[];
  applications?: Application[];
  actions?: ActionItem[];
  interviews?: InterviewRecord[];
  contacts?: ContactRecord[];
  careerEvidence?: WorkspaceData['careerEvidence'];
  evidenceInbox?: EvidenceInboxItem[];
  cvVersions?: CvVersion[];
  questions?: InterviewQuestion[];
  careerProfile?: CareerProfile;
  settings?: WorkspaceSettings;
  /** The exact row values Career OS last wrote, keyed by tab then record id. */
  lastRows?: Record<string, Record<string, Row>>;
}

function snapshotRows(snap: Snapshot): Row[] {
  const rows: Row[] = [SHEET_HEADERS.system, ['schema', SCHEMA], ['writtenAt', new Date().toISOString()]];
  for (const [key, value] of Object.entries(snap)) {
    const json = JSON.stringify(value ?? null);
    for (let i = 0, part = 0; i < json.length; i += CHUNK, part++) {
      rows.push([`${key}#${part}`, json.slice(i, i + CHUNK)]);
    }
  }
  return rows;
}

function parseSnapshot(rows: Row[] | undefined): Snapshot | null {
  if (!rows || rows.length < 2) return null;
  const parts = new Map<string, string[]>();
  for (const [k, v] of rows.slice(1)) {
    const m = /^(\w+)#(\d+)$/.exec(k ?? '');
    if (!m) continue;
    const arr = parts.get(m[1]) ?? [];
    arr[Number(m[2])] = v ?? '';
    parts.set(m[1], arr);
  }
  const snap: Record<string, unknown> = {};
  for (const [k, arr] of parts) {
    try {
      snap[k] = JSON.parse(arr.join(''));
    } catch {
      /* skip a damaged key rather than lose everything */
    }
  }
  return snap as Snapshot;
}

// ------------------------------------------------- change detection

/** Tabs that people or their AI patrol edit by hand. */
const EDITABLE_TABS = [SHEET_TABS.tracker, SHEET_TABS.toApply, SHEET_TABS.updates, SHEET_TABS.interviews, SHEET_TABS.questions] as const;

/** Thrown when the sheet changed between Career OS reading it and writing it back. Sync again. */
export class SheetChangedError extends Error {
  constructor() {
    super('The Google Sheet changed while Career OS was syncing. Syncing again.');
    this.name = 'SheetChangedError';
  }
}

function fingerprint(values: (Row[] | undefined)[]): string {
  const json = JSON.stringify(values.map((v) => (v ?? []).map((r) => r.map((c) => s(c)))));
  let h = 5381;
  for (let i = 0; i < json.length; i++) h = ((h << 5) + h + json.charCodeAt(i)) | 0;
  return `${json.length}:${h >>> 0}`;
}

// ----------------------------------------------------------- read changes

export interface SheetChanges {
  opportunities: Opportunity[];
  applications: Application[];
  actions: ActionItem[];
  interviews: InterviewRecord[];
  contacts: ContactRecord[];
  careerEvidence: WorkspaceData['careerEvidence'];
  evidenceInbox: EvidenceInboxItem[];
  cvVersions: CvVersion[];
  questions: InterviewQuestion[];
  careerProfile: CareerProfile | null;
  settings: Partial<WorkspaceSettings> | null;
  /** Rows edited or added in the sheet itself (by you or your AI patrol). */
  sheetEdits: number;
  /** New rows in the Updates tab, already matched to an application where possible. */
  newUpdates: EvidenceInboxItem[];
  history: Row[];
  syncedAt: string;
  /** What the hand-editable tabs looked like when read, so a write can detect edits made meanwhile. */
  fingerprint: string;
  /** Audit events stored in the sheet (from all your devices). */
  audit: AuditEvent[];
  /** The newest run the AI patrol logged in the Patrol Log tab, if any. */
  lastPatrol: PatrolRun | null;
}

function rowsToRecords(values: Row[] | undefined): Record<string, string>[] {
  if (!values || values.length < 2) return [];
  const header = values[0].map((h) => s(h).trim());
  return values
    .slice(1)
    .filter((r) => r.some((c) => s(c).trim() !== ''))
    .map((r) => {
      const o: Record<string, string> = {};
      header.forEach((h, i) => (o[h] = s(r[i]).trim()));
      return o;
    });
}

const changed = (row: Row, last: Row | undefined, idx: number) => !last || s(row[idx]) !== s(last[idx]);

/** A whole 1-5 To Apply score, or undefined for blank / not a number. */
function scoreNumber(v: string | undefined): number | undefined {
  const n = parseFloat(String(v ?? '').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.max(1, Math.min(5, Math.round(n))) : undefined;
}

function fitNumber(v: string): number | undefined {
  const n = parseFloat(v.replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : undefined;
}

function toIso(v: string, fallback: string): string {
  if (!v) return fallback;
  const d = new Date(v.length === 10 ? `${v}T09:00:00+08:00` : v);
  return Number.isNaN(d.getTime()) ? fallback : d.toISOString();
}

const escapeRe = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** True when `name` appears in `text` as whole words ("HSBC" is in "HSBC has", not in "HSBCnet"). */
export function containsWords(text: string, name: string): boolean {
  const n = norm(name);
  if (!n) return false;
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(n)}($|[^\\p{L}\\p{N}])`, 'u').test(norm(text));
}

/**
 * Company match, shared with the Updates page. Returns nothing when it is not
 * sure (two different applications fit equally well), so a status is never
 * written to the wrong application.
 */
export function matchApplication(company: string, role: string, apps: Application[]): Application | undefined {
  const c = norm(company);
  if (!c) return undefined;
  const live = apps.filter((a) => !a.deletedAt && a.company);
  let candidates = live.filter((a) => norm(a.company) === c);
  if (candidates.length === 0) candidates = live.filter((a) => containsWords(company, a.company) || containsWords(a.company, company));
  if (candidates.length > 1) {
    // Prefer the most specific company name ("HSBC Life" over "HSBC" when the text says "HSBC Life").
    const longest = Math.max(...candidates.map((a) => (containsWords(company, a.company) ? a.company.length : 0)));
    if (longest > 0) candidates = candidates.filter((a) => containsWords(company, a.company) && a.company.length === longest);
  }
  if (candidates.length <= 1) return candidates[0];
  const r = norm(role);
  const byRole = r ? candidates.filter((a) => norm(a.jobTitle).includes(r) || r.includes(norm(a.jobTitle))) : [];
  return byRole.length === 1 ? byRole[0] : undefined;
}

/**
 * Read the sheet and work out what changed there since Career OS last wrote it.
 * Returns full records ready for localWorkspace.mergeFromRemote.
 */
export async function readSheetChanges(
  spreadsheetId: string,
  local: WorkspaceData,
  /** Called with the sheet's stored copy before merging; may return a re-keyed local workspace. */
  reconcile?: (snapshot: Snapshot) => WorkspaceData | void
): Promise<SheetChanges> {
  const meta = await ensureWorkspaceTabs(spreadsheetId);
  const tabs = [SHEET_TABS.system, SHEET_TABS.tracker, SHEET_TABS.toApply, SHEET_TABS.updates, SHEET_TABS.interviews, SHEET_TABS.history, SHEET_TABS.audit, SHEET_TABS.questions, SHEET_TABS.patrol];
  const query = tabs.map((t) => `ranges=${encodeURIComponent(`${q(t)}!A:Z`)}`).join('&');
  const res = await sheetsFetch<{ valueRanges?: { values?: Row[] }[] }>(
    `${SHEETS_API}/${spreadsheetId}/values:batchGet?${query}&valueRenderOption=FORMATTED_VALUE`
  );
  const [sysV, trackerV, toApplyV, updatesV, interviewsV, historyV, auditV, questionsV, patrolV] = (res.valueRanges ?? []).map((r) => r.values);
  // A record edited in the sheet must end up strictly newer than its local copy, or the local
  // merge (newest wins) keeps the stale one when both land in the same millisecond.
  const latestLocal = [
    ...local.applications, ...local.opportunities, ...local.actions,
    ...(local.interviews ?? []), ...(local.evidenceInbox ?? []), ...(local.questions ?? [])
  ].reduce((max, x) => Math.max(max, Date.parse(x.updatedAt) || 0), 0);
  // Only nudge by a moment: a copy stamped far ahead (another device's clock) isn't chased.
  const nowMs = Date.now();
  const now = new Date(latestLocal >= nowMs && latestLocal - nowMs < 1000 ? latestLocal + 1 : nowMs).toISOString();
  const today = now.slice(0, 10);

  let snap = parseSnapshot(sysV) ?? {};
  // A v1 Career OS sheet: migrate its old tabs once.
  if (!sysV?.length && meta.tabs.has('Opportunities')) {
    try {
      const legacy = await readLegacyWorkspace(spreadsheetId);
      snap = { ...legacy, settings: legacy.settings ? ({ ...local.settings, ...legacy.settings } as WorkspaceSettings) : undefined };
    } catch {
      /* legacy tabs unreadable; carry on with the new layout */
    }
  }
  if (reconcile) local = reconcile(snap) ?? local;
  const last = snap.lastRows ?? {};

  // Work on copies that start from the newest of (local, snapshot) per id.
  const pick = <T extends { id: string; updatedAt: string }>(localList: T[], snapList: T[] | undefined): Map<string, T> => {
    const m = new Map<string, T>();
    for (const x of snapList ?? []) m.set(x.id, x);
    for (const x of localList) {
      const ex = m.get(x.id);
      if (!ex || x.updatedAt >= ex.updatedAt) m.set(x.id, x);
    }
    return m;
  };
  const apps = pick(local.applications, snap.applications);
  const opps = pick(local.opportunities, snap.opportunities);
  const acts = pick(local.actions, snap.actions);
  const ints = pick(local.interviews ?? [], snap.interviews);
  const upds = pick(local.evidenceInbox ?? [], snap.evidenceInbox);
  const qsts = pick(local.questions ?? [], snap.questions);

  const touched = { opp: new Set<string>(), app: new Set<string>(), act: new Set<string>(), int: new Set<string>(), upd: new Set<string>(), qst: new Set<string>() };
  const statuses = local.settings.applicationStatuses;
  const newUpdates: EvidenceInboxItem[] = [];
  const historyAdds: Row[] = [];

  // --- Tracker
  const H = SHEET_HEADERS.tracker;
  for (const r of rowsToRecords(trackerV)) {
    const row = H.map((h) => r[h] ?? '');
    const id = r['ID'] || stableRecordId('APP', ['tracker', r['Company'], r['Job Title'], r['Applied Date']]);
    let app = id ? apps.get(id) : undefined;
    const prevRow = id ? last.tracker?.[id] : undefined;
    if (!app) {
      if (!r['Company'] && !r['Job Title']) continue;
      const newId = id && /^APP-/.test(id) ? id : stableRecordId('APP', ['tracker', r['Company'], r['Job Title'], r['Applied Date']]);
      app = {
        id: newId,
        company: r['Company'],
        jobTitle: r['Job Title'],
        status: normaliseStatus(r['Status'], statuses) || 'Applied',
        appliedDate: r['Applied Date'] || today,
        applicationChannel: r['Channel'] || 'Direct',
        applicationMethod: 'Other',
        evidenceSource: 'Google Sheet',
        notes: r['Notes'] || undefined,
        agency: r['Agency'] || undefined,
        closeReason: r['Close Reason'] || undefined,
        lastActivityAt: toIso(r['Last Update'], now),
        createdAt: now,
        updatedAt: now,
        deletedAt: null
      };
      apps.set(app.id, app);
      touched.app.add(app.id);
      historyAdds.push([today, app.id, app.company, '', app.status, 'Google Sheet', 'Row added in sheet']);
    } else if (prevRow) {
      const patch: Partial<Application> = {};
      if (changed(row, prevRow, 1)) patch.company = r['Company'];
      if (changed(row, prevRow, 2)) patch.jobTitle = r['Job Title'];
      if (changed(row, prevRow, 3) && r['Status']) patch.status = normaliseStatus(r['Status'], statuses);
      if (changed(row, prevRow, 6) && r['Applied Date']) patch.appliedDate = r['Applied Date'];
      if (changed(row, prevRow, 9)) patch.applicationChannel = r['Channel'];
      if (changed(row, prevRow, 15)) patch.notes = r['Notes'] || undefined;
      if (changed(row, prevRow, 16)) patch.agency = r['Agency'] || undefined;
      if (changed(row, prevRow, 17)) patch.closeReason = r['Close Reason'] || undefined;
      if (Object.keys(patch).length) {
        if (patch.status && patch.status !== app.status) {
          historyAdds.push([today, app.id, app.company, app.status, patch.status, 'Google Sheet', 'Edited in sheet']);
        }
        app = { ...app, ...patch, lastActivityAt: toIso(r['Last Update'], now), updatedAt: now };
        apps.set(app.id, app);
        touched.app.add(app.id);
      }
      // Location / pay / link live on the linked job.
      const oppId = app.linkedOpportunityId;
      const opp = oppId ? opps.get(oppId) : undefined;
      if (opp && (changed(row, prevRow, 11) || changed(row, prevRow, 12) || changed(row, prevRow, 14) || changed(row, prevRow, 18))) {
        opps.set(opp.id, {
          ...opp,
          location: r['Location'] || opp.location,
          salaryRange: r['Salary (HK$/月)'] || undefined,
          canonicalUrl: r['Job Link'] || undefined,
          variablePay: r['Bonus / Commission'] || undefined,
          updatedAt: now
        });
        touched.opp.add(opp.id);
      }
    }
    // Next step typed in the sheet → a pending action.
    const nextTitle = r['Next Step'];
    if (nextTitle && (!prevRow || changed(row, prevRow, 4) || changed(row, prevRow, 5))) {
      const current = nextStepFor(app.id, Array.from(acts.values()));
      const due = r['Next Step Date'] || today;
      if (current && norm(current.title) === norm(nextTitle)) {
        if (current.dueDate !== due) {
          acts.set(current.id, { ...current, dueDate: due, updatedAt: now });
          touched.act.add(current.id);
        }
      } else {
        const act: ActionItem = {
          id: generateRecordId('ACT'),
          title: nextTitle,
          actionType: 'Follow Up',
          priority: 'Medium',
          status: 'Pending',
          dueDate: due,
          linkedRecordId: app.id,
          notes: `${app.company} · from Google Sheet`,
          createdAt: now,
          updatedAt: now,
          completedAt: null,
          deletedAt: null
        };
        acts.set(act.id, act);
        touched.act.add(act.id);
      }
    }
  }

  // --- To Apply
  const TA = SHEET_HEADERS.toApply;
  for (const r of rowsToRecords(toApplyV)) {
    const row = TA.map((h) => r[h] ?? '');
    const id = r['ID'] || stableRecordId('OPP', ['toApply', r['Company'], r['Job Title'], r['Job Link']]);
    let opp = id ? opps.get(id) : undefined;
    const prevRow = id ? last.toApply?.[id] : undefined;
    const decision = norm(r['Decision']);
    if (!opp) {
      if (!r['Company'] && !r['Job Title']) continue;
      opp = {
        id: id && /^OPP-/.test(id) ? id : stableRecordId('OPP', ['toApply', r['Company'], r['Job Title'], r['Job Link']]),
        company: r['Company'],
        jobTitle: r['Job Title'],
        opportunityType: 'Permanent',
        jobSource: /linkedin/i.test(r['Job Link']) ? 'LinkedIn' : 'Other',
        canonicalUrl: r['Job Link'] || undefined,
        location: r['Location'] || local.careerProfile.preferredLocation || 'Hong Kong',
        salaryRange: r['Salary'] || undefined,
        status: 'Evaluating',
        notes: r['Gap / Note'] || undefined,
        atsFitScore: fitNumber(r['Fit']),
        score: scoreNumber(r['Score']),
        scoreReason: r['Score Reason'] || undefined,
        variablePay: r['Bonus / Commission'] || undefined,
        createdAt: now,
        updatedAt: now,
        deletedAt: null
      };
      opps.set(opp.id, opp);
      touched.opp.add(opp.id);
    } else if (prevRow) {
      const patch: Partial<Opportunity> = {};
      if (changed(row, prevRow, 2)) patch.jobTitle = r['Job Title'];
      if (changed(row, prevRow, 3)) patch.company = r['Company'];
      if (changed(row, prevRow, 4)) patch.location = r['Location'];
      if (changed(row, prevRow, 5)) patch.atsFitScore = fitNumber(r['Fit']);
      if (changed(row, prevRow, 6)) patch.salaryRange = r['Salary'] || undefined;
      if (changed(row, prevRow, 7)) patch.canonicalUrl = r['Job Link'] || undefined;
      if (changed(row, prevRow, 8)) patch.notes = r['Gap / Note'] || undefined;
      if (changed(row, prevRow, 11)) patch.score = scoreNumber(r['Score']);
      if (changed(row, prevRow, 12)) patch.scoreReason = r['Score Reason'] || undefined;
      if (changed(row, prevRow, 13)) patch.variablePay = r['Bonus / Commission'] || undefined;
      if (Object.keys(patch).length) {
        opp = { ...opp, ...patch, updatedAt: now };
        opps.set(opp.id, opp);
        touched.opp.add(opp.id);
      }
    }
    if (!prevRow || changed(row, prevRow, 9)) {
      if (decision === 'skip' && opp.status !== 'Archived') {
        opp = { ...opp, status: 'Archived', updatedAt: now };
      } else if (decision === 'shortlist' && opp.status === 'Evaluating') {
        opp = { ...opp, status: 'Interested', updatedAt: now };
      } else if ((decision === 'applied' || decision === 'apply') && !opp.linkedApplicationId) {
        const app: Application = {
          id: generateRecordId('APP'),
          linkedOpportunityId: opp.id,
          company: opp.company,
          jobTitle: opp.jobTitle,
          status: 'Applied',
          appliedDate: today,
          applicationChannel: opp.jobSource === 'LinkedIn' ? 'LinkedIn' : 'Direct',
          applicationMethod: 'Other',
          evidenceSource: 'Google Sheet',
          lastActivityAt: now,
          createdAt: now,
          updatedAt: now,
          deletedAt: null
        };
        apps.set(app.id, app);
        touched.app.add(app.id);
        historyAdds.push([today, app.id, app.company, '', 'Applied', 'Google Sheet', 'Marked Applied in To Apply']);
        opp = { ...opp, status: 'Applied', linkedApplicationId: app.id, updatedAt: now };
      }
      opps.set(opp.id, opp);
      if (opp.updatedAt === now) touched.opp.add(opp.id);
    }
  }

  // --- Updates (your AI patrol appends rows here)
  const UH = SHEET_HEADERS.updates;
  const appList = () => Array.from(apps.values());
  for (const r of rowsToRecords(updatesV)) {
    const row = UH.map((h) => r[h] ?? '');
    const id = r['ID'] || stableRecordId('EVI', ['updates', r['Received'], r['Source'], r['From'], r['Subject'], r['Company'], r['Excerpt']]);
    const existing = id ? upds.get(id) : undefined;
    const prevRow = id ? last.updates?.[id] : undefined;
    const review = norm(r['Review']);
    if (!existing) {
      if (!r['Subject'] && !r['Excerpt'] && !r['Company']) continue;
      const matched = (r['Matched ID'] && apps.get(r['Matched ID'])) || matchApplication(r['Company'], r['Role'], appList());
      const item: EvidenceInboxItem = {
        id: id && /^EVI-/.test(id) ? id : stableRecordId('EVI', ['updates', r['Received'], r['Source'], r['From'], r['Subject'], r['Company'], r['Excerpt']]),
        sourceChannel: (UPDATE_SOURCES.includes(r['Source']) ? r['Source'] : 'AI Patrol') as EvidenceInboxItem['sourceChannel'],
        sender: r['From'] || r['Source'] || 'AI Patrol',
        subjectOrTitle: r['Subject'] || `${r['Company']} update`,
        receivedAt: toIso(r['Received'], now),
        rawExcerpt: r['Excerpt'] || r['Subject'] || '',
        extractedCompany: r['Company'] || matched?.company,
        extractedRole: r['Role'] || undefined,
        suggestedStatus: r['Suggested Status'] ? normaliseStatus(r['Suggested Status'], statuses) : undefined,
        matchedApplicationId: matched?.id,
        status: review === 'dismissed' ? 'Dismissed' : review === 'applied' ? 'Confirmed' : matched ? 'Matched' : 'Unreviewed',
        createdAt: now,
        updatedAt: now,
        deletedAt: null
      };
      upds.set(item.id, item);
      touched.upd.add(item.id);
      if (item.status === 'Matched' || item.status === 'Unreviewed') newUpdates.push(item);
    } else if (prevRow && changed(row, prevRow, 9)) {
      const status: EvidenceInboxItem['status'] =
        review === 'dismissed' ? 'Dismissed' : review === 'applied' ? 'Confirmed' : existing.matchedApplicationId ? 'Matched' : 'Unreviewed';
      upds.set(existing.id, { ...existing, status, updatedAt: now });
      touched.upd.add(existing.id);
    }
  }

  // --- Interviews
  const IH = SHEET_HEADERS.interviews;
  for (const r of rowsToRecords(interviewsV)) {
    const row = IH.map((h) => r[h] ?? '');
    const id = r['ID'] || stableRecordId('INT', ['interviews', r['Company'], r['Round'], r['Date']]);
    const existing = id ? ints.get(id) : undefined;
    const prevRow = id ? last.interviews?.[id] : undefined;
    if (!existing) {
      if (!r['Company']) continue;
      const app = (r['Application ID'] && apps.get(r['Application ID'])) || matchApplication(r['Company'], r['Job Title'], appList());
      const rec: InterviewRecord = {
        id: id && /^INT-/.test(id) ? id : stableRecordId('INT', ['interviews', r['Company'], r['Round'], r['Date']]),
        linkedApplicationId: app?.id,
        company: r['Company'],
        jobTitle: r['Job Title'] || s(app?.jobTitle),
        roundNumber: 1,
        roundName: r['Round'] || 'Round 1',
        interviewType: 'Other',
        scheduledAt: toIso(r['Date'].replace(' ', 'T'), now),
        status: 'Scheduled',
        postNotes: r['Notes / Feedback'] || undefined,
        createdAt: now,
        updatedAt: now,
        deletedAt: null
      };
      ints.set(rec.id, rec);
      touched.int.add(rec.id);
    } else if (prevRow) {
      const patch: Partial<InterviewRecord> = {};
      if (changed(row, prevRow, 4)) patch.roundName = r['Round'];
      if (changed(row, prevRow, 6) && r['Date']) patch.scheduledAt = toIso(r['Date'].replace(' ', 'T'), existing.scheduledAt);
      if (changed(row, prevRow, 7) && r['Status']) patch.status = r['Status'] as InterviewRecord['status'];
      if (changed(row, prevRow, 8)) patch.postNotes = r['Notes / Feedback'] || undefined;
      if (Object.keys(patch).length) {
        ints.set(existing.id, { ...existing, ...patch, updatedAt: now });
        touched.int.add(existing.id);
      }
    }
  }

  // --- Question Bank (the AI patrol appends rows with a blank ID)
  const QH = SHEET_HEADERS.questions;
  for (const r of rowsToRecords(questionsV)) {
    const row = QH.map((h) => r[h] ?? '');
    if (!r['Question']) continue;
    const id = r['ID'] || stableRecordId('QST', ['questions', r['Company'], r['Interview Date'], r['Question'], r['Source']]);
    const existing = qsts.get(id);
    const prevRow = last.questions?.[id];
    if (!existing) {
      const iv = Array.from(ints.values()).find((i) => !i.deletedAt && (r['Source'] || '').includes(i.id));
      const rec: InterviewQuestion = {
        id: /^QST-/.test(id) ? id : stableRecordId('QST', ['questions', r['Company'], r['Interview Date'], r['Question'], r['Source']]),
        interviewId: iv?.id,
        applicationId: iv?.linkedApplicationId,
        company: r['Company'] || s(iv?.company),
        interviewDate: r['Interview Date'] || (iv ? iv.scheduledAt.slice(0, 10) : ''),
        question: r['Question'],
        type: normaliseType(r['Type']),
        howIAnswered: r['How I Answered'] || '',
        assessment: normaliseAssessment(r['Assessment']),
        betterAnswer: r['Better Answer'] || '',
        source: r['Source'] || 'Google Sheet',
        createdAt: toIso(r['Added At'], now),
        updatedAt: now,
        deletedAt: null
      };
      if (isDuplicateQuestion(rec, Array.from(qsts.values()))) continue;
      qsts.set(rec.id, rec);
      touched.qst.add(rec.id);
    } else if (prevRow) {
      const patch: Partial<InterviewQuestion> = {};
      if (changed(row, prevRow, 2)) patch.company = r['Company'];
      if (changed(row, prevRow, 3)) patch.interviewDate = r['Interview Date'];
      if (changed(row, prevRow, 4)) patch.question = r['Question'];
      if (changed(row, prevRow, 5)) patch.type = normaliseType(r['Type']);
      if (changed(row, prevRow, 6)) patch.howIAnswered = r['How I Answered'] || '';
      if (changed(row, prevRow, 7)) patch.assessment = normaliseAssessment(r['Assessment']);
      if (changed(row, prevRow, 8)) patch.betterAnswer = r['Better Answer'] || '';
      if (Object.keys(patch).length) {
        qsts.set(existing.id, { ...existing, ...patch, updatedAt: now });
        touched.qst.add(existing.id);
      }
    }
  }

  const pickTouched = <T extends { id: string }>(m: Map<string, T>, ids: Set<string>) => Array.from(m.values()).filter((x) => ids.has(x.id));
  const sheetEdits = touched.app.size + touched.opp.size + touched.act.size + touched.int.size + touched.upd.size + touched.qst.size;

  return {
    // Snapshot records (for a new device) plus everything edited in the sheet.
    opportunities: [...(snap.opportunities ?? []), ...pickTouched(opps, touched.opp)],
    applications: [...(snap.applications ?? []), ...pickTouched(apps, touched.app)],
    actions: [...(snap.actions ?? []), ...pickTouched(acts, touched.act)],
    interviews: [...(snap.interviews ?? []), ...pickTouched(ints, touched.int)],
    contacts: snap.contacts ?? [],
    careerEvidence: snap.careerEvidence ?? [],
    evidenceInbox: [...(snap.evidenceInbox ?? []), ...pickTouched(upds, touched.upd)],
    cvVersions: snap.cvVersions ?? [],
    questions: [...(snap.questions ?? []), ...pickTouched(qsts, touched.qst)],
    careerProfile: snap.careerProfile ?? null,
    settings: snap.settings ?? null,
    sheetEdits,
    newUpdates,
    history: [...rowsToRecords(historyV).map((r) => SHEET_HEADERS.history.map((h) => r[h] ?? '')), ...historyAdds],
    syncedAt: now,
    fingerprint: fingerprint([trackerV, toApplyV, updatesV, interviewsV, questionsV]),
    audit: auditFromRows(auditV),
    lastPatrol: latestPatrolRun(patrolV)
  };
}

// ---------------------------------------------------------------- write

export async function writeWorkspaceToSheets(
  spreadsheetId: string,
  data: WorkspaceData,
  existingHistory: Row[] = [],
  /** From readSheetChanges: abort if the hand-editable tabs changed since then. */
  expectedFingerprint?: string,
  /** Audit rows already in the sheet, kept alongside this device's events. */
  existingAudit: AuditEvent[] = []
): Promise<SyncResult> {
  const meta = await ensureWorkspaceTabs(spreadsheetId);
  const live = <T extends { deletedAt?: string | null }>(xs: T[] | undefined) => (xs ?? []).filter((x) => !x.deletedAt);

  const apps = live(data.applications).sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
  const appliedOpps = new Set(apps.map((a) => a.linkedOpportunityId).filter(Boolean));
  const toApply = live(data.opportunities)
    .filter((o) => (o.status === 'Evaluating' || o.status === 'Interested') && !o.linkedApplicationId && !appliedOpps.has(o.id))
    .sort((a, b) => (b.atsFitScore ?? -1) - (a.atsFitScore ?? -1));
  const updates = live(data.evidenceInbox).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  const interviews = live(data.interviews).sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt));

  const trackerRows = apps.map((a) => trackerRow(a, data));
  const toApplyRows = toApply.map(toApplyRow);
  const updateRows = updates.map(updatesRow);
  const interviewRows = interviews.map(interviewRow);
  const questionRows = live(data.questions)
    .sort((a, b) => b.interviewDate.localeCompare(a.interviewDate) || b.createdAt.localeCompare(a.createdAt))
    .map(questionRow);

  // Status History: keep every row already there (AI-written included), add ours, de-duplicate.
  const seen = new Set<string>();
  const historyRows = [...existingHistory, ...historyFromAudit(data.auditLogs, data.applications)]
    .filter((r) => {
      const key = `${r[0]}|${r[1]}|${r[4]}`;
      if (!r[1] || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => s(b[0]).localeCompare(s(a[0])));

  const byId = (rows: Row[]) => Object.fromEntries(rows.map((r) => [r[0], r]));
  const snap: Snapshot = {
    opportunities: data.opportunities,
    applications: data.applications,
    actions: data.actions,
    interviews: data.interviews,
    contacts: data.contacts,
    careerEvidence: data.careerEvidence,
    evidenceInbox: data.evidenceInbox,
    cvVersions: data.cvVersions,
    questions: data.questions ?? [],
    careerProfile: data.careerProfile,
    settings: data.settings,
    lastRows: {
      tracker: byId(trackerRows),
      toApply: byId(toApplyRows),
      updates: byId(updateRows),
      interviews: byId(interviewRows),
      // Question rows are keyed by ID in column B.
      questions: Object.fromEntries(questionRows.map((r) => [r[1], r]))
    }
  };

  const T = SHEET_TABS;

  // Read the current size of every tab we rewrite. The editable tabs are read in
  // full: if someone (or the AI patrol) changed them since readSheetChanges, stop
  // and let the caller sync again instead of overwriting their rows.
  const sizeTabs = [...EDITABLE_TABS, T.history, T.system, T.audit] as string[];
  const current = await sheetsFetch<{ valueRanges?: { values?: Row[] }[] }>(
    `${SHEETS_API}/${spreadsheetId}/values:batchGet?${sizeTabs
      .map((t) => `ranges=${encodeURIComponent(`${q(t)}!A:Z`)}`)
      .join('&')}&valueRenderOption=FORMATTED_VALUE`
  );
  const currentValues = (current.valueRanges ?? []).map((r) => r.values ?? []);
  if (expectedFingerprint && fingerprint(currentValues.slice(0, EDITABLE_TABS.length)) !== expectedFingerprint) {
    throw new SheetChangedError();
  }
  const prevSize = new Map<string, { rows: number; cols: number }>();
  sizeTabs.forEach((t, i) => {
    const v = currentValues[i];
    prevSize.set(t, { rows: v.length, cols: v.reduce((m, r) => Math.max(m, r.length), 0) });
  });

  /**
   * Overwrite a tab in place: new rows first, then blank rows and cells over
   * anything left from the previous write. Nothing is cleared first, so a failed
   * write leaves the last good copy in the sheet.
   */
  const padded = (tab: string, rows: Row[], startCol = 0, endCol?: number): Row[] => {
    const prev = prevSize.get(tab) ?? { rows: 0, cols: 0 };
    const width = Math.max(
      rows.reduce((m, r) => Math.max(m, r.length), 0),
      endCol !== undefined ? endCol - startCol : prev.cols - startCol
    );
    const out = rows.map((r) => [...r, ...Array(Math.max(0, width - r.length)).fill('')]);
    while (out.length < prev.rows) out.push(Array(width).fill(''));
    return out;
  };

  // Tracker column I ("Days Since Update") is one array formula, so data goes in two blocks around it.
  const trackerLeft = [SHEET_HEADERS.tracker.slice(0, 8), ...trackerRows.map((r) => r.slice(0, 8))];
  const trackerRight = [SHEET_HEADERS.tracker.slice(9), ...trackerRows.map((r) => r.slice(9))];

  await sheetsFetch(`${SHEETS_API}/${spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'RAW',
      data: [
        { range: `${q(T.tracker)}!A1`, values: padded(T.tracker, trackerLeft, 0, 8) },
        { range: `${q(T.tracker)}!J1`, values: padded(T.tracker, trackerRight, 9, SHEET_HEADERS.tracker.length) },
        { range: `${q(T.toApply)}!A1`, values: padded(T.toApply, [SHEET_HEADERS.toApply, ...toApplyRows]) },
        { range: `${q(T.updates)}!A1`, values: padded(T.updates, [SHEET_HEADERS.updates, ...updateRows]) },
        { range: `${q(T.interviews)}!A1`, values: padded(T.interviews, [SHEET_HEADERS.interviews, ...interviewRows]) },
        { range: `${q(T.questions)}!A1`, values: padded(T.questions, [SHEET_HEADERS.questions, ...questionRows]) },
        { range: `${q(T.history)}!A1`, values: padded(T.history, [SHEET_HEADERS.history, ...historyRows]) },
        { range: `${q(T.patrol)}!A1`, values: [SHEET_HEADERS.patrol] },
        { range: `${q(T.system)}!A1`, values: padded(T.system, snapshotRows(snap)) },
        {
          range: `${q(T.audit)}!A1`,
          values: padded(T.audit, [
            SHEET_HEADERS.audit,
            ...Array.from(new Map([...existingAudit, ...data.auditLogs].map((e) => [e.auditId, e])).values())
              .filter((e) => e.eventType !== 'READ')
              .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
              .slice(0, MAX_SHEET_AUDIT_ROWS)
              .map(auditRow)
          ])
        }
      ]
    })
  });

  const active = data.settings.applicationStatuses.filter((x) => !['Rejected', 'Withdrawn', 'Accepted'].includes(x));
  await sheetsFetch(`${SHEETS_API}/${spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: [
        { range: `${q(T.dashboard)}!A1`, values: dashboardValues(active, data.settings.followUpUrgencyDays?.urgent || 14) },
        {
          range: `${q(T.tracker)}!I1`,
          values: [[`={"Days Since Update";ARRAYFORMULA(IF(H2:H="","",TODAY()-IFERROR(DATEVALUE(H2:H),H2:H)))}`]]
        }
      ]
    })
  });
  await applyStatusDropdown(spreadsheetId, meta, data.settings.applicationStatuses).catch(() => undefined);

  const syncedAt = new Date().toISOString();
  saveGoogleConnection({ lastSyncAt: syncedAt, lastSyncDirection: 'push' });
  return {
    opportunitiesCount: toApply.length,
    applicationsCount: apps.length,
    actionsCount: live(data.actions).length,
    interviewsCount: interviews.length,
    contactsCount: live(data.contacts).length,
    careerEvidenceCount: live(data.careerEvidence).length,
    evidenceInboxCount: updates.length,
    syncedAt
  };
}

// ---------------------------------------------------------- import (read only)

/**
 * Reads every tab of a spreadsheet the user picked, for a one-off import into
 * Career OS. Read only: nothing is ever written to that spreadsheet.
 */
export async function readSpreadsheetForImport(spreadsheetId: string): Promise<{ title: string; tabs: { name: string; rows: string[][] }[] }> {
  const meta = await readMeta(spreadsheetId);
  const names = Array.from(meta.tabs.keys()).filter((n) => n !== SHEET_TABS.system);
  if (names.length === 0) return { title: meta.title, tabs: [] };
  const res = await sheetsFetch<{ valueRanges?: { values?: Row[] }[] }>(
    `${SHEETS_API}/${spreadsheetId}/values:batchGet?${names
      .map((t) => `ranges=${encodeURIComponent(`${q(t)}!A1:AZ2000`)}`)
      .join('&')}&valueRenderOption=FORMATTED_VALUE`
  );
  return {
    title: meta.title,
    tabs: names.map((name, i) => ({ name, rows: (res.valueRanges?.[i]?.values ?? []).map((r) => r.map((c) => s(c))) }))
  };
}
