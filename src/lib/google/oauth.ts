import { GoogleConnectionState } from '../../types';

/**
 * Browser-only Google sign-in (Google Identity Services token model).
 *
 * - No client secret, no server-side code exchange: the access token is issued
 *   by Google straight to this browser tab and never touches the Career OS Worker.
 * - Tokens live in memory + sessionStorage only (gone when the tab closes).
 * - Scope is `drive.file`: the app can only see files it created, or files the
 *   user explicitly picks with the Google Picker.
 */

const TOKEN_STORAGE_KEY = 'career_os_v5_google_token';
const LEGACY_TOKEN_KEYS = ['career_os_v2_google_tokens'];
const CONNECTION_STORAGE_KEY = 'career_os_v2_google_connection';

export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/drive.file'
].join(' ');

export interface StoredGoogleTokens {
  accessToken: string;
  expiresAt: number;
  scope: string;
}

export interface PublicGoogleConfig {
  configured: boolean;
  clientId: string | null;
  pickerApiKey: string | null;
  appId: string | null;
}

export const INITIAL_GOOGLE_CONNECTION: GoogleConnectionState = {
  connected: false,
  userEmail: null,
  userName: null,
  sheetsConnected: false,
  spreadsheetId: null,
  spreadsheetTitle: null,
  spreadsheetUrl: null,
  driveConnected: false,
  driveFolderId: null,
  driveFolderName: null,
  driveFolderUrl: null,
  lastSyncAt: null,
  lastBackupAt: null,
  lastSyncDirection: null
};

// ---------- Minimal typings for Google Identity Services ----------
interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
  error_description?: string;
}
interface GisTokenClient {
  requestAccessToken: (overrides?: { prompt?: string; login_hint?: string }) => void;
}
interface GisOAuth2 {
  initTokenClient: (cfg: {
    client_id: string;
    scope: string;
    callback: (resp: GisTokenResponse) => void;
    error_callback?: (err: { type?: string; message?: string }) => void;
    login_hint?: string;
  }) => GisTokenClient;
  revoke: (token: string, done?: () => void) => void;
}
declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GisOAuth2 } } & Record<string, unknown>;
  }
}

// ---------- Connection metadata (no secrets) ----------
export function readGoogleConnection(): GoogleConnectionState {
  try {
    const raw = localStorage.getItem(CONNECTION_STORAGE_KEY);
    if (!raw) return INITIAL_GOOGLE_CONNECTION;
    return { ...INITIAL_GOOGLE_CONNECTION, ...(JSON.parse(raw) as Partial<GoogleConnectionState>) };
  } catch {
    return INITIAL_GOOGLE_CONNECTION;
  }
}

export function saveGoogleConnection(patch: Partial<GoogleConnectionState>): GoogleConnectionState {
  const next: GoogleConnectionState = { ...readGoogleConnection(), ...patch };
  localStorage.setItem(CONNECTION_STORAGE_KEY, JSON.stringify(next));
  return next;
}

// ---------- Token storage (session only) ----------
let inMemoryTokens: StoredGoogleTokens | null = null;

function purgeLegacyTokens(): void {
  for (const k of LEGACY_TOKEN_KEYS) {
    try {
      localStorage.removeItem(k);
      sessionStorage.removeItem(k);
    } catch {
      // ignore
    }
  }
}

export function readStoredTokens(): StoredGoogleTokens | null {
  if (inMemoryTokens) return inMemoryTokens;
  purgeLegacyTokens();
  try {
    const raw = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    inMemoryTokens = JSON.parse(raw) as StoredGoogleTokens;
    return inMemoryTokens;
  } catch {
    return null;
  }
}

function saveStoredTokens(tokens: StoredGoogleTokens): void {
  inMemoryTokens = tokens;
  try {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
  } catch {
    // In-memory copy still works for this tab
  }
}

function clearStoredTokens(): void {
  inMemoryTokens = null;
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }
  purgeLegacyTokens();
}

export function hasLiveGoogleToken(): boolean {
  const t = readStoredTokens();
  return Boolean(t && Date.now() < t.expiresAt - 60_000);
}

