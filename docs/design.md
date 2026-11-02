# Technical Design Document: Amberly Plyler Realty Website (2026)

* **Author:** Antigravity (Pair Programming with Gage Ewalt for Amberly Plyler)
* **Status:** In Review (Post-Swarm Review Remediated Draft)
* **Date:** 2026-11-02
* **Target Delivery:** `docs/design.md`
* **Governing Rules:** Pre-approved brief readiness gate (`docs/brief.md`), Zero-Invention Rule, Owner Requirements 1–4.

---

## 1. Overview

This document specifies the technical architecture, visual art direction, motion design, responsive behavior, data model, accessibility standards, risk mitigations, and implementation plan for the 2026 website of Amberly Plyler, a licensed Texas REALTOR® with Century 21 Judge Fite Company in Weatherford, Parker County, Texas.

Amberly brings a personal, heart-centered philosophy to real estate rooted in her previous career as a professional caregiver: helping a family buy or sell a home means stepping into their life story with trust, patience, and protective guidance. The website rejects corporate luxury real-estate tropes (no generic navy-and-gold styling, no stock search-bar hero, no fabricated metrics, and no generic serif-on-cream templates) in favor of a grounded editorial aesthetic celebrating Parker County's natural limestone, cedar topography, and architectural masonry.

The site is built as a static Multi-Page Application (MPA) using Vite, vanilla JavaScript (ES modules), and modern modular CSS. Every active listing receives its own dedicated static HTML page generated at build time (`/listings/<slug>/index.html`) containing pre-rendered Open Graph, canonical links, and JSON-LD structured data. The site operates with zero runtime backend servers, zero databases, zero external API keys, and local JSON-driven inventory.

---

## 2. The Problem & Solution

### The Problem

Independent real estate agents frequently rely on standardized franchise sub-domains or cookie-cutter template themes. These sites present severe limitations:
1. **Generic Visual Clichés**: Predictable blue-and-gold palettes, serif-on-cream boilerplate, and impersonal stock photography that fail to communicate an agent's individual identity, regional expertise, or personal care.
2. **Technical Bloat & Sluggish Performance**: Overloaded with heavy third-party tracking scripts, unoptimized multi-megabyte MLS images, and complex monolithic frameworks that degrade mobile load times and Core Web Vitals scores.
3. **Fragile Backend & Maintenance Overhead**: Dynamic CMS platforms (WordPress, headless CMS, cloud databases) require continuous security updates, runtime servers, and database maintenance that create ongoing costs and failure points for a curated agent portfolio.
4. **Data Dishonesty & Synthesized Clutter**: Generic templates often populate empty fields with synthetic statistics (e.g., "150+ Homes Sold", fabricated five-star reviews, placeholder quotes) that violate real estate marketing ethics and consumer trust.
5. **Texas Regulatory Exposure**: Many independent agent sites fail to comply with Texas Real Estate Commission (TREC) rules requiring prominent sponsoring broker disclosures and accessible Consumer Protection and Information About Brokerage Services (IABS) notices.
6. **Social Sharing Metadata Deficits**: Single-page applications and hash-routed catalogs fail when shared over iMessage, SMS, or social media, displaying generic site descriptions instead of property-specific photos, prices, and addresses.

### The Solution

A custom-engineered, static multi-page website built with Vite and vanilla JavaScript that delivers:
- **Distinctive Art Direction titled "Parker County Mineral & Cedar"**, pairing warm humanist typography (`Fraunces` variable display serif) with deep architectural tones and authentic copy from Amberly's caregiving narrative.
- **Build-Time Static Listing Page Generation (SSG)**: A build-time generator that reads `src/data/listings.json` and emits discrete static pages (`/listings/<slug>/index.html`) with hardcoded, pre-rendered `<title>`, canonical `<link>`, Open Graph `<meta>`, and `SingleFamilyResidence` JSON-LD schema in the served HTML payload.
- **Lightweight Vanilla JavaScript Modules**: Zero-framework runtime for interactive components (PITI mortgage calculator with editable estimates, aspect-ratio-resilient 3D hero parallax tilt with automatic image-error fallback, and accessible mobile navigation).
- **Strict Zero-Invention Data Policy**: Missing listing details remain explicit `null` values and are defensively hidden in the interface; all default rates are explicitly designated as editable estimates; and unverified municipal lore is strictly excluded.
- **Full Statutory Compliance**: Complete TREC statutory compliance, Equal Housing Opportunity disclosures, and verified Century 21 Judge Fite Company brokerage attribution across every page.

---

## 3. Goals & Non-Goals

### Goals

1. **Distinctive Brand Art Direction**: Deliver a grounded editorial visual identity rooted in Parker County limestone and cedar, using expressive variable serif typography (`Fraunces`), deep mineral contrast, and verified WCAG AA color palettes.
2. **Build-Time Static Listing Pages**: Generate distinct, physical static HTML pages for every listing (`/listings/<slug>/index.html`) so title, canonical, Open Graph, and JSON-LD are fully served in the raw HTML for search crawlers and social scrapers without client JS execution.
3. **Zero-Backend Reliability**: Operate entirely as a static build with zero server dependencies, zero runtime database queries, and zero API secrets.
4. **Instant Mobile & Desktop Performance**: Maintain initial bundle size under 85 KB (HTML/CSS/JS combined), Largest Contentful Paint (LCP) under 1.8 seconds on 4G networks, and zero Cumulative Layout Shift (CLS < 0.02).
5. **Comprehensive Accessibility (WCAG 2.1 AA)**: Provide 100% keyboard operability, visible focus rings, screen-reader announcements for calculator state via `aria-live="polite"`, and strict compliance with `prefers-reduced-motion`.
6. **Financial Utility with Clear Assumptions**: Deliver an in-browser mortgage calculator that models Principal, Interest, Taxes, and Insurance (PITI) payments with zero-division protection and prominent labeling of all tax, insurance, and interest assumptions as editable user estimates.
7. **Regulatory Compliance**: Ensure prominent Century 21 Judge Fite Company branding, direct links to TREC IABS and Consumer Protection notices, and Equal Housing Opportunity badges across all pages.
8. **Aspect-Ratio-Resilient 3D Motion**: Provide subtle 3D perspective tilt on the listing-detail hero that accommodates arbitrary photo aspect ratios without layout shift, and gracefully degrades to a styled vector fallback if the remote image fails to load.

### Non-Goals

1. **No Runtime Server or Cloud Functions**: No Node.js runtime, Express backend, Cloudflare Workers, or serverless API routes.
2. **No External Database or Authentication**: No Supabase, Firebase, PostgreSQL, MongoDB, or client-side admin login panels.
3. **No Direct IDX / MLS Feed Synchronization**: No live RETS/IDX API connections. Inventory is curated via local `src/data/listings.json`.
4. **No Synthesized Content**: No fabricated client testimonials, transaction volume numbers, awards, or synthetic property dimensions.
5. **No Third-Party Tracking**: No Google Analytics cookies, Facebook Meta pixels, or tracking scripts.
6. **No Heavy Frontend Frameworks or WebGL Engines**: No React, Vue, Angular, or heavy 3D rendering engines (Three.js/WebGL).

