# Amberly Plyler Realty Website (2026 Redesign)

* **Author:** Antigravity (Pair Programming with Gage Ewalt for Amberly Plyler)
* **Date:** 2026-11-02

## Overview

This project delivers a bespoke, editorial website for Amberly Plyler, a Realtor affiliated with Century 21 Judge Fite Company in Weatherford, Parker County, Texas. Amberly brings a distinct personal philosophy to real estate rooted in her previous career as a professional caregiver: real estate is about "trust and heart," where guiding families through buying or selling is stepping into their life story. 

The website rejects generic corporate real-estate templates (avoiding stock navy-and-gold luxury tropes and generic search-bar heroes) in favor of high-craft art direction, responsive typography, and tactile motion. The technical architecture is a static multi-page site built with Vite and vanilla JavaScript, consuming local static JSON data with zero backend services, zero database infrastructure, and zero third-party tracking.

## Analysis

An upstream Goldfish multi-lens review evaluated the feature hypothesis across six perspectives (Simplicity & YAGNI, System Architecture & Economics, Codebase Quality & Observability, UX & Ergonomics, Rollout Readiness, and Maintainability). The synthesized findings are:

### 1. Regulatory Compliance (Texas Real Estate Commission & Fair Housing)
* **Texas Real Estate Commission (TREC) Mandates**: Under TREC rules §535.154 and §531.20, real estate advertising by a licensed sales agent must prominently display the sponsoring broker's business name ("Century 21 Judge Fite Company") in a conspicuous font size. The site must provide direct, clearly labeled links to the completed TREC Information About Brokerage Services (IABS) document and the TREC Consumer Protection Notice in the persistent navigation/footer.
* **Equal Housing Opportunity**: Federal Fair Housing guidelines require clear Equal Housing Opportunity disclosures and iconography in the footer.
* **No-Invention Compliance**: No fabricated testimonials, sales volume figures, or synthetic property features may appear. All data must adhere strictly to verified broker facts.

### 2. Static Hosting, Routing, and Social Metadata
* **Direct Deep-Linking Risk**: Deploying client-side History API routing (`pushState`) on static hosts without server-side rewrite rules causes direct hits or refreshes on listing sub-paths (e.g., `/listing/219105104`) to return HTTP 404 errors.
* **Social Graph Crawlers (Open Graph / JSON-LD)**: Social platform preview bots (SMS, iMessage, Facebook, Twitter) and simple web crawlers do not execute dynamic JavaScript. If listing meta tags and schema markup are injected solely at runtime via client JS, shared links render blank or generic previews.
* **Routing Strategy Resolution**: The site will employ a Vite-powered multi-page build structure with discrete HTML entry points for primary pages (`index.html`, `about.html`, `calculator.html`, `contact.html`, `listings.html`) combined with hash-based or query-parameter deep linking for individual listing detail views (`listings.html#219105104`). Baseline Open Graph tags and LocalBusiness JSON-LD are pre-rendered into the static HTML files at build time.

### 3. Data Integrity & The "No-Invention" Policy
* **Defensive Data Handling**: Raw property data in `src/data/listings.json` must adhere to an explicit schema. Missing fields (e.g., unknown bedrooms, bathrooms, square footage, or descriptions) are stored as explicit `null` values.
* **UI Invisibility**: The UI layer must defensively hide any component or metric whose value is `null`, rather than displaying "N/A" or breaking layout geometry.
* **Build-Time Schema Validation**: A lightweight validation script in the build pipeline checks `src/data/listings.json` to prevent key misspellings (e.g., `sq_ft` vs `sqft`) or invalid data types from silently hiding listing details.

### 4. Image Pipeline & Core Web Vitals
* **Payload Footprint**: Real estate photography from remote MLS/Moxi feeds often exceeds multi-megabyte resolutions. To avoid Cumulative Layout Shift (CLS) and keep Largest Contentful Paint (LCP) under 2.5 seconds, all photo wrappers must enforce fixed aspect ratios.
* **Fallback & Lazy Loading**: Images must use native lazy loading (`loading="lazy"`), asynchronous decoding (`decoding="async"`), and provide graceful fallback states when remote image assets fail to load.

### 5. Motion Design & Accessibility
* **3D Hero Parallax Constraints**: Parallax and pointer-driven perspective tilt on listing detail hero imagery must operate strictly as a progressive enhancement.
* **GPU Acceleration & Event Throttling**: Transforms must update through GPU-accelerated CSS properties (`transform: perspective(...) rotateX(...) rotateY(...)`) throttled by `requestAnimationFrame`.
* **Touch & Reduced-Motion Bailouts**: Pointer tilt must be deactivated entirely on touch/coarse devices (`@media (hover: none)`) and whenever the user enables OS-level reduced motion (`prefers-reduced-motion: reduce`).

### 6. Mortgage Calculator Mathematics & Legal Liability
* **Texas PITI Model**: Standard Principal & Interest (P&I) calculations underestimate North Texas housing costs by 30% to 50% due to local property taxes (Parker County rates average ~1.8%) and homeowners insurance (~0.5%).
* **Mathematical Guardrails**: The calculator engine must handle zero interest rates, 100% down payments, and numerical boundary edge cases without propagating `NaN` or `Infinity`.
* **Statutory Disclaimer**: An unambiguous financial disclaimer must accompany all payment estimates to comply with consumer credit disclosure standards.

### 7. Client-Side Contact Ergonomics
* **Desktop Mailto Fallback**: Native `mailto:` and `tel:` links fail on desktop systems lacking configured email clients. Contact UI must provide visible, plain-text email and phone numbers paired with one-click "Copy to Clipboard" buttons that provide visual confirmation.

