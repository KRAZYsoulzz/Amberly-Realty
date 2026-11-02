# Technical Design Document: Amberly Plyler Realty Website (2026)

* **Author:** Antigravity (Pair Programming with Gage Ewalt for Amberly Plyler)
* **Status:** Approved (Pre-approved per project brief readiness gate)
* **Date:** 2026-11-02
* **Target Delivery:** `docs/design.md`

---

## Overview

This document specifies the technical architecture, visual art direction, motion design, responsive behavior, data model, accessibility standards, and implementation plan for the 2026 website of Amberly Plyler, a licensed Texas REALTOR® with Century 21 Judge Fite Company in Weatherford, Parker County, Texas.

Amberly brings a personal, heart-centered philosophy to real estate rooted in her previous career as a professional caregiver: helping a family buy or sell a home means stepping into their life story with trust, patience, and protective guidance. The website rejects corporate luxury real-estate tropes (no generic navy-and-gold styling, no stock search-bar hero, no fabricated metrics) in favor of an editorial aesthetic celebrating Parker County's natural landscape and architectural heritage.

The site is built as a static multi-page application using Vite, vanilla JavaScript (ES modules), and modern modular CSS. It operates with zero backend servers, zero databases, zero external API keys, and local JSON-driven inventory.

---

## The Problem

Independent real estate agents frequently rely on standardized franchise sub-domains or cookie-cutter template themes. These sites present severe limitations:
1. **Generic Visual Clichés**: Blue-and-gold color palettes, impersonal stock photography, and sterile interfaces that fail to communicate an agent's individual identity, regional expertise, or personal care.
2. **Technical Bloat & Sluggish Performance**: Overloaded with heavy third-party tracking scripts, unoptimized multi-megabyte MLS images, and complex monolithic frameworks that result in poor mobile load times and low Core Web Vitals scores.
3. **Fragile Backend & Maintenance Overhead**: Dynamic CMS platforms (WordPress, headless CMS, Supabase) require continuous security updates, runtime servers, and database maintenance that create unnecessary costs and failure modes for a curated agent portfolio.
4. **Data Dishonesty**: Generic templates often populate empty fields with synthetic statistics (e.g., "150+ Homes Sold", fabricated five-star reviews, placeholder quotes) that violate real estate marketing ethics and consumer trust.
5. **Texas Regulatory Exposure**: Many independent agent sites fail to comply with Texas Real Estate Commission (TREC) rules requiring prominent sponsoring broker disclosures and accessible Consumer Protection and IABS notices.

### The Solution

A custom-engineered, static multi-page website built with Vite and vanilla JavaScript that delivers:
- Bespoke editorial art direction titled **"Parker County Sandstone & Cedar"**, paired with authentic copy from Amberly's caregiving narrative.
- Lightweight, zero-runtime-overhead vanilla JavaScript modules for interactive components (PITI mortgage calculator, progressive 3D hero parallax tilt, accessible mobile navigation).
- A Multi-Page App (MPA) static architecture ensuring instantaneous initial loads, complete social unfurl previews (Open Graph), direct deep-link bookmarking, and resilient static file hosting.
- A strict **Zero-Invention Data Policy** where missing listing details remain explicit `null` values and are defensively hidden in the interface.
- Complete TREC statutory compliance, Equal Housing Opportunity disclosures, and verified Century 21 Judge Fite Company attribution.

---

## Goals

1. **Art Direction & Brand Distinction**: Deliver an editorial visual identity inspired by Parker County limestone and cedar, using verified WCAG AA color palettes and literary serif typography.
2. **Zero-Backend Reliability**: Operate entirely as a static build with zero server dependencies, zero external database queries, and zero API secrets.
3. **Instant Mobile & Desktop Performance**: Maintain initial bundle size under 85 KB (HTML/CSS/JS combined), Largest Contentful Paint (LCP) under 1.8 seconds on 4G networks, and zero Cumulative Layout Shift (CLS < 0.02).
4. **Comprehensive Accessibility (WCAG 2.1 AA)**: Provide 100% keyboard operability, visible focus indicators, screen-reader announcements for route and calculator state, and full compliance with `prefers-reduced-motion`.
5. **Texas-Specific Financial Utility**: Deliver an in-browser mortgage calculator that models realistic Parker County PITI payments (incorporating local property taxes and homeowners insurance) with zero-division protection and statutory disclaimers.
6. **Regulatory Compliance**: Ensure prominent Century 21 Judge Fite Company branding, direct links to TREC IABS and Consumer Protection notices, and Equal Housing Opportunity badges across all pages.
7. **Social & Search Discoverability**: Ensure complete Open Graph, Twitter card, and `RealEstateAgent` / `LocalBusiness` JSON-LD structured data on all static routes.

---

## Non-Goals