---

## 4. Alternatives Considered

| Dimension | Alternative Considered | Selected Architecture | Decision Rationale |
| :--- | :--- | :--- | :--- |
| **Listing Routing & Page Generation** | Single-Page App (SPA) or Hash Routing (`listings.html#<id>`) | **Static Build-Time Multi-Page Generation (SSG)** (`/listings/<slug>/index.html`) | Hash fragments (`#...`) are never sent in HTTP requests; social scrapers (iMessage, SMS, Facebook, LinkedIn, Twitter/X) cannot run client JS to inspect hashes. Build-time SSG guarantees static Open Graph and JSON-LD tags directly in the served HTML payload without server overhead. |
| **Depth Motion Implementation** | WebGL / Three.js 3D Mesh Displacement | **Pure CSS 3D Perspective Transforms (`perspective`, `rotateX/Y`, `translateZ`)** | WebGL introduces 150KB–500KB of library bloat, GPU battery drain on mobile, and complex texture shaders. CSS 3D transforms require zero library dependencies (<2KB of throttled vanilla JS), achieve 60fps compositing, and disable instantly under `prefers-reduced-motion`. |
| **Styling Architecture** | Tailwind CSS / CSS-in-JS | **Modular Vanilla CSS with Custom Properties** | Eliminates build compilation overhead, enables direct browser debugging without source-map friction, allows instant runtime theme token switching, and enforces a strict performance budget under 25KB uncompressed CSS. |
| **Contact Form Inquiries** | Third-Party SaaS Forms (Formspree, Formkeep, Netlify Forms) | **Zero-Backend Validated `mailto:` + Single-Click Clipboard Copy** | External form endpoints create privacy leaks, spam risks, paid API tier dependencies, and failure modes when quotas expire. Client-side formatted mailto triggers paired with a reliable clipboard-copy fallback provide 100% uptime with zero external dependencies. |
| **Display Typography** | Standard Boutique Serif (`Playfair Display`) | **Warm Regional Variable Display Serif (`Fraunces`)** | Playfair Display is an overused cliché in generic real-estate templates. Fraunces offers distinctive warm, soft-curved serifs, variable optical sizing (`opsz`), and genuine editorial personality reminiscent of heritage publishing while maintaining Google Fonts CDN performance and `font-display: swap`. |

---

## 5. Technical Risks & Mitigations

| Risk | Impact | Mitigation Strategy |
| :--- | :--- | :--- |
| **Remote Moxi Image CDN Failure or Hotlink Blocking** | Broken image glyph, container collapse, or runtime errors in 3D tilt calculations. | 1. Remote `<img>` tags declare `referrerpolicy="no-referrer"` to prevent hotlink blockage.<br>2. Containers enforce fixed responsive clamp heights and `object-fit: cover` to prevent Cumulative Layout Shift (CLS).<br>3. An inline `onerror` handler swaps the source to `src/assets/images/listing-fallback.svg`, marks the container with `.is-fallback`, and unbinds the 3D parallax tilt script cleanly. |
| **Absence of Native Desktop Email Handler for `mailto:`** | Desktop visitors clicking submit experience an unhandled OS mail client error or no feedback. | The contact form includes client-side input validation and dual action triggers: a formatted `mailto:` submission and a prominent "Copy Inquiry to Clipboard" button that copies the formatted message and presents a temporary confirmation toast. |
| **Financial / Regulatory Liability from Mortgage Calculations** | Prospective home buyers misinterpreting payment estimates as guaranteed loan quotes or official tax rates. | 1. All tax, insurance, and interest rates are explicitly labeled as **"Editable Estimates"**.<br>2. A prominent statutory credit disclaimer accompanies every calculation output.<br>3. `docs/PLACEHOLDERS.md` tracks these default baselines as editable assumptions rather than statutory facts. |
| **Vestibular Sensitivity to 3D Parallax Tilt** | Motion sickness or visual discomfort for users with motion sensitivity. | 1. Dynamic listener for `window.matchMedia('(prefers-reduced-motion: reduce)')` immediately unbinds 3D tilt transforms.<br>2. Media query `@media (hover: none) and (pointer: coarse)` disables tilt on all touch devices.<br>3. Maximum rotation is strictly clamped to `±4.0deg`. |
| **Stale Listing Build Artifacts** | Desynchronization between `src/data/listings.json` and generated static listing pages. | Build script orchestration (`npm run build`) runs a validation script (`src/js/validate-data.js`) and static listing page generator (`scripts/build-listings.mjs`) prior to invoking `vite build`, guaranteeing generated HTML pages match JSON inventory. |

---

## 6. Assumptions & Content Placeholder Registry

Per the project's strict Zero-Invention Policy, all unverified metrics, claims, and default model parameters are treated as assumptions, tracked in [`docs/PLACEHOLDERS.md`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/docs/PLACEHOLDERS.md), and handled defensively in the UI:

1. **Routing Architecture**: The primary site uses static HTML entry points (`index.html`, `about.html`, `listings.html`, `calculator.html`, `contact.html`), with discrete static HTML files generated at build time for every active property (`/listings/<slug>/index.html`).
2. **Agent Portrait**: Amberly's official professional portrait is not yet available; an accessible, styled monogram mark and atmospheric Parker County landscape imagery (`source-assets/hero.png`, `about.png`) serve as visual anchors until a photo is supplied. No AI-generated portrait will be substituted.
3. **Property Dimensions**: Bedrooms, bathrooms, and square footage for 7101 Horseshoe Bend Trail and 112 Del Rio Avenue are unknown. They are stored as `"beds": null`, `"baths": null`, `"sqft": null` in `listings.json`. All UI templates apply a strict **Null-Suppression Principle**, omitting empty badge markup entirely.
4. **Client Testimonials**: `src/data/testimonials.json` ships as an empty array `[]`. The UI completely omits the review section when empty.
5. **Mortgage Calculator Default Rates**:
   - Default Property Tax Rate: `1.80%` (Estimated baseline; editable by user).
   - Default Homeowners Insurance Rate: `0.50%` (Estimated baseline; editable by user).
   - Default Mortgage Interest Rate: `6.50%` (Estimated market baseline; editable by user).
   All three numbers are registered in `docs/PLACEHOLDERS.md` and explicitly labeled in the UI as customizable estimates.
6. **Regulatory Disclosures**: Footers include mandatory Century 21 Judge Fite Company sponsorship, Equal Housing Opportunity logo, TREC Consumer Protection Notice link, and TREC Information About Brokerage Services (IABS) link. The individual sales agent license number is tracked as a pending placeholder.