// ---------- Config ----------
let cachedConfig: PublicGoogleConfig | null = null;

export async function fetchOAuthConfig(): Promise<PublicGoogleConfig> {
  if (cachedConfig) return cachedConfig;
  const buildTimeId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || null;
  let cfg: PublicGoogleConfig = {
    configured: Boolean(buildTimeId),
    clientId: buildTimeId,
    pickerApiKey: (import.meta.env.VITE_GOOGLE_PICKER_API_KEY as string | undefined) || null,
    appId: (import.meta.env.VITE_GOOGLE_APP_ID as string | undefined) || null
  };
  try {
    const res = await fetch('/api/config', { cache: 'no-store' });
    if (res.ok) {
      const body = (await res.json()) as Partial<PublicGoogleConfig>;
      cfg = {
        configured: Boolean(body.clientId || cfg.clientId),
        clientId: body.clientId || cfg.clientId,
        pickerApiKey: body.pickerApiKey || cfg.pickerApiKey,
        appId: body.appId || cfg.appId
      };
    }
  } catch {
    // Use build-time values
  }
  cachedConfig = cfg;
  return cfg;
}

// ---------- Script loading ----------
const scriptPromises = new Map<string, Promise<void>>();

export function loadScript(src: string): Promise<void> {
  const existing = scriptPromises.get(src);
  if (existing) return existing;
  const p = new Promise<void>((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => {
      scriptPromises.delete(src);
      reject(new Error(`Could not load ${src}. Check your network or ad-blocker.`));
    };
    document.head.appendChild(el);
  });
  scriptPromises.set(src, p);
  return p;
}

async function getGis(): Promise<GisOAuth2> {
  await loadScript('https://accounts.google.com/gsi/client');
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) throw new Error('Google Identity Services failed to initialise.');
  return oauth2;
}

// ---------- Token request ----------
let pendingRequest: Promise<StoredGoogleTokens> | null = null;

async function requestToken(prompt: '' | 'consent' | 'select_account'): Promise<StoredGoogleTokens> {
  if (pendingRequest) return pendingRequest;
  const config = await fetchOAuthConfig();
  if (!config.clientId) {
    throw new Error(
      'Google sign-in is not configured on this site yet. The operator needs to set GOOGLE_CLIENT_ID (public OAuth Web client ID) in Cloudflare.'
    );
  }
  const gis = await getGis();
  const hint = readGoogleConnection().userEmail ?? undefined;

  pendingRequest = new Promise<StoredGoogleTokens>((resolve, reject) => {
    const client = gis.initTokenClient({
      client_id: config.clientId as string,
      scope: GOOGLE_SCOPES,
      login_hint: hint,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Google sign-in was cancelled.'));
          return;
        }
        const tokens: StoredGoogleTokens = {
          accessToken: resp.access_token,
          expiresAt: Date.now() + Number(resp.expires_in ?? 3600) * 1000,
          scope: resp.scope ?? GOOGLE_SCOPES
        };
        if (!tokens.scope.includes('drive.file')) {
          reject(
            new Error('Google Drive access was not granted. Please tick the Drive permission so Career OS can save to your own Drive.')
          );
          return;
        }
        saveStoredTokens(tokens);
        resolve(tokens);
      },
      error_callback: (err) => {
        reject(
          new Error(
            err.type === 'popup_failed_to_open'
              ? 'Your browser blocked the Google popup. Allow popups for this site, then click "Connect Google" again.'
              : err.type === 'popup_closed'
                ? 'Google sign-in window was closed before finishing.'
                : err.message || 'Google sign-in failed.'
          )
        );
      }
    });
    client.requestAccessToken({ prompt, login_hint: hint });
  }).finally(() => {
    pendingRequest = null;
  });
  return pendingRequest;
}