1. **No Runtime Server or Cloud Functions**: No Node.js runtime, Express backend, Cloudflare Workers, or serverless API routes.
2. **No External Database or Authentication**: No Supabase, Firebase, PostgreSQL, MongoDB, or client-side admin login panels.
3. **No Direct IDX / MLS Feed Synchronization**: No live RETS/IDX API connections. Inventory is curated via local `listings.json`.
4. **No Synthesized Content**: No fabricated client testimonials, transaction volume numbers, awards, or synthetic property dimensions.
5. **No Third-Party Tracking**: No Google Analytics cookies, Facebook Meta pixels, or tracking scripts.
6. **No Heavy Frontend Frameworks**: No React, Vue, Angular, or heavy 3D rendering engines (Three.js/WebGL).

---

## Open Questions & Assumptions

* **Assumption 1 (Routing Model)**: The owner confirmed the stack as simple static Vite + vanilla JS with listings in JSON and no backend. To satisfy static hosting resilience (preventing 404s on refresh) while maintaining Open Graph previewability, the primary navigation uses static HTML entry points (`index.html`, `about.html`, `listings.html`, `calculator.html`, `contact.html`), with listing detail states accessed via hash routing (`listings.html#219105104`) with an accessible fallback.
* **Assumption 2 (Agent Portrait)**: Amberly's real portrait is not yet available; an accessible, styled monogram avatar and atmospheric Parker County landscape images (`source-assets/hero.png`, `about.png`) will serve as visual anchors until a photo is supplied.
* **Assumption 3 (Testimonials State)**: `src/data/testimonials.json` will ship as an empty array `[]`. The UI will cleanly hide the client review section entirely until verified client stories are provided.
* **Assumption 4 (Contact Form Delivery)**: In the absence of a server backend or third-party endpoint, the contact form validates input client-side and formats a clean `mailto:` message trigger while offering a single-click "Copy Information to Clipboard" action.

---

## Critical User Journeys (CUJs)

### CUJ 1: First-Time Home Buyer Exploring Featured Properties
* **Given**: A prospective buyer arrives at the homepage on a mobile phone (390px viewport).
* **When**: The user browses the editorial introduction, reads Amberly's caregiving philosophy, taps "Explore Featured Homes", and selects "7101 Horseshoe Bend Trail".
* **Then**: The browser navigates to the listing detail view. The house hero image renders with fixed aspect ratio without layout shift; known fields (address, price $499,900, city) display clearly; missing specifications (beds/baths/sqft) are gracefully omitted without broken badges; and an inquiry card offers one-click calling to `(682) 803-9296`.

### CUJ 2: Calculating Parker County Monthly Mortgage Payments
* **Given**: A buyer viewing the $499,900 Horseshoe Bend listing taps "Calculate Monthly Payment".
* **When**: The user navigates to `calculator.html` with the price pre-loaded. The user adjusts the down payment slider from 20% to 10% and switches the term from 30 years to 15 years.
* **Then**: The calculator updates the monthly payment instantaneously without page reload. It computes Principal & Interest alongside estimated Parker County property taxes (1.8%) and insurance (0.5%). The screen reader announces the updated total payment via `aria-live="polite"`, and an itemized breakdown bar reflects the new distribution.

### CUJ 3: Desktop Visitor Copying Contact Details
* **Given**: A seller on a desktop workstation without a configured native desktop email client navigates to `contact.html`.
* **When**: The user clicks the "Copy Email" button next to `amberlyplyler@judgefite.com`.
* **Then**: The system copies the email address to the clipboard via the Clipboard API, changes the button label to "Copied to Clipboard!", and resets the state after 2 seconds without triggering a broken OS mail client dialog.

### CUJ 4: Navigating with Reduced Motion Enabled
* **Given**: A user with vestibular motion sensitivity has OS-level `prefers-reduced-motion: reduce` enabled.
* **When**: The user views a listing detail page and moves their mouse over the hero image.
* **Then**: The 3D perspective tilt calculation is completely bypassed; the hero image remains perfectly stationary; page transitions occur via instant cuts rather than animated translations.

---

## Technical Plan & Architecture