---

## 7. Critical User Journeys (CUJs)

### CUJ 1: First-Time Buyer Exploring Featured Listings on Mobile (390px Viewport)
* **Given**: A prospective home buyer navigates to the homepage on a mobile phone (390px viewport).
* **When**: The user reads Amberly's caregiving background, scrolls past the architectural narrative quote, and taps "7101 Horseshoe Bend Trail".
* **Then**: The browser navigates directly to the static route `/listings/7101-horseshoe-bend-trail/`. The page loads instantly with pre-rendered `<title>` and Open Graph tags; the exterior photo renders in an aspect-ratio-safe container with zero layout shift; missing fields (beds/baths/sqft) are cleanly omitted; 3D mouse parallax is suppressed for touch fluidity; and a sticky bottom action bar provides direct calling to `(682) 803-9296`.

### CUJ 2: Calculating Parker County PITI Payments with Editable Assumptions
* **Given**: A buyer viewing the $499,900 Horseshoe Bend listing clicks "Calculate Monthly Payment".
* **When**: The user lands on `calculator.html` with the home price pre-filled. The user inspects the labeled "Estimated Tax Rate (Editable Estimate: 1.80%)" and adjusts it to 2.10%, changes the down payment slider from 20% to 10%, and selects a 15-year term.
* **Then**: The calculation updates instantaneously. Principal & Interest, Estimated Taxes, and Estimated Insurance recalculate without page reload; the screen reader announces the updated total payment via `aria-live="polite"`; the visual breakdown bar adjusts smoothly; and the statutory credit disclaimer remains clearly visible below the payment summary.

### CUJ 3: Social Sharing of Listing Link with Static Unfurl
* **Given**: A client shares the URL `https://amberlyplyler.com/listings/7101-horseshoe-bend-trail/` via iMessage or Facebook.
* **When**: The social messaging client scrapes the URL to generate a link preview card.
* **Then**: Because the page was statically generated at build time, the scraper receives hardcoded `<meta property="og:title" content="$499,900 - 7101 Horseshoe Bend Trail | Amberly Plyler Realty">`, `<meta property="og:image" content="...">`, and `<meta property="og:description" content="...">` directly in the raw HTML payload, generating an instant rich preview with photo, price, and address.

### CUJ 4: Graceful Degradation on Image Load Failure
* **Given**: A visitor navigates to a listing detail page while on an unstable cellular network where the remote Moxi CDN photo fails to load.
* **When**: The `<img>` tag fires an `onerror` event.
* **Then**: The client script intercepts the error, swaps the image source to `src/assets/images/listing-fallback.svg`, adds `.is-fallback` to the hero card, disables 3D mouse tilt listeners, and displays an elegant architectural limestone illustration with listing price and inquiry CTA. No console exceptions are thrown and zero layout shift occurs.

### CUJ 5: Navigating with Reduced Motion Enabled
* **Given**: A user with vestibular motion sensitivity has OS-level `prefers-reduced-motion: reduce` enabled.
* **When**: The user browses property pages and hovers over listing cards or the hero depth container.
* **Then**: All 3D perspective tilt calculations are completely bypassed; transitions revert to instant cuts or simple opacity fades; and page scrolling executes without smooth-scroll animation.

---

## 8. Technical Plan & Architecture

```
+---------------------------------------------------------------------------------------+
|                                    BUILD-TIME PIPELINE                                |
|                                                                                       |
|   src/data/listings.json  -------->  scripts/build-listings.mjs  -------->  Vite Build|
|   (Curated local JSON)               (Generates static HTML files)           (Rollup) |
|                                                    |                             |    |
|                                                    v                             v    |
|   Emits: /listings/7101-horseshoe-bend-trail/index.html                     dist/     |
|          /listings/112-del-rio-avenue/index.html                           (Bundle)   |
+---------------------------------------------------------------------------------------+
                                            |
                                            v
+---------------------------------------------------------------------------------------+
|                                    BROWSER CLIENT                                     |
|                                                                                       |
|   +-------------------------------------------------------------------------------+   |
|   |                        SERVED STATIC HTML PAGES (MPA)                         |   |
|   |   /index.html      /about.html      /listings.html                                |   |
|   |   /calculator.html /contact.html    /listings/<slug>/index.html                   |   |
|   +-------------------------------------------------------------------------------+   |
|                                           |                                           |
|                                           v                                           |
|   +-------------------------------------------------------------------------------+   |
|   |                              VANILLA APP RUNTIME                              |   |
|   |   +---------------------+   +---------------------+   +---------------------+     |   |
|   |   |       main.js       |   |    calculator.js    |   |       tilt.js       |     |   |
|   |   | (Nav / Mobile Drawer|   | (PITI Math / Live   |   | (3D Depth / Bleed / |     |   |
|   |   |  Header Scroll)     |   |  Region Announce)   |   |  Fallback Handler)  |     |   |
|   |   +---------------------+   +---------------------+   +---------------------+     |   |
|   |   +---------------------+   +---------------------+                               |   |
|   |   |     contact.js      |   |   validate-data.js  |                               |   |
|   |   | (Mailto / Clipboard |   | (Build Schema Guard |                               |   |
|   |   |  Toast Service)     |   |  & Slug Integrity)  |                               |   |
|   |   +---------------------+   +---------------------+                               |   |
|   +-------------------------------------------------------------------------------+   |
|                                           |                                           |
|                                           v                                           |
|   +-------------------------------------------------------------------------------+   |
|   |                               MODULAR CSS ENGINE                              |   |
|   |   variables.css -> reset.css -> typography.css -> layout.css -> components    |   |
|   +-------------------------------------------------------------------------------+   |
+---------------------------------------------------------------------------------------+
```

---

### 8.1. Art Direction: "Parker County Mineral & Cedar"

The art direction rejects commercial template tropes (navy/gold luxury and beige serif-on-cream) in favor of a distinctive, tactile identity rooted in Weatherford and Parker County's native landscape: architectural limestone, deep cedar breaks, weathered ironstone, and warm hearth terracotta.

#### A. Color Palette & WCAG AA Contrast Rationale

