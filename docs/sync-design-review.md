# EGM Goldfish Review Report: Automated C21 Listing Sync & Real Data Integration

**Target Document:** [`docs/sync-design.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/sync-design.md)  
**Parent Specification:** [`docs/design.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/design.md)  
**Context & Inputs:** [`docs/prompt5.txt`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/prompt5.txt), [`docs/sources.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/sources.md)  
**Execution Mode:** Uninterrupted Multi-Perspective Swarm Review (EGM Protocol)  
**Synthesizer:** `egm-synthesizer`  
**Review Date:** 2026-11-02  

---

## Part 1: Synthesizer Consolidated Review Report

### 1. Reviewer Status & Swarm Coverage

| Reviewer Lens | Subagent Persona | Status | Raw Findings Count |
| :--- | :--- | :--- | :--- |
| **`egm-structural`** | Document Architect & Hierarchy Validator | **Completed** | 7 findings (4 Major, 3 Nit) |
| **`egm-style`** | Technical Copy Editor & Style Inspector | **Completed** | 12 findings (1 Blocker, 5 Major, 6 Nit) |
| **`egm-zoom-out`** | Skeptical Architect & Simplicity Lead | **Completed** | 7 findings (2 Blocker, 3 Major, 2 Nit) |
| **`egm-comprehension`** | Naive Reader & Systems Contract Critic | **Completed** | 10 findings (1 Blocker, 6 Major, 3 Nit) |
| **`egm-implementation-readiness`** | Pragmatic Implementing Tech Lead | **Completed** | 10 findings (2 Blocker, 5 Major, 3 Nit) |
| **`egm-design`** | Hostile Design Critic & System Architect | **Completed** | 12 findings (2 Blocker, 7 Major, 3 Nit) |
| **`egm-codebase-details`** | Pedantic Codebase Auditor & Implementation Verifier | **Completed** | 11 findings (3 Blocker, 6 Major, 2 Nit) |

**Total Raw Subagent Findings:** 59  
**Consolidated Consensus Issues (Deduplicated):** 19 findings across 3 severity tiers:
* 🔴 **Consensus Blockers:** 3
* 🟡 **Consensus Majors:** 8
* 🟢 **Consensus Nits:** 8

---

### 2. Reviewer Traceability Matrix

| # | Consolidated Issue Name | Severity | Structural | Style | Zoom-Out | Comprehension | Readiness | Design | Codebase Details |
| :- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | Schema Mismatch & Build Pipeline Collapse (`validate-data.js` & `build-listings.mjs`) | 🔴 **Blocker** | | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| 2 | Disk Artifact Orphanage & Zombie Listing Deployments (`listings/112-del-rio-avenue/`) | 🔴 **Blocker** | | | ✓ | | ✓ | ✓ | ✓ |
| 3 | Missing SSG Pipeline Integration for Catalog & Home Page (`index.html` & `listings.html`) | 🔴 **Blocker** | | | ✓ | ✓ | ✓ | ✓ | ✓ |
| 4 | Internal Property Casing & Raw Source Key Reference Collision | 🟡 **Major** | | ✓ | | ✓ | | | ✓ |
| 5 | Algorithmic Floor-Plan Detection YAGNI & Prompt 5 Heuristic Drift | 🟡 **Major** | | ✓ | ✓ | ✓ | ✓ | ✓ | |
| 6 | Undefined Client Lightbox Architecture, Focus Lock & Mobile Gesture Conflicts | 🟡 **Major** | | | ✓ | ✓ | ✓ | ✓ | ✓ |
| 7 | Missing Headshot Asset Pipeline Execution & Git Tracking Contract | 🟡 **Major** | | | ✓ | ✓ | ✓ | ✓ | ✓ |
| 8 | Numeric Coercion Gaps in Price Calculations & Out-of-Bounds Hero Index Resolution | 🟡 **Major** | | | | | | ✓ | |
| 9 | Scraper Network Hardening: Browser Headers, Concurrency & CI Timeout | 🟡 **Major** | | | ✓ | ✓ | | ✓ | |
| 10 | Structural Numbering Breakdowns, Broken Cross-References & Orphaned Section 7.1 | 🟡 **Major** | ✓ | ✓ | | | | | |
| 11 | Missing File Impact / Action Manifest (`[Create]`, `[Modify]`, `[Delete]`) | 🟡 **Major** | | | | | ✓ | | ✓ |
| 12 | Verbatim Netlify Build Hook Markdown Documentation Block | 🟢 **Nit** | ✓ | | | | ✓ | | |
| 13 | Undefined Slug Derivation Recipe (`toSlug(address)`) | 🟢 **Nit** | | | | | ✓ | | ✓ |
| 14 | Type Ambiguity & Formatting Utility Reuse (`lotAcreage`, `formatCurrency`) | 🟢 **Nit** | | | | | | | ✓ |
| 15 | Editorial Tone, Hyperbole & Marketing Fluff Stripping | 🟢 **Nit** | | ✓ | | | | | |
| 16 | Missing Status Badge UI Specification in Detail Component Catalog | 🟢 **Nit** | ✓ | | | | | | |
| 17 | Untyped Fenced Code Block for Pipeline Diagram | 🟢 **Nit** | ✓ | | | | | | |
| 18 | Unexpanded Regulatory Acronyms & Domain Terms | 🟢 **Nit** | | | | ✓ | | | |
| 19 | Defensive Fallbacks for Missing `overrides.json` & Clean CI Baselines | 🟢 **Nit** | | | ✓ | ✓ | | ✓ | |

---

### 3. Consolidated Prioritized Findings

#### 🔴 Consensus Blockers

##### Issue 1: Schema Mismatch & Build Pipeline Collapse (`validate-data.js` & `build-listings.mjs`)
* **Severity:** 🔴 Blocker
* **Reviewer Lenses:** `egm-codebase-details`, `egm-design`, `egm-implementation-readiness`, `egm-zoom-out`, `egm-comprehension`, `egm-style`
* **Affected Scope:** `docs/sync-design.md` lines 105–121 (Section 4.1), lines 198–267 (Section 7.1)
* **Discrepancy Description:**
  The proposed unified schema in Section 7.1 renames core fields and introduces new structures:
  * `image` replaced by `photos: [{ fullUrl, galleryUrl, thumbUrl }]`
  * `c21Link` renamed to `c21Url`
  * `beds` / `baths` renamed to `bedrooms` / `bathrooms`
  * `category` renamed to `propertyType`
  
  However, `src/js/validate-data.js` strictly asserts `['id', 'slug', 'address', 'city', 'state', 'zip', 'price', 'image', 'c21Link']`. It throws an unhandled exception (`Listing missing required field: image`) and immediately executes `process.exit(1)`.
  Furthermore, `scripts/build-listings.mjs` directly references `listing.image`, `listing.c21Link`, `listing.beds`, and `listing.baths`.
  Because Section 4.1 specifies `npm run build` as `"node src/js/validate-data.js && node scripts/build-listings.mjs && vite build"`, the very first execution of the build pipeline following sync will hard crash and abort deployment.
* **Consolidated Recommendation:**
  1. Specify the updated validator rules in Section 4.1 and Section 7.2:
     * Validate that `photos` is a non-empty array with valid URL strings (`fullUrl`, `galleryUrl`, `thumbUrl`).
     * Validate `c21Url`, `bedrooms`, `bathrooms`, `sqft`, and positive numeric `price`.
  2. Require `sync-listings.mjs` to synthesize top-level convenience alias properties (`image: photos[heroIndex]?.galleryUrl || photos[0]?.galleryUrl`, `c21Link: c21Url`, `beds: bedrooms`, `baths: bathrooms`, `category: propertyType`), ensuring full backward compatibility.
  3. Explicitly document the updates required in `scripts/build-listings.mjs` to consume the new camelCase property names.

##### Issue 2: Disk Artifact Orphanage & Zombie Listing Deployments (`listings/112-del-rio-avenue/`)
* **Severity:** 🔴 Blocker
* **Reviewer Lenses:** `egm-design`, `egm-codebase-details`, `egm-implementation-readiness`, `egm-zoom-out`
* **Affected Scope:** `docs/sync-design.md` line 64 (Section 2.2), lines 134–154 (Section 5.1)
* **Discrepancy Description:**
  Section 2.2 claims that delisted properties absent from C21 (such as `112-del-rio-avenue`, ID `221744303`) are pruned automatically.
  However, pruning an entry from `src/data/listings.json` only removes it from data. On the filesystem, `scripts/build-listings.mjs` writes static output directly into the committed directory structure: `listings/<slug>/index.html` (e.g. `listings/112-del-rio-avenue/index.html`).
  Neither `sync-listings.mjs` nor `build-listings.mjs` currently contains logic to delete stale listing directories on disk. Consequently, when `vite build` executes, Vite bundles all existing root and subfolder HTML entry points found on disk. Delisted properties remain permanently deployed on production URLs as "zombie listings", causing legal and NTREIS compliance violations for advertising properties no longer active.
* **Consolidated Recommendation:**
  Define an active disk reconciliation mechanism in `scripts/build-listings.mjs`:
  1. Read all child directory slugs under `listings/`.
  2. Cross-reference them against active slugs present in the freshly updated `src/data/listings.json`.
  3. Recursively remove stale directories via `fs.rmSync(staleDirPath, { recursive: true, force: true })` and log the delisting cleanup.
  4. Explicitly prescribe deleting `listings/112-del-rio-avenue/` immediately upon initial sync execution.

##### Issue 3: Missing SSG Pipeline Integration for Catalog & Home Page (`index.html` & `listings.html`)
* **Severity:** 🔴 Blocker
* **Reviewer Lenses:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-zoom-out`, `egm-comprehension`, `egm-design`
* **Affected Scope:** `docs/sync-design.md` lines 105–121 (Section 4.1), lines 186–190 (Section 6.4)
* **Discrepancy Description:**
  Section 6 item 4 specifies: *"Replaces static placeholder stats with values calculated dynamically from src/data/listings.json at build time: Active Properties, Price Range, Market Focus."*
  In the current codebase, `index.html` and `listings.html` contain hardcoded static property card markup (including the old Del Rio placeholder). Currently, `scripts/build-listings.mjs` only creates `/listings/<slug>/index.html`; it does not touch `index.html` or `listings.html`.
  Without an SSG injection or static templating step, running the proposed pipeline will leave delisted properties and static placeholder counts permanently hardcoded in the public home and catalog pages.
* **Consolidated Recommendation:**
  Specify the static build injection contract in Section 4.1 and Section 5.1:
  1. Expand `scripts/build-listings.mjs` to process `index.html` and `listings.html`.
  2. Establish HTML injection boundary markers (e.g. `<!-- INJECT:FEATURED_LISTINGS -->`, `<!-- INJECT:PORTFOLIO_STATS -->`, `<!-- INJECT:CATALOG_GRID -->`).
  3. At build time, `build-listings.mjs` reads `src/data/listings.json`, computes active listing count and min-to-max formatted price range, generates dynamic card HTML, and writes the updated `index.html` and `listings.html` prior to `vite build`.

---

#### 🟡 Consensus Majors

##### Issue 4: Internal Property Casing & Raw Source Key Reference Collision
* **Severity:** 🟡 Major
* **Reviewer Lenses:** `egm-style`, `egm-structural`, `egm-comprehension`, `egm-codebase-details`
* **Affected Scope:** `docs/sync-design.md` lines 145–154 (Section 5.1), lines 165–166 (Section 5.2), lines 248–257 (Section 7.1)
* **Discrepancy Description:**
  Section 5.1 instructs the generator to inspect raw MoxiWorks snake_case keys: `original_list_price`, `list_price`, `price_history`, `comments`, and `credit`. Section 5.2 references image properties as `photos[heroIndex].full_url` and `gallery_url`. However, Section 7.1 defines the normalized contract using camelCase: `originalPrice`, `price`, `priceHistory`, `description`, `attribution.credit`, and `fullUrl` / `galleryUrl`.
* **Consolidated Recommendation:**
  Standardize all UI component descriptions in Section 5 strictly on the Section 7.1 normalized camelCase contract (`listing.originalPrice`, `listing.price`, `listing.description`, `listing.attribution.credit`, and `photo.galleryUrl`).

##### Issue 5: Algorithmic Floor-Plan Detection YAGNI & Prompt 5 Heuristic Drift
* **Severity:** 🟡 Major
* **Reviewer Lenses:** `egm-zoom-out`, `egm-implementation-readiness`, `egm-comprehension`, `egm-design`, `egm-style`
* **Affected Scope:** `docs/sync-design.md` lines 90–95 (Section 3)
* **Discrepancy Description:**
  Section 3 introduces an unvetted runtime heuristic inspecting dimensions, aspect ratios, or keywords. MoxiWorks raw JSON does not provide aspect ratio metadata or image tags. Fetching remote image bytes during sync to calculate aspect ratios adds fragility, latency, and rate-limiting risk. Furthermore, `docs/prompt5.txt` explicitly instructed: *"floor plans are images where the gallery size is tall-white/ratio unknown, so auto-pick simply = index 0 unless overridden"*.
* **Consolidated Recommendation:**
  Delete the aspect-ratio heuristic from Section 3. Align strictly with Prompt 5:
  ```javascript
  const heroIndex = overrides[listingId]?.heroIndex ?? 0;
  ```
  Document that `src/data/overrides.json` serves as the explicit, zero-latency curation layer for hero selection.

##### Issue 6: Undefined Client Lightbox Architecture, Focus Lock & Mobile Gesture Conflicts
* **Severity:** 🟡 Major
* **Reviewer Lenses:** `egm-zoom-out`, `egm-comprehension`, `egm-implementation-readiness`, `egm-design`, `egm-codebase-details`
* **Affected Scope:** `docs/sync-design.md` lines 155–167 (Section 5.2)
* **Discrepancy Description:**
  Section 5.2 describes lightbox UI behaviors but omits critical architectural and accessibility contracts:
  1. Module location: Where the client script lives (`src/js/lightbox.js`), and its export/mount points in `src/js/main.js`.
  2. Mobile gesture clash: Naive `touchstart`/`touchmove` listeners for 45px swipe thresholds conflict with mobile pinch-to-zoom and cause background page scroll bleed.
  3. Accessibility gap: Lacks explicit focus trapping via native HTML5 `<dialog>` (`showModal()`), lacks `document.body.style.overflow = 'hidden'` scroll locking, and lacks an `aria-live="polite"` photo counter container for screen reader announcements when changing slides.
* **Consolidated Recommendation:**
  In Section 5.2, specify:
  1. Client module path: `src/js/lightbox.js`, exported as `initLightbox()` and mounted in `src/js/main.js`.
  2. Native `<dialog id="gallery-lightbox">` utilization, invoking `.showModal()` and `.close()` to automatically obtain keyboard focus traps, backdrop styling, and native `Escape` key listeners.
  3. Touch gesture filtering: Check `event.touches.length === 1` and vector angle (`Math.abs(dx) > Math.abs(dy) * 1.5`) to preserve two-finger pinch-to-zoom; lock background body scroll while open.
  4. Add `aria-live="polite"` to the photo counter (`Photo X of Y`) and dynamic descriptive `alt` attributes.

##### Issue 7: Missing Headshot Asset Pipeline Execution & Git Tracking Contract
* **Severity:** 🟡 Major
* **Reviewer Lenses:** `egm-zoom-out`, `egm-comprehension`, `egm-implementation-readiness`, `egm-design`, `egm-codebase-details`
* **Affected Scope:** `docs/sync-design.md` lines 105–121 (Section 4.1), lines 174–177 (Section 6.1)
* **Discrepancy Description:**
  Section 6.1 specifies downloading Amberly's official portrait and optimizing it to WebP at 800px width with `sharp`, but Section 4.1's build script manifest contains no command to download or optimize this image. If `prebuild` were to attempt downloading it on every build, CI builds would fail whenever external image CDNs rate-limit. The design fails to clarify whether this is an offline developer task or an automated pipeline task, and where the script resides.
* **Consolidated Recommendation:**
  Clarify that headshot acquisition and conversion is a one-time asset onboarding task executed via `scripts/convert-assets.mjs` (or a dedicated one-shot script), with the resulting WebP asset committed permanently to git under `src/assets/images/amberly-plyler.webp`. The standard build pipeline only references the committed local asset.

##### Issue 8: Numeric Coercion Gaps in Price Calculations & Out-of-Bounds Hero Index Resolution
* **Severity:** 🟡 Major
* **Reviewer Lenses:** `egm-design`
* **Affected Scope:** `docs/sync-design.md` lines 73–87 (Section 3), line 146 (Section 5.1)
* **Discrepancy Description:**
  1. Lexicographical Comparison Bug: In raw MoxiWorks feeds, price fields are frequently string-encoded or currency formatted (`"$575,000"`). Comparing strings lexicographically (`"575000" > "1200000"`) results in false positives and corrupted badge states.
  2. Array Clamping Hazard: In Section 3, listing `227294824` configures `heroIndex: 16`. If a subsequent MLS photo sync reduces the listing gallery to 12 images, accessing `photos[heroIndex].fullUrl` throws an unhandled `TypeError: Cannot read properties of undefined (reading 'fullUrl')`, aborting static generation.
* **Consolidated Recommendation:**
  1. Mandate strict numeric normalization in `sync-listings.mjs`: strip non-numeric characters and parse via `Number.parseInt(str, 10)` before storing integers in `listings.json` and comparing prices.
  2. Require defensive boundary clamping in both `sync-listings.mjs` and `build-listings.mjs`:
     ```javascript
     const hero = (Number.isInteger(heroIndex) && heroIndex >= 0 && heroIndex < photos.length)
       ? photos[heroIndex]
       : (photos[0] || { fullUrl: '/listing-fallback.svg', galleryUrl: '/listing-fallback.svg' });
     ```

##### Issue 9: Scraper Network Hardening: Browser Headers, Concurrency & CI Timeout
* **Severity:** 🟡 Major
* **Reviewer Lenses:** `egm-design`, `egm-zoom-out`, `egm-comprehension`
* **Affected Scope:** `docs/sync-design.md` line 37 (Section 2.1), lines 60–62 (Section 2.2)
* **Discrepancy Description:**
  1. Cloudflare Bot Trigger: Supplying only a bare `User-Agent` string without complementary headers (`Accept`, `Accept-Language`, `sec-ch-ua`) triggers Cloudflare automated bot filters on CI datacenter IP ranges.
  2. Unbounded CI Hang Risk: Per-request 10s timeouts with retries across 3 detail pages can chain up to 60+ seconds. Without a top-level global sync timeout, a hung connection on CI will exhaust build quotas.
  3. Over-Engineered Concurrency: For only 3 active listings, complex throttled concurrent pools add unnecessary orchestration overhead. Sequential fetches with a 250ms polite delay are simpler, cleaner, and virtually immune to rate limiting.
* **Consolidated Recommendation:**
  In Section 2.2:
  1. Specify a complete standard browser headers object (`User-Agent`, `Accept`, `Accept-Language`, `sec-ch-ua`, `sec-fetch-dest`, `sec-fetch-mode`).
  2. Implement a global 25-second `AbortSignal` timeout wrapping the entire sync execution.
  3. Specify sequential asynchronous iteration for detail page scraping.

##### Issue 10: Structural Numbering Breakdowns, Broken Cross-References & Orphaned Section 7.1
* **Severity:** 🟡 Major
* **Reviewer Lenses:** `egm-structural`, `egm-style`
* **Affected Scope:** `docs/sync-design.md` line 54 (Section 2.1), lines 71–96 (Section 3), lines 196–267 (Section 7)
* **Discrepancy Description:**
  * Section 2.1 line 54 states: *"detailed in Section 6"*, but the schema contract is actually located in Section 7.1.
  * Section 3 contains an unnumbered heading `### Auto-Pick Algorithm` following an unnumbered code snippet block.
  * Section 7 introduces `### 7.1 Unified Listing Schema`, but contains no `7.2` or companion subsections.
  * Section 6 mixes numbered points with bullet sub-items while Section 5 uses formal subsections.
* **Consolidated Recommendation:**
  1. Fix cross-reference in Section 2.1 to point to Section 7.1.
  2. Restructure Section 3 into formal subsections: `### 3.1 Overrides Schema` and `### 3.2 Hero Image Resolution Algorithm`.
  3. Add `### 7.2 Validation Rules & Overrides Contract` to balance Section 7.
  4. Harmonize Section 6 into standard subsections: `6.1 Agent Identity & Licensing Verification`, `6.2 Dynamic Home Page Metrics Injection`.

##### Issue 11: Missing File Impact / Action Manifest (`[Create]`, `[Modify]`, `[Delete]`)
* **Severity:** 🟡 Major
* **Reviewer Lenses:** `egm-codebase-details`, `egm-implementation-readiness`
* **Affected Scope:** Entire document
* **Discrepancy Description:**
  The document discusses various scripts, data files, and templates, but never provides a centralized, authoritative File Action Manifest. An implementer must deduce which files are created from scratch, which require modification, and which must be deleted.
* **Consolidated Recommendation:**
  Add an authoritative File Impact Manifest table in Section 4 or Section 10:
  * `[Create]` `scripts/sync-listings.mjs` (New Node 18+ scraper)
  * `[Create]` `src/data/overrides.json` (Curated hero overrides)
  * `[Create]` `src/js/lightbox.js` (Accessible modal gallery)
  * `[Modify]` `package.json` (NPM script lifecycle: `prebuild`, `sync`, `validate`)
  * `[Modify]` `src/js/validate-data.js` (Schema contract update)
  * `[Modify]` `scripts/build-listings.mjs` (Detail gallery, SSG injection for `index.html` & `listings.html`, disk delisting cleanup)
  * `[Modify]` `index.html`, `about.html`, `contact.html`, `calculator.html`, `listings.html` (License 0844490, TREC links, WebP portrait, dynamic stats)
  * `[Delete]` `listings/112-del-rio-avenue/` (Stale directory cleanup on disk)

---

### 🟢 Consensus Nits

##### Issue 12: Verbatim Netlify Build Hook Markdown Documentation Block
* **Severity:** 🟢 Nit
* **Reviewer Lenses:** `egm-structural`, `egm-implementation-readiness`
* **Affected Scope:** Section 4.2
* **Discrepancy Description:** Section 4.2 provides prose instructions for Netlify build hooks but omits the exact, copy-pasteable Markdown snippet required to be placed into `README.md`.
* **Consolidated Recommendation:** Include a formatted code block in Section 4.2 with the exact verbatim Markdown block to be appended to `README.md`.

##### Issue 13: Undefined Slug Derivation Recipe (`toSlug(address)`)
* **Severity:** 🟢 Nit
* **Reviewer Lenses:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** Section 2.1, Section 7.1
* **Discrepancy Description:** The exact slugification recipe is unstated. Inconsistent slug algorithms could cause directory churn.
* **Consolidated Recommendation:** Document the exact slug recipe: `address.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')`.

##### Issue 14: Type Ambiguity & Formatting Utility Reuse (`lotAcreage`, `formatCurrency`)
* **Severity:** 🟢 Nit
* **Reviewer Lenses:** `egm-codebase-details`
* **Affected Scope:** Section 7.1
* **Discrepancy Description:** `lotAcreage` is typed as a string `"0.52"` while other dimensions are numbers. `build-listings.mjs` already defines currency/number helpers; the spec should encourage reusing existing formatting utilities.
* **Consolidated Recommendation:** Normalize `lotAcreage` as a float or formatted string with clear units, and note reuse of established formatters.

##### Issue 15: Editorial Tone, Hyperbole & Marketing Fluff Stripping
* **Severity:** 🟢 Nit
* **Reviewer Lenses:** `egm-style`
* **Affected Scope:** Section 1, 2.2, 3, 5, 8
* **Discrepancy Description:** Phrasing such as "zero-downtime fail-safe mechanisms guaranteeing", "unflattering photos", "destroys SEO metadata", and "100% dependency-free" introduces hyperbole.
* **Consolidated Recommendation:** Replace subjective adjectives and hyperbole with factual engineering statements.

##### Issue 16: Missing Status Badge UI Specification in Detail Component Catalog
* **Severity:** 🟢 Nit
* **Reviewer Lenses:** `egm-structural`
* **Affected Scope:** Section 5.1
* **Discrepancy Description:** Section 1 promises verified status badges, but Section 5.1 catalog omits the explicit badge rendering tag.
* **Consolidated Recommendation:** Add an item in Section 5.1 defining status badge rendering: `<span class="badge badge-status">${escapeHtml(listing.status)}</span>`.

##### Issue 17: Untyped Fenced Code Block for Pipeline Diagram
* **Severity:** 🟢 Nit
* **Reviewer Lenses:** `egm-structural`
* **Affected Scope:** Section 2.1
* **Discrepancy Description:** The ASCII architecture flow uses an untyped triple-backtick fence (` ``` `), triggering markdown linter warnings.
* **Consolidated Recommendation:** Annotate the block as ````text` or convert to a standard `mermaid` flowchart.

##### Issue 18: Unexpanded Regulatory Acronyms & Domain Terms
* **Severity:** 🟢 Nit
* **Reviewer Lenses:** `egm-comprehension`
* **Affected Scope:** Sections 1, 2, 5, 6, 8
* **Discrepancy Description:** Acronyms such as NTREIS, TREC, and IABS appear without on-first-use expansion.
* **Consolidated Recommendation:** Expand on first use: Texas Real Estate Commission (TREC), North Texas Real Estate Information Systems (NTREIS), Information About Brokerage Services (IABS).

##### Issue 19: Defensive Fallbacks for Missing `overrides.json` & Clean CI Baselines
* **Severity:** 🟢 Nit
* **Reviewer Lenses:** `egm-zoom-out`, `egm-comprehension`, `egm-design`
* **Affected Scope:** Section 2.2, Section 3
* **Discrepancy Description:** The spec does not define behavior if `src/data/overrides.json` is missing on disk, nor how a clean environment behaves if network sync fails on initial clone.
* **Consolidated Recommendation:** State that `sync-listings.mjs` checks `fs.existsSync()` and falls back to `{}` if `overrides.json` is absent, and specify that an initial seed `src/data/listings.json` is committed in version control.

---

## Part 2: Individual Subagent Review Reports

*(Full transcripts and individual review reports from `egm-structural`, `egm-style`, `egm-zoom-out`, `egm-comprehension`, `egm-implementation-readiness`, `egm-design`, and `egm-codebase-details` are preserved in the conversation transcripts and synthesized into the findings above.)*
