import { GoogleConnectionState } from '../../types';

const TOKEN_STORAGE_KEY = 'career_os_v2_google_tokens';
const CONNECTION_STORAGE_KEY = 'career_os_v2_google_connection';
const PKCE_VERIFIER_KEY = 'career_os_v2_pkce_verifier';
const OAUTH_STATE_KEY = 'career_os_v2_oauth_state';

export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/drive.file'
].join(' ');

export interface StoredGoogleTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
  scope: string;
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

export function getOAuthRedirectUri(): string {
  return `${window.location.origin}/oauth/callback`;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generateRandomString(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

async function createCodeChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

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

let inMemoryTokens: StoredGoogleTokens | null = null;

export function readStoredTokens(): StoredGoogleTokens | null {
  if (inMemoryTokens) return inMemoryTokens;
  try {
    // P0 Security Hardening: migrate/purge any legacy persistent localStorage tokens
    const legacy = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (legacy) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, legacy);
      inMemoryTokens = null;
  sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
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
  sessionStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
  inMemoryTokens = null;
  sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}

export async function fetchOAuthConfig(): Promise<{ configured: boolean; clientId: string | null }> {
  try {
    const res = await fetch('/api/oauth/config', { cache: 'no-store' });
    if (!res.ok) return { configured: false, clientId: null };
    return (await res.json()) as { configured: boolean; clientId: string | null };
  } catch {
    return { configured: false, clientId: null };
  }
}

export async function startGoogleOAuth(): Promise<void> {
  const config = await fetchOAuthConfig();
  if (!config.configured || !config.clientId) {
    throw new Error(
      'Google OAuth is not configured on this Cloudflare Worker yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Cloudflare Workers Settings -> Variables and Secrets.'
    );
  }

  const codeVerifier = generateRandomString(48);
  const codeChallenge = await createCodeChallenge(codeVerifier);
  const state = generateRandomString(24);

  sessionStorage.setItem(PKCE_VERIFIER_KEY, codeVerifier);
  sessionStorage.setItem(OAUTH_STATE_KEY, state);

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', config.clientId);
  authUrl.searchParams.set('redirect_uri', getOAuthRedirectUri());
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', GOOGLE_SCOPES);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'consent');

  window.location.assign(authUrl.toString());
}

export async function completeGoogleOAuthCallback(
  code: string,
  returnedState: string | null
): Promise<GoogleConnectionState> {
  const expectedState = sessionStorage.getItem(OAUTH_STATE_KEY);
  const codeVerifier = sessionStorage.getItem(PKCE_VERIFIER_KEY);

  sessionStorage.removeItem(OAUTH_STATE_KEY);
  sessionStorage.removeItem(PKCE_VERIFIER_KEY);

  if (!expectedState || returnedState !== expectedState) {
    throw new Error('OAuth state verification failed. Please try connecting again.');
  }
  if (!codeVerifier) {
    throw new Error('Missing PKCE code verifier. Please restart Google sign-in.');
  }

  const res = await fetch('/api/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      code,
      codeVerifier,
      redirectUri: getOAuthRedirectUri()
    })
  });

  const body = (await res.json()) as {
    access_token?: string;
    refresh_token?: string | null;
    expires_in?: number;
    scope?: string;
    message?: string;
  };

  if (!res.ok || !body.access_token) {
    throw new Error(body.message ?? 'Google token exchange failed.');
  }

  const existing = readStoredTokens();
  const tokens: StoredGoogleTokens = {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? existing?.refreshToken ?? null,
    expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
    scope: body.scope ?? GOOGLE_SCOPES
  };
  saveStoredTokens(tokens);

  let userEmail: string | null = null;
  let userName: string | null = null;
  try {
    const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokens.accessToken}` }
    });
    if (profileRes.ok) {
      const profile = (await profileRes.json()) as { email?: string; name?: string };
      userEmail = profile.email ?? null;
      userName = profile.name ?? null;
    }
  } catch {
    // Non-fatal if userinfo fails
  }

  return saveGoogleConnection({
    connected: true,
    userEmail,
    userName
  });
}

export async function getValidAccessToken(): Promise<string> {
  const tokens = readStoredTokens();
  if (!tokens) {
    throw new Error('Google account is not connected.');
  }

  if (Date.now() < tokens.expiresAt - 60_000) {
    return tokens.accessToken;
  }

  if (!tokens.refreshToken) {
    throw new Error('Google session expired. Please reconnect your Google account.');
  }

  const res = await fetch('/api/oauth/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: tokens.refreshToken })
  });

  const body = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    scope?: string;
    message?: string;
  };

  if (!res.ok || !body.access_token) {
    throw new Error(body.message ?? 'Unable to refresh Google access token. Please reconnect.');
  }

  const refreshed: StoredGoogleTokens = {
    ...tokens,
    accessToken: body.access_token,
    expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
    scope: body.scope || tokens.scope
  };
  saveStoredTokens(refreshed);
  return refreshed.accessToken;
}

export async function disconnectGoogleAccount(): Promise<GoogleConnectionState> {
  const tokens = readStoredTokens();
  if (tokens?.accessToken) {
    try {
      await fetch('/api/oauth/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: tokens.accessToken })
      });
    } catch {
      // Best-effort revocation
    }
  }

  inMemoryTokens = null;
  sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(CONNECTION_STORAGE_KEY);
  return INITIAL_GOOGLE_CONNECTION;
}