| Color Token | Name | Hex Code | Usage | Contrast Ratio | Compliance |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `--color-canvas` | Architectural Bone | `#F7F4EE` | Primary page background | Base | N/A |
| `--color-surface` | Trinity Limestone | `#EFE9DF` | Card surfaces, container backgrounds | Base surface | N/A |
| `--color-surface-subtle` | Weathered Mortar | `#E4DCD0` | Table headers, secondary tags, dividers | Base surface | N/A |
| `--color-ink` | Deep Ironstone | `#1C1613` | Primary headings, body copy | 15.2:1 on Canvas<br>12.8:1 on Surface | **WCAG AAA** (Pass) |
| `--color-ink-muted` | Parker County Silt | `#4B4139` | Supporting text, captions, input labels | 7.4:1 on Canvas<br>6.2:1 on Surface | **WCAG AA** (Pass) |
| `--color-accent` | Brazos Spring Cedar | `#20382B` | Primary CTAs, active links, badges | 9.4:1 on Canvas<br>7.9:1 on Surface | **WCAG AAA** (Pass) |
| `--color-accent-hover` | Deep Canopy Cedar | `#14241B` | Button hover and keyboard focus states | 13.8:1 on Canvas | **WCAG AAA** (Pass) |
| `--color-accent-warm` | Terracotta Hearth | `#A44222` | Price highlights, accent rules, badges | 5.2:1 on Canvas<br>4.5:1 on Surface | **WCAG AA** (Pass) |
| `--color-border` | Masonry Mortar Line | `#D8CEC2` | Subtle 1px structural borders | 1.6:1 on Canvas (Non-text UI) | N/A |
| `--color-border-focus` | Focus Cedar Ring | `#20382B` | 2px high-contrast keyboard focus ring | 9.4:1 on Canvas | **WCAG Non-text** (Pass) |

*All text and interactive UI elements strictly satisfy WCAG 2.1 Level AA requirements (minimum 4.5:1 for standard body text, 3.0:1 for large text and UI components).*

#### B. Typography System

* **Primary Editorial Display Serif**: `Fraunces, Georgia, serif`
  - Source: Google Fonts loaded via preconnect with `display=swap` and font-feature-settings.
  - Optical Range: Variable axis `opsz` 9..144, Weights: `500` (Subheadings), `600` (Section titles), `700` (Hero headlines).
  - Character: Warm, soft-curved, distinctive Texas heritage personality with humanist craft. Replaces generic `Playfair Display`.
* **Functional Modern Body Sans**: `Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
  - Weights: `400` (Body copy), `500` (Navigation items), `600` (Buttons, bold metrics).
  - Character: Wide geometric counters and generous x-height ensuring effortless readability on 390px mobile viewports.
* **Tabular Figures & Financial Numerals**: `JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace`
  - Weights: `500`
  - Features: `font-feature-settings: "tnum" 1, "lnum" 1;`
  - Character: Aligned tabular digits preventing layout jitter during real-time mortgage slider adjustments.

#### C. Imagery, Framing & Texture

* **Tactile Surface Grain**: Pure CSS SVG noise texture overlay applied to the page background at 2.5% opacity, evoking limestone paper texture without network requests or layout penalties.
* **Architectural Offset Matting**: Listing photos and hero imagery utilize crisp 1px borders (`var(--color-border)`) combined with asymmetric offset matting shadows (`box-shadow: 4px 4px 0px var(--color-surface-subtle)`), establishing an editorial publication aesthetic.
* **Quotes as Architecture**: Amberly's core caregiving quotes are treated as primary structural elements styled in large-scale italic `Fraunces` with warm terracotta quotation marks.

---

### 8.2. Motion Design & 3D Hero Depth Architecture

Motion is employed exclusively for spatial grounding and feedback, adhering strictly to performance and accessibility budgets.

#### A. Listing Detail Hero 3D Parallax Tilt

1. **Aspect-Ratio-Resilient Container**:
   - The hero container enforces responsive dimension clamping: `height: clamp(380px, 50vh, 560px); width: 100%; overflow: hidden; perspective: 1200px; transform-style: preserve-3d; position: relative;`.
   - The remote photo is styled with `object-fit: cover; object-position: center; width: 100%; height: 100%;`.
2. **Overscan Bleed Buffer**:
   - To prevent container boundary clipping or corner margin leaks during 3D rotation, the image layer applies an internal bleed scale: `transform: scale(1.08) translateZ(10px)`.
3. **Pointer-Driven Depth Mechanics**:
   - On desktop mouse movement over the container, normalized pointer coordinates `(dx, dy)` drive subtle 3D rotational perspective:
     - `rotateX` clamped to `±4.0deg`.
     - `rotateY` clamped to `±4.0deg`.
     - Floating metadata badge (price, address) floats on an elevated z-plane: `transform: translateZ(32px)`.
   - All calculations are throttled via `requestAnimationFrame` with smooth spring return on pointer leave (`transition: transform 300ms cubic-bezier(0.16, 1, 0.3, 1)`).
4. **Graceful Error Fallback**:
   - The remote `<img>` includes an `onerror` handler:
     ```html
     <img src="..." alt="..." referrerpolicy="no-referrer" loading="eager"
          onerror="this.onerror=null; this.src='/src/assets/images/listing-fallback.svg'; this.closest('.hero-depth-container').classList.add('is-fallback');">
     ```
   - When `.is-fallback` is present, `src/js/tilt.js` deactivates pointer-move listeners, and the container renders a dignified architectural vector illustration with property price and showing inquiry CTA.
5. **Reduced Motion & Touch Isolation**:
   - Strictly disabled on touch devices via `@media (hover: none) and (pointer: coarse)`.
   - Disabled dynamically when `window.matchMedia('(prefers-reduced-motion: reduce)')` matches:
     ```css
     @media (prefers-reduced-motion: reduce) {
       *, *::before, *::after {
         animation-duration: 0.01ms !important;
         transition-duration: 0.01ms !important;
         scroll-behavior: auto !important;
       }
       .hero-depth-container, .hero-depth-image, .hero-depth-badge {
         transform: none !important;
       }
     }
     ```

---

### 8.3. Per-Page Specifications

#### Page 1: Home (`index.html`)
* **Header / Navigation**:
  - Logo: "AMBERLY PLYLER" in Fraunces display serif with "REALTOR® | Century 21 Judge Fite Company" sub-label.
  - Links: About, Properties, Mortgage Calculator, Contact.
  - Quick CTA: Click-to-call button `(682) 803-9296`.
  - Mobile Menu: Accessible drawer with focus trap, toggled via hamburger button.
* **Hero Section**:
  - Editorial headline: *"A Personal Approach to Home in Parker County"*.
  - Subtitle: *"Former caregiver turned REALTOR®. Guiding families in Weatherford, Aledo, and Benbrook with trust and heart."*
  - Dual CTAs: Primary "Explore Featured Properties" (anchor jump to `#listings`), Secondary "Read Amberly's Story" (`about.html`).
  - Hero visual: Warm atmospheric Parker County landscape (`src/assets/images/hero-bg.webp`) with architectural matting and noise overlay.
* **Story Narrative Anchor**:
  - Full-width quote block: *"Helping a family buy or sell a home means stepping into their story. It means listening, guiding, and protecting their dreams—just like I did for the families I cared for."*
* **Curated Listings Grid**:
  - Displays the 2 verified active listings from `src/data/listings.json` with photo, price, address, and status, linking directly to `/listings/<slug>/`.
