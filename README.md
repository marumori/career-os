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

After setup, **Home** walks the user through five steps (set up → find jobs → tailor CV → apply & track → automate) and shows what needs attention today.

Main features afterwards:

- **CV Review** — senior HRBP + hiring manager review of any CV version: 20 matching titles, ATS keywords, 10-second red flags, step-by-step amendments, tools & skills gap, CV/LinkedIn consistency, and a rewritten one-page CV that can be saved as a new version.
- **AI & Patrol** — generates a daily job-search patrol prompt from the user's own settings (targets, salary gate, exclusions, ATS keywords, Sheet ID) for their own scheduled AI task.
- **Jobs → LinkedIn** — prefilled LinkedIn search, a picture-guided setup for the "import results" bookmark, and a "paste a job" form for phones or other job sites. Jobs are scored against the CV.
- **Should I apply? (Evaluate)** — on any saved job, your own AI scores it 1-5 across CV match, fit with your direction, pay, culture and red flags, checks whether the posting looks real, and lists the gaps with how to cover them. Apply is suggested from 4.0, Consider from 3.0, otherwise Skip; a hard stop forces Skip. The method is adapted from the open-source [career-ops](https://github.com/career-ops-hq/career-ops) project (MIT).
- **CV Review target job** — a saved job, pasted text, a link (the user's AI chat opens it) or a PDF/Word file.
- **Job Updates (求職動態)** — recruiter replies, interview invites and rejections. The AI patrol writes them into the sheet's `Updates` tab and Career OS picks them up automatically; users can also paste a message (read by rules or their own AI) or add one by hand. Matched updates can change the application status automatically, with undo. The patrol also reads LinkedIn and job-site notification emails (application viewed, status changes, recruiter messages), so it works even where the scheduled AI cannot sign in to LinkedIn. On Android, a message can be shared straight from WhatsApp to Career OS once the app is installed to the home screen; a small service worker turns it into a #fragment on the device, so it never reaches the server. WhatsApp itself has no API for personal accounts, so nothing reads it automatically.

### The Google Sheet

Created in the user's own Drive, modelled on a real job-search tracker:

| Tab | What it holds |
| --- | --- |
| Dashboard | KPI formulas (total, active, interviewing, offers, response rate, follow-ups due, quiet 14+ days, to review, new updates) |
| Tracker | One row per application: status, next step and date, applied / last update, days since update (formula), channel, contact, location, salary, fit, link, notes |
| To Apply | Shortlisted jobs with priority and fit. Set **Decision** to `Applied`, `Shortlist` or `Skip` |
| Updates | Job updates. The AI patrol appends rows; leave **ID** blank |
| Interviews | One row per round |
| Status History | Every status change, from the app and from the AI |
| Patrol Log | One row per AI patrol run |
| _CareerOS (hidden) | Full JSON copy so another device can restore everything |

Sync is two-way: rows edited in the sheet (by the user or their AI) since Career OS last wrote them win; everything else keeps the newest local copy. It runs when the app opens, every 10 minutes while open, and after each change. Career OS refuses to write into a sheet that already has its own `Tracker` tab it did not create.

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
