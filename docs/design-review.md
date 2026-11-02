# EGM Goldfish Design Review Report: Amberly Plyler Realty (2026)

**Target Document:** [`docs/design.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/design.md) (Lines 1–634)  
**Baseline Brief:** [`docs/brief.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/brief.md)  
**Execution Mode:** Uninterrupted Multi-Perspective Swarm Review (EGM Protocol)  
**Synthesizer:** `egm-synthesizer`  
**Review Date:** 2026-11-02  

---

## Part 1: Synthesizer Consolidated Review Report

### Reviewer Status & Swarm Coverage

| Reviewer | Lens | Scope | Status | Findings |
| :--- | :--- | :--- | :--- | :--- |
| **`egm-zoom-out`** | Skeptical Architect & Simplicity | Full file (Lines 1–634) | **Completed** | 6 findings (2 Blocker, 3 Major, 1 Nit) |
| **`egm-comprehension`** | Naive Reader & Parity Check | Full file (Lines 1–634) | **Completed** | 6 findings (2 Blocker, 3 Major, 1 Nit) |
| **`egm-structural`** | Document Architect & Standards | FeatureRange (Lines 1–560) | **Completed** | 7 findings (4 Blocker, 2 Major, 1 Nit) |
| **`egm-design`** | Hostile Critic & Architecture | FeatureRange (Lines 1–560) | **Completed** | 8 findings (2 Blocker, 4 Major, 2 Nit) |
| **`egm-style`** | Technical Copy Editor | FeatureRange (Lines 1–560) | **Completed** | 10 findings (2 Blocker, 4 Major, 4 Nit) |
| **`egm-implementation-readiness`** | Implementing Tech Lead | DetailedRange (Lines 561–634) | **Completed** | 5 findings (1 Blocker, 3 Major, 1 Nit) |
| **`egm-codebase-details`** | Pedantic Quality Auditor | DetailedRange (Lines 561–634) | **Completed** | 6 findings (2 Blocker, 3 Major, 1 Nit) |

**Overall Swarm Audit Coverage:** 7 of 7 reviewers completed. 48 raw findings deduplicated and synthesized into **8 consolidated issues** (3 🔴 Blocker, 4 🟡 Major, 1 🟢 Nit).

---

### Consolidated Prioritized Findings

#### 🔴 Blocker 1: Client-Side Hash Routing Violates Build-Time Static URL Mandate & Breaks SEO/Social Unfurls (Owner Requirement 1)
* **Reviewer Lenses:** `egm-zoom-out` (F1), `egm-comprehension` (F1), `egm-structural` (F3), `egm-design` (F1), `egm-style` (F1.1, F2.6), `egm-implementation-readiness` (F1), `egm-codebase-details` (F1)
* **Affected Scope:** `docs/design.md` lines 65, 104, 111–112, 244–274, 410–430, 440–478, 543, 551, 574, 593.
* **Discrepancy Description:** 
  The design specifies client-side hash routing (`listings.html#<id>`) powered by `src/js/router.js` with runtime JavaScript injection of property details and `RealEstateListing` JSON-LD schema. This directly violates **Owner Requirement 1**: *"Every listing must have its own real static URL generated at build time (e.g. /listings/<slug>/index.html) so per-listing title, canonical, Open Graph and JSON-LD are in the served HTML (not injected by JS after load and not hash-routed)."*
  Web scrapers for SMS, iMessage, Facebook, Twitter/X, and search engine spiders do not execute client-side JavaScript or parse URL fragment hashes (`#...`). Anyone sharing a listing link will transmit generic catalog metadata rather than the listing's photo, price, and address. Additionally, `listings.json` lacks an explicit `slug` property required for deterministic build-time paths.
