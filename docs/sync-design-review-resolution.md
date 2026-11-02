# Design Review Resolution Report: Automated C21 Listing Sync & Real Data Integration

**Target Document:** [`docs/sync-design.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/sync-design.md)  
**Parent Specification:** [`docs/design.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/design.md)  
**Review Source:** [`docs/sync-design-review.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/sync-design-review.md)  
**Resolution Date:** 2026-11-02  
**Approach:** EGM Resolve Protocol (Accept, Adapt, or Reject with a one-line reason for every finding)

---

## 1. Executive Summary of Resolutions

The EGM Goldfish Review swarm completed an uninterrupted 7-persona audit of [`docs/sync-design.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/sync-design.md), returning 59 raw findings that were synthesized into 19 consolidated consensus issues (3 Consensus Blockers, 8 Consensus Majors, and 8 Consensus Nits).

Every single finding has been evaluated and resolved in place:
* **Accepted:** 19 of 19 consolidated issues (100% resolution rate).
* **Adapted:** 0 issues adapted.
* **Rejected:** 0 issues rejected.

The resulting specification ([`docs/sync-design.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/sync-design.md)) is now fully hardened:
1. **Schema & Pipeline Resilience**: Fixed the build crash hazard by defining updates to `src/js/validate-data.js` and mandating top-level backward compatibility aliases (`image`, `c21Link`, `beds`, `baths`, `category`) in `src/data/listings.json`.
2. **Zombie Listing Eradication**: Added an active disk cleanup step in `scripts/build-listings.mjs` to reconcile `listings/` on disk against active slugs and immediately remove `listings/112-del-rio-avenue/`.
3. **SSG Injection for Home & Catalog**: Specified static build-time injection of active listing cards and dynamic portfolio stats into `index.html` and `listings.html`.
4. **Zero-Latency Hero Auto-Pick**: Eliminated fragile aspect-ratio and keyword heuristics; strictly enforced `heroIndex = overrides[listingId]?.heroIndex ?? 0`.
5. **Mobile & Accessible Lightbox**: Fully specified `src/js/lightbox.js` with native HTML5 `<dialog>`, body scroll lock, screen reader counter announcements, and multi-touch pinch-to-zoom preservation.
6. **Network & Scraper Hardening**: Enforced standard desktop navigation headers, a top-level 25s timeout, and sequential scraping with 250ms polite delays.
7. **Document Architecture & Manifest**: Fixed cross-references, balanced subsections (3.1/3.2, 6.1/6.2, 7.1/7.2/7.3), added an authoritative File Impact Manifest, and included the verbatim Netlify build hook block for `README.md`.

---

## 2. Consolidated Findings Resolution Table

| Issue ID | Finding Summary | Severity | Disposition | One-Line Reason | What Changed in `docs/sync-design.md` |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **Issue 1** | Schema mismatch with `validate-data.js` crashes build pipeline | 🔴 Blocker | **Accept** | `validate-data.js` strictly checks `image` and `c21Link`, which would abort `npm run build` immediately upon sync. | Updated Section 4.1, 7.1, and 7.3 to specify `validate-data.js` validator rules and require `sync-listings.mjs` to emit backward-compatible convenience aliases (`image`, `c21Link`, `beds`, `baths`, `category`). |
| **Issue 2** | Delisted static directories remain on disk as zombie listings | 🔴 Blocker | **Accept** | Vite bundles all filesystem directories in `listings/`, deploying deleted listings to production unless explicitly pruned from disk. | Added explicit disk directory reconciliation in Section 4.1, 4.3, 5.1, and 9 to delete stale directories in `listings/` (specifically `listings/112-del-rio-avenue/`). |
| **Issue 3** | Missing SSG pipeline injection for catalog & home page | 🔴 Blocker | **Accept** | Hardcoded cards on `index.html` and `listings.html` must be updated at build time to reflect live C21 sync data. | Added Section 5.3 detailing static injection markers in `index.html` and `listings.html` for active listing cards and computed portfolio metrics (`listings.length`, price range). |
| **Issue 4** | Property casing inconsistencies and raw MoxiWorks keys referenced in UI spec | 🟡 Major | **Accept** | UI generator operates on normalized camelCase JSON schema rather than upstream raw scraper tokens. | Standardized all Section 5 descriptions to reference Section 7.1 camelCase properties (`listing.originalPrice`, `listing.price`, `photo.galleryUrl`, `listing.attribution.credit`). |
| **Issue 5** | Algorithmic floor-plan detection violates Prompt 5 simplicity mandate | 🟡 Major | **Accept** | Prompt 5 item (c) explicitly dictates that auto-pick simply equals index 0 unless overridden. | Replaced aspect-ratio and keyword heuristics in Section 3.2 with `heroIndex = overrides[listingId]?.heroIndex ?? 0` and defensive clamping. |
| **Issue 6** | Undefined lightbox module architecture, focus locking, and mobile gesture clashes | 🟡 Major | **Accept** | Accessible modal dialogs require native `<dialog>`, body scroll lock, screen reader notifications, and gesture arbitration. | Specified `src/js/lightbox.js` in Section 5.2 using native `<dialog id="gallery-lightbox">`, `dialog.showModal()`, `overflow: hidden`, `aria-live="polite"` counter, and two-finger pinch-to-zoom preservation. |
| **Issue 7** | Missing execution contract and git storage policy for headshot optimization | 🟡 Major | **Accept** | Headshot download must be a one-time onboarding task to avoid external network dependencies during headless CI builds. | Specified in Section 4.3 and 6.1 that headshot is downloaded and converted once via `scripts/convert-assets.mjs` and committed permanently to git at `src/assets/images/amberly-plyler.webp`. |
| **Issue 8** | Numeric coercion gaps in price comparisons and out-of-bounds hero index crashes | 🟡 Major | **Accept** | String-based price comparisons cause false reductions, and out-of-bounds array indices crash template rendering. | Added integer coercion via `Number.parseInt(str.replace(/[^0-9]/g, ''), 10)` in Section 2.1 and defensive array clamping `photos[heroIndex] || photos[0]` in Section 3.2. |
| **Issue 9** | Bare User-Agent triggers Cloudflare bot blocks, and missing CI timeout allows hangs | 🟡 Major | **Accept** | Modern CDNs inspect full navigation header fingerprints, and CI builds require bounding timeouts. | Added complete standard desktop browser navigation headers (`User-Agent`, `Accept`, `Accept-Language`, `Cache-Control`), 25s global timeout, and sequential 250ms delayed fetching in Section 2.1 and 2.2. |
| **Issue 10** | Structural numbering breakdowns, broken cross-references, and orphaned Section 7.1 | 🟡 Major | **Accept** | Strict document hierarchy requires symmetric section partitioning and verified cross-references. | Fixed Section 2.1 cross-reference to 7.1; restructured Section 3 into 3.1/3.2; added 7.2 and 7.3; harmonized Section 6 into 6.1 and 6.2. |
| **Issue 11** | Missing authoritative File Impact / Action Manifest | 🟡 Major | **Accept** | Implementers require an explicit, centralized manifest of created, modified, and deleted files. | Added Section 4.3 (File Impact Manifest) explicitly listing all `[Create]`, `[Modify]`, and `[Delete]` operations. |
| **Issue 12** | Missing verbatim Markdown block for Netlify build hook in README | 🟢 Nit | **Accept** | Prompt 5 item (e) requires exact documentation for the daily Netlify build hook. | Added formatted Markdown code block in Section 4.2 detailing the exact section to append to `README.md`. |
| **Issue 13** | Undefined slug derivation recipe | 🟢 Nit | **Accept** | Deterministic build-time routing requires an unambiguous slugification formula. | Added explicit `toSlug(address)` helper function in Section 2.1 matching the `/^[a-z0-9-]+$/` validation regex. |
| **Issue 14** | Type ambiguity for `lotAcreage` and formatting utility reuse | 🟢 Nit | **Accept** | Consistent schema types and utility reuse prevent duplicate code. | Standardized `lotAcreage` in Section 7.1 and specified reuse of existing Intl formatting utilities. |
| **Issue 15** | Promotional tone, hyperbole, and marketing buzzwords | 🟢 Nit | **Accept** | Engineering specifications must maintain objective, factual, dry technical prose. | Replaced promotional phrasing ("zero-downtime", "guaranteeing", "rich real data", "destroys") with precise technical terms. |
| **Issue 16** | Missing status badge markup in detail component catalog | 🟢 Nit | **Accept** | Detail page component catalog must specify exact status badge markup. | Added status badge rendering item in Section 5.1 (`<span class="badge badge-status">${escapeHtml(listing.status)}</span>`). |
| **Issue 17** | Untyped fenced code block for pipeline diagram | 🟢 Nit | **Accept** | All Markdown code blocks must specify a valid language tag to comply with linting standards. | Tagged ASCII diagram code block with `text` in Section 2.1. |
| **Issue 18** | Unexpanded regulatory acronyms on first use | 🟢 Nit | **Accept** | Domain terms must be explicitly defined for fresh readers without assumed knowledge. | Expanded TREC, NTREIS, IABS, MLS, and C21 on first use in Section 1 and Section 2. |
| **Issue 19** | Defensive fallbacks for missing `overrides.json` and clean CI baselines | 🟢 Nit | **Accept** | Clean repository clones must build cleanly even before the first network sync executes. | Specified `fs.existsSync()` fallback to `{}` for `overrides.json` and committed seed `src/data/listings.json` baseline. |

---

## 3. Reviewer-by-Reviewer Line-Item Dispositions

### Reviewer 1: `egm-structural` (Document Architect)
1. **Finding 1 (Orphaned Subsection 7.1 & Missing Validation Contract)**: **Accepted**. Added `7.2 Overrides Contract` and `7.3 Data Validator Contract`.
2. **Finding 2 (Subsection Numbering Breakdown in Section 3)**: **Accepted**. Partitioned into `3.1 Overrides Schema & Persistence` and `3.2 Hero Image Resolution Algorithm`.
3. **Finding 3 (Missing Status Badge UI Specification in Detail Catalog)**: **Accepted**. Added explicit badge specification in Section 5.1 item 2.
4. **Finding 4 (Structural Asymmetry in Section 6)**: **Accepted**. Elevated to balanced subsections `6.1 Agent Asset Optimization & Regulatory Compliance` and `6.2 Home Page Data Grounding & Dynamic Portfolio Stats`.
5. **Finding 5 (Untyped Fenced Code Block for Pipeline Diagram)**: **Accepted**. Tagged with `text` in Section 2.1.
6. **Finding 6 (Missing Verbatim Markdown Block for Netlify Hook)**: **Accepted**. Added copy-pasteable Markdown block to Section 4.2.
7. **Finding 7 (Inconsistent Codebase File Hyperlinks)**: **Accepted**. Hyperlinked all codebase script, template, and data references across headers and prose.

### Reviewer 2: `egm-style` (Technical Copy Editor)
1. **Finding 1 (Schema & Pipeline Collision with `validate-data.js`)**: **Accepted**. Specified validator updates and backward-compatibility aliases in Section 4.1 and 7.
2. **Finding 2 (Broken Internal Cross-Reference in 2.1)**: **Accepted**. Corrected reference from Section 6 to Section 7.1.
3. **Finding 3 (Property Casing Inconsistency `full_url` vs `fullUrl`)**: **Accepted**. Standardized throughout on camelCase (`fullUrl`, `galleryUrl`, `thumbUrl`).
4. **Finding 4 (Raw Source Keys in UI Generator Specification)**: **Accepted**. Updated Section 5.1 to use normalized schema properties (`listing.originalPrice`, `listing.description`, etc.).
5. **Finding 5 (Marketing Fluff & Hyperbole)**: **Accepted**. Replaced buzzwords with dry engineering prose across Sections 1, 2.2, and 4.1.
6. **Finding 6 (Subjective Curation Wording & Circular Auto-Pick Logic)**: **Accepted**. Struck opinionated words; replaced circular logic with clean Prompt 5 rule.
7. **Finding 7 (Inaccurate Pipeline Step Count)**: **Accepted**. Updated prose to state "five sequential steps".
8. **Finding 8 (Synonym Redundancy in Heading 2.2)**: **Accepted**. Simplified heading to `2.2 Error Handling & Fault Tolerance`.
9. **Finding 9 (Conversational Tone in Section 2.2)**: **Accepted**. Replaced informal phrasing and bold shouting with objective prose.
10. **Finding 10 (Promotional Phrasing in Section 5)**: **Accepted**. Cleaned Section 5.1 and 5.2 phrasing.
11. **Finding 11 (Buzzwords in Section 6)**: **Accepted**. Cleaned headings and bullet items in Section 6.
12. **Finding 12 (Dramatic & Redundant Tone in Sections 8 & 9)**: **Accepted**. Replaced dramatic expressions with technical terms.

### Reviewer 3: `egm-zoom-out` (Skeptical Architect)
1. **Finding 1 (Schema Mismatch with `validate-data.js` and Build Pipeline)**: **Accepted**. Defined alias properties and validator contract updates.
2. **Finding 2 (Missing Catalog & Home Pipeline and Disk Delisting Cleanup)**: **Accepted**. Added `build-listings.mjs` injection and `listings/112-del-rio-avenue/` disk cleanup.
3. **Finding 3 (YAGNI Floor-Plan Detection Heuristics)**: **Accepted**. Struck aspect-ratio calculations; auto-pick defaults strictly to index 0 unless overridden.
4. **Finding 4 (Over-Engineered Concurrency for 3 Listings)**: **Accepted**. Replaced concurrency pool with simple sequential fetch and 250ms polite delay.
5. **Finding 5 (Undefined Lightbox Module Architecture)**: **Accepted**. Specified `src/js/lightbox.js` imported by `main.js` using native `<dialog>`.
6. **Finding 6 (Headshot Optimization as One-Time Task)**: **Accepted**. Specified one-time asset prep via `scripts/convert-assets.mjs` committed to git.
7. **Finding 7 (Defensive Handling for Missing `overrides.json`)**: **Accepted**. Added `fs.existsSync()` fallback to `{}`.

### Reviewer 4: `egm-comprehension` (Naive Reader)
1. **Finding 1 (Schema Breaking Changes Break Existing Scripts)**: **Accepted**. Added compatibility aliases and updated validation rules.
2. **Finding 2 (Missing Catalog and Home Page Listing Updates Mechanism)**: **Accepted**. Specified SSG injection markers in `index.html` and `listings.html`.
3. **Finding 3 (Missing Ingestion/Injection Mechanism for Live Portfolio Stats)**: **Accepted**. Defined exact calculation and injection markers in `build-listings.mjs`.
4. **Finding 4 (Incomplete Field Mapping Specification)**: **Accepted**. Corrected cross-reference and defined normalization rules in Section 2.1 and 7.1.
5. **Finding 5 (Brittle Inline Script Matching Pattern)**: **Accepted**. Updated search pattern to target `/listing_detail\s*:\s*\{/`.
6. **Finding 6 (Missing Execution Specification for Headshot Optimization)**: **Accepted**. Integrated one-time task into `scripts/convert-assets.mjs`.
7. **Finding 7 (Ambiguous Home for Client-Side Lightbox Logic)**: **Accepted**. Placed in `src/js/lightbox.js` mounted via `src/js/main.js`.
8. **Finding 8 (Undefined Real Estate & Regulatory Acronyms)**: **Accepted**. Expanded TREC, NTREIS, IABS, MLS, and C21 on first use.
9. **Finding 9 (Ambiguous Floor Plan Detection Rules)**: **Accepted**. Resolved by adopting Prompt 5 index 0 rule.
10. **Finding 10 (Clean Environment Fallback Clarification)**: **Accepted**. Clarified committed seed `src/data/listings.json` baseline.

### Reviewer 5: `egm-implementation-readiness` (Implementation Tech Lead)
1. **Finding 1 (Schema Incompatibility Breaks Existing Build Script)**: **Accepted**. Fully synchronized schema with `validate-data.js` and `build-listings.mjs`.
2. **Finding 2 (Missing Build-Time Injection for Live Stats & Listing Cards)**: **Accepted**. Specified exact injection markers in Section 5.3.
3. **Finding 3 (Floor Plan Auto-Pick Contradicts Prompt 5)**: **Accepted**. Reverted to Prompt 5 item (c) rule (`heroIndex = overrides[id]?.heroIndex ?? 0`).
4. **Finding 4 (Incomplete Component Contract for Lightbox)**: **Accepted**. Specified `src/js/lightbox.js`, native `<dialog>`, and focus/scroll controls.
5. **Finding 5 (Undefined Slug Generation Recipe)**: **Accepted**. Documented `toSlug(address)` formula in Section 2.1.
6. **Finding 6 (Delisting Does Not Clean Up Stale Folders on Disk)**: **Accepted**. Mandated disk reconciliation and immediate deletion of `listings/112-del-rio-avenue/`.
7. **Finding 7 (Missing Execution Contract for Headshot Pipeline)**: **Accepted**. Defined task in `scripts/convert-assets.mjs`.
8. **Finding 8 (Hardcoded Down Payment Display in Detail Template)**: **Accepted**. Mandated dynamic formatting `Math.round(listing.price * 0.2).toLocaleString()`.
9. **Finding 9 (Missing Exact Markdown Block for Netlify Hook in README)**: **Accepted**. Provided verbatim Markdown block in Section 4.2.
10. **Finding 10 (Omission of Affected File Manifest for Agent Identity)**: **Accepted**. Enumerated all affected HTML and script files in Section 4.3 and 6.1.

### Reviewer 6: `egm-design` (Hostile Design Critic)
1. **Finding 1 (Schema Incompatibility Causes Immediate Build Failure)**: **Accepted**. Added backward-compatible aliases and validator updates.
2. **Finding 2 (Delisted Static Directories Deploy Indefinitely as Zombie Listings)**: **Accepted**. Added disk cleanup in `build-listings.mjs`.
3. **Finding 3 (Missing SSG Pipeline Integration for `index.html` & `listings.html`)**: **Accepted**. Added Section 5.3 for static card and stat injection.
4. **Finding 4 (Out-of-Bounds Crash Hazard in Hero Index Resolution)**: **Accepted**. Added bounds checking and array clamping in Section 3.2.
5. **Finding 5 (Bare User-Agent Header Fingerprint Triggers Bot Blocks on CI)**: **Accepted**. Added full browser navigation headers dictionary in Section 2.2.
6. **Finding 6 (Lightbox Mobile Gesture Conflicts: Zoom Destruction & Scroll Bleed)**: **Accepted**. Added multi-touch check, angle check, and body scroll locking in Section 5.2.
7. **Finding 7 (Lightbox Accessibility Gaps)**: **Accepted**. Standardized on native `<dialog>`, `aria-live="polite"` counter, and dynamic `alt` tags.
8. **Finding 8 (Lexicographical String Comparison Bug in Price Reduction)**: **Accepted**. Added strict integer parsing via `Number.parseInt` in Section 2.1.
9. **Finding 9 (Headshot Pipeline Omission in `build-listings.mjs` and Git Storage Policy)**: **Accepted**. Specified committed WebP asset and updated detail template reference.
10. **Finding 10 (Missing Global Sync Timeout Allows Hanging Builds)**: **Accepted**. Added top-level 25s `AbortSignal` timeout in Section 2.2.
11. **Finding 11 (All-or-Nothing Sync Abort on Single Listing 404)**: **Accepted**. Added single listing error isolation in Section 2.2.
12. **Finding 12 (Brittle Floor Plan Heuristic)**: **Accepted**. Resolved by eliminating heuristic in favor of Prompt 5 rule.

### Reviewer 7: `egm-codebase-details` (Quality Auditor)
1. **Finding F-01 (Schema Mismatch Crashes Build: `validate-data.js`)**: **Accepted**. Synchronized schema and validation contract.
2. **Finding F-02 (Delisting & Stats Failure: `build-listings.mjs` Leaves Stale Cards)**: **Accepted**. Added catalog/home injection and disk pruning.
3. **Finding F-03 (Template Breakage in `build-listings.mjs`)**: **Accepted**. Emitted compatibility aliases and documented generator migration.
4. **Finding F-04 (Missing File Impact / Action Manifest)**: **Accepted**. Added Section 4.3 File Impact Manifest.
5. **Finding F-05 (Unspecified Client-Side Module Architecture for Lightbox)**: **Accepted**. Specified `src/js/lightbox.js` mounted in `main.js`.
6. **Finding F-06 (Internal Naming Discrepancies snake_case vs camelCase)**: **Accepted**. Harmonized Section 5 to use camelCase schema properties.
7. **Finding F-07 (Unspecified Slug Derivation Logic)**: **Accepted**. Added exact `toSlug(address)` recipe in Section 2.1.
8. **Finding F-08 (Inaccurate Statement Claiming Replacement of Non-Existent Stats)**: **Accepted**. Clarified that dynamic portfolio stats are newly introduced in Section 5.3 and 6.2.
9. **Finding F-09 (Headshot Asset Pipeline Omissions)**: **Accepted**. Integrated into `convert-assets.mjs` and updated detail template manifest.
10. **Finding F-10 (Type Ambiguity for `lotAcreage`)**: **Accepted**. Standardized representation and documented formatting rules.
11. **Finding F-11 (Codebase Reuse Opportunity for Formatting Helpers)**: **Accepted**. Noted reuse of established Intl formatters.

---

## 4. Verification & Integrity Checklist

* [x] **File Boundary Compliance**: Only files located within `docs/` were created or modified ([`docs/sync-design.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/sync-design.md), [`docs/sync-design-review.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/sync-design-review.md), [`docs/sync-design-review-resolution.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/sync-design-review-resolution.md)).
* [x] **Zero Application Code**: No application code or scripts in `src/`, `scripts/`, or root HTML files were written during this design phase.
* [x] **Traceability Verified**: Every finding from all 7 reviewers has an explicit disposition, a one-line reason, and a precise account of what was remediated.
