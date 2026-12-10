# Delta Furnishings – Home Furnishing Showroom Website

Website for Delta Furnishings Pvt Ltd, Kirti Nagar, New Delhi (client: Aditya Jain). Next.js 16 (App Router) on Cloudflare Workers through the OpenNext adapter (`@opennextjs/cloudflare`). Made by [whycreatives.in](https://whycreatives.in). The full plan is in [PLAN.md](PLAN.md).

The live site is deployed by Cloudflare Workers Builds: every push to `main` runs `npm run build`, then `npx wrangler deploy`. Public pages are pre-rendered at build time from D1; the dashboard (`/admin`) and the enquiry form use the Worker API in `worker/`. Before go-live, apply the live migrations and set the secrets listed in [docs/go-live-checklist.md](docs/go-live-checklist.md). How the dashboard works: [docs/admin-architecture.md](docs/admin-architecture.md). Security audit: [docs/security-audit.md](docs/security-audit.md).

## Setup

```powershell
npm install
Copy-Item .dev.vars.example .dev.vars
npm run db:migrate:local      # all four local databases (content, sign-in, enquiries, audit log)
npm run db:seed:demo          # LOCAL ONLY: stand-in images and sample text for the design preview
```

Stand-in images are already in `public/demo/`. To download them again: `npm run stock` (sources and licences in [docs/stock-images.md](docs/stock-images.md)).

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Next.js dev server on http://localhost:3000, with local D1 and R2 |
| `npm run build` | Full OpenNext build into `.open-next/` (binding types, `scripts/build-db.mjs`, `next build`, Worker bundle), then the page manifest (`scripts/page-manifest.mjs`). Cloudflare Workers Builds runs this, then `npx wrangler deploy`. `scripts/build-db.mjs` applies the migrations to the build machine's local D1; on Workers Builds with `EXPORT_URL` and `EXPORT_TOKEN` set it loads what the owner published in the dashboard (`scripts/sync-content.mjs`); on Workers Builds without them (`WORKERS_CI=1`) it loads the stand-in design content and removes the sample reviews. It never writes to the live database |
| `npm run build:next` | Only the Next.js build (pages are pre-rendered from the local D1) |
| `npm run preview` | OpenNext build, then serves the Worker locally (workerd) on http://localhost:8787 |
| `npm run typecheck` | Regenerates binding types, then type-checks |
| `npm run lint` | ESLint |
| `npm run db:migrate:local` | Applies the migrations to the four local D1 databases |
| `npm run db:seed:demo` | Fills the local database with the design-preview content |
| `npm run stock` | Downloads and converts the stand-in stock images (the site has no video) |
| `node scripts/stock/logo-sizes.mjs` | Writes the 180, 360 and 540 px copies of `public/brand/logo-color.webp` and `logo-light.webp` that the header and footer logos list in srcset (`lib/logo.ts`). Run again after the 600 px logos change |
| `npm run perf -- <url>` | Phone-profile speed check (LCP, layout shift, blocking time, bytes) |
| `npm run cpu -- <routes…>` | Local estimate of Worker CPU time per request (needs `npx wrangler dev --port 8787 --local --inspector-port 9230` after an OpenNext build) |
| `npm run cpu -- rsc:/about` / `FRAMES=1` / `DELTA=1` | `rsc:` asks for the page data of a client navigation (header `RSC: 1`); `FRAMES=1` adds the 14 functions with the most own CPU time per route; `DELTA=1` signs in to the local dashboard, hides the Curtains & Blinds card photo so the live photo list is not empty while measuring, and puts it back afterwards. "first request" on a freshly started Worker is the cold security-header cache |
| `node scripts/page-weight.mjs [base] --profile phone\|desktop --net fast\|slow [--out file.json]` | Bytes and requests per kind of file for a first visit to each public page (first view and after scrolling), TTFB, FCP, LCP element and file, photos requested before the first paint, lazy photos, and photo file width against the pixels it covers. `slow` = 600 ms latency, 500 kbit/s, 4x CPU |
| `node scripts/find-design-page.mjs [base]` | Prints the design page the measurement scripts use (first type card from `/collection/curtains-blinds` until a page lists designs) |
| `node scripts/nav-hero-check.mjs [base] [--net fast\|slow\|both] [--out file.json]` | Header photo after moving between pages through the header links and Back/Forward, at 1440 and 390 px: no visible scroll-up, photo shown within 1 s (fast), photo request no later than 150 ms after the page data (slow), Back/Forward within 300 ms |
| `node scripts/scroll-smooth-check.mjs [base] [--out file.json]` | Frame gaps and long tasks while scrolling 4000 px on each public page, phone (touch) and desktop (wheel), 4x slower CPU; passes with at most 3 frames over 50 ms per page |
| `node scripts/photo-quality.mjs --mode upload\|reencode [--out file.json]` | SSIMULACRA 2 scores and bytes of dashboard-made WebP photos per quality setting (`upload`), or of re-encoding existing ones (`reencode`). Needs `npm install --prefix .stock/tools @nrs-binding/ssimulacra2@1.0.23` (not a site dependency) and `.stock/originals` |
| `node scripts/reencode-media.mjs <base> [--apply] [--limit N] [--quality Q] [--log file.json]` | Makes library photos smaller where SSIMULACRA 2 stays >= 80 against the old file (tries Q 85, 82, 80; keeps a photo only when its files shrink by at least 15%) and adds the 640 px size. Dry run by default (prints a table); `--apply` uploads the copy, swaps every place to it (`POST /api/admin/media/:id/replace`), refreshes the live photo list and deletes the old photo. Local base signs in itself; any other base needs `ADMIN_COOKIE`. Live use is a manual step after the owner approves: it bumps the content version, so the auto-publish rebuild bakes the new photos into the pages |
| `node scripts/reencode-check.mjs [base]` | Local Worker only: 3 photos made the old way on a collection card, a design and About "who we are" are re-encoded with `reencode-media.mjs --apply`; checks new keys in every place, old rows and files gone, new files smaller with a 640 size, every photo on `/`, `/about` and the design page loads at 1440 and 390 px; puts everything back |
| `node scripts/page-manifest.mjs` | Run by `npm run build` (and preview/deploy/upload) after the OpenNext build: writes `.open-next/page-manifest.json` with the CSP hashes, photo places and Link header of every pre-rendered page, keyed by its ETag, so the Worker never reads a page to make its headers. Fails when no page is found |
| `node scripts/headers-check.mjs [base]` | Local Worker only: each page's CSP lists exactly its inline script (dashboard: and style) hashes, the page is in the manifest, public pages send a Link header whose files load, a 304 has no CSP, `/demo`, `/brand` and `/favicon.ico` have the one-day cache, `/m/` and `/_next/static/` stay immutable |
| `node scripts/server-timing.mjs <base> <routes…>` | Local Worker response times per route |
| `node scripts/interaction-check.mjs` | Checks Home page interactions and animation frame timing |
| `node scripts/categories-row-check.mjs [base] [expectedCount]` | Home collections row: desktop row or slider for the number of cards; at 390 and 820 px the next card peeks in and is drawn, dots, count and Previous/Next work (44 px targets, clear of the floating button), a dot jumps at once with reduced motion |
| `node scripts/enquiry-check.mjs` | Checks `/api/enquiry`: valid B2C and B2B saved, bad input, honeypot, other-site post, non-JSON, oversized body, rate limit, GET. Clean up afterwards with `npx wrangler d1 execute ENQ_DB --local --command "DELETE FROM enquiries WHERE source='check' OR name='UI Check'"` |
| `node scripts/request-count.mjs` | Worker requests vs free static files for one visit |
| `node scripts/screens.mjs` | Section-by-section screenshots at 390 px and 1440 px (into `.stock/screens/`) |
| `node worker/dev/start.mjs` | Starts the local Worker on 8787 (`LOCAL_HTTPS=1` for https, needed by WebKit; `stop` ends it) |
| `node worker/dev/api-check.mjs` | Dashboard API checks: sign-in, 2FA, emailed codes against a local stub, photo life cycle, hero refusal, headers |
| `node scripts/admin-check.mjs` | Dashboard browser check at 1440 and 390 px (`BASE=`, `ENGINE=` chromium, firefox or webkit) |
| `node scripts/live-images-check.mjs [base]` | A photo saved in the dashboard (collection card, type, design, site place; upload, Remove, Hide default) shows on a fresh load of the public pages at once, at 1440 and 390 px. Needs the demo seed; run it after `interaction-check` and before `api-check` |
| `node scripts/admin-phase2-check.mjs` / `scripts/public-phase2-check.mjs` / `scripts/csp-check.mjs` | Email-code screens, default photos, placeholders, footer, reduced motion, CSP on public pages. Run order: [docs/security-audit.md](docs/security-audit.md) "How to re-run" |
| `npm run deploy` | Deploys from this computer. Not used: Workers Builds deploys on every push to `main` |
