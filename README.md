# Amberly Plyler Realty Website (2026)

A static multi-page website engineered for **Amberly Plyler**, Real Estate Salesperson (REALTOR®) with **Century 21 Judge Fite Company** in Weatherford, Parker County, Texas.

Designed with the **"Parker County Mineral & Cedar"** visual identity—pairing warm variable typography (`Fraunces` display serif and `Plus Jakarta Sans`) with deep architectural limestone and cedar tones. Operates with zero runtime backend servers, zero databases, zero external API keys, and local JSON-driven inventory synchronized directly from Amberly's official Century 21 agent portal.

---

## Quick Start & Commands

### Prerequisites
- Node.js 18+ (tested with Node 20 / Node 25)
- npm 9+

### 1. Install Dependencies
```bash
npm install
```
This installs Vite, Sharp (for local image processing), and self-hosted `@fontsource` font packages (`@fontsource/fraunces`, `@fontsource/plus-jakarta-sans`, `@fontsource/jetbrains-mono`).

### 2. Development Mode
```bash
npm run dev
```
Synchronizes live listings and client reviews from Century 21, validates data schemas, runs the static listing page generator, and starts the Vite development server with hot module replacement (HMR).

### 3. Build for Production
```bash
npm run build
```
Executes the full static site generation pipeline:
1. `node scripts/sync-listings.mjs` pulls live active listings from Century 21.
2. `node scripts/sync-reviews.mjs` pulls real client reviews from Amberly's Century 21 profile via headless Chrome (falling back safely to cached data on hosts without Chrome).
3. Validates `src/data/listings.json` and `src/data/testimonials.json` schema (`src/js/validate-data.js`).
4. Reconciles disk directories against active slugs, immediately deleting delisted property directories (`scripts/build-listings.mjs`).
5. Generates physical static HTML pages for each active listing at `/listings/<slug>/index.html` with hardcoded `<title>`, canonical `<link>`, Open Graph tags, accessible `<dialog>` lightbox photo gallery, and JSON-LD structured data.
6. Injects active listing cards, live portfolio stats, and client reviews into `index.html` and `about.html`.
7. Bundles optimized HTML, CSS, JavaScript, self-hosted fonts, and WebP assets into the `dist/` directory via Vite/Rollup.

### 4. Preview Production Build
```bash
npm run preview
```
Spins up a lightweight local web server serving the contents of the `dist/` folder.

### 5. Manually Sync Listings
```bash
npm run sync
```
Runs `node scripts/sync-listings.mjs` independently without triggering a full build.

### 6. Manually Sync Client Reviews
```bash
npm run sync:reviews
```
Runs `node scripts/sync-reviews.mjs` to fetch Amberly's 5-star client reviews from her official Century 21 profile using a headless Chrome browser.

### 7. Validate Data Only
```bash
npm run validate
```
Checks property records in `src/data/listings.json` and client reviews in `src/data/testimonials.json` for schema completeness and validity.

---

## Live Century 21 Listing Sync & Automated Inventory

Property inventory is synchronized directly from Amberly's official Century 21 website (`https://amberlyplyler.sites.c21.homes`, powered by MoxiWorks WordPress):

1. **Automatic Discovery**: `scripts/sync-listings.mjs` queries `/listings/my-active-listings`, extracts URLs matching `/listing/TX/...`, and navigates sequentially to each listing detail page.
2. **Balanced-Brace Data Parsing**: Extracts verified MLS property data from inline JavaScript (`listing_detail: { ... }`) and supplementary JSON-LD schemas, including verified price, original list price, price history, room counts, square footage, lot size, school district, features, and full photo sets.
3. **Automatic Delisting & Disk Pruning**: If a property is delisted or sold from Amberly's Century 21 portal, the sync engine omits it from `src/data/listings.json`, and `scripts/build-listings.mjs` automatically deletes its static directory from `listings/` on disk so stale pages are never deployed.
4. **Fail-Safe & Build Resilience**:
   - Complete desktop browser headers are sent to prevent CDN bot blocking.
   - Per-request retry logic with timeouts.
   - On any network, HTTP, or parsing exception, the script logs a warning, retains the last-known-good `src/data/listings.json`, and exits with code 0 so static site builds never crash.
   - Zero-Listing Guard: If the scraper discovers 0 listings, it retains the last-known-good file unless `SYNC_ALLOW_EMPTY=1` is explicitly set in environment variables.
   - Simulated Network Testing: Set `SYNC_OFFLINE_TEST=1` to simulate a network outage and verify that `listings.json` remains intact and the build succeeds.

---

## Live Century 21 Client Reviews Sync

Amberly's client reviews are published on her official [Century 21 agent profile](https://www.century21.com/agent/detail/tx/weatherford/agents/amberly-plyler/aid-P00200000000034ez7URLcNXcaD2tX2GVNnFAAxH) ("Client Reviews (5)", 5.0 out of 5 stars).

