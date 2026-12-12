# BorderBrief — Immigration News Intelligence

A starter project for monitoring official immigration news and legislation in Canada and Australia. It uses React + Vite for the interface and Cloudflare Workers + D1 for collection, API routes, scheduled refreshes and cached Vietnamese translations.

> **Important scope and reliability note:** this is a working starter, not a legally validated immigration-monitoring product. RSS feeds and the Australian archive can change their markup. The Home Affairs archive extractor is intentionally conservative. The Federal Register integration queries the public OData titles endpoint for up to 25 migration-related titles and checks each title’s latest version; it is a focused migration-legislation monitor, not a complete change-detection engine for every instrument. Every item links to the official publication. Never rely on an AI summary/translation as legal advice.

## Features

- Canada: IRCC Newsroom Atom feed; Canada Gazette Part I and Part II RSS feeds.
- Australia: Department of Home Affairs official news archive; Federal Register of Legislation public OData API.
- Three-hour scheduled collection through Cloudflare Cron Triggers (`0 */3 * * *`, UTC).
- Cloudflare D1 persistence and duplicate protection by canonical URL.
- English original and on-demand Vietnamese translation with D1 caching.
- Light/dark mode, responsive dashboard, country/category filters and keyword search.
- Article detail attempts to retrieve readable page text; if the government page blocks extraction or uses an unsupported layout, the official source link remains available.
- Unit tests for RSS/Atom parsing and classification.

## Requirements

- Windows 11 / macOS / Linux
- Node.js 20 or newer (Node 22 recommended)
- npm
- A free Cloudflare account
- A GitHub account

## 1. Run locally before GitHub

Open PowerShell in the extracted project folder.

```powershell
node -v
npm -v
npm install
npm test
npm run build
```

The tests should pass before you proceed. `npm run build` checks TypeScript and builds the frontend.

### Create a local D1 database

1. Copy `.dev.vars.example` to `.dev.vars` (PowerShell):

   ```powershell
   Copy-Item .dev.vars.example .dev.vars
   ```

2. You can leave `GEMINI_API_KEY` blank for the first local test. Translation will return a clear configuration message until you add a key.
3. Log in to Cloudflare from the terminal:

   ```powershell
   npx wrangler login
   ```

4. Create the D1 database:

   ```powershell
   npx wrangler d1 create immigration-news-db
   ```

5. Cloudflare prints a `database_id`. Open `wrangler.toml` and replace the all-zero placeholder `00000000-0000-0000-0000-000000000000` with that exact ID.
6. Apply the migration locally:

   ```powershell
   npm run db:local
   ```

7. Build and start the local Worker (it serves the built frontend and API together):

   ```powershell
   npm run build
   npx wrangler dev
   ```

8. Open the local URL printed by Wrangler, usually `http://localhost:8787`.
9. Click **Refresh** once to fetch the initial feed data. It can take a little while because the app checks multiple official domains. The refresh button works locally when `ADMIN_REFRESH_TOKEN` is blank in `.dev.vars`.
10. Check the dashboard, country/category filters, article details, original-source links, theme switch and language switch.

To check the API directly, open `http://localhost:8787/api/health`, then `http://localhost:8787/api/news` and `http://localhost:8787/api/sources`.

### Translation test (optional)

Get an API key from Google AI Studio, then add it only to `.dev.vars`:

```dotenv
GEMINI_API_KEY=your_real_key_here
GEMINI_MODEL=gemini-3.8-flash
```

Restart `npx wrangler dev`, open an article and select **Tiếng Việt**. The first translation calls the model; subsequent views reuse the cached translation from D1. Do not put the key in React code, `VITE_*` variables, GitHub, or a committed `.env` file.

## 2. Before pushing to GitHub

Run these checks in this order:

```powershell
npm test
npm run build
```

Then check that `.dev.vars` is not staged:

```powershell
git status
```

The `.gitignore` excludes `.dev.vars`, `.env*`, `node_modules`, `dist`, `.wrangler` and build output. Do not commit API keys or Cloudflare credentials.

Create an empty GitHub repository, then:

```powershell
git init
git add .
git commit -m "Initial BorderBrief immigration news dashboard"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPOSITORY.git
git push -u origin main
```

Replace the GitHub URL with your own repository URL.

## 3. Deploy to Cloudflare (free-tier-first setup)

Cloudflare's free plan quotas and product terms can change. Check your dashboard's current usage and limits before public launch.

1. Make sure `wrangler.toml` contains the real D1 `database_id`.
2. Create the production D1 database if you did not create it already:

   ```powershell
   npx wrangler d1 create immigration-news-db
   ```

   If you created it in the previous section, reuse the same database. Do not create a duplicate.
