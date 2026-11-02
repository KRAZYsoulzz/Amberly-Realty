# Technical Design Addendum: Automated C21 Listing Sync & Real Data Integration

* **Document:** `docs/sync-design.md`
* **Parent Specification:** [`docs/design.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/design.md)
* **Author:** Antigravity (Pair Programming with Gage Ewalt for Amberly Plyler)
* **Date:** 2026-11-02
* **Status:** Remediated Post-Swarm Review
* **Target Scope:** Non-interactive sync script, static pipeline integration, real data mapping, gallery lightbox, and verified agent branding.

---

## 1. Overview & Motivation

Following stakeholder feedback, all placeholder property records and mock marketing statistics are eliminated in favor of real, verified data mined from Amberly Plyler's live Century 21 (C21) agent portal (`https://amberlyplyler.sites.c21.homes`, powered by MoxiWorks WordPress) and documented in [`docs/sources.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/sources.md).

This addendum details the architecture for:
1. An automated, non-interactive build-time scraper ([`scripts/sync-listings.mjs`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/scripts/sync-listings.mjs)) that extracts live Multiple Listing Service (MLS) property records, photo galleries, descriptions, amenities, and price history directly from Century 21 listing pages.
2. Robust, fail-safe error handling ensuring that network or parsing exceptions never abort static site builds.
3. An overrides system ([`src/data/overrides.json`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/src/data/overrides.json)) preserving hand-curated hero image selections across sync cycles.
4. UI component upgrades on listing detail pages (full photo gallery with an accessible touch/swipe modal lightbox, verified status badges, real price drop badges, and North Texas Real Estate Information Systems [NTREIS] compliance attributions).
5. Grounding the site in verified agent facts (Texas Real Estate Commission [TREC] license `0844490`, authentic headshot WebP asset, verified TREC Information About Brokerage Services [IABS] and Consumer Protection URLs, and dynamically computed portfolio statistics).

---

## 2. Listing Sync Engine (`scripts/sync-listings.mjs`)

### 2.1 Extraction Pipeline & Recipe

The sync engine executes as a standalone Node.js ES module via native `fetch` (Node 18+). It executes in five sequential steps:

```text
[ C21 Active Listings Index ]
           │
           ▼ (HTTP GET with Full Browser Navigation Headers)
[ Extract Hrefs matching /listing/TX/... ]
           │
           ▼ (Sequential Scrape with 250ms Polite Delay)
[ Listing Detail Pages (HTML) ]
           │
           ▼ (Locate `listing_detail:` -> Balanced Brace JSON Parser)
[ Raw MoxiWorks Embedded JSON ]
           │
           ▼ (Merge with src/data/overrides.json & Apply Aliases)
[ Map to Unified Listing Schema ]
           │
           ▼ (Validate Schema & Completeness)
[ Write Atomic to src/data/listings.json.tmp -> Rename to listings.json ]
```

1. **Index Scrape**: Fetches `https://amberlyplyler.sites.c21.homes/listings/my-active-listings`.
2. **Link Extraction**: Applies regular expression `/listing\/[A-Z]{2}\/[^"'\s<>]+/g` across anchor tags, resolves relative paths against the base URL, and dedupes listing URLs. (Yields active listing IDs `219105104`, `227294824`, and `229137409`).
3. **Sequential Detail Page Scrape**: Iterates sequentially over discovered URLs with a 250ms delay between requests to avoid rate limits.
4. **Balanced-Brace JSON Parser**: Locates the inline JavaScript token `listing_detail:` (via regex `/listing_detail\s*:\s*\{/`). From the starting index of `{`, the parser employs a string-aware, comment-aware brace counting state machine to extract the balanced JSON string, then executes `JSON.parse()`. If geographic coordinates (`latitude`, `longitude`) or `yearBuilt` are missing from the inline object, it inspects the page's `<script type="application/ld+json">` graph as a supplementary fallback.
5. **Schema Normalization**: Maps raw MoxiWorks fields to the structured [`src/data/listings.json`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/src/data/listings.json) contract (detailed in Section 7.1). Derives the deterministic slug using:
   ```javascript
   function toSlug(address) {
     return address.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
   }
   ```
   Coerces numeric price values using `Number.parseInt(String(val || '').replace(/[^0-9]/g, ''), 10) || 0`.

### 2.2 Error Handling & Fault Tolerance

Because `sync-listings.mjs` executes prior to static site generation, it must never cause an unhandled build crash or corrupt existing data:

* **Complete Browser Navigation Headers**: Requests send standard desktop navigation headers to prevent Cloudflare or CDN bot blocks on CI:
  ```javascript
  const BROWSER_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Cache-Control': 'no-cache'
  };
  ```
* **Global CI Execution Timeout**: Enforces a top-level 25-second `AbortSignal` timeout (`AbortSignal.timeout(25000)`) wrapping the entire sync process, with a 10-second per-request timeout and up to 2 retries.
* **Exit 0 on Failure**: On any unrecoverable network, HTTP, or parsing exception, the script logs an explicit warning (`console.warn('⚠️ Sync failed; retaining last-known-good listings.json')`), preserves the existing `src/data/listings.json` untouched, and calls `process.exit(0)`.
* **Zero-Listing Protection**: If the index parses successfully but returns 0 active listings, the script logs a warning and retains the last-known-good file unless the environment variable `SYNC_ALLOW_EMPTY=1` is explicitly set (e.g. when all active inventory is sold).
* **Single Listing Error Isolation**: If the index page succeeds but an individual listing detail returns 404/410, that single property is skipped with a warning rather than aborting all listings.
* **Automatic Delisting**: Cached listings present in `listings.json` that are absent from the freshly scraped C21 index (such as `112-del-rio-avenue`, ID `221744303`) are omitted from the updated `listings.json`.
* **Atomic File Writes**: The parsed output is written to a temporary staging file (`src/data/listings.json.tmp`) and validated. Only upon passing internal validation does `fs.renameSync` atomically replace `src/data/listings.json`. An initial seed `src/data/listings.json` is committed in version control to ensure a valid baseline in clean environments.

---

## 3. Overrides & Hero Curation (`src/data/overrides.json`)

### 3.1 Overrides Schema & Persistence

To ensure high visual quality without relying on fragile heuristic image scrapers, the system introduces [`src/data/overrides.json`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/src/data/overrides.json):

```json
{
  "219105104": {
    "heroIndex": 7,
    "notes": "Log cabin front porch exterior elevation under blue sky"
  },
  "227294824": {
    "heroIndex": 16,
    "notes": "Brick exterior elevation at twilight"
  },
  "229137409": {
    "heroIndex": 9,
    "notes": "Front exterior elevation with garage"
  }
}
```

* **Persistence**: `src/data/overrides.json` is **never overwritten** or modified by `sync-listings.mjs`.
* **Defensive Fallback**: If `src/data/overrides.json` is missing from disk, `sync-listings.mjs` logs a notice and safely defaults to an empty object `{}`.

### 3.2 Hero Image Resolution Algorithm

Per project requirements, hero selection follows a deterministic zero-latency rule without runtime image downloads:
1. If `overrides[listingId]?.heroIndex` is defined and points to a valid integer within bounds (`0 <= heroIndex < photos.length`), that index is assigned.
2. Otherwise, `heroIndex` strictly defaults to `0` (the first gallery image).
3. At render time in `build-listings.mjs`, defensive clamping is enforced:
   ```javascript
   const hero = (Number.isInteger(listing.heroIndex) && listing.heroIndex >= 0 && listing.heroIndex < listing.photos.length)
     ? listing.photos[listing.heroIndex]
     : (listing.photos[0] || { fullUrl: '/listing-fallback.svg', galleryUrl: '/listing-fallback.svg' });
   ```

---

## 4. Build Pipeline & Deployment Automation

### 4.1 NPM Script Pipeline Integration

The build lifecycle in `package.json` updates listing data while isolating the static compilation pipeline from network errors:

```json
{
  "scripts": {
    "dev": "node scripts/build-listings.mjs && vite",
    "prebuild": "node scripts/sync-listings.mjs",
    "build": "node src/js/validate-data.js && node scripts/build-listings.mjs && vite build",
    "sync": "node scripts/sync-listings.mjs",
    "validate": "node src/js/validate-data.js"
  }
}
```

* When `npm run build` is invoked, NPM automatically triggers `prebuild` (`node scripts/sync-listings.mjs`).
* If sync succeeds, `src/data/listings.json` is updated. If sync fails, it logs a warning, exits 0, and leaves the existing file intact.
* `src/js/validate-data.js` validates data integrity against the updated schema contract.
* `scripts/build-listings.mjs` performs three critical SSG tasks:
  1. Generates static detail pages for each listing (`/listings/<slug>/index.html`).
  2. Prunes obsolete directories in `listings/` on disk (specifically removing `listings/112-del-rio-avenue/`).
  3. Injects synced listing cards and live portfolio stats into `index.html` and `listings.html`.
* `vite build` bundles client assets into `dist/`.

### 4.2 Automated Netlify Build Hook (Documentation Only)

To maintain inventory synchronization with Century 21 without manual commits, the site supports periodic automated builds:
1. In Netlify: Navigate to **Site configuration > Build & deploy > Continuous deployment > Build hooks > Add build hook**. Name the hook `daily-inventory-sync` targeting branch `main`.
2. Schedule a daily trigger via an external cron service (e.g. GitHub Actions or `cron-job.org`) issuing an HTTP `POST` to the Netlify webhook URL once every 24 hours at 04:00 CST.

The exact Markdown section to be added to `README.md` is:

```markdown
## Automated Inventory Sync (Netlify Build Hook)

To keep property inventory synchronized with Amberly's Century 21 listings without manual code commits:
1. In Netlify, open **Site configuration > Build & deploy > Continuous deployment > Build hooks**.
2. Click **Add build hook**, set name to `daily-inventory-sync`, and select branch `main`.
3. Copy the generated webhook URL.
4. Configure an automated daily cron (such as a GitHub Actions scheduled workflow or cron-job.org) to trigger the hook once daily at 04:00 CST:
   ```bash
   curl -X POST -d {} https://api.netlify.com/build_hooks/<HOOK_ID>
   ```
```

### 4.3 File Impact Manifest

| Action | File Path | Purpose |
| :--- | :--- | :--- |
| **`[Create]`** | `scripts/sync-listings.mjs` | Standalone build-time scraper ingesting C21 listings |
| **`[Create]`** | `src/data/overrides.json` | Curated hero image indices per listing ID |
| **`[Create]`** | `src/js/lightbox.js` | Accessible modal lightbox component for photo galleries |
| **`[Modify]`** | `package.json` | Add `prebuild` sync hook and `sync` script |
| **`[Modify]`** | `src/js/validate-data.js` | Validate unified schema (`photos[]`, `c21Url`, `bedrooms`, `bathrooms`) |
| **`[Modify]`** | `scripts/build-listings.mjs` | Multi-photo gallery, disk delisting pruning, `index`/`listings.html` SSG card & stat injection |
| **`[Modify]`** | `src/js/main.js` | Mount `initLightbox()` on listing detail pages |
| **`[Modify]`** | `index.html` | Delist 112 Del Rio, inject live stats, remove hero coordinates, update license & TREC links |
| **`[Modify]`** | `listings.html` | Delist 112 Del Rio, inject active property cards, update license & TREC links |
| **`[Modify]`** | `about.html`, `contact.html`, `calculator.html` | Update TX license `0844490`, official TREC IABS and Consumer Protection links |
| **`[Modify]`** | `scripts/convert-assets.mjs` | One-time task to fetch & convert Amberly headshot to 800px WebP |
| **`[Delete]`** | `listings/112-del-rio-avenue/` | Physical directory removed to prevent Vite from publishing zombie listing |

---

## 5. UI Enhancements & Component Specifications

### 5.1 Listing Detail Page Enhancements (`scripts/build-listings.mjs`)

The static listing generator renders property details into static HTML pages:

1. **Key Property Metrics**: Renders structured metric cards:
   * Bedrooms & Bathrooms (displaying full and half baths, e.g. "3 Beds · 2 Full, 1 Half Baths").
   * Living Area: Formatted square footage with commas (e.g. "2,418 sq ft").
   * Lot Size: Formatted square footage and acreage (e.g. "0.52 Acres / 22,651 sq ft").
   * Year Built & Garage Spaces.
   * HOA Dues & Frequency (e.g. "$150 / Annually" or "None").
   * School District & Elementary School (e.g. "Weatherford ISD · Seguin Elementary").
2. **Real Property Status Badge**: Renders an accessible status badge `<span class="badge badge-status">${escapeHtml(listing.status)}</span>` prominently in the property header.
3. **Price History & Reduction Badges**:
   * Evaluates `listing.originalPrice` and `listing.price`. If `listing.originalPrice > listing.price`, renders a prominent price reduction tag: `"Reduced $X (from $Y)"`.
   * Formats a chronological price history table if `listing.priceHistory` contains multiple entries.
4. **Property Description**: Formats `listing.description` text into clean semantic HTML paragraphs (`<p>`), stripping excessive carriage returns while preserving narrative paragraph breaks.
5. **Categorized Features**: Groups `listing.features` and sub-features (Interior, Exterior, Heating/Cooling, Utilities) into accessible two-column definition lists or bulleted grids.
6. **Regulatory & MLS Attribution Disclosures**:
   * Displays listing MLS ID and official NTREIS copyright disclaimer:
     > *"Based on information from the North Texas Real Estate Information Systems (NTREIS). All information provided is deemed reliable but is not guaranteed and should be independently verified."*
   * Formats listing agent and brokerage attribution accurately from `listing.attribution.credit` (e.g. Jennifer Grimes / Century 21 Judge Fite Company with Amberly as co-agent for `605 28th Avenue`).
7. **Down Payment Dynamic Formatting**: Dynamically formats default 20% down payment display text as `Math.round(listing.price * 0.2).toLocaleString()`.

### 5.2 Accessible Photo Gallery & Lightbox Component

To minimize initial page weight while providing access to the full MLS photo set, the detail page implements a hybrid static gallery and client-side modal lightbox:

* **Gallery Grid**: Renders a grid preview of the first 6–8 photos with lazy loading (`loading="lazy"`, `decoding="async"`, `referrerpolicy="no-referrer"`), plus a "View All X Photos" button.
* **Modal Lightbox Module (`src/js/lightbox.js`)**:
  * **Markup & Dialog**: Emits a semantic HTML `<dialog id="gallery-lightbox" class="lightbox-dialog" aria-label="Property Photo Gallery">`.
  * **Native Dialog API**: Invokes `dialog.showModal()` on open and `dialog.close()` on dismissal, automatically trapping focus and handling `Escape` key dismissal.
  * **Backdrop Click Dismissal**: Clicking outside the dialog content closes the lightbox.
  * **Body Scroll Lock**: Applies `document.body.style.overflow = 'hidden'` on open; restores on close.
  * **Navigation & Screen Readers**: Next/prev buttons, dynamic descriptive `alt` tags (`alt="${listing.address} - Photo ${currentIndex + 1} of ${totalPhotos}"`), and an `aria-live="polite"` counter (`Photo 4 of 24`).
  * **Touch & Swipe Gestures**: Touch event listeners (`touchstart`, `touchmove`, `touchend`) detecting single-finger horizontal swipe delta (threshold 45px, vector angle check `Math.abs(dx) > Math.abs(dy) * 1.5`). Ignores multi-touch (`e.touches.length > 1`) to preserve native two-finger pinch-to-zoom.
* **Hero Image Integration**: Top hero section renders `photos[heroIndex].fullUrl` (or `galleryUrl`), wrapped in the aspect-ratio-safe container with bleed buffer and vector fallback specified in `docs/design.md`.

### 5.3 Home Page & Catalog Static Card Injection

`scripts/build-listings.mjs` updates `index.html` and `listings.html` at build time by reading `src/data/listings.json`:
1. **Catalog Grid**: Injects active listing cards (using `photos[heroIndex].galleryUrl`, formatted price, beds, baths, sqft, and address) into `listings.html` between `<!-- INJECT:CATALOG_GRID_START -->` and `<!-- INJECT:CATALOG_GRID_END -->`.
2. **Featured Grid**: Injects the active listings into `index.html` between `<!-- INJECT:FEATURED_LISTINGS_START -->` and `<!-- INJECT:FEATURED_LISTINGS_END -->`.
3. **Live Portfolio Stats**: Injects computed metrics into `index.html` between `<!-- INJECT:PORTFOLIO_STATS_START -->` and `<!-- INJECT:PORTFOLIO_STATS_END -->`:
   * Active Listings Count: `listings.length` (e.g. "3 Active Properties"). If 0, renders "Currently Updating Portfolio".
   * Price Range: Formatted `Math.min(...prices)` to `Math.max(...prices)` (e.g. "$399,900 – $675,000"). If 0, omitted.
   * Regional Focus: "Parker County & Greater DFW".

---

## 6. Agent Identity & Verified Metadata Integration

All site copy is updated to align strictly with verified facts from [`docs/sources.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/sources.md):

### 6.1 Agent Asset Optimization & Regulatory Compliance

1. **Agent Headshot Asset**:
   * Fetched once from Amberly's official portrait (`https://i3.moxi.onl/img-pr/a/5642be06-9084-452e-b32c-5f021a442e0c/0_7_full.jpg`, 1024x1024 olive blazer portrait) via `scripts/convert-assets.mjs`.
   * Resized and optimized to `src/assets/images/amberly-plyler.webp` at 800px width using `sharp` and committed to git.
   * Referenced across `index.html`, `about.html`, `contact.html`, and `scripts/build-listings.mjs` (replacing the monogram placeholder).
2. **Statutory Texas License & Title**:
   * Title formatted as **"Real Estate Salesperson"** / **"REALTOR®"** with **Century 21 Judge Fite Company**.
   * Texas License explicitly stated in footer, contact cards, about section, and JSON-LD schema: **"Licensed in TX: 0844490"**.
   * Replaces generic placeholder links with verified regulatory URLs:
     * **TREC IABS**: `https://drive.google.com/file/d/1KpQQNBFUzA9-Snl8BdVpEzfHjuEf2i9V/view?usp=sharing`
     * **TREC Consumer Protection Notice**: `https://www.trec.texas.gov/sites/default/files/pdf-forms/CN%201-5_0.pdf`

### 6.2 Home Page Data Grounding & Dynamic Portfolio Stats

1. **Hero Badge Coordinate Removal**: Removes unverified geographic coordinates (`32.7593° N, 97.7972° W`) from the architectural hero badge on `index.html`. Retains the regional location label: *"Parker County · Texas"*.
2. **Dynamic Portfolio Metrics**: Injected by `scripts/build-listings.mjs` as defined in Section 5.3.
3. **Testimonials Section**: Remains an empty array (`[]`) in `src/data/testimonials.json` and hidden on all public-facing pages, strictly obeying the zero-invention requirement.

---

## 7. Data Contracts & Schema Specification

### 7.1 Unified Listing Schema (`src/data/listings.json`)

```json
[
  {
    "id": "219105104",
    "mlsNumber": "20789123",
    "slug": "7101-horseshoe-bend-trail",
    "address": "7101 Horseshoe Bend Trail",
    "city": "Weatherford",
    "state": "TX",
    "zip": "76087",
    "county": "Parker County",
    "price": 399900,
    "priceFormatted": "$399,900",
    "originalPrice": 575000,
    "originalPriceFormatted": "$575,000",
    "priceReduced": true,
    "priceDropAmount": 175100,
    "status": "Active",
    "propertyType": "Single Family Residence",
    "bedrooms": 3,
    "bathrooms": 2.5,
    "bathsFull": 2,
    "bathsHalf": 1,
    "sqft": 2418,
    "lotSqft": 22651,
    "lotAcreage": "0.52",
    "yearBuilt": 2004,
    "garageSpaces": 2,
    "hoaFee": 0,
    "subdivision": "Horseshoe Bend",
    "schoolDistrict": "Weatherford ISD",
    "elementarySchool": "Seguin Elementary",
    "location": {
      "latitude": 32.61042,
      "longitude": -97.82104
    },
    "description": "Custom log cabin retreat nestled in Parker County...",
    "features": [
      {
        "category": "Interior Features",
        "items": ["Vaulted Ceilings", "Wood Burning Fireplace"]
      }
    ],
    "priceHistory": [
      { "date": "2026-09-15", "price": 575000 },
      { "date": "2026-11-01", "price": 399900 }
    ],
    "heroIndex": 7,
    "photos": [
      {
        "fullUrl": "https://i16.moxi.onl/img-pr-002191/ntr/.../0_7_full.jpg",
        "galleryUrl": "https://i16.moxi.onl/img-pr-002191/ntr/.../0_7_gallery.jpg",
        "thumbUrl": "https://i16.moxi.onl/img-pr-002191/ntr/.../0_7_thumb.jpg",
        "width": 1200,
        "height": 800
      }
    ],
    "image": "https://i16.moxi.onl/img-pr-002191/ntr/.../0_7_gallery.jpg",
    "c21Link": "https://amberlyplyler.sites.c21.homes/listing/TX/Weatherford/7101-Horseshoe-Bend-Trail-76087/219105104",
    "c21Url": "https://amberlyplyler.sites.c21.homes/listing/TX/Weatherford/7101-Horseshoe-Bend-Trail-76087/219105104",
    "category": "Single Family Residence",
    "beds": 3,
    "baths": 2.5,
    "attribution": {
      "listingAgent": "Amberly Plyler",
      "listingOffice": "Century 21 Judge Fite Company",
      "credit": "Listed by Amberly Plyler, Century 21 Judge Fite Company",
      "disclaimer": "All information deemed reliable but not guaranteed."
    }
  }
]
```

### 7.2 Overrides Contract (`src/data/overrides.json`)

Keyed by listing ID (string), defining `{ heroIndex: number, notes?: string }`. Persisted across sync cycles and never overwritten by `sync-listings.mjs`.

### 7.3 Data Validator Contract (`src/js/validate-data.js`)

`src/js/validate-data.js` is updated to validate the unified schema:
* Asserts `['id', 'slug', 'address', 'city', 'state', 'zip', 'price']`.
* Asserts `photos` is an array with length >= 1, and each item contains valid `fullUrl`, `galleryUrl`, and `thumbUrl`.
* Asserts `price` is a positive number.
* Asserts `slug` matches `/^[a-z0-9-]+$/` and is unique.
* Validates backward compatibility aliases (`image`, `c21Link`, `c21Url`, `beds`, `baths`).

---

## 8. Alternatives Considered

1. **Client-Side Runtime Fetching of C21 Pages**:
   * *Rejected*: Browsers would violate Cross-Origin Resource Sharing (CORS) policies when querying `amberlyplyler.sites.c21.homes`, and client-side rendering impairs search crawler indexing.
2. **Third-Party Commercial Real Estate APIs (SimplyRETS / Bridge Interactive)**:
   * *Rejected*: Requires commercial API subscriptions, API token secrets, and broker RETS/IDX syndication agreements that are unnecessary for a focused, curated agent portfolio.
3. **Headless Browser Scraping (Puppeteer / Playwright)**:
   * *Rejected*: Introduces heavy external binaries and slow build times. The MoxiWorks WordPress pages contain complete property data in static server-rendered inline JavaScript (`listing_detail:`), making lightweight `fetch` and balanced-brace parsing faster, lighter, and dependency-free.

---

## 9. Technical Risks & Mitigations

| Risk | Severity | Mitigation Strategy |
| :--- | :--- | :--- |
| **C21 Site Layout / Script Mutation** | High | The parser relies on token search for `listing_detail:` combined with balanced brace parsing rather than selectors vulnerable to markup changes. On parse failure, the script warns, preserves existing `listings.json`, and exits 0. |
| **Moxi CDN Rate Limiting or Anti-Bot 403** | Medium | Requests include standard desktop browser headers, a top-level 25s timeout, and sequential requests with a 250ms polite delay. Build proceeds safely using cached listings if blocked. |
| **Unintentional Delisting (Empty Feed)** | High | The script checks `results.length > 0`. If 0 listings are found, it refuses to overwrite `listings.json` unless `SYNC_ALLOW_EMPTY=1` is explicitly set in environment variables. |
| **Large Image Asset Payloads** | Medium | Detail page lightbox uses responsive `galleryUrl` images with `loading="lazy"` and `decoding="async"`, preventing excessive client bandwidth consumption. |
| **Zombie Delisted Pages on Disk** | High | `build-listings.mjs` reconciles disk directories against active slugs in `listings.json`, removing stale folders via `fs.rmSync`. |

---

## 10. Verification Plan

1. **Sync Script Integrity**:
   * Run `node scripts/sync-listings.mjs` and verify all 3 live properties are parsed with 0 errors.
   * Verify delisted property (`112 Del Rio Avenue`) is removed while active properties (`7101 Horseshoe Bend Trail`, `2856 Fox Trail Lane`, `605 28th Avenue`) are captured.
   * Verify `src/data/overrides.json` hero indices are honored in `listings.json`.
2. **Build Pipeline Resilience**:
   * Simulate network failure and confirm `sync-listings.mjs` exits code 0 with a warning and preserves the previous `listings.json`.
   * Run `npm run build` and ensure complete end-to-end execution (`prebuild` -> `validate` -> `build-listings` -> `vite build`).
   * Verify `listings/112-del-rio-avenue/` is removed from disk and not present in `dist/`.
3. **UI Verification**:
   * Check static HTML at `dist/listings/7101-horseshoe-bend-trail/index.html` for real price ($399,900), price reduction badge, MLS ID, and full photo gallery.
   * Verify lightbox keyboard accessibility (`Escape`, `ArrowLeft`, `ArrowRight`), body scroll lock, screen reader counter, and touch swipe navigation on simulated mobile devices.
   * Verify license `0844490` and TREC links on all rendered pages.
   * Verify dynamic portfolio stats on `index.html`.
