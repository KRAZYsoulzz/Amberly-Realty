# Design Review Resolution Report: Amberly Plyler Realty (2026)

**Target Document:** [`docs/design.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/design.md)  
**Untouched Before Copy:** [`docs/design.v1.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/design.v1.md)  
**Review Source:** [`docs/design-review.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/design-review.md)  
**Resolution Date:** 2026-11-02  
**Approach:** EGM Resolve Protocol (Accept, Adapt, or Reject with a one-line reason for every finding)

---

## 1. Executive Summary of Resolutions

The EGM Goldfish Review swarm completed a comprehensive 7-persona audit of `docs/design.md`, returning 48 raw findings that were synthesized into 8 consolidated issues (3 Blockers, 4 Majors, 1 Nit). 

Every single finding has been evaluated and resolved:
- **Accepted:** 7 of 8 consolidated issues (fully aligned with owner requirements and engineering standards).
- **Adapted:** 1 of 8 consolidated issues (Issue 6 adapted to omit the `image` field cleanly from structured data rather than linking to an unverified asset).
- **Rejected:** 0 issues rejected.

The resulting technical design document ([`docs/design.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/design.md)) now strictly satisfies all four owner requirements, upholds the Zero-Invention Rule, incorporates mandatory specification standards (`Alternatives Considered` and `Risks & Mitigations`), and establishes a robust static multi-page generation architecture.

---

## 2. Consolidated Findings Resolution Table

| Finding ID | Consolidated Finding Summary | Severity | Disposition | One-Line Reason | What Changed in `docs/design.md` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Issue 1** | Client hash routing violates static build mandate & breaks social unfurls | 🔴 Blocker | **Accept** | Social scrapers and search crawlers require physical static HTML pages with pre-rendered tags in served markup. | Removed `src/js/router.js` and hash routing; added `scripts/build-listings.mjs` build-time static page generator; added `slug` to `src/data/listings.json`; defined pre-rendered routes at `/listings/<slug>/index.html` with static `<title>`, canonical `<link>`, Open Graph `<meta>`, and `SingleFamilyResidence` JSON-LD; updated `vite.config.js` and npm build scripts. |
| **Issue 2** | Missing mandatory "Alternatives Considered" and "Risks & Mitigations" sections | 🔴 Blocker | **Accept** | Feature Specification Standard strictly requires evaluating rejected architectural alternatives and documenting failure mode mitigations. | Added Section 4 (`## Alternatives Considered`) evaluating SSG vs. SPA, CSS 3D vs. WebGL, Vanilla CSS vs. Tailwind, and Mailto vs. SaaS; added Section 5 (`## Technical Risks & Mitigations`) detailing mitigations for CDN errors, mailto handlers, calculator disclaimers, motion sensitivity, and build synchronization. |
| **Issue 3** | Unverified municipal claims and unlabeled calculator assumptions | 🔴 Blocker | **Accept** | The project's Zero-Invention Rule prohibits unverified claims and requires all assumption baselines to be labeled as editable estimates. | Struck unverified claims ("Peach Capital of Texas", "historic 1886 Parker County Courthouse"); labeled property tax (1.80%), insurance (0.50%), and interest (6.50%) as editable estimates throughout Sections 3, 6, 7, 8.3, and 10; registered all three default assumptions in [`docs/PLACEHOLDERS.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/PLACEHOLDERS.md). |
| **Issue 4** | Generic "Playfair-on-Cream" luxury real estate template aesthetic | 🟡 Major | **Accept** | Owner Requirement 3 mandates distinctive art direction moving beyond generic boutique serif tropes while maintaining WCAG AA contrast. | Replaced `Playfair Display` with **`Fraunces`** (warm, variable soft-serif display with optical sizing); enriched the color system with deep architectural mineral tones (`#1C1613` Deep Ironstone, `#20382B` Brazos Cedar, `#A44222` Terracotta Hearth, on `#F7F4EE` Architectural Bone); specified architectural offset matting and asymmetric whitespace rhythm. |
| **Issue 5** | Listing hero 3D parallax missing aspect ratio resilience and image failure fallback | 🟡 Major | **Accept** | Remote MLS photos have arbitrary aspect ratios, and the depth effect must degrade gracefully on network/image failure. | Defined aspect-ratio-safe hero viewport (`height: clamp(380px, 50vh, 560px)` with `object-fit: cover`); added internal overscan bleed buffer (`scale(1.08)`) to eliminate corner clipping during 3D rotation; specified inline `onerror` fallback that swaps to `src/assets/images/listing-fallback.svg` and cleanly unbinds mouse tilt listeners. |
| **Issue 6** | `RealEstateAgent` JSON-LD hardcodes non-existent headshot URL | 🟡 Major | **Adapt** | Emitting dead URLs creates crawler 404s, but using a branding mark might confuse agent-specific schema crawlers; omitting it cleanly is safer. | Removed the dead `"image": "https://amberlyplyler.com/assets/images/amberly-plyler.jpg"` property entirely from the global `RealEstateAgent` schema until Amberly provides an official professional portrait. |
| **Issue 7** | Remote listing asset pipeline deficiencies: unfeasible WebP claims and missing referrer policy | 🟡 Major | **Accept** | Remote Moxi CDN photos are not converted to WebP at Vite build time and require hardened referrer policies to avoid hotlink blocks. | Clarified that WebP conversion applies exclusively to local static assets (`hero-bg.webp`, `about-caregiver.webp`); mandated `referrerpolicy="no-referrer"`, `loading="lazy"`, and `decoding="async"` on all remote listing `<img>` tags; added `src/assets/` creation steps to the Implementation Plan. |
| **Issue 8** | Documentation polish, premature status, marketing fluff, micro CSS filter, and module specification precision | 🟢 Nit | **Accept** | Technical designs must maintain dry, objective engineering prose, eliminate performance-draining micro-filters, and define clear module boundaries. | Changed Status to `In Review (Post-Swarm Review Remediated Draft)`; purged marketing buzzwords ("bespoke", "frictionless lead generation", "allowing typography to breathe"); removed ineffective CSS filter (`contrast(102%) saturate(96%)`); replaced pseudocode with an architectural Null-Suppression Principle; added Section 8.9 Technical Glossary defining IABS, PITI, RETS, IDX, FOIT, rAF, and SSG; specified exact function signatures. |

