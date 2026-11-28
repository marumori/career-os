# Career OS — Phase 2 (Google OAuth PKCE & Sheets / Drive Sync)

Private Personal Career Workspace built with **Vite + React + TypeScript + Tailwind CSS**, deployed on **Cloudflare Workers with Static Assets** (`wrangler.toml` + `worker/index.ts`).

## Phase 2 Features
- **Zero-Custody Google OAuth 2.0 + PKCE**: Cloudflare Worker proxies `/api/oauth/config`, `/api/oauth/token`, `/api/oauth/refresh`, and `/api/oauth/revoke` without storing user data or tokens server-side.
- **Google Sheets Sync**: Create a new `Career OS Workspace` spreadsheet or bind an existing Sheet URL/ID; Push local records or Pull & Merge by newest `updatedAt`.
- **Google Drive Snapshot Backups**: Create a `Career OS Backups` folder and upload timestamped JSON snapshots in one click.

## Cloudflare & Google Cloud Setup
1. In Google Cloud Console, enable **Google Sheets API** and **Google Drive API**, create an **OAuth 2.0 Web application Client ID**, and add `https://<your-worker-domain>/oauth/callback` under **Authorized redirect URIs**.
2. In Cloudflare Dashboard → **Workers & Pages** → `career-os` → **Settings** → **Variables and Secrets**, add:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
3. Push to GitHub — Cloudflare Workers Builds runs `npm run build` and `npx wrangler deploy` automatically.