3. Apply the schema to the remote database:

   ```powershell
   npm run db:remote
   ```
4. Add the translation API key as a Worker secret (optional):

   ```powershell
   npx wrangler secret put GEMINI_API_KEY
   ```

   Paste the key when prompted. Optionally configure the model in `wrangler.toml` under `[vars]` or use a Worker secret named `GEMINI_MODEL`.
5. Deploy:

   ```powershell
   npm run cf:deploy
   ```
6. Wrangler prints a `workers.dev` URL. Open it and test `/api/health`, then click **Refresh** once to populate the database.
7. Confirm Cron Trigger is visible in the Worker dashboard. The expression is `0 */3 * * *` and executes in UTC.

### Public manual refresh security

The starter applies a global 10-minute cooldown to public manual refresh requests. Scheduled Cron refresh is not affected. You can optionally set `ADMIN_REFRESH_TOKEN` as a Worker secret; then `/api/refresh` requires a Bearer token and the dashboard's public Refresh button will no longer be authorized. Do not embed the token in frontend code.

## 4. GitHub Actions (optional health/build check)

Cloudflare Cron is the actual collector. GitHub Actions is not required for the three-hour schedule. You can add a simple CI workflow later to run `npm ci`, `npm test`, and `npm run build` on every push.

## 5. Free domain

The easiest free public address is the Cloudflare-provided `*.workers.dev` hostname. You do not need to buy a domain. A custom domain generally requires owning a domain name; Cloudflare does not provide a permanently free custom domain registration.

## 6. How the data model works

- `articles`: English source title, feed excerpt, dates, source metadata, original URL and optional extracted article text.
- `translations`: one Vietnamese translation per article ID. The UI requests it only when a reader chooses Vietnamese; the result is cached.
- `source_status`: last attempt, last success, item count and last error for each source.

The system never replaces the original title/summary with AI output. The English source remains stored and the official URL remains available.

## 7. Current source coverage and limitations

| Country | Source | Collection method | Notes |
|---|---|---|---|
| Canada | IRCC Newsroom | Official Atom feed | News releases and updates |
| Canada | Canada Gazette Part I | Official RSS | Notices and proposed regulations; not automatically in force |
| Canada | Canada Gazette Part II | Official RSS | Official regulations |
| Australia | Home Affairs archive | Official HTML archive | Extractor depends on archive markup and may need maintenance |
| Australia | Federal Register | Public OData API | Checks latest versions for up to 25 migration-related titles; not exhaustive |

The Canada Gazette Part III feed is not enabled by default because its availability/recency can vary. Add it after validating the current official feed.

## 8. Troubleshooting

- **`D1_ERROR: no such table`**: run `npm run db:local` locally or `npm run db:remote` for production.
- **`database_id` error**: replace the placeholder in `wrangler.toml` with the actual ID returned by `wrangler d1 create`.
- **No articles after refresh**: open `/api/sources`; check each source's error and try again later. Government sites may rate-limit automated requests or change their feed/archive format.
- **Vietnamese translation unavailable**: check that `GEMINI_API_KEY` is set as `.dev.vars` locally or a Worker secret in production.
- **Full article text missing**: some government pages block extraction or have a layout not recognized by the basic extractor. Use the official-source link. The app does not invent article text.
- **Changes to React are not visible under `wrangler dev`**: run `npm run build` again before restarting the Worker. For frontend-only development, use `npm run dev`, but note that the API must be running separately and `VITE_API_BASE` must point to it.

## Official references

- IRCC RSS: https://www.canada.ca/en/immigration-refugees-citizenship/news/rss.html
- Canada Gazette RSS: https://gazette.gc.ca/rss/sc-rb-eng.html
- Australia Home Affairs archive: https://immi.homeaffairs.gov.au/news-media/archive
- Federal Register API information: https://www.legislation.gov.au/help-and-resources/using-the-legislation-register/data-share-and-reuse
- Cloudflare Cron Triggers: https://developers.cloudflare.com/workers/configuration/cron-triggers/
- Cloudflare Workers static assets: https://developers.cloudflare.com/workers/static-assets/


## Article extraction safeguards (updated)

The article detail endpoint now rejects common 404/access-denied pages and Canada Gazette section landing/index pages. When a reliable full text cannot be extracted, the UI shows the official feed preview and directs readers to the original government publication rather than presenting unrelated page text as the article.

If you are updating an existing local installation, pull/replace the project files and run `npm run db:local` again. Migration `0003_purge_bad_gazette_content.sql` clears previously cached Canada Gazette issue-page text and its translations so those records can be re-evaluated. For a deployed database, run `npm run db:remote` after deploying the updated code.