* **Mortgage Quick Calculator Teaser**:
  - Streamlined teaser with Home Price slider and instant monthly payment preview, linking to `calculator.html`.
* **Brokerage & Regional Anchor**:
  - Century 21 Judge Fite Company affiliation and office location in Weatherford.
* **Footer**:
  - Persistent regulatory footer (TREC links, brokerage notice, Equal Housing Opportunity, contact info).

#### Page 2: Listings Catalog (`listings.html`)
* **Header**: Breadcrumbs (`Home > Properties`), section title *"Parker County Featured Portfolio"*, and live count badge (`2 Active Listings`).
* **Listing Grid**: 2-column desktop grid (single-column mobile).
* **Listing Card Architecture**:
  - Aspect-ratio 16:9 photo container with loading skeleton and `object-fit: cover`.
  - Price badge in Fraunces display serif (`$499,900`, `$299,900`).
  - Full address and city line: `7101 Horseshoe Bend Trail, Weatherford, TX 76087`.
  - Status tag: `Active`.
  - Direct Link: "View Property Details" button linking to `/listings/<slug>/`.
  - Null-Suppression Rule: Missing attributes (beds/baths/sqft) render zero badge markup.
* **Century 21 Judge Fite Search Outlink**:
  - Banner: *"Looking for additional listings across North Texas? Browse Amberly's complete MLS inventory on the official Century 21 portal."* with external link.

#### Pages 3 & 4: Static Listing Detail Pages (`/listings/<slug>/index.html`)
* **Pre-Rendered Static Routes**:
  - `/listings/7101-horseshoe-bend-trail/index.html`
  - `/listings/112-del-rio-avenue/index.html`
* **Static Metadata in Served HTML**:
  - Unique `<title>`: `$499,900 - 7101 Horseshoe Bend Trail, Weatherford TX | Amberly Plyler Realty`
  - `<link rel="canonical" href="https://amberlyplyler.com/listings/7101-horseshoe-bend-trail/">`
  - Open Graph tags (`og:title`, `og:image`, `og:description`, `og:type="website"`).
  - Hardcoded `SingleFamilyResidence` JSON-LD schema.
* **House-Front Hero with 3D Parallax Depth**:
  - Clamp-height perspective container with `scale(1.08)` bleed buffer and `object-fit: cover`.
  - Dynamic mouse tilt with floating price/address badge.
  - Automatic `onerror` fallback to `listing-fallback.svg`.
* **Property Highlights & Specifications**:
  - Full address with copy-to-clipboard action.
  - Verified property category (`Residential`).
  - External MLS Verification link to Century 21 property sheet.
  - Inquiry prompt: *"Detailed room dimensions, school assignments, and private viewing arrangements available upon request."*
* **Integrated Mortgage Estimator**:
  - Embedded calculator pre-populated with property price and labeled editable tax/insurance estimates.
* **Showing Inquiry Card**:
  - Click-to-call `(682) 803-9296`, mailto showing request, and copy-details button.

#### Page 5: About Amberly (`about.html`)
* **Header**: Editorial title *"From Caregiver to REALTOR®: Built on Trust and Heart"*.
* **Narrative Section**:
  - Amberly's authentic story: When transitioning from caregiving to real estate, people asked "Why real estate?". Her answer: it is personal. Raising other people's children requires being trusted with life's most precious gift. Real estate carries that exact duty—listening, guiding, and making decisions with someone else's best interest at heart.
* **Local Heritage**:
  - Parker County native; serving Weatherford, Aledo, Benbrook, and the greater DFW area.
* **Services**:
  - Buyer representation, seller listing services, local market guidance.
* **Office & Sponsoring Brokerage**:
  - Century 21 Judge Fite Company, 1880 Santa Fe Drive, Suite 100, Weatherford, TX 76086.

#### Page 6: Mortgage Calculator (`calculator.html`)
* **Header**: Title *"North Texas Home Loan & PITI Calculator"*, subtitle *"Estimate your complete monthly housing payment with customizable tax, insurance, and interest assumptions."*
* **Inputs & Editable Assumptions**:
  - Home Purchase Price: Range slider ($100,000 to $2,000,000) synced with currency text input.
  - Down Payment: Synchronized percentage slider (3% to 50%) and calculated dollar field.
  - Interest Rate: Synchronized slider (3.0% to 12.0%) labeled **"Estimated Interest Rate (Editable: 6.50% Default)"**.
  - Loan Term: Segmented button group (30 Years, 20 Years, 15 Years).
  - Property Tax Rate: Decimal input labeled **"Estimated Tax Rate (Editable Estimate: 1.80% Default)"** with helper text: *"Default estimate based on regional averages. Actual property taxes vary by appraisal district and taxing entities."*
  - Homeowners Insurance Rate: Decimal input labeled **"Estimated Insurance (Editable Estimate: 0.50% Default)"** with helper text: *"Default estimate. Actual premiums depend on property age, insurer, and coverage."*
* **Outputs (`aria-live="polite"`)**:
  - Total Monthly Payment (Large bold currency display in tabular figures).
  - Itemized Breakdown: Principal & Interest ($), Estimated Taxes ($), Estimated Insurance ($).
  - Loan Summary: Total Loan Amount ($) and Total Interest Paid over loan lifetime ($).
  - Proportional segmented progress bar displaying P&I vs Tax vs Insurance shares.
* **Statutory Credit Disclaimer**:
  - *"Informational estimate only. Not a commitment to lend or offer of credit. Actual rates, fees, taxes, and payments will vary based on lender underwriting, credit evaluation, and municipal tax assessments."*

#### Page 7: Contact (`contact.html`)
* **Direct Connection Channels**:
  - Direct Cell: `(682) 803-9296` (with `tel:` protocol and "Copy Phone" button).
  - Office Phone: `(817) 596-9446`.
  - Direct Email: `amberlyplyler@judgefite.com` (with `mailto:` protocol and "Copy Email" button).
  - Physical Office: Century 21 Judge Fite Company, 1880 Santa Fe Drive, Suite 100, Weatherford, TX 76086.
  - Social: Facebook profile link `https://www.facebook.com/amberly.plyler.2025`.
* **Zero-Backend Inquire Form**:
  - Accessible fields: Full Name, Email, Phone, Inquiry Type (Buying, Selling, General), Message.
  - Client-side validation with inline error messaging.
  - Dual submission: Formats a pre-filled `mailto:` link and provides a single-click "Copy Information to Clipboard" action with visual confirmation toast.

---

### 8.4. Responsive Behavior

