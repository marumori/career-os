export interface Env {
  ASSETS: Fetcher;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store'
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

async function handleOAuthTokenExchange(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'METHOD_NOT_ALLOWED', message: 'Use POST.' }, 405);
  }
  if (!env.GOOGLE_CLIENT_ID) {
    return jsonResponse(
      {
        error: 'OAUTH_NOT_CONFIGURED',
        message: 'GOOGLE_CLIENT_ID is not configured in Cloudflare Worker secrets.'
      },
      503
    );
  }

  let payload: { code?: string; codeVerifier?: string; redirectUri?: string };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return jsonResponse({ error: 'INVALID_JSON', message: 'Request body must be valid JSON.' }, 400);
  }

  if (!payload.code || !payload.codeVerifier || !payload.redirectUri) {
    return jsonResponse(
      {
        error: 'MISSING_PARAMETERS',
        message: 'code, codeVerifier, and redirectUri are required.'
      },
      400
    );
  }

  const form = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    grant_type: 'authorization_code',
    code: payload.code,
    code_verifier: payload.codeVerifier,
    redirect_uri: payload.redirectUri
  });
  if (env.GOOGLE_CLIENT_SECRET) {
    form.set('client_secret', env.GOOGLE_CLIENT_SECRET);
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: form.toString()
  });

  const tokenData = (await tokenRes.json()) as Record<string, unknown>;
  if (!tokenRes.ok) {
    return jsonResponse(
      {
        error: 'GOOGLE_TOKEN_EXCHANGE_FAILED',
        message: String(tokenData.error_description ?? tokenData.error ?? 'Token exchange failed')
      },
      tokenRes.status
    );
  }

  return jsonResponse({
    access_token: tokenData.access_token,
    refresh_token: tokenData.refresh_token ?? null,
    expires_in: tokenData.expires_in ?? 3600,
    scope: tokenData.scope ?? '',
    token_type: tokenData.token_type ?? 'Bearer'
  });
}

async function handleOAuthRefresh(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'METHOD_NOT_ALLOWED', message: 'Use POST.' }, 405);
  }
  if (!env.GOOGLE_CLIENT_ID) {
    return jsonResponse(
      {
        error: 'OAUTH_NOT_CONFIGURED',
        message: 'GOOGLE_CLIENT_ID is not configured in Cloudflare Worker secrets.'
      },
      503
    );
  }

  let payload: { refreshToken?: string };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return jsonResponse({ error: 'INVALID_JSON', message: 'Request body must be valid JSON.' }, 400);
  }

  if (!payload.refreshToken) {
    return jsonResponse({ error: 'MISSING_PARAMETERS', message: 'refreshToken is required.' }, 400);
  }

  const form = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    grant_type: 'refresh_token',
    refresh_token: payload.refreshToken
  });
  if (env.GOOGLE_CLIENT_SECRET) {
    form.set('client_secret', env.GOOGLE_CLIENT_SECRET);
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: form.toString()
  });

  const tokenData = (await tokenRes.json()) as Record<string, unknown>;
  if (!tokenRes.ok) {
    return jsonResponse(
      {
        error: 'GOOGLE_TOKEN_REFRESH_FAILED',
        message: String(tokenData.error_description ?? tokenData.error ?? 'Token refresh failed')
      },
      tokenRes.status
    );
  }

  return jsonResponse({
    access_token: tokenData.access_token,
    expires_in: tokenData.expires_in ?? 3600,
    scope: tokenData.scope ?? '',
    token_type: tokenData.token_type ?? 'Bearer'
  });
}

async function handleOAuthRevoke(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'METHOD_NOT_ALLOWED', message: 'Use POST.' }, 405);
  }

  let payload: { token?: string };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return jsonResponse({ error: 'INVALID_JSON', message: 'Request body must be valid JSON.' }, 400);
  }

  if (payload.token) {
    await fetch(
      `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(payload.token)}`,
      { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' } }
    );
  }

  return jsonResponse({ revoked: true });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return jsonResponse({
        status: 'ok',
        phase: 2,
        mode: 'local-and-google-sync',
        zeroCustody: true,
        oauthConfigured: Boolean(env.GOOGLE_CLIENT_ID)
      });
    }

    if (url.pathname === '/api/oauth/config') {
      return jsonResponse({
        configured: Boolean(env.GOOGLE_CLIENT_ID),
        clientId: env.GOOGLE_CLIENT_ID ?? null
      });
    }

    if (url.pathname === '/api/oauth/token') {
      return handleOAuthTokenExchange(request, env);
    }

    if (url.pathname === '/api/oauth/refresh') {
      return handleOAuthRefresh(request, env);
    }

    if (url.pathname === '/api/oauth/revoke') {
      return handleOAuthRevoke(request);
    }

    const assetResponse = await env.ASSETS.fetch(request);
    if (assetResponse.status !== 404) {
      return assetResponse;
    }

    return env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
  }
};