---

## 3. Reviewer-by-Reviewer Line-Item Dispositions

### Reviewer 1: `egm-zoom-out` (Skeptical Architect)
1. **Finding 1 (Hash routing & router bloat)**: **Accepted**. Router deleted; replaced with static build-time page generation (`scripts/build-listings.mjs`).
2. **Finding 2 (Unverified lore & calculator baselines)**: **Accepted**. Dropped courthouse/peach claims; marked calculator rates as editable estimates; added to `docs/PLACEHOLDERS.md`.
3. **Finding 3 (Art direction luxury cliché)**: **Accepted**. Replaced Playfair Display with Fraunces; deepened color contrast with architectural mineral and cedar tones.
4. **Finding 4 (Hero parallax aspect ratio & fallback)**: **Accepted**. Added clamp heights, `scale(1.08)` bleed buffer, and `onerror` fallback to `listing-fallback.svg`.
5. **Finding 5 (Altitude drop: pseudocode in architecture)**: **Accepted**. Replaced `renderPropertyBadges` pseudocode with a declarative Null-Suppression Principle.
6. **Finding 6 (Premature module splitting for `a11y.js`)**: **Accepted**. Folded live region announcements into `calculator.js` and reduced motion handling into `tilt.js`.

### Reviewer 2: `egm-comprehension` (Comprehension Goldfish)
1. **Finding 1 (Hash routing breaks social unfurls & crawlers)**: **Accepted**. Build-time generation generates static HTML with pre-rendered Open Graph tags and canonical links.
2. **Finding 2 (Fabricated claims & unlabeled calculator defaults)**: **Accepted**. Purged unverified claims; labeled all rates as editable estimates.
3. **Finding 3 (Playfair Display on cream violates Req 3)**: **Accepted**. Adopted Fraunces display face with optical sizing and distinctive regional identity.
4. **Finding 4 (16:9 container fails for arbitrary photo ratios)**: **Accepted**. Switched to responsive clamp-height container with `object-fit: cover`.
5. **Finding 5 (JSON-LD hardcodes non-existent headshot)**: **Adapted**. Omitted `image` property from `RealEstateAgent` schema until verified portrait is provided.
6. **Finding 6 (Undefined acronyms IABS, PITI, RETS, IDX, FOIT, rAF)**: **Accepted**. Added Section 8.9 Technical Glossary with clear definitions for all domain terms.