#### Mobile Specification (390px Viewport - iPhone Baseline)
* **Header**: Compact sticky header (height 64px) with blur backdrop and hamburger drawer toggle.
* **Typography**: Fluid clamp scales (`clamp(1.75rem, 6vw, 2.35rem)` for H1; `1rem` base body size with `1.55` line-height).
* **Listings Grid**: 1-column layout. Photos span 100% card width with `object-fit: cover`.
* **Listing Detail Hero**: 3D mouse parallax completely suppressed via `@media (hover: none) and (pointer: coarse)`. Renders static framed photo with touch-friendly layout.
* **Mortgage Calculator**: Inputs stack vertically. Sliders expand to full container width with 48px touch grab areas. Visual breakdown bar stacks below total monthly payment.
* **Sticky Contact Bar**: Fixed 56px bottom action bar appears on mobile screens with two prominent actions: "Call (682) 803-9296" (50% width) and "Email Amberly" (50% width).
* **Touch Targets**: All buttons, links, and slider handles strictly enforce a minimum touch target size of 44x44px.

#### Desktop Specification (1440px Viewport - Workstation Baseline)
* **Header**: Extended horizontal navigation with visible contact phone and CTA button.
* **Layout Grid**: 12-column layout capped at 1280px max-width with generous 80px side margins.
* **Listings Grid**: 2-column balanced card layout with elevated hover micro-interactions.
* **Listing Detail Hero**: Full-width house-front hero container with pointer-driven 3D perspective tilt (`rotateX`, `rotateY`, `scale(1.08)` bleed).
* **Mortgage Calculator**: Side-by-side split screen (Inputs occupying 7 columns on the left; sticky Payment Summary card and Breakdown Bar occupying 5 columns on the right).

---

### 8.5. Accessibility Specifications (WCAG 2.1 AA)

1. **Skip Navigation**: First focusable element on every page is `<a href="#main-content" class="skip-link">Skip to main content</a>`, visible upon keyboard focus.
2. **Semantic Landmarks**: Strict use of `<header>`, `<nav>`, `<main id="main-content">`, `<section aria-labelledby="...">`, `<article>`, and `<footer>`.
3. **Keyboard Focus Rings**: Visible, high-contrast focus rings:
   ```css
   :focus-visible {
     outline: 2px solid var(--color-accent);
     outline-offset: 3px;
   }
   ```
4. **Form Controls**: Every form input is explicitly paired with a `<label for="...">`. Slider outputs are coupled with `aria-valuemin`, `aria-valuemax`, and `aria-valuenow`.
5. **Dynamic Updates**: Mortgage calculator outputs utilize `<div aria-live="polite" aria-atomic="true">` to announce updates to screen readers without interrupting user actions.
6. **Alt Text Policy**:
   - Informative photos (listing exteriors) receive descriptive alt text: `alt="Exterior view of 7101 Horseshoe Bend Trail in Weatherford, Texas"`.
   - Decorative textures and abstract background images receive empty alt tags: `alt="" aria-hidden="true"`.

---

### 8.6. Performance Budget & Core Web Vitals

| Metric | Budget Target | Implementation Technique |
| :--- | :--- | :--- |
| **Initial Bundle Size (JS + CSS)** | < 85 KB (gzipped) | Vanilla ES modules, zero framework overhead, modular CSS. |
| **Largest Contentful Paint (LCP)** | < 1.8 seconds | Preconnect to Google Fonts and image CDN, `fetchpriority="high"` on hero images, local WebP compression for background assets. |
| **Cumulative Layout Shift (CLS)** | < 0.02 | Explicit width/height and clamp heights with `object-fit: cover` on all image containers. |
| **Interaction to Next Paint (INP)** | < 80 ms | Zero main-thread blocking JavaScript; throttled `requestAnimationFrame` event loops. |
| **First Contentful Paint (FCP)** | < 1.0 second | Inlined critical CSS variables, preloaded primary web fonts with `display=swap`. |

---

### 8.7. SEO & Schema Plan

#### A. Static Meta & Open Graph Architecture
Every generated HTML document contains pre-rendered, route-specific metadata:
- **Canonical URLs**: Explicit `<link rel="canonical" href="https://amberlyplyler.com/...">`.
- **Open Graph / Twitter Cards**: Pre-rendered `og:title`, `og:description`, `og:image`, `og:type="website"`, and `twitter:card="summary_large_image"` ensuring rich social previews when shared via SMS, iMessage, and social networks.

#### B. JSON-LD Structured Data

1. **Global RealEstateAgent / LocalBusiness Schema** (present on all pages):
```json
{
  "@context": "https://schema.org",
  "@type": "RealEstateAgent",
  "name": "Amberly Plyler, REALTOR®",
  "telephone": "+1-682-803-9296",
  "email": "amberlyplyler@judgefite.com",
  "url": "https://amberlyplyler.com",
  "address": {
    "@type": "PostalAddress",
    "streetAddress": "1880 Santa Fe Drive, Suite 100",
    "addressLocality": "Weatherford",
    "addressRegion": "TX",
    "postalCode": "76086",
    "addressCountry": "US"
  },
  "parentOrganization": {
    "@type": "RealEstateAgent",
    "name": "Century 21 Judge Fite Company",
    "telephone": "+1-817-596-9446"
  },
  "areaServed": [
    { "@type": "City", "name": "Weatherford" },
    { "@type": "City", "name": "Aledo" },
    { "@type": "City", "name": "Benbrook" },
    { "@type": "AdministrativeArea", "name": "Parker County" }
  ]
}
```
*(Note: `"image"` is omitted from the agent schema until a verified professional portrait is provided, avoiding 404 crawler errors).*

2. **Pre-Rendered RealEstateListing Schema** (embedded directly into static `/listings/<slug>/index.html` files at build time):
```json
{
  "@context": "https://schema.org",
  "@type": "SingleFamilyResidence",
  "name": "7101 Horseshoe Bend Trail",
  "address": {
    "@type": "PostalAddress",
    "streetAddress": "7101 Horseshoe Bend Trail",
    "addressLocality": "Weatherford",
    "addressRegion": "TX",
    "postalCode": "76087",
    "addressCountry": "US"
  },
  "offers": {
    "@type": "Offer",
    "price": "499900",
    "priceCurrency": "USD",
    "availability": "https://schema.org/InStock"
  }
}
```
*(No fabricated geo-coordinates, ratings, or room counts are injected).*

---

### 8.8. Data Model (`src/data/listings.json`)

The property inventory is stored in a structured JSON file. Fields that are unknown are typed as explicit `null` values. An explicit `slug` attribute enables deterministic build-time static HTML page generation.