## Goals vs. Non-Goals

### In-Scope Goals
* **Bespoke Art Direction**: Create a distinct aesthetic reflecting Parker County landscape (mineral tones, warm sandstone, natural sage) and Amberly's personal caregiver narrative.
* **Complete Page Suite**: Deliver fully specified templates for Home, Listings Grid, Listing Detail (with parallax hero), About, Mortgage Calculator, and Contact.
* **Zero-Backend Static Architecture**: Ensure full functionality running locally or deployed to any static host using Vite and vanilla JavaScript.
* **Strict Real-Estate Compliance**: Include mandatory Century 21 Judge Fite branding, TREC IABS link, TREC Consumer Protection Notice link, and Equal Housing Opportunity disclosures.
* **Texas-Specific Mortgage Calculator**: Compute realistic monthly PITI payments (Principal, Interest, Parker County property tax estimate at 1.8%, and homeowners insurance estimate at 0.5%) with interactive sliders, numeric inputs, and payment breakdown visualizations.
* **Strict Data Honesty**: Implement the zero-invention policy; support null fields without layout breakage; provide an empty state for testimonials.
* **Full Accessibility & Performance**: Meet WCAG 2.1 AA contrast standards, keyboard navigability, semantic HTML landmarks, skip links, aria-live announcements, and sub-100KB initial CSS/JS bundles.

### Out-of-Scope Non-Goals
* **No Server Infrastructure**: No Node.js runtime servers, serverless functions, or Edge functions.
* **No Database or CMS**: No Supabase, Firebase, PostgreSQL, headless CMS, or remote authentication systems.
* **No Admin / Auth Portals**: No client-side login modals, admin editors, or triple-click secret command centers.
* **No Direct MLS Synchronization**: No live IDX/RETS feed integration or server-side MLS scraping.
* **No Invented Marketing Content**: No synthetic testimonials, fabricated sales numbers, imaginary awards, or stock quotes.
* **No External Tracking**: No third-party marketing pixels, invasive telemetry cookies, or external ad scripts.

## Alternatives Weighed

### Alternative 1: Full-Stack Application with Headless CMS (Rejected)
* **Description**: Utilizing a dynamic framework (Next.js/Remix) with Supabase or Sanity CMS to manage listings and testimonials.
* **Pros**: Allowed client-side content editing without Git commits; supported server-rendered dynamic Open Graph cards.
* **Cons**: Introduces database operational overhead, monthly hosting fees, security maintenance, and API key management. For an individual agent portfolio with two current listings, this violates YAGNI.
* **Reason for Rejection**: The owner explicitly mandated a simple static architecture with zero backend and local JSON data.

### Alternative 2: Single-Page Application (SPA) with History API Routing (Rejected)
* **Description**: A single `index.html` file using JavaScript `history.pushState` to dynamically swap page views.
* **Pros**: Fluid transitions between pages without full page reloads.
* **Cons**: Fails on static hosting when deep links are requested directly (returns 404); breaks social sharing crawlers that do not execute client-side JavaScript; requires complex routing and scroll-restoration code.
* **Reason for Rejection**: High maintenance risk and crawler incompatibility. Replaced by a hybrid approach: Vite Multi-Page static files for main routes, with lightweight hash-based detail states.

### Alternative 3: WebGL / Three.js 3D House Viewer (Rejected)
* **Description**: Rendering 3D interactive exterior models or heavy canvas depth maps for listing photos.
* **Pros**: High visual spectacle.
* **Cons**: Substantial bundle weight (>500KB JS library), high battery consumption on mobile devices, and incompatibility with standard 2D MLS photography.
* **Reason for Rejection**: Over-engineered. Replaced by a pure CSS 3D perspective tilt effect driven by pointer coordinates on desktop and deactivated on mobile/reduced-motion environments.

### Alternative 4: Formspree / Third-Party Contact Form Endpoint (Rejected)
* **Description**: Embedding an external form-processing API service to capture lead submissions.
* **Pros**: Allowed visitors to type a message directly in the page without opening their mail client.
* **Cons**: Introduces an external dependency, rate limits, privacy policy implications, and potential third-party downtime.
* **Reason for Rejection**: The project brief specifies zero external API keys and client-side contact actions (`mailto:`, `tel:`, copy-to-clipboard, and pre-formatted mailto triggers).

## Key Decisions & Staging for Next Steps

1. **Stack Selection**: Vite + Vanilla JavaScript + Modern Modular CSS (CSS custom properties, CSS Grid, Flexbox).
2. **Routing Model**: Vite Multi-Page Application (MPA) with discrete HTML documents (`index.html`, `about.html`, `listings.html`, `calculator.html`, `contact.html`) ensuring 100% reliable static hosting resolution, bookmarking, and pre-rendered baseline meta tags. Listing detail views are hosted on `listings.html` via deep-link hash routing (`listings.html#219105104`) with an accessible fallback grid.
3. **Data Contract**: `src/data/listings.json` formatted as a JSON array of listing objects conforming to a strict schema. Unknown values are typed as `null`. A build-time check verifies data validity.
4. **Regulatory Disclosures**: Persistent footer containing Century 21 Judge Fite Company branding, TREC IABS link, TREC Consumer Protection Notice link, and Equal Housing Opportunity notice.
5. **Direct Path to Drafting**: Proceed directly to `egm-draft` to construct `docs/design.md`, detailing the visual art direction, motion specifications, per-page components, responsive layouts (390px and 1440px), and verification plan.