### Reviewer 3: `egm-structural` (Document Architect)
1. **Finding 1 (Missing "Alternatives Considered" section)**: **Accepted**. Added Section 4 evaluating five key architectural forks.
2. **Finding 2 (Missing "Risks & Mitigations" section)**: **Accepted**. Added Section 5 detailing risk matrix and failure mitigations.
3. **Finding 3 (Owner Req 1 violation: Hash routing)**: **Accepted**. Replaced hash routing with static build-time per-listing generation.
4. **Finding 4 (Owner Req 2 violation: Unverified claims & missing PLACEHOLDERS)**: **Accepted**. Dropped trivia; registered tax/insurance/interest in `docs/PLACEHOLDERS.md`.
5. **Finding 5 (Owner Req 3 violation: Generic serif-on-cream art direction)**: **Accepted**. Upgraded typography to Fraunces and deepened color palette.
6. **Finding 6 (Owner Req 4 violation: Unknown aspect ratio & hero fallback)**: **Accepted**. Added aspect-ratio-safe container and `onerror` fallback handler.
7. **Finding 7 (Layout asymmetry and heading hierarchy inconsistency)**: **Accepted**. Standardized heading hierarchy across all sections and separated Problem and Solution into clean subsections.

### Reviewer 4: `egm-design` (Hostile Design Critic)
1. **Finding 1 (Client hash routing breaks social unfurls)**: **Accepted**. Adopted static build-time SSG model.
2. **Finding 2 (Missing mandatory "Alternatives Considered")**: **Accepted**. Added dedicated section evaluating alternatives.
3. **Finding 3 (Unbacked claims violate Zero-Invention Rule)**: **Accepted**. Purged unverified claims and labeled assumptions as estimates.
4. **Finding 4 (Art direction relies on generic luxury cliché)**: **Accepted**. Overhauled visual direction with Fraunces and mineral tones.
5. **Finding 5 (Hero depth lacks bleed buffers & failure degradation)**: **Accepted**. Added `scale(1.08)` bleed buffer and `onerror` fallback.
6. **Finding 6 (JSON-LD hardcodes non-existent headshot)**: **Adapted**. Omitted `image` attribute cleanly from agent schema.
7. **Finding 7 (Remote listing images lack referrerpolicy hardening)**: **Accepted**. Mandated `referrerpolicy="no-referrer"` on all remote `<img>` tags.
8. **Finding 8 (Consolidate constraints into Risks & Mitigations)**: **Accepted**. Centralized all constraints into Section 5.

### Reviewer 5: `egm-style` (Technical Copy Editor)
1. **Finding 1.1 (Hash routing vs. static build-time URLs)**: **Accepted**. Transitioned to static build-time generation.
2. **Finding 1.2 (Invented claims & unlabeled financial assumptions)**: **Accepted**. Purged claims and labeled estimates.
3. **Finding 1.3 (Generic serif-on-cream aesthetic & cliché typography)**: **Accepted**. Upgraded to Fraunces and mineral palette.
4. **Finding 1.4 (Incomplete failure degradation for remote photo)**: **Accepted**. Added complete degradation specification.
5. **Finding 2.1 (Premature document approval status)**: **Accepted**. Updated Status to `In Review (Post-Swarm Review Remediated Draft)`.
6. **Finding 2.2 (Marketing fluff & jargon in overview)**: **Accepted**. Replaced buzzwords with objective technical descriptions.
7. **Finding 2.3 (Redundant micro CSS filter `contrast(102%) saturate(96%)`)**: **Accepted**. Deleted redundant filter declaration.
8. **Finding 2.4 (Verbose design rationale)**: **Accepted**. Replaced filler with concise prose.
9. **Finding 2.5 (Imprecise claim regarding WebP optimization on remote CDN)**: **Accepted**. Clarified that WebP applies only to local assets.
10. **Finding 2.6 (Missing `slug` field in `listings.json`)**: **Accepted**. Added `"slug"` attribute to the data schema.

