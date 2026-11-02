# Amberly Plyler Realty Website (2026)

A static multi-page website engineered for **Amberly Plyler**, licensed Texas REALTOR® with **Century 21 Judge Fite Company** in Weatherford, Parker County, Texas.

Designed with the **"Parker County Mineral & Cedar"** visual identity—pairing warm variable typography (`Fraunces` display serif and `Plus Jakarta Sans`) with deep architectural limestone and cedar tones. Operates with zero runtime backend servers, zero databases, zero external API keys, and local JSON-driven inventory.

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
Runs the static listing page generator and starts the Vite development server with hot module replacement (HMR).

### 3. Build for Production
```bash
npm run build
```
Executes the full static site generation pipeline:
1. Validates `src/data/listings.json` and `src/data/testimonials.json` schema (`src/js/validate-data.js`).
2. Generates physical static HTML pages for each active listing at `/listings/<slug>/index.html` with hardcoded `<title>`, canonical `<link>`, Open Graph tags, and `SingleFamilyResidence` JSON-LD schema (`scripts/build-listings.mjs`).
3. Bundles optimized HTML, CSS, JavaScript, self-hosted fonts, and WebP assets into the `dist/` directory via Vite/Rollup.

### 4. Preview Production Build
```bash
npm run preview
```
Spins up a lightweight local web server serving the contents of the `dist/` folder.

### 5. Validate Data Only
```bash
npm run validate
```
Checks property records in `src/data/listings.json` for missing required fields, slug uniqueness, and URL formatting.

---

## How to Add or Update a Listing

All property records are managed in [`src/data/listings.json`](file:///C:/Users/gagee/.gemini/antigravity/scratch/amberly-realty-2026/src/data/listings.json).

### Step 1: Open `src/data/listings.json`
Add a new object to the array following this exact schema:

```json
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
  "status": null,
  "image": "https://i16.moxi.onl/img-pr-002191/ntr/09a9b02ef1b5941d420ddcb812549728fab784ba/0_3_gallery.jpg",
  "c21Link": "https://amberlyplyler.sites.c21.homes/listing/TX/Weatherford/7101-Horseshoe-Bend-Trail-76087/219105104",
  "beds": null,
  "baths": null,
  "sqft": null,
  "description": null,
  "features": []
}
```

### Step 2: Schema Field Guidelines
| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | String | Unique MLS or listing identifier. |
| `slug` | String | URL-safe lowercase slug (e.g., `7101-horseshoe-bend-trail`). Used for generating `/listings/<slug>/index.html`. |
| `address` | String | Street address (e.g., `7101 Horseshoe Bend Trail`). |
| `city` | String | City name (e.g., `Weatherford`, `Benbrook`, `Aledo`). |
| `state` | String | Two-letter state code (`TX`). |
| `zip` | String | 5-digit ZIP code. |
| `price` | Number | Numeric purchase price without commas or dollar sign (e.g. `499900`). Used for calculator pre-filling. |
| `priceFormatted` | String | Display price with formatting (e.g. `$499,900`). |
| `category` | String | Property category (e.g., `Residential`, `Land`, `Commercial`). |
| `status` | String or `null` | Optional listing status (e.g., `Active`, `Under Contract`, `Sold`). If unknown, set strictly to `null`. A status badge is rendered only when set. |
| `image` | String | High-resolution exterior hero photo URL. |
| `c21Link` | String | Link to the official Century 21 property sheet. |
| `beds` | Number or `null` | Bedrooms count. If unknown, set strictly to `null`. |
| `baths` | Number or `null` | Bathrooms count. If unknown, set strictly to `null`. |
| `sqft` | Number or `null` | Square footage. If unknown, set strictly to `null`. |

> [!IMPORTANT]
> **Strict Null-Suppression Policy**:
> If `beds`, `baths`, or `sqft` are unknown, keep them as `null`. The site automatically suppresses empty stat badges so no fabricated dimensions or awkward blank pills are rendered.

### Step 3: Run Build
```bash
npm run build
```
The generator script automatically creates the static page at `dist/listings/<slug>/index.html` with pre-rendered `<title>`, Open Graph tags for iMessage/Facebook sharing, and `SingleFamilyResidence` JSON-LD schema.

---

## Architecture & Technical Features

- **Multi-Page Static Site (MPA)**: Discrete static entry points (`/index.html`, `/about.html`, `/listings.html`, `/calculator.html`, `/contact.html`, and `/listings/<slug>/index.html`).
- **Static Social Unfurls**: Every listing page contains pre-rendered Open Graph meta tags and JSON-LD directly in the raw HTML payload, ensuring rich previews when shared via SMS, iMessage, and social networks without executing JavaScript.
- **Aspect-Ratio-Resilient 3D Hero Parallax Tilt**: GPU-accelerated perspective tilt clamped to `±4.0deg` with internal `scale(1.08)` bleed buffer, touch isolation, automatic `onerror` graceful fallback to `listing-fallback.svg`, and dynamic `prefers-reduced-motion` unbinding.
- **North Texas PITI Mortgage Calculator**: In-browser calculation engine modeling Principal & Interest, Estimated Property Taxes (1.80% default), and Estimated Homeowners Insurance (0.50% default). All assumptions are labeled as editable estimates with statutory credit disclaimers and `aria-live="polite"` screen reader support.
- **Zero-Backend Validated Contact**: Client-side validation generating formatted `mailto:` links paired with a single-click clipboard-copy fallback and toast notifications.
- **Accessibility (WCAG 2.1 AA)**: Keyboard skip-link, semantic landmarks, high-contrast focus rings, accessible 44px touch targets, and contrast ratios exceeding 6:1 across all text tokens.
- **Self-Hosted Typography**: Variable display serif `Fraunces`, modern body sans `Plus Jakarta Sans`, and tabular figures `JetBrains Mono` self-hosted via `@fontsource` packages.
- **Regulatory Disclosures**: Prominent Century 21 Judge Fite Company brokerage branding, Equal Housing Opportunity badge, TREC Information About Brokerage Services (IABS) link, and TREC Consumer Protection Notice link on every page.

---

## Verified Contact & Brokerage Information

- **Agent**: Amberly Plyler, REALTOR®
- **Brokerage**: Century 21 Judge Fite Company
- **Office Address**: 1880 Santa Fe Drive, Suite 100, Weatherford, TX 76086
- **Direct Phone**: (682) 803-9296
- **Office Phone**: (817) 596-9446
- **Direct Email**: amberlyplyler@judgefite.com
- **Facebook**: [facebook.com/amberly.plyler.2025](https://www.facebook.com/amberly.plyler.2025)