* **Consolidated Recommendation:**
  1. Eliminate hash routing and remove `src/js/router.js` entirely.
  2. Add an explicit `slug` field to each listing in `src/data/listings.json` (e.g. `"7101-horseshoe-bend-trail"` and `"112-del-rio-avenue"`).
  3. Specify a build-time page generation mechanism (e.g., `scripts/build-listings.mjs` or a custom Vite plugin) that reads `src/data/listings.json` and emits discrete static HTML files at `/listings/<slug>/index.html`.
  4. Ensure every generated listing page serves pre-rendered `<title>`, canonical `<link>`, Open Graph / Twitter `<meta>`, and `SingleFamilyResidence` JSON-LD tags directly in the served HTML payload.

#### 🔴 Blocker 2: Missing Mandatory Specification Sections: "Alternatives Considered" and "Risks & Mitigations"
* **Reviewer Lenses:** `egm-structural` (F1, F2), `egm-design` (F2, F8)
* **Affected Scope:** Document Structure (Between `## Non-Goals` and `## Detailed Implementation Plan`).
* **Discrepancy Description:**
  Under the Feature Specification Standard, two mandatory structural sections are missing from `docs/design.md`:
  - `## Alternatives Considered` (evaluating viable architectural alternatives and documenting reasons for rejection).
  - `## Risks & Mitigations` (systematically evaluating failure modes, regulatory constraints, and asset dependencies).
* **Consolidated Recommendation:**
  1. Add a comprehensive `## Alternatives Considered` section comparing:
     - Pre-rendered Static Multi-Page App (SSG) vs. Client-Side SPA / Hash Routing.
     - Pure CSS 3D Perspective Depth vs. WebGL / Three.js 3D Mesh Rendering.
     - Native Modular CSS with Custom Property Tokens vs. Tailwind / CSS-in-JS.
     - Zero-Backend Mailto/Clipboard Workflow vs. Third-Party Form SaaS (Formspree/Netlify).
  2. Add a comprehensive `## Risks & Mitigations` section addressing:
     - Remote Moxi CDN image failures and hotlinking protections.
     - Absence of default desktop email client for mailto triggers.
     - Client misinterpretation of estimated mortgage calculations.
     - Vestibular sensitivity and motion sickness from 3D hero tilt.

