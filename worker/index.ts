/**
 * Career OS Worker — stateless static host.
 *
 * This Worker only serves the built dashboard. It has no database, no KV,
 * no secrets, and no endpoint that receives user data, tokens or AI keys.
 * Everything a user stores lives in their own browser or their own Google Drive.
 *
 * The Content-Security-Policy below is what makes that promise enforceable:
 * the browser will refuse to send data anywhere except Google APIs and the
 * AI provider the user chose.
 */

export interface Env {
  ASSETS: Fetcher;
  /** Public OAuth "Web application" client ID. Not a secret. */
  GOOGLE_CLIENT_ID?: string;
  /** Optional: browser API key restricted to this site, for the Google Picker. Not a secret. */
  GOOGLE_PICKER_API_KEY?: string;
  /** Optional: Google Cloud project number, for the Google Picker. */
  GOOGLE_APP_ID?: string;
}

const CSP = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com/gsi/client https://apis.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "img-src 'self' data: blob: https://*.googleusercontent.com https://www.gstatic.com https://ssl.gstatic.com",
  "font-src 'self' data:",
  [
    "connect-src 'self'",
    'https://accounts.google.com',
    'https://www.googleapis.com',
    'https://sheets.googleapis.com',
    'https://content.googleapis.com',
    'https://generativelanguage.googleapis.com',
    'https://api.openai.com',
    'https://api.anthropic.com'
  ].join(' '),
  'frame-src https://accounts.google.com https://docs.google.com https://drive.google.com',
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

const SECURITY_HEADERS: Record<string, string> = {
  'content-security-policy': CSP,
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  // Google sign-in uses a popup that must be able to talk back to this window.
  'cross-origin-opener-policy': 'same-origin-allow-popups',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'strict-transport-security': 'max-age=31536000; includeSubDomains'
};

function withSecurityHeaders(res: Response): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  return out;
}

function json(body: unknown, status = 200): Response {
  return withSecurityHeaders(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
    })
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return json({
        status: 'ok',
        mode: 'stateless-static',
        storesUserData: false,
        googleSignInConfigured: Boolean(env.GOOGLE_CLIENT_ID)
      });
    }

    // Public, non-secret configuration the browser needs to start Google sign-in.
    if (url.pathname === '/api/config' || url.pathname === '/api/oauth/config') {
      return json({
        configured: Boolean(env.GOOGLE_CLIENT_ID),
        clientId: env.GOOGLE_CLIENT_ID ?? null,
        pickerApiKey: env.GOOGLE_PICKER_API_KEY ?? null,
        appId: env.GOOGLE_APP_ID ?? null
      });
    }

    if (url.pathname.startsWith('/api/')) {
      return json({ error: 'NOT_FOUND' }, 404);
    }

    // Android "Share to Career OS". The app's service worker normally answers this on the
    // device; if it isn't active yet, the shared text is dropped here unread.
    if (url.pathname === '/share-target') {
      return withSecurityHeaders(new Response(null, { status: 303, headers: { location: '/#/evidence', 'cache-control': 'no-store' } }));
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return withSecurityHeaders(new Response('Method Not Allowed', { status: 405 }));
    }

    const assetResponse = await env.ASSETS.fetch(request);
    if (assetResponse.status !== 404) {
      return withSecurityHeaders(assetResponse);
    }
    return withSecurityHeaders(await env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request)));
  }
};