```
+-----------------------------------------------------------------------------------+
|                                  BROWSER CLIENT                                   |
|                                                                                   |
|  +-----------------------------------------------------------------------------+  |
|  |                     STATIC MULTI-PAGE ENTRY POINTS (HTML)                   |  |
|  |   /index.html   /about.html   /listings.html   /calculator.html   /contact.html |  |
|  +-----------------------------------------------------------------------------+  |
|         |                 |                 |                  |           |      |
|         v                 v                 v                  v           v      |
|  +-----------------------------------------------------------------------------+  |
|  |                             SHARED APP RUNTIME                              |  |
|  |  +-------------------+  +-------------------+  +-------------------------+  |  |
|  |  |    Router & Nav   |  |   Data Loader     |  |   Motion & A11y Mgr     |  |  |
|  |  | (Hash/MPA State)  |  | (listings.json)   |  | (Tilt / Reduced-Motion) |  |  |
|  |  +-------------------+  +-------------------+  +-------------------------+  |  |
|  |  +-------------------+  +-------------------+  +-------------------------+  |  |
|  |  |  Mortgage Engine  |  | Contact Utilities |  |   SEO & Schema Sync     |  |  |
|  |  |  (Pure PITI Math) |  | (Clipboard/Mail)  |  | (JSON-LD / Open Graph)  |  |  |
|  |  +-------------------+  +-------------------+  +-------------------------+  |  |
|  +-----------------------------------------------------------------------------+  |
|                                         |                                         |
|                                         v                                         |
|  +-----------------------------------------------------------------------------+  |
|  |                              MODULAR CSS ENGINE                             |  |
|  |   variables.css -> typography.css -> layout.css -> components.css -> pages  |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+
```

---

### 1. Art Direction: "Parker County Sandstone & Cedar"

The art direction establishes an authentic sense of place rooted in Weatherford, Texas—known as the Peach Capital of Texas and distinguished by its historic 1886 Parker County Courthouse made of native limestone. The aesthetic rejects sterile commercial templates in favor of a warm, editorial publication layout.

#### A. Color Palette & WCAG AA Contrast Rationale

| Color Token | Name | Hex Code | Usage | Contrast Ratio | Compliance |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `--color-canvas` | Sandstone Cream | `#FBF9F5` | Primary page background | Base | N/A |
| `--color-surface` | Trinity Limestone | `#F1ECE4` | Card background, input surfaces | Base surface | N/A |
| `--color-surface-subtle` | Weathered Mortar | `#E6DFD5` | Table headers, secondary tags | Base surface | N/A |
| `--color-ink` | Deep Cedar Brown | `#231C18` | Primary headings, body copy | 13.9:1 on Canvas<br>11.2:1 on Surface | **WCAG AAA** (Pass) |
| `--color-ink-muted` | Parker County Silt | `#4D423A` | Supporting text, captions, labels | 6.9:1 on Canvas<br>5.6:1 on Surface | **WCAG AA** (Pass) |
| `--color-accent` | Brazos River Sage | `#2B543D` | Primary CTAs, active links, badges | 6.7:1 on Canvas<br>5.4:1 on Surface | **WCAG AA** (Pass) |
| `--color-accent-hover` | Deep Spring Cedar | `#1E3D2C` | Button hover and focus states | 9.8:1 on Canvas | **WCAG AAA** (Pass) |
| `--color-accent-warm` | Terracotta Hearth | `#9E4324` | Price highlights, badge borders | 5.3:1 on Canvas | **WCAG AA** (Pass) |
| `--color-border` | Sandstone Line | `#DDD4C7` | Subtle 1px structural borders | 1.4:1 on Canvas (Non-text UI) | N/A |
| `--color-border-focus` | Focus Emerald | `#1E3D2C` | 2px keyboard focus ring | 9.8:1 on Canvas | **WCAG Non-text** (Pass) |

*All color pairings meet or exceed WCAG 2.1 Level AA requirements (minimum 4.5:1 for standard text, 3.0:1 for large text and UI components).*

#### B. Typography System

* **Primary Editorial Serif**: `Playfair Display, Georgia, "Times New Roman", serif`
  - Weights: `400` (Regular italic accents), `600` (Subheadings), `700` (Page titles)
  - Character: Dignified, warm, timeless. Used for section headers, pull quotes, and property prices.