#### 🔴 Blocker 3: Unverified Municipal Claims & Calculator Assumptions Not Labeled as Editable Estimates (Owner Requirement 2 / Zero-Invention Rule)
* **Reviewer Lenses:** `egm-zoom-out` (F2), `egm-comprehension` (F2), `egm-structural` (F4), `egm-design` (F3), `egm-style` (F1.2), `egm-implementation-readiness` (F2), `egm-codebase-details` (F2)
* **Affected Scope:** `docs/design.md` lines 46, 82, 132, 293–294, 494–504, 624–630; and [`docs/PLACEHOLDERS.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/PLACEHOLDERS.md).
* **Discrepancy Description:**
  1. Line 132 asserts: *"Weatherford, Texas—known as the Peach Capital of Texas and distinguished by its historic 1886 Parker County Courthouse made of native limestone."* Neither "Peach Capital" nor the 1886 courthouse appears in `docs/brief.md`. This breaches the brief's Zero-Invention Rule.
  2. Lines 82, 293, and 627 refer to property tax (`1.80%`) and insurance (`0.50%`) as the "Parker County baseline" or "Parker County taxes". These are assumptions, not statutory facts.
  3. `docs/PLACEHOLDERS.md` omits property tax rate, insurance rate, and default mortgage interest rate.
* **Consolidated Recommendation:**
  1. Strike all unverified municipal trivia ("Peach Capital", "1886 courthouse") from `design.md`. Ground the regional narrative strictly in verified facts from `brief.md` (Parker County native, serving Weatherford, Aledo, Benbrook, and greater DFW).
  2. Re-label all calculator default rates in UI and documentation as "Estimated Property Tax (Editable Estimate)", "Estimated Insurance (Editable Estimate)", and "Estimated Interest Rate (Editable Estimate)".
  3. Register these three financial defaults (1.8% tax, 0.5% insurance, 6.5% interest) in `docs/PLACEHOLDERS.md` with explicit UI handling rules.

#### 🟡 Major 4: Art Direction Relies on Generic "Playfair-on-Cream" Luxury Real Estate Cliché (Owner Requirement 3)
* **Reviewer Lenses:** `egm-zoom-out` (F3), `egm-comprehension` (F3), `egm-structural` (F5), `egm-design` (F4), `egm-style` (F1.3), `egm-implementation-readiness` (F3), `egm-codebase-details` (F3)
* **Affected Scope:** `docs/design.md` lines 130–176, 581.
* **Discrepancy Description:**
  The design pairs `Playfair Display` with Sandstone Cream (`#FBF9F5`) and Trinity Limestone (`#F1ECE4`). Owner Requirement 3 explicitly orders: *"The art direction must be genuinely distinctive and not a generic serif-on-cream real-estate look; push the typography (consider a distinctive display face beyond Playfair Display, self-hosted or via Google Fonts with font-display swap), imagery treatment, and layout language, while keeping WCAG AA and the performance budget."* Playfair Display on light beige is the universal luxury template trope.
* **Consolidated Recommendation:**
  1. Replace `Playfair Display` with a distinctive, high-character display face loaded via Google Fonts with `font-display: swap`—specifically **`Fraunces`** (a warm, variable soft-serif display with optical sizing and distinctive regional editorial personality) or `Newsreader`.
  2. Ground and deepen the color system with richer architectural mineral tones: Deep Ironstone (`#1C1613`), Texas Cedar (`#20382B`), Warm Terracotta Hearth (`#A44222`), and Weathered Mortar borders (`#D8CEC2`) on an architectural bone canvas (`#F7F4EE`), verifying all text pairs meet WCAG AA (>= 4.5:1).
  3. Introduce distinctive layout structures: architectural offset framing, asymmetric whitespace rhythm, and stylized pull-quote typography treating Amberly's caregiving quote as a structural design anchor.

#### 🟡 Major 5: Listing Hero 3D Parallax Tilt Missing Aspect Ratio Resilience, Bleed Buffers, and Failure Fallback (Owner Requirement 4)
* **Reviewer Lenses:** `egm-zoom-out` (F4), `egm-comprehension` (F4), `egm-structural` (F6), `egm-design` (F5), `egm-style` (F1.4), `egm-implementation-readiness` (F4), `egm-codebase-details` (F4)
* **Affected Scope:** `docs/design.md` lines 184–189, 248, 261–264, 322–333, 584, 592, 608–634.
* **Discrepancy Description:**
  The design prescribes a rigid 16:9 container and a pointer-driven 3D tilt without specifying how to handle arbitrary aspect ratios from remote Moxi MLS photos (4:3, 3:2, etc.) and without defining failure degradation if the remote image 404s, times out, or is blocked.
* **Consolidated Recommendation:**
  1. Define a responsive, aspect-ratio-resilient hero container with `object-fit: cover; object-position: center; width: 100%; height: clamp(380px, 50vh, 560px); overflow: hidden;`.
  2. Apply an internal image bleed buffer (`transform: scale(1.08)`) within the perspective container so rotational 3D transforms (`rotateX/Y: ±4deg`) never expose unpainted margins or clip corners.
  3. Specify an explicit `onerror` failure handler on the hero image: if the remote asset fails, smoothly unbind the 3D parallax tilt, swap `src` to `src/assets/images/listing-fallback.svg`, and display a styled architectural placeholder with listing price and inquiry CTA.
  4. Add automated test cases for remote image failure degradation and non-16:9 aspect ratios in the Verification Plan.

#### 🟡 Major 6: Global `RealEstateAgent` JSON-LD Structured Data References Non-Existent Headshot Asset
* **Reviewer Lenses:** `egm-comprehension` (F5), `egm-design` (F6)
* **Affected Scope:** `docs/design.md` lines 383, 498.
* **Discrepancy Description:**
  Line 383 hardcodes `"image": "https://amberlyplyler.com/assets/images/amberly-plyler.jpg"`. Amberly's real portrait is currently unavailable, and AI-generated portraits are prohibited under the Zero-Invention Rule. Emitting a dead URL serves 404 errors to search crawlers.
* **Consolidated Recommendation:**
  Omit the `"image"` field from the `RealEstateAgent` JSON-LD schema or point it to the verified brand logo / monogram mark (`https://amberlyplyler.com/favicon.svg`) until a verified professional portrait is supplied.

#### 🟡 Major 7: Remote Listing Asset Pipeline Deficiencies: Unfeasible WebP Claims and Missing Referrer Policy
* **Reviewer Lenses:** `egm-style` (F2.5), `egm-design` (F7), `egm-codebase-details` (F5)
* **Affected Scope:** `docs/design.md` lines 361, 451, 469, 520–530, 565–604.
* **Discrepancy Description:**
  1. The doc claims LCP is optimized via "WebP compression", but active listing photos are remote JPEGs on Moxi CDN (`i16.moxi.onl`) not converted at build time.
  2. External hotlinked CDN images lack `referrerpolicy="no-referrer"`, risking hotlink blocking.
  3. The implementation file tree lists `src/assets/` images and icons, but the implementation plan omits creation steps for them.
* **Consolidated Recommendation:**
  1. Clarify that WebP optimization applies strictly to local mood/brand assets (`hero-bg.webp`, `about-caregiver.webp`).
  2. Mandate `referrerpolicy="no-referrer"` and `loading="lazy"` (`decoding="async"`) on all remote listing `<img>` tags.
  3. Explicitly schedule `src/assets/` directory scaffolding and vector asset creation in the Implementation Plan.

#### 🟢 Nit 8: Documentation Polish, Marketing Jargon, Micro-Filter Overhead, and Module Specification Precision
* **Reviewer Lenses:** `egm-zoom-out` (F5, F6), `egm-comprehension` (F6), `egm-structural` (F7), `egm-design` (F8), `egm-style` (F2.1, F2.2, F2.3, F2.4), `egm-implementation-readiness` (F5), `egm-codebase-details` (F6)
* **Affected Scope:** `docs/design.md` lines 4, 14, 32, 167, 174, 325, 480–490, 547, 568.
* **Discrepancy Description:**
  1. Status is marked "Approved" prematurely.
  2. Promotional fluff words ("bespoke", "frictionless mobile lead generation", "allowing typography to breathe") clutter technical descriptions.
  3. Imperceptible CSS filter `contrast(102%) saturate(96%)` adds compositing cost without visual impact.
  4. Lines 480–490 drop into concrete DOM pseudocode in the architecture section.
  5. Acronyms (IABS, PITI, RETS, IDX, FOIT, rAF) lack inline definitions.
  6. Standalone `a11y.js` module is premature abstraction; function signatures lack explicit parameters.
* **Consolidated Recommendation:**
  1. Update Status to `In Review (Remediated)`.
  2. Purge promotional fluff; adopt dry, objective engineering prose.
  3. Remove the ineffective CSS photo filter.
  4. Replace pseudocode with an architectural null-suppression rendering principle.
  5. Add a concise technical glossary defining real estate and web terminology.
  6. Fold accessibility announcers directly into consuming modules and specify exact function signatures.

---

### Traceability Matrix

| Reviewer | Raw Finding ID | Raw Finding Summary | Consolidated Action Item | Consolidated Severity |
| :--- | :--- | :--- | :--- | :--- |
| **`egm-zoom-out`** | F1 | Hash routing violates static build mandate & adds router.js bloat | **Issue 1**: Build-Time Static URLs vs. Hash Routing | 🔴 Blocker |
| | F2 | Unverified regional lore & unlabelled calculator defaults | **Issue 3**: Unverified Lore & Calculator Assumptions | 🔴 Blocker |
| | F3 | Art direction defaults to Playfair-on-cream luxury cliché | **Issue 4**: Typography & Art Direction Overhaul | 🟡 Major |
| | F4 | Listing hero parallax missing aspect ratio & fallback | **Issue 5**: Listing Hero Aspect Ratio & Failure Fallback | 🟡 Major |
| | F5 | Altitude drop: concrete pseudocode in high-level architecture | **Issue 8**: Documentation Polish & Module Precision | 🟢 Nit |
| | F6 | Unnecessary module splitting (`src/js/a11y.js`) | **Issue 8**: Documentation Polish & Module Precision | 🟢 Nit |
| **`egm-comprehension`** | F1 | Hash routing (`listings.html#<id>`) violates Req 1 & SEO unfurls | **Issue 1**: Build-Time Static URLs vs. Hash Routing | 🔴 Blocker |
| | F2 | Fabricated regional claims & unlabeled calculator defaults | **Issue 3**: Unverified Lore & Calculator Assumptions | 🔴 Blocker |
| | F3 | Playfair Display on cream violates Req 3 | **Issue 4**: Typography & Art Direction Overhaul | 🟡 Major |
| | F4 | 16:9 container fails Req 4 for unknown photo aspect ratios | **Issue 5**: Listing Hero Aspect Ratio & Failure Fallback | 🟡 Major |
| | F5 | Global RealEstateAgent JSON-LD hardcodes non-existent headshot | **Issue 6**: JSON-LD Schema Missing Headshot Fix | 🟡 Major |
| | F6 | Undefined real estate and web acronyms (IABS, PITI, FOIT, rAF) | **Issue 8**: Documentation Polish & Module Precision | 🟢 Nit |
| **`egm-structural`** | F1 | Mandatory "Alternatives Considered" section missing | **Issue 2**: Mandatory Specification Sections | 🔴 Blocker |
| | F2 | Mandatory "Risks & Mitigations" section missing | **Issue 2**: Mandatory Specification Sections | 🔴 Blocker |
| | F3 | Violation of Owner Req 1 (Hash routing instead of static HTML) | **Issue 1**: Build-Time Static URLs vs. Hash Routing | 🔴 Blocker |
| | F4 | Violation of Owner Req 2 (Unverified claims & missing PLACEHOLDERS) | **Issue 3**: Unverified Lore & Calculator Assumptions | 🔴 Blocker |
| | F5 | Violation of Owner Req 3 (Generic serif-on-cream art direction) | **Issue 4**: Typography & Art Direction Overhaul | 🟡 Major |
| | F6 | Violation of Owner Req 4 (Unknown aspect ratios & missing fallback) | **Issue 5**: Listing Hero Aspect Ratio & Failure Fallback | 🟡 Major |
| | F7 | Layout asymmetry and heading hierarchy inconsistencies | **Issue 8**: Documentation Polish & Module Precision | 🟢 Nit |
| **`egm-design`** | F1 | Client hash routing violates Req 1 and breaks social unfurls | **Issue 1**: Build-Time Static URLs vs. Hash Routing | 🔴 Blocker |
| | F2 | Missing mandatory "Alternatives Considered" section | **Issue 2**: Mandatory Specification Sections | 🔴 Blocker |
| | F3 | Unbacked real-world claims violate Req 2 and Zero-Invention Rule | **Issue 3**: Unverified Lore & Calculator Assumptions | 🔴 Blocker |
| | F4 | Art direction relies on generic serif-on-cream luxury cliché | **Issue 4**: Typography & Art Direction Overhaul | 🟡 Major |
| | F5 | Hero depth effect lacks aspect ratio resilience & bleed buffers | **Issue 5**: Listing Hero Aspect Ratio & Failure Fallback | 🟡 Major |
| | F6 | JSON-LD hardcodes non-existent headshot asset | **Issue 6**: JSON-LD Schema Missing Headshot Fix | 🟡 Major |
| | F7 | Remote listing images lack referrerpolicy hardening | **Issue 7**: Remote Asset Pipeline Deficiencies | 🟡 Major |
| | F8 | Consolidate distributed constraints into Risks & Mitigations | **Issue 2**: Mandatory Specification Sections | 🔴 Blocker |
| **`egm-style`** | F1.1 | Client hash routing vs. static build-time URLs | **Issue 1**: Build-Time Static URLs vs. Hash Routing | 🔴 Blocker |
| | F1.2 | Invented real-world claims & unlabelled financial assumptions | **Issue 3**: Unverified Lore & Calculator Assumptions | 🔴 Blocker |
| | F1.3 | Generic serif-on-cream aesthetic & cliché typography | **Issue 4**: Typography & Art Direction Overhaul | 🟡 Major |
| | F1.4 | Incomplete failure degradation & aspect ratio handling | **Issue 5**: Listing Hero Aspect Ratio & Failure Fallback | 🟡 Major |
| | F2.1 | Premature document approval status (Line 4) | **Issue 8**: Documentation Polish & Module Precision | 🟢 Nit |
| | F2.2 | Marketing fluff & buzzwords in architecture overview | **Issue 8**: Documentation Polish & Module Precision | 🟢 Nit |
| | F2.3 | Redundant and ineffective CSS filter specification | **Issue 8**: Documentation Polish & Module Precision | 🟢 Nit |
| | F2.4 | Verbose design rationale sections | **Issue 8**: Documentation Polish & Module Precision | 🟢 Nit |
| | F2.5 | Imprecise claim regarding WebP optimization on remote CDN assets | **Issue 7**: Remote Asset Pipeline Deficiencies | 🟡 Major |
| | F2.6 | Missing data model field for static route generation (`slug`) | **Issue 1**: Build-Time Static URLs vs. Hash Routing | 🔴 Blocker |
| **`egm-implementation-readiness`** | F1 | Architecture conflict: missing static listing page generator | **Issue 1**: Build-Time Static URLs vs. Hash Routing | 🔴 Blocker |
| | F2 | Unverified fact claims & assumptions not labeled as estimates | **Issue 3**: Unverified Lore & Calculator Assumptions | 🔴 Blocker |
| | F3 | Generic typography & missing distinctive art direction specs | **Issue 4**: Typography & Art Direction Overhaul | 🟡 Major |
| | F4 | Incomplete 3D hero depth architecture & missing fallback verification | **Issue 5**: Listing Hero Aspect Ratio & Failure Fallback | 🟡 Major |
| | F5 | Underspecified module interfaces & build script hooks | **Issue 8**: Documentation Polish & Module Precision | 🟢 Nit |
| **`egm-codebase-details`** | F1 | Client hash routing contradicts static page generation mandate | **Issue 1**: Build-Time Static URLs vs. Hash Routing | 🔴 Blocker |
| | F2 | Unverified real-world claims & unregistered assumptions | **Issue 3**: Unverified Lore & Calculator Assumptions | 🔴 Blocker |
| | F3 | Generic Playfair Display visual direction | **Issue 4**: Typography & Art Direction Overhaul | 🟡 Major |
| | F4 | Undocumented degradation & aspect ratio for hero tilt | **Issue 5**: Listing Hero Aspect Ratio & Failure Fallback | 🟡 Major |
| | F5 | Asset pipeline omitted from implementation plan | **Issue 7**: Remote Asset Pipeline Deficiencies | 🟡 Major |
| | F6 | Build script orchestration & validation hook ambiguity | **Issue 8**: Documentation Polish & Module Precision | 🟢 Nit |

---

## Part 2: Individual Reviewer Findings

### Reviewer 1: `egm-zoom-out` (Skeptical Architect - Initial Zoom Out)

* **Finding 1 (Blocker)**: Hash Routing Violates Build-Time Static URL Mandate & Introduces Runtime Router Bloat. Delete `src/js/router.js` entirely. Replace with a build-time generator producing static HTML files at `/listings/<slug>/index.html` with hardcoded metadata.
* **Finding 2 (Blocker)**: Unverified Regional Lore ("Peach Capital", "1886 Courthouse") & Calculator Defaults Presented as Factual Baselines. Drop unverified trivia. Label calculator defaults as editable estimates and add them to `docs/PLACEHOLDERS.md`.
* **Finding 3 (Major)**: Art Direction Defaults to Ubiquitous "Serif-on-Cream" Luxury Cliché. Push typography beyond `Playfair Display` to a distinctive display serif like `Fraunces` with optical sizing; deepen the palette beyond generic cream.
* **Finding 4 (Major)**: Listing Hero 3D Parallax Missing Unknown Aspect Ratio Handling and Image Failure Fallbacks. Use `object-fit: cover` with clamped height and add `onerror` fallback to `listing-fallback.svg`.
* **Finding 5 (Major)**: Altitude Drop: Concrete Pseudocode in High-Level Architecture (Lines 480–490 `renderPropertyBadges`). Replace with an architectural invariant on null-suppression.
* **Finding 6 (Nit)**: Unnecessary Module Splitting (`src/js/a11y.js`). Fold live region announcements into `calculator.js` and reduced motion checks into `tilt.js`.

---

### Reviewer 2: `egm-comprehension` (Comprehension Goldfish - Naive Reader)

#### Reader Paraphrase
* **What this proposes:** A static multi-page website for Realtor Amberly Plyler using Vite and vanilla JavaScript, styled with an editorial "Parker County Sandstone & Cedar" visual identity. It specifies five primary HTML entry points (`index.html`, `about.html`, `listings.html`, `calculator.html`, `contact.html`) populated by a local JSON file, featuring an interactive PITI mortgage calculator, a 3D parallax depth tilt effect for listing photos, and a zero-backend contact workflow. The proposal enforces a strict zero-invention policy while delivering WCAG 2.1 AA accessibility and mandatory TREC disclosures under Century 21 Judge Fite Company.
* **How the existing system works, per this document:** Amberly currently relies on a standardized franchise portal sub-domain (`amberlyplyler.sites.c21.homes`) alongside legacy prototype assets. That prior solution is characterized by generic corporate real estate styling, heavy tracking scripts, maintenance overhead, and synthetic placeholder statistics. Real data exists for two active listings with external Century 21 links and Moxi CDN photo URLs, but lacks verified interior specifications and an authentic agent portrait.

#### Findings
* **Finding 1 (Blocker)**: Hash routing (`listings.html#<id>`) violates Owner Requirement 1. Social scrapers & crawlers do not execute JS or parse hashes. Pre-rendered build-time static HTML generation needed.
* **Finding 2 (Blocker)**: Fabricated claims ("Peach Capital", "1886 courthouse") and unlabeled calculator defaults presented as facts.
* **Finding 3 (Major)**: `Playfair Display` on cream violates Owner Requirement 3 for distinctive art direction.
* **Finding 4 (Major)**: 16:9 container fails Owner Requirement 4 for remote photos of unknown aspect ratio & missing fallback.
* **Finding 5 (Major)**: Global `RealEstateAgent` JSON-LD hardcodes non-existent headshot `amberly-plyler.jpg`.
* **Finding 6 (Nit)**: Undefined acronyms/terms (IABS, PITI, RETS/IDX, FOIT, rAF, "accessible fallback").

---

### Reviewer 3: `egm-structural` (Document Architect & Layout Validator)

* **Finding 1 (Blocker)**: Mandatory "Alternatives Considered" section missing (Standard violation).
* **Finding 2 (Blocker)**: Mandatory "Risks & Mitigations" section missing (Standard violation).
* **Finding 3 (Blocker)**: Violation of Owner Requirement 1 (Hash routing instead of static build-time per-listing pages).
* **Finding 4 (Blocker)**: Violation of Owner Requirement 2 (Unverified real-world claims and missing assumption labels in `PLACEHOLDERS.md`).
* **Finding 5 (Major)**: Violation of Owner Requirement 3 (Generic serif-on-cream art direction).
* **Finding 6 (Major)**: Violation of Owner Requirement 4 (Unknown aspect ratios & missing fallback in hero depth effect).
* **Finding 7 (Nit)**: Layout asymmetry & heading hierarchy inconsistency (Problem/Solution nesting, H4 vs bullets in Technical Plan).

---

### Reviewer 4: `egm-design` (Hostile Design Critic)

* **Finding 1 (Blocker)**: Client Hash Routing Violates Owner Requirement 1 and Breaks SEO Social Unfurls.
* **Finding 2 (Blocker)**: Missing Mandatory "Alternatives Considered" Section.
* **Finding 3 (Major)**: Unbacked Real-World Claims and Unlabelled Assumptions Violate Owner Requirement 2 & Zero-Invention Rule.
* **Finding 4 (Major)**: Art Direction Relies on Generic "Serif-on-Cream" Luxury Cliché (Owner Requirement 3).
* **Finding 5 (Major)**: Listing-Detail Hero Depth Effect Lacks Aspect Ratio Resilience, Bleed Buffers, and Failure Degradation (Owner Requirement 4).
* **Finding 6 (Major)**: Schema.org JSON-LD Hardcodes Non-Existent Headshot Asset.
* **Finding 7 (Nit)**: Remote Listing Images Lack Hotlink Referrer-Policy Hardening (`referrerpolicy="no-referrer"`).
* **Finding 8 (Nit)**: Consolidate Distributed Constraints into a Dedicated "Risks & Mitigations" Section.

---

### Reviewer 5: `egm-style` (Technical Copy Editor)

* **Finding 1.1 (Blocker)**: Client-Side Hash Routing & Dynamic Schema vs. Static Build-Time URLs.
* **Finding 1.2 (Blocker)**: Invented Real-World Claims & Unlabeled Financial Assumptions.
* **Finding 1.3 (Major)**: Generic Serif-on-Cream Aesthetic & Cliché Typography.
* **Finding 1.4 (Major)**: Incomplete Failure Degradation & Aspect Ratio Handling for Single Remote Photo.
* **Finding 2.1 (Nit)**: Premature Document Approval Status (Line 4).
* **Finding 2.2 (Nit)**: Marketing Fluff & Jargon in Architecture & Overview ("bespoke", "frictionless mobile lead generation", "allowing typography to breathe").
* **Finding 2.3 (Nit)**: Redundant & Ineffective CSS Filter Specification (`filter: contrast(102%) saturate(96%)`).
* **Finding 2.4 (Nit)**: Verbose Design Rationale.
* **Finding 2.5 (Major)**: Imprecise Claim Regarding Build-Time WebP Optimization on Remote CDN Assets.
* **Finding 2.6 (Major)**: Missing Data Model Field for Static Route Generation (`slug` in `listings.json`).

---

### Reviewer 6: `egm-implementation-readiness` (Implementation Readiness Tech Lead)

* **Finding 1 (Blocker)**: Architecture Conflict — Missing Static Listing Page Generator & Use of Hash Routing.
* **Finding 2 (Major)**: Unverified Fact Claims & Assumptions Not Labelled as Editable Estimates.
* **Finding 3 (Major)**: Generic Typography & Missing Distinctive Art Direction Specifications.
* **Finding 4 (Major)**: Incomplete 3D Hero Depth Architecture & Missing Fallback Verification.
* **Finding 5 (Nit)**: Underspecified Module Interfaces & File Targets (Zero-Decision Standard: PITI function signature, validate-data schema rules).

---

### Reviewer 7: `egm-codebase-details` (Pedantic Quality Auditor)

* **Finding 1 (Blocker)**: Client Hash Routing Contradicts Build-Time Static Listing Page Generation Mandate.
* **Finding 2 (Blocker)**: Unverified Real-World Claims and Unregistered Calculator Assumptions.
* **Finding 3 (Major)**: Generic "Playfair on Sandstone Cream" Typographic & Visual Direction.
* **Finding 4 (Major)**: Undocumented Degradation & Aspect Ratio Resiliency for Hero Parallax Tilt.
* **Finding 5 (Major)**: Image & Icon Asset Pipeline Omitted from Implementation Plan (`src/assets/`).
* **Finding 6 (Nit)**: Build Script Orchestration and Validation Hook Ambiguity in `package.json`.
