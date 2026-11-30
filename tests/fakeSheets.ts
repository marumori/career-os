/** A tiny in-memory stand-in for the Google Sheets REST API, enough for Career OS sync. */
export interface FakeSheet {
  tabs: Record<string, string[][]>;
  /** Make the next values:batchUpdate fail like a quota error. */
  failNextWrite: boolean;
  /** Runs once, right after the next values:batchGet (simulates the AI patrol writing mid-sync). */
  afterNextRead: (() => void) | null;
  reads: number;
}

const tabName = (r: string) => decodeURIComponent(r).replace(/!.*$/, '').replace(/^'|'$/g, '').replace(/''/g, "'");

export function installFakeSheets(): FakeSheet {
  const sheet: FakeSheet = { tabs: { Dashboard: [] }, failNextWrite: false, afterNextRead: null, reads: 0 };
  sessionStorage.setItem('career_os_v5_google_token', JSON.stringify({ accessToken: 't', expiresAt: Date.now() + 3600e3, scope: 'drive.file' }));
  localStorage.setItem('career_os_v2_google_connection', JSON.stringify({ connected: true, spreadsheetId: 'S1' }));
  const ok = (j: unknown, status = 200) => ({ ok: status < 300, status, json: async () => j });
  (globalThis as { fetch: unknown }).fetch = async (url: string, init?: { body?: string }) => {
    const u = new URL(url);
    const body = init?.body ? JSON.parse(init.body) : {};
    if (u.pathname.endsWith(':batchUpdate') && !u.pathname.includes('/values')) {
      for (const r of body.requests ?? []) if (r.addSheet) sheet.tabs[r.addSheet.properties.title] = [];
      return ok({});
    }
    if (u.pathname.endsWith('/values:batchGet')) {
      sheet.reads++;
      const out = { valueRanges: u.searchParams.getAll('ranges').map((r) => ({ values: (sheet.tabs[tabName(r)] ?? []).map((row) => row.map(String)) })) };
      // Trim trailing blank rows like the real API does.
      for (const vr of out.valueRanges) while (vr.values.length && vr.values[vr.values.length - 1].every((c) => c === '')) vr.values.pop();
      const f = sheet.afterNextRead;
      sheet.afterNextRead = null;
      f?.();
      return ok(out);
    }
    if (u.pathname.endsWith('/values:batchClear')) {
      for (const r of body.ranges) sheet.tabs[tabName(r)] = [];
      return ok({});
    }
    if (u.pathname.endsWith('/values:batchUpdate')) {
      if (sheet.failNextWrite) {
        sheet.failNextWrite = false;
        return ok({ error: { message: 'Quota exceeded' } }, 429);
      }
      for (const d of body.data) {
        const t = tabName(d.range);
        const col = /!([A-Z])/.exec(d.range)![1].charCodeAt(0) - 65;
        const rows = sheet.tabs[t] ?? (sheet.tabs[t] = []);
        d.values.forEach((v: string[], i: number) => {
          rows[i] = rows[i] ?? [];
          v.forEach((c, j) => (rows[i][col + j] = c));
        });
      }
      return ok({});
    }
    if (/spreadsheets\/S1$/.test(u.pathname)) {
      return ok({ properties: { title: 'Career OS Workspace' }, sheets: Object.keys(sheet.tabs).map((t, i) => ({ properties: { title: t, sheetId: i } })) });
    }
    return ok({ error: { message: `unhandled ${url}` } }, 404);
  };
  return sheet;
}

/** Non-blank data rows of a tab (header excluded). */
export function dataRows(sheet: FakeSheet, tab: string): string[][] {
  return (sheet.tabs[tab] ?? []).slice(1).filter((r) => r.some((c) => (c ?? '') !== ''));
}