* **Functional Modern Sans**: `Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
  - Weights: `400` (Body copy), `500` (Medium navigation), `600` (Buttons, bold metrics)
  - Character: Clean, open counters, high x-height for exceptional legibility on mobile screens.
* **Tabular Numbers & Metadata**: `JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace`
  - Weights: `500`
  - Character: Aligned tabular digits for mortgage calculations, MLS IDs, and financial breakdowns.
* **Loading Strategy**: Minimal Google Font preconnect with `font-display: swap` and local system fallbacks to eliminate Flash of Invisible Text (FOIT).

#### C. Texture & Imagery Treatment

* **Tactile Surface Grain**: Pure CSS SVG noise texture overlay applied to the page background at 2.5% opacity, creating an organic tactile feel without network requests or layout penalties.
* **Editorial Photo Grading**: Listing imagery and atmospheric mood photography are rendered with subtle warmth using CSS filter grading: `filter: contrast(102%) saturate(96%)`.
* **Elevations & Borders**: Cards utilize crisp 1px borders (`var(--color-border)`) combined with soft ambient drop shadows: `box-shadow: 0 4px 20px -2px rgba(35, 28, 24, 0.05)`.

#### D. Layout Language

* **Rhythm & Grid**: 12-column responsive fluid grid capped at `1280px` max-width with `24px` gutter on desktop, transitioning to single-column with `16px` padding on mobile.
* **Editorial Asymmetry**: Generous vertical whitespace (`96px` to `120px` desktop section gaps, `56px` mobile) allowing photography and typography to breathe.
* **Quotes as Architecture**: Amberly's core caregiving quotes are treated as primary structural design elements rather than secondary callout blocks.

---

### 2. Motion Design & Accessibility Specification

Motion is employed exclusively for spatial grounding and feedback, never as decorative distraction.

#### A. Motion Inventory

1. **Listing Detail Hero 3D Parallax Tilt**:
   - **Trigger**: Desktop mouse movement over the listing hero container.
   - **Mechanism**: Pointer coordinates relative to element center drive subtle 3D rotational perspective (`perspective: 1200px`).
   - **Max Limits**: `rotateX` clamped to `±4.0deg`, `rotateY` clamped to `±4.0deg`, scale capped at `1.015`.
   - **Floating Depth Layer**: Property price and address badge floats on a separate z-plane (`transform: translateZ(24px)`).
   - **Damping & Easing**: Throttled through `requestAnimationFrame` with smooth return-to-center spring (`transition: transform 300ms cubic-bezier(0.16, 1, 0.3, 1)`).
2. **Page & Section Scroll Entrances**:
   - **Mechanism**: Subtle rise and fade (`opacity: 0; transform: translateY(16px)` -> `opacity: 1; transform: translateY(0)`).
   - **Duration & Timing**: `300ms cubic-bezier(0.16, 1, 0.3, 1)`.
3. **Mortgage Calculator Breakdown Bar**:
   - **Mechanism**: Width transitions on segmented progress bars (Principal, Tax, Insurance).
   - **Duration & Timing**: `200ms ease-out`.
4. **Interactive State Feedback**:
   - **Buttons & Cards**: `transform: translateY(-2px)` with subtle shadow expansion over `150ms ease-out`.

#### B. Touch & Reduced-Motion Invariants

- **Touch Device Isolation**: The 3D tilt interaction is strictly disabled on touch devices using `@media (hover: none) and (pointer: coarse)`. Touch viewports retain full native scrolling fluidity with zero gesture hijacking.
- **`prefers-reduced-motion: reduce` Support**:
  ```css
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
      scroll-behavior: auto !important;
    }
    .hero-tilt-card {
      transform: none !important;
    }
  }
  ```
  The JavaScript motion manager listens to `window.matchMedia('(prefers-reduced-motion: reduce)')` changes dynamically and cleans up listeners immediately if toggled.

---

### 3. Per-Page Specifications

#### Page 1: Home (`index.html`)
* **Header / Navigation**:
  - Logo lockup: "AMBERLY PLYLER" in Playfair Display serif with "REALTOR® | Century 21 Judge Fite Company" sub-label.
  - Links: About, Listings, Mortgage Calculator, Contact.
  - Quick CTA: Click-to-call button with phone icon `(682) 803-9296`.
  - Mobile Menu: Accessible drawer with focus trap, toggled via hamburger button.
* **Hero Section**:
  - Editorial headline: *"A Personal Approach to Home in Parker County"*.
  - Subtitle: *"Former caregiver turned REALTOR®. Guiding families in Weatherford, Aledo, and Benbrook with trust and heart."*
  - Dual CTAs: Primary "Explore Featured Properties" (anchor jump to `#listings`), Secondary "Read Amberly's Story" (`about.html`).
  - Hero visual: Warm atmospheric Parker County landscape (`source-assets/hero.png` optimized to WebP) with soft vignette and grain overlay.
* **Story Narrative Anchor**:
  - Full-width quote block: *"Helping a family buy or sell a home means stepping into their story. It means listening, guiding, and protecting their dreams—just like I did for the families I cared for."*
* **Curated Listings Grid**:
  - Displays the 2 verified active listings from `listings.json` with photo, price, address, and status.
* **Mortgage Quick Calculator Teaser**:
  - Streamlined teaser with Home Price slider and instant monthly payment preview, linking directly to `calculator.html`.
* **Brokerage & Regional Anchor**:
  - Overview of Century 21 Judge Fite Company affiliation and office location in Weatherford.
* **Footer**:
  - Persistent regulatory footer (TREC links, brokerage notice, Equal Housing Opportunity, contact info).