/** Must be called from a click handler (opens a Google popup). */
export async function connectGoogleAccount(): Promise<GoogleConnectionState> {
  const prev = readGoogleConnection();
  const tokens = await requestToken(prev.connected ? '' : 'consent');

  let userEmail: string | null = prev.userEmail;
  let userName: string | null = prev.userName;
  try {
    const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokens.accessToken}` }
    });
    if (profileRes.ok) {
      const profile = (await profileRes.json()) as { email?: string; name?: string };
      userEmail = profile.email ?? userEmail;
      userName = profile.name ?? userName;
    }
  } catch {
    // non-fatal
  }

  return saveGoogleConnection({ connected: true, userEmail, userName });
}

export async function getValidAccessToken(): Promise<string> {
  const tokens = readStoredTokens();
  if (tokens && Date.now() < tokens.expiresAt - 60_000) {
    return tokens.accessToken;
  }
  if (!readGoogleConnection().connected) {
    throw new Error('Google account is not connected.');
  }
  // Silent-ish refresh: for a user who already consented this shows a brief
  // popup with no consent screen. Browsers may block it outside a click.
  try {
    const refreshed = await requestToken('');
    return refreshed.accessToken;
  } catch {
    throw new Error('Your Google session expired (Google limits browser sessions to about 1 hour). Click "Connect Google" to continue.');
  }
}

export async function disconnectGoogleAccount(): Promise<GoogleConnectionState> {
  const tokens = readStoredTokens();
  if (tokens?.accessToken) {
    try {
      const gis = await getGis();
      await new Promise<void>((resolve) => gis.revoke(tokens.accessToken, () => resolve()));
    } catch {
      // Best-effort revocation
    }
  }
  clearStoredTokens();
  localStorage.removeItem(CONNECTION_STORAGE_KEY);
  return INITIAL_GOOGLE_CONNECTION;
}

// ---------- Google Picker (lets drive.file open a user's existing Sheet) ----------
interface PickerNs {
  PickerBuilder: new () => PickerBuilder;
  ViewId: { SPREADSHEETS: string };
  Action: { PICKED: string; CANCEL: string };
  DocsView: new (viewId: string) => { setMimeTypes: (m: string) => unknown };
}
interface PickerBuilder {
  addView: (v: unknown) => PickerBuilder;
  setOAuthToken: (t: string) => PickerBuilder;
  setDeveloperKey: (k: string) => PickerBuilder;
  setAppId: (id: string) => PickerBuilder;
  setCallback: (cb: (data: { action: string; docs?: { id: string; name: string; url: string }[] }) => void) => PickerBuilder;
  build: () => { setVisible: (v: boolean) => void };
}

export async function isPickerAvailable(): Promise<boolean> {
  const cfg = await fetchOAuthConfig();
  return Boolean(cfg.pickerApiKey && cfg.appId);
}

/** Opens Google's file picker so the user can grant access to an existing spreadsheet. */
export async function pickExistingSpreadsheet(): Promise<{ id: string; name: string; url: string } | null> {
  const cfg = await fetchOAuthConfig();
  if (!cfg.pickerApiKey || !cfg.appId) {
    throw new Error('Google Picker is not configured on this site (GOOGLE_PICKER_API_KEY / GOOGLE_APP_ID).');
  }
  const token = await getValidAccessToken();
  await loadScript('https://apis.google.com/js/api.js');
  const gapi = (window as unknown as { gapi: { load: (n: string, cb: () => void) => void } }).gapi;
  await new Promise<void>((resolve) => gapi.load('picker', () => resolve()));
  const picker = (window.google as unknown as { picker: PickerNs }).picker;

  return new Promise((resolve) => {
    const view = new picker.DocsView(picker.ViewId.SPREADSHEETS);
    view.setMimeTypes('application/vnd.google-apps.spreadsheet');
    new picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(token)
      .setDeveloperKey(cfg.pickerApiKey as string)
      .setAppId(cfg.appId as string)
      .setCallback((data) => {
        if (data.action === picker.Action.PICKED && data.docs?.[0]) {
          resolve(data.docs[0]);
        } else if (data.action === picker.Action.CANCEL) {
          resolve(null);
        }
      })
      .build()
      .setVisible(true);
  });
}