```json
[
  {
    "id": "219105104",
    "slug": "7101-horseshoe-bend-trail",
    "address": "7101 Horseshoe Bend Trail",
    "city": "Weatherford",
    "state": "TX",
    "zip": "76087",
    "price": 499900,
    "priceFormatted": "$499,900",
    "category": "Residential",
    "status": "Active",
    "image": "https://i16.moxi.onl/img-pr-002191/ntr/09a9b02ef1b5941d420ddcb812549728fab784ba/0_3_gallery.jpg",
    "c21Link": "https://amberlyplyler.sites.c21.homes/listing/TX/Weatherford/7101-Horseshoe-Bend-Trail-76087/219105104",
    "beds": null,
    "baths": null,
    "sqft": null,
    "description": null,
    "features": []
  },
  {
    "id": "221744303",
    "slug": "112-del-rio-avenue",
    "address": "112 Del Rio Avenue",
    "city": "Benbrook",
    "state": "TX",
    "zip": "76126",
    "price": 299900,
    "priceFormatted": "$299,900",
    "category": "Residential",
    "status": "Active",
    "image": "https://i10.moxi.onl/img-pr-002217/ntr/249d7a9d72bb0b31a3ec79528302461422c727cb/0_2_gallery.jpg",
    "c21Link": "https://amberlyplyler.sites.c21.homes/listing/TX/Benbrook/112-Del-Rio-Avenue-a-Amp-B-76126/221744303",
    "beds": null,
    "baths": null,
    "sqft": null,
    "description": null,
    "features": []
  }
]
```

#### Null-Suppression Principle
Templates and rendering logic must conditionally evaluate property existence and omit empty badges completely. If `beds`, `baths`, or `sqft` are `null`, no DOM badge or placeholder icon is emitted.

---

### 8.9. Technical Glossary

- **IABS**: Information About Brokerage Services. A mandatory Texas Real Estate Commission (TREC) disclosure form explaining agency relationships.
- **PITI**: Principal, Interest, Taxes, and Insurance. The four components comprising a complete monthly homeowner payment.
- **RETS / IDX**: Real Estate Transaction Standard / Internet Data Exchange. Real estate MLS data feeds (intentionally omitted from this static architecture).
- **FOIT**: Flash of Invisible Text. A font-rendering artifact prevented via `font-display: swap`.
- **rAF**: `requestAnimationFrame`. High-performance browser API used to throttle 3D perspective tilt calculations to the display refresh rate.
- **SSG**: Static Site Generation. Generating physical HTML files at build time rather than rendering dynamically via client-side JavaScript.

---

### 8.10. File & Folder Structure

```
amberly-realty-2026/
├── docs/
│   ├── brief.md
│   ├── prompt1.txt
│   ├── prompt2.txt
│   ├── concepts_brief.md
│   ├── PLACEHOLDERS.md
│   ├── design-review.md
│   ├── design-review-resolution.md
│   ├── design.v1.md           # Untouched before-copy
│   └── design.md              # Current remediated specification
├── scripts/
│   └── build-listings.mjs     # Build-time static listing page generator
├── public/
│   ├── favicon.svg
│   ├── robots.txt
│   └── sitemap.xml
├── src/
│   ├── assets/
│   │   ├── images/
│   │   │   ├── hero-bg.webp
│   │   │   ├── about-caregiver.webp
│   │   │   └── listing-fallback.svg
│   │   └── icons/
│   │       ├── phone.svg
│   │       ├── email.svg
│   │       ├── map-pin.svg
│   │       └── equal-housing.svg
│   ├── css/
│   │   ├── variables.css      # Colors, typography, spacing tokens
│   │   ├── reset.css          # Modern box-sizing reset
│   │   ├── typography.css     # Fraunces & Plus Jakarta Sans scales
│   │   ├── layout.css         # Grid systems, containers, header, footer
│   │   ├── components.css     # Buttons, cards, badges, sliders, toasts
│   │   └── pages.css          # Calculator layout, 3D hero depth container
│   ├── data/
│   │   ├── listings.json      # Structured active listing inventory with slugs
│   │   └── testimonials.json  # Empty array []
│   └── js/
│       ├── main.js            # App boot, mobile nav drawer, header scroll
│       ├── calculator.js      # Pure PITI math engine & live region announcer
│       ├── tilt.js            # 3D perspective hero interaction & error fallback
│       ├── contact.js         # Clipboard copy handlers & mailto formatter
│       └── validate-data.js   # Build-time schema validator for listings.json
├── listings/
│   ├── 7101-horseshoe-bend-trail/
│   │   └── index.html         # Generated build-time static listing page
│   └── 112-del-rio-avenue/
│       └── index.html         # Generated build-time static listing page
├── index.html                 # Home page
├── about.html                 # About Amberly page
├── listings.html              # Listings portfolio catalog
├── calculator.html            # Mortgage calculator page
├── contact.html               # Contact & inquiry page
├── package.json               # Build scripts & dependencies
├── vite.config.js             # Static multi-page build configuration
└── README.md                  # Development and listing management guide
```

---

## 9. Detailed Implementation Plan

The implementation proceeds in decoupled phases:

### Target Files to Create & Modify

#### 1. Configuration, Scaffold & Generator Scripts
* **`package.json`** (`Create`): Defines project dependencies (Vite), and npm scripts:
  - `"build"`: `"node src/js/validate-data.js && node scripts/build-listings.mjs && vite build"`
  - `"dev"`: `"node scripts/build-listings.mjs && vite"`
  - `"preview"`: `"vite preview"`
  - `"validate"`: `"node src/js/validate-data.js"`
* **`scripts/build-listings.mjs`** (`Create`): Node.js build-time static page generator. Reads `src/data/listings.json`, injects listing data into an HTML template, and outputs `/listings/<slug>/index.html` with pre-rendered `<title>`, canonical `<link>`, Open Graph `<meta>`, and `SingleFamilyResidence` JSON-LD schema.
* **`vite.config.js`** (`Create`): Configures multi-page HTML entry points discovering `index.html`, `about.html`, `listings.html`, `calculator.html`, `contact.html`, and all generated `/listings/<slug>/index.html` files for Rollup bundling.

#### 2. Static HTML Entry Points
* **`index.html`** (`Create`): Homepage with Parker County hero, caregiver quote anchor, featured listing cards, calculator teaser, and TREC footer.
* **`about.html`** (`Create`): About page detailing Amberly's caregiving background, trust and heart philosophy, and Weatherford office.
* **`listings.html`** (`Create`): Portfolio catalog presenting verified active listings with direct static links to `/listings/<slug>/`.
* **`listings/7101-horseshoe-bend-trail/index.html`** (`Generated via script`): Dedicated static listing page with 3D parallax hero, price, specifications, pre-populated calculator, and showing inquiry card.
* **`listings/112-del-rio-avenue/index.html`** (`Generated via script`): Dedicated static listing page with 3D parallax hero, price, specifications, pre-populated calculator, and showing inquiry card.
* **`calculator.html`** (`Create`): Interactive North Texas PITI mortgage calculator with synchronized sliders, itemized breakdown bar, labeled editable estimates, and statutory credit disclaimers.
* **`contact.html`** (`Create`): Contact page with direct phone/email, one-click copy buttons, zero-backend contact form, and office location.