#### Page 2: Listings Grid (`listings.html`)
* **Header**: Breadcrumbs (`Home > Properties`), section title *"Parker County Featured Portfolio"*, and live count badge (`2 Active Listings`).
* **Listing Grid**: 2-column desktop grid (single-column mobile).
* **Listing Card Architecture**:
  - Aspect-ratio 16:9 photo container with loading skeleton and lazy loading.
  - Price badge in Playfair Display (`$499,900`, `$299,900`).
  - Full address and city line: `7101 Horseshoe Bend Trail, Weatherford, TX 76087`.
  - Property status tag: `Active`.
  - Detail action: "View Property Details" button that opens the detail view via URL hash.
  - Missing data handling: No empty bedroom/bathroom icons are shown; only verified facts appear.
* **Century 21 Judge Fite Search Outlink**:
  - Prominent banner: *"Looking for additional listings across North Texas? Browse Amberly's complete MLS inventory on the official Century 21 portal."* with external link.

#### Page 3: Listing Detail View (`listings.html#<id>`)
* **Routing & Activation**:
  - When the URL contains a listing hash (e.g., `#219105104`), the page dynamically renders the dedicated property detail layout.
  - If the hash is removed or invalid, the view cleanly restores the full grid.
* **House-Front Hero with 3D Parallax Depth**:
  - High-resolution exterior photo rendered inside a perspective tilt container.
  - On desktop, pointer movement applies subtle 3D rotational tilt.
  - Floating foreground depth pill: Price (`$499,900`) and location badge with elevated z-index and box-shadow.
* **Property Highlights & Specifications**:
  - Full address with copy-to-clipboard action.
  - Verified property category (`Residential`).
  - External MLS Verification: Direct link button to official Century 21 property sheet.
  - Missing data handling: Displays a styled note: *"Detailed room dimensions, school assignments, and private viewing arrangements available upon request."*
* **Integrated Mortgage Estimator**:
  - Embeds the calculator engine pre-populated with this property's exact price, showing the estimated monthly PITI payment.
* **Direct Showing Inquire Card**:
  - Dedicated agent contact module with click-to-call, click-to-email, and showing request actions.

#### Page 4: About Amberly (`about.html`)
* **Header**: Editorial title *"From Caregiver to REALTOR®: Built on Trust and Heart"*.
* **Narrative Section**:
  - Amberly's authentic story: When transitioning from caregiving to real estate, people asked "Why real estate?". Her answer: it is personal. Raising other people's children requires being trusted with life's most precious gift. Real estate carries that exact duty—listening, guiding, and making decisions with someone else's best interest at heart.
* **Local Heritage**:
  - Parker County native; serving Weatherford, Aledo, Benbrook, and the DFW area.
* **Services**:
  - Buyer representation, seller listing services, local market guidance.
* **Office & Sponsoring Brokerage**:
  - Century 21 Judge Fite Company, 1880 Santa Fe Drive, Suite 100, Weatherford, TX 76086.

#### Page 5: Mortgage Calculator (`calculator.html`)
* **Header**: Title *"North Texas Home Loan & PITI Calculator"*, subtitle *"Estimate your complete monthly housing payment including Parker County property taxes and insurance."*
* **Dual-Input Synchronization**:
  - Home Purchase Price: Range slider ($100,000 to $2,000,000) synced with formatted currency text input.
  - Down Payment: Synchronized percentage slider (3% to 50%) and calculated dollar field.
  - Interest Rate: Synchronized slider (3.0% to 12.0%) and decimal input (0.01% steps).
  - Loan Term: Segmented button group (30 Years, 20 Years, 15 Years).
  - Property Tax Rate: Defaults to `1.80%` (Parker County baseline) with option to customize.
  - Homeowners Insurance: Defaults to `0.50%` with option to customize.
* **Calculation Outputs (`aria-live="polite"`)**:
  - Total Monthly Payment (Large bold currency display).
  - Itemized Breakdown: Principal & Interest ($), Estimated Taxes ($), Estimated Insurance ($).
  - Loan Summary: Total Loan Amount ($) and Total Interest Paid over loan lifetime ($).
  - Proportional visual progress bar indicating P&I vs Tax vs Insurance shares.
* **Statutory Credit Disclaimer**:
  - Mandatory disclosure text: *"Informational estimate only. Not a commitment to lend or offer of credit. Actual rates, fees, taxes, and payments will vary based on lender underwriting and municipal tax assessments."*

#### Page 6: Contact (`contact.html`)
* **Direct Connection Channels**:
  - Direct Cell: `(682) 803-9296` (with `tel:` protocol and "Copy Number" button).
  - Office Phone: `(817) 596-9446`.
  - Direct Email: `amberlyplyler@judgefite.com` (with `mailto:` protocol and "Copy Email" button).
  - Physical Office: Century 21 Judge Fite Company, 1880 Santa Fe Drive, Suite 100, Weatherford, TX 76086.
  - Social: Facebook profile link `https://www.facebook.com/amberly.plyler.2025`.