### How Reviews Sync Works
- **Headless Chrome Execution**: The Century 21 profile HTML and `/api/testimonials` endpoint return 401/bot-challenge to standard `fetch` or `curl`, but load smoothly in a real browser. The sync script (`scripts/sync-reviews.mjs`) uses `playwright-core` to drive an installed Chrome or Chromium browser locally.
- **Network Response Interception**: Listens to network responses matching `/api/testimonials/agent/`, extracts review payload pages, clicks next-page buttons until all reviews are collected, and maps data into `src/data/testimonials.json` and `src/data/reviews-meta.json`.
- **Environment Fallback (Netlify / CI Hosts)**: Live scraping requires Chrome/Chromium locally (or `CHROME_PATH`). On build hosts without Chrome (e.g. Netlify's standard build environment), the sync script logs a warning, keeps the last committed copies of `src/data/testimonials.json` and `src/data/reviews-meta.json`, and exits with code 0 without breaking the build.
- **Pre-Deploy Refresh**: Run `npm run sync:reviews` locally before deploying and commit the updated JSON files to version control so static site builds always have the latest reviews.
- **Fail-Safe Offline Simulation**: Set `SYNC_OFFLINE_TEST=1 node scripts/sync-reviews.mjs` to verify that offline failures preserve existing data and exit 0.

---

## Curating Hero Images (`src/data/overrides.json`)

To preserve intentional exterior hero photos across automated sync cycles without heuristic image scrapers, the site provides a persistent overrides file: [`src/data/overrides.json`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/src/data/overrides.json).

```json
{
  "219105104": {
    "heroIndex": 7
  },
  "227294824": {
    "heroIndex": 16
  },
  "229137409": {
    "heroIndex": 9
  }
}
```

### How to Change a Property Hero Photo:
1. Open the property detail page or Century 21 listing sheet and view the photo gallery.
2. Identify the desired exterior photo and note its 0-based position in the gallery array (`photos[index]`).
3. Open `src/data/overrides.json` and set or update `"heroIndex": <index>` for the property's listing ID.
4. Run `npm run build` (or `node scripts/build-listings.mjs`).
5. **Guarantees**:
   - `scripts/sync-listings.mjs` **never overwrites** `src/data/overrides.json`.
   - If no override exists, `heroIndex` defaults safely to `0`.
   - Out-of-bounds indices are automatically clamped to valid photo array boundaries.

---

## Automated Inventory Sync (Netlify Build Hook)

To keep property inventory synchronized with Amberly's Century 21 listings without manual code commits:
1. In Netlify, open **Site configuration > Build & deploy > Continuous deployment > Build hooks**.
2. Click **Add build hook**, set name to `daily-inventory-sync`, and select branch `main`.
3. Copy the generated webhook URL.
4. Configure an automated daily cron (such as a GitHub Actions scheduled workflow or cron-job.org) to trigger the hook once daily at 04:00 CST:
   ```bash
   curl -X POST -d {} https://api.netlify.com/build_hooks/<HOOK_ID>
   ```

---

## Architecture & Technical Features

- **Multi-Page Static Site (MPA)**: Discrete static entry points (`/index.html`, `/about.html`, `/listings.html`, `/calculator.html`, `/contact.html`, and `/listings/<slug>/index.html`).
- **Static Social Unfurls**: Every listing page contains pre-rendered Open Graph meta tags and JSON-LD directly in the raw HTML payload, ensuring rich previews when shared via SMS, iMessage, and social networks without executing JavaScript.
- **Accessible Photo Gallery & Modal Lightbox (`src/js/lightbox.js`)**:
  - Native HTML5 `<dialog>` component with `showModal()` and `close()` API.
  - Keyboard navigation (Escape key dismissal, Left/Right arrow keys for navigation).
  - Screen reader announcements using an `aria-live="polite"` counter (`Photo X of Y`).
  - Single-finger touch swipe gesture detection with pinch-to-zoom preservation.
  - Body scroll lock during modal display and automatic focus restoration to the trigger element on close.
- **Aspect-Ratio-Resilient 3D Hero Parallax Tilt**: GPU-accelerated perspective tilt clamped to `±4.0deg` with internal `scale(1.08)` bleed buffer, touch drift, automatic `onerror` graceful fallback to `listing-fallback.svg`, and dynamic `prefers-reduced-motion` unbinding.
- **North Texas PITI Mortgage Calculator**: In-browser calculation engine modeling Principal & Interest, Estimated Property Taxes (1.80% default), and Estimated Homeowners Insurance (0.50% default). All assumptions are labeled as editable estimates with statutory credit disclaimers and `aria-live="polite"` screen reader support.
- **Zero-Backend Validated Contact**: Client-side validation generating formatted `mailto:` links paired with a single-click clipboard-copy fallback and toast notifications.
- **Accessibility (WCAG 2.1 AA)**: Keyboard skip-link, semantic landmarks, high-contrast focus rings, accessible 44px touch targets, and contrast ratios exceeding 6:1 across all text tokens.
- **Self-Hosted Typography**: Variable display serif `Fraunces`, modern body sans `Plus Jakarta Sans`, and tabular figures `JetBrains Mono` self-hosted via `@fontsource` packages.
- **Regulatory Disclosures**: Texas Real Estate Commission (TREC) license number (`0844490`), Equal Housing Opportunity badge, official TREC Information About Brokerage Services (IABS) link, and TREC Consumer Protection Notice link on every page.

---

## Verified Contact & Brokerage Information

- **Agent**: Amberly Plyler, Real Estate Salesperson (REALTOR®)
- **Texas Real Estate License**: Licensed in TX: 0844490
- **Brokerage**: Century 21 Judge Fite Company
- **Office Address**: 1880 Santa Fe Drive, Suite 100, Weatherford, TX 76086
- **Direct Phone**: (682) 803-9296
- **Office Phone**: (817) 596-9446
- **Direct Email**: amberlyplyler@judgefite.com
- **Facebook**: [facebook.com/amberly.plyler.2025](https://www.facebook.com/amberly.plyler.2025)
- **Official Century 21 Agent Portal**: [amberlyplyler.sites.c21.homes](https://amberlyplyler.sites.c21.homes)
- **TREC IABS**: [Information About Brokerage Services](https://drive.google.com/file/d/1KpQQNBFUzA9-Snl8BdVpEzfHjuEf2i9V/view?usp=sharing)
- **TREC Consumer Protection Notice**: [Consumer Protection Notice Form CN 1-5](https://www.trec.texas.gov/sites/default/files/pdf-forms/CN%201-5_0.pdf)