#### 3. Styling Engine (`src/css/`)
* **`src/css/variables.css`** (`Create`): CSS custom properties for Mineral & Cedar color tokens, Fraunces/Jakarta typography, and responsive spacing.
* **`src/css/reset.css`** (`Create`): Modern CSS reset with box-sizing rules and touch target baselines (>= 44px).
* **`src/css/typography.css`** (`Create`): Typography rules for Fraunces display serif, Plus Jakarta Sans, and JetBrains Mono tabular figures.
* **`src/css/layout.css`** (`Create`): Header, navigation drawer, sticky mobile contact bar, footer, and container grids.
* **`src/css/components.css`** (`Create`): Buttons, cards, offset matting borders, sliders, clipboard copy toasts, and modal states.
* **`src/css/pages.css`** (`Create`): 3D parallax hero container with clamp heights, bleed buffers (`scale(1.08)`), calculator side-by-side layout, and fallback states.

#### 4. Data Layer (`src/data/`)
* **`src/data/listings.json`** (`Create`): Verified listing records for 7101 Horseshoe Bend Trail and 112 Del Rio Avenue with explicit `slug` values and explicit nulls for unverified attributes.
* **`src/data/testimonials.json`** (`Create`): Empty array `[]` conforming to the no-invention policy.

#### 5. JavaScript Application Modules (`src/js/`)
* **`src/js/calculator.js`** (`Create`):
  - Pure mathematical export: `calculatePITI({ homePrice, downPaymentPct, interestRatePct, loanTermYears, propertyTaxRatePct, homeInsuranceRatePct }) -> { principalAndInterest, monthlyTax, monthlyInsurance, totalMonthlyPayment, totalLoanAmount, totalInterestPaid }`.
  - DOM bindings and live region announcer (`aria-live="polite"`).
* **`src/js/tilt.js`** (`Create`): GPU-composited 3D parallax tilt handler with `requestAnimationFrame` throttling, touch isolation (`@media (hover: none)`), dynamic `prefers-reduced-motion` listener, and automatic `onerror` fallback handling to `listing-fallback.svg`.
* **`src/js/contact.js`** (`Create`): Form input validation, pre-filled `mailto:` trigger, and Clipboard API copy handler with toast feedback.
* **`src/js/validate-data.js`** (`Create`): Node.js build-time schema validator verifying `listings.json` data integrity (mandatory ID, slug, price, address, c21Link, and nullable specs).
* **`src/js/main.js`** (`Create`): Global bootstrapper initializing navigation drawer, header scroll state, and page-specific handlers.

#### 6. Assets & Public Files
* **`src/assets/images/listing-fallback.svg`** (`Create`): Architectural vector fallback illustration for failed image loads.
* **`src/assets/images/hero-bg.webp`** (`Create`): Optimized local WebP background landscape.
* **`src/assets/images/about-caregiver.webp`** (`Create`): Optimized local WebP narrative image.
* **`src/assets/icons/`** (`Create`): Vector icons (`phone.svg`, `email.svg`, `map-pin.svg`, `equal-housing.svg`).
* **`public/robots.txt`** (`Create`): Search engine crawl directives.
* **`public/sitemap.xml`** (`Create`): Static XML sitemap enumerating the five primary routes plus all static listing routes.
* **`public/favicon.svg`** (`Create`): Monogram logo favicon.

---

## 10. Verification Plan

### 1. Build & Static Route Verification
* **Generator & Schema Validation**: Run `node src/js/validate-data.js` to ensure zero schema errors or missing slugs in `src/data/listings.json`.
* **Build Verification**: Run `npm run build`. Verify that:
  - `dist/index.html`, `dist/about.html`, `dist/listings.html`, `dist/calculator.html`, and `dist/contact.html` build cleanly.
  - `dist/listings/7101-horseshoe-bend-trail/index.html` and `dist/listings/112-del-rio-avenue/index.html` exist as physical static HTML files.
  - The raw HTML of each listing file contains property-specific `<title>`, `<link rel="canonical">`, Open Graph `<meta>`, and `SingleFamilyResidence` JSON-LD schema without executing JavaScript.

### 2. Accessibility Verification (WCAG 2.1 AA)
* **Contrast Compliance**: Verify all color tokens in Chrome DevTools / Lighthouse to ensure >= 4.5:1 contrast for all text.
* **Keyboard Navigation**: Verify complete tab navigation order across all pages, including skip link, mobile menu focus trap, slider arrow controls, and copy buttons.
* **Reduced Motion**: Enable `prefers-reduced-motion` in browser developer tools; verify that all 3D tilt, slide transitions, and animations immediately deactivate.

### 3. Responsive Viewport & Touch Verification
* **390px (Mobile)**: Verify single-column layout, touch target sizes (>= 44px), mobile drawer menu, sticky contact bar, and complete suppression of 3D mouse tilt.
* **1440px (Desktop)**: Verify 12-column grid container, side-by-side mortgage calculator layout, and smooth 3D hero mouse tilt interaction.

### 4. 3D Hero Parallax & Aspect Ratio Fallback Verification
* **Arbitrary Aspect Ratio**: Test hero rendering with 4:3, 3:2, and square image dimensions; verify container clamping and zero layout shift (`CLS < 0.02`).
* **Corner Bleed Test**: At maximum pointer deflection (`±4deg`), verify that internal `scale(1.08)` bleed buffer prevents any white margins or background leaks.
* **Image Load Failure Degradation**: Intentionally simulate a broken image URL (404); verify that the image triggers the `onerror` fallback, mounts `listing-fallback.svg`, unbinds 3D tilt listeners, and displays an intact fallback card without console exceptions.

### 5. Calculator Mathematical Edge-Case Tests
* **Zero Interest**: Input 0% interest rate; verify Principal & Interest computes as straight principal divided by loan months without `NaN`.
* **100% Down Payment**: Input 100% down payment; verify Principal & Interest calculates as $0 while taxes and insurance reflect accurately.
* **PITI Verification**: For a $499,900 home at 20% down, 6.5% interest, 30-year term, 1.8% tax, and 0.5% insurance:
  - Loan Amount: $399,920
  - Principal & Interest: ~$2,527.76/mo
  - Estimated Taxes (Editable): ($499,900 * 0.018) / 12 = $749.85/mo
  - Estimated Insurance (Editable): ($499,900 * 0.005) / 12 = $208.29/mo
  - Total Monthly Payment: ~$3,485.90/mo

### 6. Regulatory & Content Integrity Verification
* **TREC Compliance**: Verify that "Century 21 Judge Fite Company" is prominently visible in the header and footer on every page.
* **Statutory Links**: Verify that the TREC IABS link and TREC Consumer Protection Notice link are present and functional.
* **Zero Invention**: Verify that no unverified claims ("Peach Capital", "1886 courthouse"), awards, or fake testimonials exist in any markup or data file.