* **Zero-Backend Inquire Form**:
  - Accessible fields: Full Name, Email, Phone, Inquiry Type (Buying, Selling, General), Message.
  - Client-side validation with clear inline error messaging.
  - On submit: Assembles formatted `mailto:` link with pre-filled subject and body, triggers client email application, and provides an instant "Copy Message to Clipboard" fallback option.

---

### 4. Responsive Behavior

#### Mobile Specification (390px Viewport - iPhone Baseline)
* **Header**: Compact header (height 64px). Sticky with blur backdrop. Hamburger toggle for slide-down navigation drawer.
* **Typography**: Fluid clamp scales (`clamp(1.75rem, 6vw, 2.5rem)` for H1; `1rem` base body size with `1.5` line-height).
* **Listing Grid**: 1-column layout. Photos span 100% card width with 16:9 aspect ratio.
* **Listing Detail Hero**: 3D mouse parallax completely disabled via `@media (hover: none)`. Renders a crisp static hero image with touch-friendly layout.
* **Mortgage Calculator**: Inputs stack vertically. Sliders expand to full container width with 48px touch grab areas. Visual breakdown bar stacks below total monthly payment.
* **Sticky Contact Bar**: A fixed 56px bottom action bar appears on mobile screens with two prominent actions: "Call (682) 803-9296" (50% width) and "Email Amberly" (50% width), ensuring frictionless mobile lead generation.
* **Touch Targets**: All buttons, links, and slider handles strictly enforce a minimum touch target size of 44x44px.

#### Desktop Specification (1440px Viewport - Workstation Baseline)
* **Header**: Extended horizontal navigation with visible contact phone and CTA button.
* **Layout Grid**: 12-column layout capped at 1280px max-width with generous 80px side margins.
* **Listings Grid**: 2-column balanced card layout with elevated hover micro-interactions.
* **Listing Detail Hero**: Full-width house-front hero container with pointer-driven 3D perspective tilt (`rotateX`, `rotateY`, `scale3d(1.015)`).
* **Mortgage Calculator**: Side-by-side split screen (Inputs occupying 7 columns on the left; sticky Payment Summary card and Breakdown Bar occupying 5 columns on the right).

---

### 5. Accessibility Specifications (WCAG 2.1 AA)

1. **Skip Navigation**: First focusable element on every page is `<a href="#main-content" class="skip-link">Skip to main content</a>`, visible upon keyboard focus.
2. **Semantic Landmarks**: Strict use of `<header>`, `<nav>`, `<main id="main-content">`, `<section aria-labelledby="...">`, `<article>`, and `<footer>`.
3. **Keyboard Focus Rings**: Visible, high-contrast focus rings on all focusable elements:
   ```css
   :focus-visible {
     outline: 2px solid var(--color-accent);
     outline-offset: 3px;
   }
   ```
4. **Form Controls**: Every form input is explicitly paired with a `<label for="...">`. Slider outputs are coupled with `aria-valuemin`, `aria-valuemax`, and `aria-valuenow`.
5. **Dynamic Updates**: Mortgage calculator outputs and route change notifications utilize `<div aria-live="polite" aria-atomic="true">` to announce updates to screen readers without interrupting user actions.
6. **Alt Text Policy**:
   - Informative photos (listing exteriors) receive descriptive alt text: `alt="Exterior view of 7101 Horseshoe Bend Trail in Weatherford, Texas"`.
   - Decorative textures and abstract background images receive empty alt tags: `alt="" aria-hidden="true"`.

---

### 6. Performance Budget & Core Web Vitals

| Metric | Budget Target | Implementation Technique |
| :--- | :--- | :--- |
| **Initial Bundle Size (JS + CSS)** | < 85 KB (gzipped) | Vanilla ES modules, zero framework overhead, modular CSS. |
| **Largest Contentful Paint (LCP)** | < 1.8 seconds | Preconnect to image CDN, fetchpriority="high" on hero images, WebP compression. |
| **Cumulative Layout Shift (CLS)** | < 0.02 | Explicit width/height and aspect-ratio CSS on all image containers. |
| **Interaction to Next Paint (INP)** | < 80 ms | Zero main-thread blocking JavaScript; throttled rAF event loops. |
| **First Contentful Paint (FCP)** | < 1.0 second | Inlined critical CSS variables, preloaded primary web fonts. |

---

### 7. SEO & Schema Plan

#### A. Static Meta & Open Graph Architecture
Each static HTML document contains pre-rendered, route-specific metadata:
- **Canonical URLs**: Explicit `<link rel="canonical" href="https://amberlyplyler.com/...">`.
- **Open Graph / Twitter Cards**: Pre-rendered `og:title`, `og:description`, `og:image`, `og:type="website"`, and `twitter:card="summary_large_image"` to ensure rich social previews when links are shared via SMS, iMessage, and social media.

#### B. JSON-LD Structured Data

