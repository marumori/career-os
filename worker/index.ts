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

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]*>/g, ' '));
}

function parseLinkedInGuestJobs(html: string) {
  const jobs: {
    jobId: string;
    jobTitle: string;
    company: string;
    location: string;
    postedDate: string;
    canonicalUrl: string;
    salaryRange?: string;
  }[] = [];

  const cardRegex = /<li[^>]*>[\s\S]*?<\/li>/gi;
  const cards = html.match(cardRegex) ?? [];

  for (const card of cards) {
    const urnMatch =
      card.match(/data-entity-urn="urn:li:jobPosting:(\d+)"/i) ??
      card.match(/linkedin\.com\/jobs\/view\/[^"']*?-(\d+)(?:\?|")/i) ??
      card.match(/linkedin\.com\/jobs\/view\/(\d+)/i);

    const jobId = urnMatch?.[1];
    if (!jobId) continue;

    const titleMatch = card.match(
      /<h3[^>]*class="[^"]*base-search-card__title[^"]*"[^>]*>([\s\S]*?)<\/h3>/i
    );
    const companyMatch = card.match(
      /<h4[^>]*class="[^"]*base-search-card__subtitle[^"]*"[^>]*>([\s\S]*?)<\/h4>/i
    );
    const locationMatch = card.match(
      /<span[^>]*class="[^"]*job-search-card__location[^"]*"[^>]*>([\s\S]*?)<\/span>/i
    );
    const timeMatch =
      card.match(/<time[^>]*datetime="([^"]+)"[^>]*>/i) ??
      card.match(/<time[^>]*>([\s\S]*?)<\/time>/i);
    const salaryMatch = card.match(
      /<span[^>]*class="[^"]*job-search-card__salary-info[^"]*"[^>]*>([\s\S]*?)<\/span>/i
    );
    const linkMatch = card.match(
      /<a[^>]*class="[^"]*base-card__full-link[^"]*"[^>]*href="([^"]+)"/i
    );

    const jobTitle = titleMatch ? stripTags(titleMatch[1]) : '';
    const company = companyMatch ? stripTags(companyMatch[1]) : '';
    if (!jobTitle || !company) continue;

    const location = locationMatch ? stripTags(locationMatch[1]) : 'Hong Kong';
    const postedDate = timeMatch ? stripTags(timeMatch[1]) : '';
    const salaryRange = salaryMatch ? stripTags(salaryMatch[1]) : undefined;
    const rawUrl = linkMatch ? decodeHtmlEntities(linkMatch[1]) : `https://www.linkedin.com/jobs/view/${jobId}/`;
    const canonicalUrl = rawUrl.split('?')[0];

    jobs.push({
      jobId,
      jobTitle,
      company,
      location,
      postedDate,
      canonicalUrl,
      salaryRange
    });
  }

  return jobs;
}

async function fetchOpenPublicJobs(keywords: string, location: string) {
  const kwTokens = keywords
    .toLowerCase()
    .split(/[\s,]+/)
    .filter((w) => w.length >= 2);
  const locLower = location.toLowerCase();

  try {
    const res = await fetch(
      `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(keywords)}&limit=20`,
      { headers: { accept: 'application/json' } }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      jobs?: {
        id: number;
        url: string;
        title: string;
        company_name: string;
        candidate_required_location?: string;
        publication_date?: string;
        salary?: string;
      }[];
    };

    return (data.jobs ?? [])
      .filter((j) => {
        const text = `${j.title} ${j.company_name}`.toLowerCase();
        return kwTokens.length === 0 || kwTokens.some((t) => text.includes(t));
      })
      .map((j) => ({
        jobId: `REM-${j.id}`,
        jobTitle: j.title,
        company: j.company_name,
        location:
          j.candidate_required_location ||
          (locLower.includes('hong kong') ? 'Remote / APAC' : location),
        postedDate: (j.publication_date ?? '').slice(0, 10),
        canonicalUrl: j.url,
        salaryRange: j.salary || undefined
      }));
  } catch {
    return [];
  }
}

async function handleLinkedInJobSearch(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const keywords = (url.searchParams.get('keywords') ?? '').trim();
  const location = (url.searchParams.get('location') ?? 'Hong Kong').trim();
  const start = Math.max(0, Number.parseInt(url.searchParams.get('start') ?? '0', 10) || 0);
  const timeRange = (url.searchParams.get('f_TPR') ?? '').trim();

  if (!keywords) {
    return jsonResponse({ ok: false, error: 'MISSING_KEYWORDS', message: 'Keywords are required.' }, 400);
  }

  const publicSearchUrl = new URL('https://www.linkedin.com/jobs/search/');
  publicSearchUrl.searchParams.set('keywords', keywords);
  publicSearchUrl.searchParams.set('location', location);
  if (timeRange) publicSearchUrl.searchParams.set('f_TPR', timeRange);

  const guestUrl = new URL('https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search');
  guestUrl.searchParams.set('keywords', keywords);
  guestUrl.searchParams.set('location', location);
  guestUrl.searchParams.set('start', String(start));
  if (timeRange) guestUrl.searchParams.set('f_TPR', timeRange);

  try {
    const res = await fetch(guestUrl.toString(), {
      headers: {
        'user-agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language': 'en-US,en;q=0.9,zh-HK;q=0.8'
      }
    });

    if (res.ok) {
      const html = await res.text();
      const jobs = parseLinkedInGuestJobs(html);
      if (jobs.length > 0) {
        return jsonResponse({
          ok: true,
          source: 'linkedin_guest_api',
          rateLimited: false,
          count: jobs.length,
          start,
          jobs,
          searchUrl: publicSearchUrl.toString()
        });
      }
    }

    const fallbackJobs = await fetchOpenPublicJobs(keywords, location);
    if (fallbackJobs.length > 0) {
      return jsonResponse({
        ok: true,
        source: 'open_jobs_fallback',
        rateLimited: true,
        count: fallbackJobs.length,
        start: 0,
        jobs: fallbackJobs,
        searchUrl: publicSearchUrl.toString(),
        notice: 'LinkedIn 暫時限制雲端伺服器 IP 查詢；已自動改從公開職缺 API 帶出符合關鍵詞的職位，你亦可一鍵於本機瀏覽器開啟 LinkedIn 搜尋。'
      });
    }

    return jsonResponse({
      ok: false,
      rateLimited: res.status === 429 || res.status === 999 || res.status === 403,
      status: res.status,
      jobs: [],
      searchUrl: publicSearchUrl.toString(),
      message: 'LinkedIn 暫時限制雲端伺服器 IP 自動查詢；請點擊右側按鈕直接用你的本機瀏覽器開啟預填好 ATS 關鍵詞的 LinkedIn 搜尋。'
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        rateLimited: false,
        jobs: [],
        searchUrl: publicSearchUrl.toString(),
        message: err instanceof Error ? err.message : 'Failed to fetch jobs.'
      },
      502
    );
  }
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
        phase: 2.5,
        mode: 'local-and-google-sync',
        zeroCustody: true,
        oauthConfigured: Boolean(env.GOOGLE_CLIENT_ID),
        linkedinCrawlerEnabled: true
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

    if (url.pathname === '/api/jobs/linkedin') {
      return handleLinkedInJobSearch(request);
    }

    const assetResponse = await env.ASSETS.fetch(request);
    if (assetResponse.status !== 404) {
      return assetResponse;
    }

    return env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
  }
};
