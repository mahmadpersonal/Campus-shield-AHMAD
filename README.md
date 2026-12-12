# CampusShield

A Vite portal, Chrome Manifest V3 extension, and Vercel API for assessing university URLs and QR destinations. The app uses the supplied CampusShield dashboard. The portal decodes QR images on the device, checks URLs through the API, and uses evidence and scan records to populate dashboard metrics. The extension can check links locally and open the exact server report on the portal.

## Deploy the portal on Vercel

1. Extract this ZIP and upload its **contents** to a Git repository. Keep `package.json`, `vercel.json`, `api/`, `src/`, and the other source folders at the project root.
2. Import the repository as a Vercel project with root directory `.`. The included configuration specifies **Vite**, the build command, and the `dist` output. The API is served at `/api/campus`. Direct report routes are included in the SPA rewrites.
3. Set `CAMPUSSHIELD_SECRET` to a unique secret of at least 32 random characters. Generate one with `openssl rand -hex 32`. It protects guest sessions and the short-lived extension report handoff. Redeploy after changing settings.

Without the database settings, live URL checks, local QR decoding, the official directory, browser-local redacted scan history and the dedicated demo still work. With the server secret, the extension can also send an authorized report to this portal. The demo dashboard is available via **Explore demo** and is visibly separate from live results.

## Enable shared history, reports and reviewer access

1. Create a Supabase project and run `db/schema.sql` in its SQL Editor. The web client never receives the database key. The server enforces guest and reviewer access and supplies reviewer evidence snapshots. The schema uses row-level security and privileges limited to the server role.
2. Set `SUPABASE_URL` to the project URL and `SUPABASE_SECRET_KEY` to its server-side secret key in the portal’s Vercel settings. A legacy service-role key also works. Set the same values in `.env.local` for local testing if desired.
3. Generate a strong reviewer password. On Bash, run `read -rs reviewer_password; printf '%s' "$reviewer_password" | node scripts/reviewer-hash.mjs; unset reviewer_password`, type the password and press Enter. Set the emitted hash as `CAMPUSSHIELD_REVIEWER_HASH`. Keep the password for signing in at **Reviewer workspace**.
4. Redeploy the portal. Shared records are scoped to the browser’s guest session. Reviewer sign-in unlocks the review inbox. Student flags retain their original verdict.

## Enable live redirect inspection

Create a second Vercel project from the same repository with root directory **inspection-worker** and framework **Other**. Deploy the included Node function. Use a unique random `CAMPUSSHIELD_WORKER_TOKEN` of at least 32 characters on both deployments. On the portal set `CAMPUSSHIELD_WORKER_URL` to the HTTPS address of the worker’s `/api/inspect` endpoint. The endpoint must be reachable by the portal and uses bearer authorization. Use a separately isolated deployment without the portal’s database or reviewer secrets.

The worker follows up to five HTTPS redirect hops using response headers. It validates each destination, pins the connection to a validated public IPv4 address, and enforces a deadline. An inaccessible or unconfirmed destination stays **Needs review** unless other evidence already supports **Higher risk**. Client-side JavaScript redirects and websites that require a full browser can yield an inconclusive result. Students explicitly approve the network inspection and should use Quick check for private or one-time links.

## Install and link the Chrome extension

1. On the Vercel portal open **Chrome extension** and download the included ZIP. It is also available directly at `/CampusShield_Chrome_Extension.zip`.
2. Extract it. In Chrome open `chrome://extensions`, turn on **Developer mode**, select **Load unpacked**, and pick the folder containing `manifest.json`.
3. In CampusShield settings, save the Vercel portal origin, for example `https://your-project.vercel.app`.
4. Open CampusShield on a web page or right-click a link. **Open portal** opens the dashboard. **View full report** asks to send the checked URL, then opens that scan’s exact report. Live **Flag this link** opens the same report with its flag form. A report handoff expires after 15 minutes until claimed by the portal.

Direct demo report: `/scans/demo-short-fee-01`. Try the short fee link sample, inspect its simulated destination, and flag it from the portal demo.

## Optional model signal

The main deployment uses conservative URL indicators and directory evidence by default. `model-service/` contains a separate CPU service for the Apache-2.0 URLBERT Tiny v4 classifier. If you deploy it with HTTPS, set `CAMPUSSHIELD_MODEL_URL` and `CAMPUSSHIELD_MODEL_TOKEN` on the portal and use the same token on the model server. First startup downloads the pinned model and tokenizer from Hugging Face. The portal sends a redacted origin to the optional model, and the model can add a review signal. The model is an optional signal and has not been calibrated against a CampusShield-specific test set.

## Local development

Requires Node 22. Run `npm ci`. Optionally copy `.env.example` to `.env.local`, then run `npm run api` and `npm run dev` in separate terminals. Vite proxies the API to port 4301. Run `npm run typecheck` and `npm run build` to verify the Vite project. For a local Chrome-to-portal check configure `http://127.0.0.1:5173` in the extension and set a local server secret.

## Data handling

QR images remain in the browser. Live stored scan reports contain origin-only URL evidence. The temporary exact address needed for inspection is kept in the active browser session. Local quick checks do not contact submitted destinations. Optional automatic extension checks stay on-device.

## OpenAI integration

Set `CAMPUSSHIELD_SECRET` on Vercel, then open **Settings → OpenAI API key** in the portal. In the extension, save your deployed portal URL before saving the key in extension settings. The browser settings apply to that browser and the extension settings apply to that installation. Keys expire from these settings after 30 days and can be removed at any time. The portal retains an encrypted HttpOnly cookie, and the extension retains only a portal-issued encrypted credential.

Live URL/QR checks and manually initiated Chrome checks use the **OpenAI Responses API** when a key is configured. Automated page checks continue on-device. The backend sends the origin and observed indicators, without paths, queries, QR images, or scan notes. The default model is `gpt-4.1-mini`. Set `CAMPUSSHIELD_OPENAI_MODEL` to another Responses API model that supports strict structured output if needed. OpenAI adds an assessment to the evidence and cannot clear an existing warning. If the API is unavailable, the result retains the rule-based assessment. Live redirect inspection still uses the isolated worker.