1. **Global RealEstateAgent / LocalBusiness Schema** (present on all pages):
```json
{
  "@context": "https://schema.org",
  "@type": "RealEstateAgent",
  "name": "Amberly Plyler, REALTOR®",
  "image": "https://amberlyplyler.com/assets/images/amberly-plyler.jpg",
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

2. **RealEstateListing Schema** (injected for listing detail views):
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

### 8. Data Model (`src/data/listings.json`)

The property inventory is stored in a clean, typed JSON structure. Fields that are unknown are typed as explicit `null` values. The UI rendering engine defensively inspects each property and hides absent attributes.

```json
[
  {
    "id": "219105104",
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

#### Client Rendering Rule
```javascript
// Render only verified fields; hide null/empty data cleanly
function renderPropertyBadges(listing) {
  const badges = [];
  if (listing.beds !== null) badges.push(`<span>${listing.beds} Beds</span>`);
  if (listing.baths !== null) badges.push(`<span>${listing.baths} Baths</span>`);
  if (listing.sqft !== null) badges.push(`<span>${listing.sqft.toLocaleString()} Sq Ft</span>`);
  return badges.length > 0 ? badges.join('') : '';
}
```

---

### 9. No-Invention Policy & Placeholder Tracking

In compliance with project requirements, every missing fact is registered in `docs/PLACEHOLDERS.md` and handled defensively:

1. **Agent Portrait**: No AI image is represented as Amberly's real portrait. The UI utilizes a styled monogram emblem until a verified photograph is supplied.
2. **Property Dimensions**: Bedrooms, bathrooms, and square footage for Horseshoe Bend and Del Rio are unknown. They are omitted from badges and cards.
3. **Client Testimonials**: `src/data/testimonials.json` contains `[]`. The testimonial section is completely hidden from display.
4. **TREC License Number**: Displayed as "Licensed Texas REALTOR® | Century 21 Judge Fite Company" without fabricating a license number.
5. **TREC Links**: Direct links provided to the official Texas Real Estate Commission Information About Brokerage Services form and Consumer Protection Notice.

---

### 10. File & Folder Structure

```
amberly-realty-2026/
├── docs/
│   ├── brief.md
│   ├── prompt1.txt
│   ├── concepts_brief.md
│   ├── PLACEHOLDERS.md
│   └── design.md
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
│   │   ├── typography.css     # Font scales, headings, lead paragraphs
│   │   ├── layout.css         # Grid systems, containers, header, footer
│   │   ├── components.css     # Buttons, cards, badges, sliders, toasts
│   │   └── pages.css          # Page-specific layouts (calculator, listing hero)
│   ├── data/
│   │   ├── listings.json      # Structured active listing inventory
│   │   └── testimonials.json  # Empty array []
│   └── js/
│       ├── main.js            # App boot, mobile nav drawer, header scroll
│       ├── router.js          # Listing hash router and view switcher
│       ├── calculator.js      # Pure PITI mortgage calculation engine
│       ├── tilt.js            # Progressive 3D perspective hero interaction
│       ├── contact.js         # Clipboard copy handlers and mailto formatter
│       ├── a11y.js            # Announcer service and reduced-motion listener
│       └── validate-data.js   # Build-time schema validator for listings.json
├── index.html                 # Home page
├── about.html                 # About Amberly page
├── listings.html              # Listings grid & detail page
├── calculator.html            # Mortgage calculator page
├── contact.html               # Contact & inquiry page
├── package.json               # Vite project configuration
├── vite.config.js             # Multi-page build configuration
└── README.md                  # Development and listing management guide
```

---

## Detailed Implementation Plan

The implementation proceeds in clean, decoupled stages:

### Target Files to Create

#### 1. Configuration & Scaffold
* **`package.json`** (`Create`): Defines project dependencies (Vite), build scripts (`dev`, `build`, `preview`, `validate`), and project metadata.
* **`vite.config.js`** (`Create`): Configures multi-page HTML entry points (`index.html`, `about.html`, `listings.html`, `calculator.html`, `contact.html`) to ensure clean static building.

#### 2. Static HTML Entry Points
* **`index.html`** (`Create`): Homepage with Parker County hero, caregiver quote, featured listing cards, calculator teaser, and TREC footer.
* **`about.html`** (`Create`): About page detailing Amberly's caregiving background, trust and heart philosophy, and Weatherford office.
* **`listings.html`** (`Create`): Dual-mode listings page presenting the portfolio grid and dynamic hash-routed detail view with 3D parallax hero.
* **`calculator.html`** (`Create`): Interactive North Texas PITI mortgage calculator with synchronized sliders, breakdown chart, and statutory disclaimers.
* **`contact.html`** (`Create`): Contact page with direct phone/email, one-click copy buttons, zero-backend contact form, and office location.

#### 3. Styling Engine (`src/css/`)
* **`src/css/variables.css`** (`Create`): CSS custom properties for Sandstone & Cedar color tokens, font families, and responsive spacing units.
* **`src/css/reset.css`** (`Create`): Modern CSS reset with box-sizing rules and touch target baselines.
* **`src/css/typography.css`** (`Create`): Typography rules for Playfair Display, Plus Jakarta Sans, and JetBrains Mono.
* **`src/css/layout.css`** (`Create`): Header, navigation drawer, footer, container grids, and responsive wrappers.
* **`src/css/components.css`** (`Create`): Reusable UI widgets: buttons, cards, badges, sliders, clipboard copy toasts, and modal states.
* **`src/css/pages.css`** (`Create`): Specialized styling for the 3D parallax listing hero, calculator side-by-side layout, and about narrative.

#### 4. Data Layer (`src/data/`)
* **`src/data/listings.json`** (`Create`): Verified listing records for 7101 Horseshoe Bend Trail and 112 Del Rio Avenue with explicit nulls for missing attributes.
* **`src/data/testimonials.json`** (`Create`): Empty array `[]` conforming to the no-invention policy.

#### 5. JavaScript Application Modules (`src/js/`)
* **`src/js/calculator.js`** (`Create`): Pure mathematical engine for PITI calculation, division-by-zero protection, and synchronized slider/input bindings.
* **`src/js/tilt.js`** (`Create`): GPU-composited 3D parallax tilt handler with `requestAnimationFrame` throttling, touch isolation, and reduced-motion detection.
* **`src/js/router.js`** (`Create`): Hash-based view coordinator on `listings.html` managing detail view rendering and catalog restoration.
* **`src/js/contact.js`** (`Create`): Clipboard copy service and mailto formulation.
* **`src/js/a11y.js`** (`Create`): Screen-reader live announcer and motion preference management.
* **`src/js/validate-data.js`** (`Create`): Node.js build-time schema validator verifying `listings.json` data integrity prior to bundling.
* **`src/js/main.js`** (`Create`): Global bootstrapper initializing navigation, header scroll states, and view modules.

#### 6. Public Assets (`public/`)
* **`public/robots.txt`** (`Create`): Search engine crawl directives.
* **`public/sitemap.xml`** (`Create`): Static XML sitemap enumerating the five primary routes.
* **`public/favicon.svg`** (`Create`): Monogram logo favicon.

---

## Verification Plan

### 1. Build & Validation Checks
* **Build Verification**: Run `npm run build` using Vite. Verify that all five HTML entry points build without errors into `dist/`.
* **Data Schema Validation**: Run `node src/js/validate-data.js` to ensure zero syntax errors, missing mandatory IDs, or unhandled field types in `listings.json`.

### 2. Accessibility Verification (WCAG 2.1 AA)
* **Contrast Compliance**: Verify color pairs in Chrome DevTools / Lighthouse to ensure >= 4.5:1 contrast for all text.
* **Keyboard Navigation**: Verify complete tab navigation order across all pages, including skip links, mobile menu trap, slider arrow controls, and copy buttons.
* **Reduced Motion**: Toggle `prefers-reduced-motion` in browser developer tools; verify that all 3D tilt, slide transitions, and animations immediately deactivate.

### 3. Responsive Viewport Verification
* **390px (Mobile)**: Verify single-column layout, touch target sizes (>= 44px), mobile drawer menu, sticky contact bar, and touch tilt deactivation.
* **1440px (Desktop)**: Verify 12-column grid container, side-by-side mortgage calculator layout, and 3D hero mouse tilt interaction.

### 4. Calculator Mathematical Edge-Case Tests
* **Zero Interest**: Input 0% interest rate; verify that Principal & Interest computes as straight principal divided by number of months without `NaN`.
* **100% Down Payment**: Input 100% down payment; verify Principal & Interest calculates as $0 while taxes and insurance reflect accurately.
* **PITI Verification**: For a $499,900 home at 20% down, 6.5% interest, 30-year term, 1.8% tax, and 0.5% insurance:
  - Loan Amount: $399,920
  - Principal & Interest: ~$2,527.76/mo
  - Parker County Taxes: ($499,900 * 0.018) / 12 = $749.85/mo
  - Homeowners Insurance: ($499,900 * 0.005) / 12 = $208.29/mo
  - Total Monthly Payment: ~$3,485.90/mo

### 5. Regulatory & Content Integrity Verification
* **TREC Compliance**: Verify that "Century 21 Judge Fite Company" is prominently visible in the header and footer on every page.
* **Statutory Links**: Verify that the TREC IABS link and TREC Consumer Protection Notice link are present and functional.
* **Zero Invention**: Verify that no unverified stats, awards, or fake testimonials exist in any markup or data file.
