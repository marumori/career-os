# Career OS

A private job-search dashboard anyone can use, where **the operator never stores user data**.

- **Your data stays yours.** Records live in your browser (localStorage) and, if you connect Google, in a Sheet and folder in **your own** Google Drive.
- **No backend database.** The Cloudflare Worker only serves the static app and two public config endpoints. It has no KV/D1/R2 and never receives CVs, records, Google tokens or AI keys.
- **Bring your own AI.** Paste the generated prompts into your own ChatGPT / Gemini / Claude (including scheduled tasks), or add your own API key. Keys stay in your browser and calls go straight from the browser to the provider.

Built with Vite + React + TypeScript + Tailwind, deployed as a Cloudflare Worker with static assets.

## How privacy is enforced

| Concern | How it works |
|---|---|
| Google sign-in | Google Identity Services **token model** in the browser. No client secret, no server-side code exchange. The access token (≈1 hour) lives in memory/sessionStorage only. |
| Google scope | `drive.file` only: the app can open files it created or that the user picks with the Google Picker, never the rest of their Drive. |
| CV files | Converted to Markdown **in the browser** (pdf.js / mammoth). The `.md` is saved locally and uploaded to the user's own Drive. |
| AI keys | Stored in sessionStorage (or localStorage if "remember" is ticked). Never synced to Sheets, Drive backups or exports. |
| LinkedIn | The dashboard opens LinkedIn in the user's own signed-in browser. Bookmarklets send jobs back via the URL `#fragment`, which browsers never send to a server. |
| Enforcement | A strict Content-Security-Policy (set by the Worker) only allows network calls to Google APIs and the three AI providers. |

## First-run setup (users)

The landing page opens a setup wizard: Google → LinkedIn → choose AI → upload CV (PDF/DOCX/MD → saved as default `.md`) → review the top 20 ATS keywords → job preferences.

Main features afterwards:

- **CV Review** — senior HRBP + hiring manager review of any CV version: 20 matching titles, ATS keywords, 10-second red flags, step-by-step amendments, tools & skills gap, CV/LinkedIn consistency, and a rewritten one-page CV that can be saved as a new version.
- **AI & Patrol** — generates a daily job-search patrol prompt from the user's own settings (targets, salary gate, exclusions, ATS keywords, Sheet ID) for their own scheduled AI task.
- **Opportunities → LinkedIn** — prefilled LinkedIn search + "import results" / "save this job" bookmarklets with ATS fit scoring.

Setup and LinkedIn search are designed for a laptop. On a phone, users sign in with the same Google account to view and update.

## Operator setup (Cloudflare + Google Cloud)

1. **Google Cloud Console**
   - Enable **Google Sheets API**, **Google Drive API** and (optional) **Google Picker API**.
   - OAuth consent screen: add scopes `openid`, `email`, `profile`, `.../auth/drive.file`. **Publish** the app (Testing mode is limited to 100 test users). `drive.file` is a non-sensitive scope, so no security assessment is required, but Google may ask for brand verification.
   - Create an **OAuth client ID → Web application**. Under **Authorized JavaScript origins** add your site, e.g. `https://career-os.<your-subdomain>.workers.dev`. No redirect URI and **no client secret** are needed.
   - Optional (to let users pick an existing Sheet): create an **API key** restricted to the Picker API and your site's HTTP referrer, and note your **project number**.
2. **Cloudflare → Workers & Pages → career-os → Settings → Variables and Secrets** (all are public values, plain text is fine):
   - `GOOGLE_CLIENT_ID` — the Web client ID
   - `GOOGLE_PICKER_API_KEY` — optional
   - `GOOGLE_APP_ID` — optional, the Google Cloud project number
   - You can **delete `GOOGLE_CLIENT_SECRET`**; it is no longer used.
3. Push to GitHub. Cloudflare Workers Builds runs `npm run build` and `npx wrangler deploy`.

## Develop

```bash
npm install
npm run build
npx wrangler dev        # serves dist/ through the Worker (with CSP) on :8787
```