### Reviewer 6: `egm-implementation-readiness` (Implementation Tech Lead)
1. **Finding 1 (Missing static listing generator & hash routing conflict)**: **Accepted**. Scheduled `scripts/build-listings.mjs` and updated build pipeline.
2. **Finding 2 (Unverified claims & unlabeled assumptions)**: **Accepted**. Corrected calculator specs and registered assumptions in `docs/PLACEHOLDERS.md`.
3. **Finding 3 (Generic typography & missing art direction specs)**: **Accepted**. Specified Fraunces font configuration, optical weights, and fallback stack.
4. **Finding 4 (Incomplete 3D hero depth architecture & fallback tests)**: **Accepted**. Specified DOM layering, bleed buffers, and added Verification Plan tests.
5. **Finding 5 (Underspecified module interfaces & function signatures)**: **Accepted**. Specified exact function signatures (`calculatePITI()`) and validation schema rules.

### Reviewer 7: `egm-codebase-details` (Pedantic Quality Auditor)
1. **Finding 1 (Hash routing contradicts static page generation mandate)**: **Accepted**. Configured Vite and generator script for static HTML generation.
2. **Finding 2 (Unverified claims & unregistered assumptions)**: **Accepted**. Struck claims and registered assumptions in `docs/PLACEHOLDERS.md`.
3. **Finding 3 (Generic Playfair Display visual direction)**: **Accepted**. Upgraded to Fraunces with variable optical sizing.
4. **Finding 4 (Undocumented degradation for hero parallax tilt)**: **Accepted**. Documented `onerror` handler and fallback vector card.
5. **Finding 5 (Asset pipeline omitted from implementation plan)**: **Accepted**. Added explicit `src/assets/` creation and optimization tasks.
6. **Finding 6 (Build script orchestration ambiguity in `package.json`)**: **Accepted**. Detailed exact npm script sequence linking validation, generation, and Vite build.

---

## 4. Verification of Owner Requirements Compliance

| Owner Requirement | Verification in `docs/design.md` | Compliance Status |
| :--- | :--- | :--- |
| **Requirement 1: Build-Time Static URLs for Listings** | Section 1, 2, 3, 4, 8, 8.3, 8.10, 9, 10 specify `scripts/build-listings.mjs` generating `/listings/<slug>/index.html` with hardcoded `<title>`, canonical `<link>`, Open Graph `<meta>`, and `SingleFamilyResidence` JSON-LD in the served HTML. `src/js/router.js` is completely removed. | **Satisfied** |
| **Requirement 2: Assumptions Labeled as Editable Estimates & Verified Facts Only** | Section 1, 2, 3, 6, 8.3, 10 label property tax (1.80%), insurance (0.50%), and interest (6.50%) as editable estimates in UI and docs. All three assumptions are registered in [`docs/PLACEHOLDERS.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/PLACEHOLDERS.md). Unverified claims ("Peach Capital", "1886 courthouse") are completely purged. | **Satisfied** |
| **Requirement 3: Distinctive Art Direction Beyond Serif-on-Cream Cliché** | Section 8.1 specifies **`Fraunces`** variable display serif with optical sizing (`opsz`) and humanist character, paired with deep mineral cedar/terracotta tones (`#1C1613`, `#20382B`, `#A44222` on `#F7F4EE` canvas), architectural offset matting, and strict WCAG AA contrast compliance. | **Satisfied** |
| **Requirement 4: Listing Hero Depth Effect with Unknown Aspect Ratio & Graceful Degradation** | Section 8.2 specifies responsive clamp-height container with `object-fit: cover`, an internal `scale(1.08)` bleed buffer to prevent margin leaks during `±4deg` 3D rotation, and an inline `onerror` fallback that swaps to `src/assets/images/listing-fallback.svg` and cleanly unbinds mouse tilt listeners. | **Satisfied** |
| **File Scope Constraint: Only Edit Files Under `docs/`** | Only files in `docs/` (`docs/design-review.md`, `docs/design-review-resolution.md`, `docs/design.md`, `docs/PLACEHOLDERS.md`) were created/modified. `docs/design.v1.md` remains strictly untouched. No application code has been written. | **Satisfied** |
