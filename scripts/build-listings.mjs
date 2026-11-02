import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../');

const listingsPath = path.join(rootDir, 'src/data/listings.json');

console.log('🏗️ Generating static listing pages...');

if (!fs.existsSync(listingsPath)) {
  console.error(`❌ Cannot find ${listingsPath}`);
  process.exit(1);
}

const listings = JSON.parse(fs.readFileSync(listingsPath, 'utf8'));

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function generateListingHtml(listing) {
  const pageTitle = `${listing.priceFormatted} - ${listing.address}, ${listing.city} TX | Amberly Plyler Realty`;
  const metaDesc = `Residential property at ${listing.address} in ${listing.city}, TX. Listed at ${listing.priceFormatted}. Contact Amberly Plyler with Century 21 Judge Fite Company for private showings.`;
  const canonicalUrl = `https://amberlyplyler.com/listings/${listing.slug}/`;

  // JSON-LD Schemas
  const agentSchema = {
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
  };

  const residenceSchema = {
    "@context": "https://schema.org",
    "@type": "SingleFamilyResidence",
    "name": listing.address,
    "address": {
      "@type": "PostalAddress",
      "streetAddress": listing.address,
      "addressLocality": listing.city,
      "addressRegion": listing.state,
      "postalCode": listing.zip,
      "addressCountry": "US"
    },
    "offers": {
      "@type": "Offer",
      "price": listing.price.toString(),
      "priceCurrency": "USD",
      "availability": "https://schema.org/InStock"
    }
  };

  // Optional badge markup using Null-Suppression Principle
  const badgesHtml = [];
  if (listing.beds !== null && listing.beds !== undefined) {
    badgesHtml.push(`<span class="badge badge-outline">${listing.beds} Beds</span>`);
  }
  if (listing.baths !== null && listing.baths !== undefined) {
    badgesHtml.push(`<span class="badge badge-outline">${listing.baths} Baths</span>`);
  }
  if (listing.sqft !== null && listing.sqft !== undefined) {
    badgesHtml.push(`<span class="badge badge-outline">${Number(listing.sqft).toLocaleString()} Sq Ft</span>`);
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeHtml(metaDesc)}">
  <link rel="canonical" href="${canonicalUrl}">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">

  <!-- Open Graph / Social Scraping -->
  <meta property="og:type" content="website">
  <meta property="og:url" content="${canonicalUrl}">
  <meta property="og:title" content="${escapeHtml(pageTitle)}">
  <meta property="og:description" content="${escapeHtml(metaDesc)}">
  <meta property="og:image" content="${escapeHtml(listing.image)}">

  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(pageTitle)}">
  <meta name="twitter:description" content="${escapeHtml(metaDesc)}">
  <meta name="twitter:image" content="${escapeHtml(listing.image)}">

  <!-- JSON-LD Structured Data -->
  <script type="application/ld+json">
${JSON.stringify(agentSchema, null, 2)}
  </script>
  <script type="application/ld+json">
${JSON.stringify(residenceSchema, null, 2)}
  </script>
</head>
<body>
  <!-- Accessibility Skip Link -->
  <a href="#main-content" class="skip-link">Skip to main content</a>

  <!-- Header Navigation -->
  <header class="site-header">
    <div class="container header-inner">
      <a href="/" class="site-logo" aria-label="Amberly Plyler Realty - Home">
        <span class="logo-name">AMBERLY PLYLER</span>
        <span class="logo-sub">REALTOR® · Century 21 Judge Fite Company</span>
      </a>

      <nav class="desktop-nav" aria-label="Main Navigation">
        <a href="/" class="nav-link">Home</a>
        <a href="/listings.html" class="nav-link active">Properties</a>
        <a href="/about.html" class="nav-link">About</a>
        <a href="/calculator.html" class="nav-link">Calculator</a>
        <a href="/contact.html" class="nav-link">Contact</a>
      </nav>

      <div class="header-actions">
        <a href="tel:16828039296" class="header-phone-link" aria-label="Call Amberly at (682) 803-9296">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
          <span>(682) 803-9296</span>
        </a>
        <a href="/contact.html" class="btn btn-outline btn-sm">Inquire</a>
        <button type="button" class="mobile-toggle" id="mobile-menu-toggle" aria-label="Toggle navigation menu" aria-expanded="false" aria-controls="mobile-nav-menu">
          <span></span>
          <span></span>
          <span></span>
        </button>
      </div>
    </div>
  </header>

  <!-- Mobile Drawer -->
  <div class="mobile-drawer" id="mobile-nav-menu" role="dialog" aria-modal="true" aria-label="Mobile Navigation Menu" aria-hidden="true">
    <div class="drawer-panel">
      <div class="drawer-header">
        <div class="site-logo">
          <span class="logo-name">AMBERLY PLYLER</span>
          <span class="logo-sub">REALTOR® · C21 Judge Fite</span>
        </div>
        <button type="button" class="drawer-close btn-sm" aria-label="Close navigation menu">✕</button>
      </div>
      <nav class="drawer-links" aria-label="Mobile Navigation">
        <a href="/" class="drawer-link">Home</a>
        <a href="/listings.html" class="drawer-link active">Properties</a>
        <a href="/about.html" class="drawer-link">About Amberly</a>
        <a href="/calculator.html" class="drawer-link">Mortgage Calculator</a>
        <a href="/contact.html" class="drawer-link">Contact</a>
      </nav>
      <div class="drawer-footer">
        <a href="tel:16828039296" class="btn btn-primary btn-block drawer-call-btn">
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
          <span>Call (682) 803-9296</span>
        </a>
        <a href="/contact.html" class="btn btn-outline btn-block drawer-inquire-btn">
          <span>Inquire with Amberly</span>
        </a>
      </div>
    </div>
  </div>

  <!-- Main Content Landmark -->
  <main id="main-content" class="section">
    <div class="container">
      <!-- Breadcrumbs -->
      <nav class="breadcrumbs" aria-label="Breadcrumb">
        <a href="/">Home</a>
        <span>/</span>
        <a href="/listings.html">Properties</a>
        <span>/</span>
        <span aria-current="page">${escapeHtml(listing.address)}</span>
      </nav>

      <!-- House-Front Hero with 3D Parallax Depth -->
      <section aria-label="Property Hero Image" class="hero-depth-container">
        <div class="hero-depth-inner">
          <img
            class="hero-depth-image"
            src="${escapeHtml(listing.image)}"
            alt="Exterior view of ${escapeHtml(listing.address)} in ${escapeHtml(listing.city)}, Texas"
            referrerpolicy="no-referrer"
            loading="eager"
            fetchpriority="high"
            decoding="async"
            onerror="this.onerror=null; this.src='/listing-fallback.svg'; this.closest('.hero-depth-container').classList.add('is-fallback');"
          >
          <div class="hero-depth-vignette" aria-hidden="true"></div>
          <div class="hero-depth-badge">
            <div class="price tabular-nums">${escapeHtml(listing.priceFormatted)}</div>
            <div class="address">${escapeHtml(listing.address)}</div>
            <div class="city-state">${escapeHtml(listing.city)}, ${escapeHtml(listing.state)} ${escapeHtml(listing.zip)}</div>
          </div>
        </div>
      </section>

      <!-- Tasteful Photo Caption & Full Gallery Link -->
      <div class="hero-caption-bar">
        <span class="hero-caption-text">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>
          Photo: listing gallery image via Century 21
        </span>
        <a href="${escapeHtml(listing.c21Link)}" target="_blank" rel="noopener noreferrer" class="hero-c21-link">
          <span>View full listing and gallery on Century 21</span>
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
        </a>
      </div>

      <!-- 2-Column Detail Grid -->
      <div class="listing-detail-layout">
        <!-- Left Column: Specs & Embedded Calculator -->
        <div class="listing-main-content">
          <div class="eyebrow">${escapeHtml(listing.category)}</div>
          <h1 style="margin-bottom: var(--space-xs);">${escapeHtml(listing.address)}</h1>
          <p class="text-lead text-muted" style="margin-bottom: var(--space-lg);">
            ${escapeHtml(listing.city)}, Texas ${escapeHtml(listing.zip)} · Parker County
          </p>

          ${badgesHtml.length > 0 ? `<div style="display:flex; gap:0.5rem; margin-bottom:var(--space-lg);">${badgesHtml.join('')}</div>` : ''}

          <!-- Verified Property Specifications Table -->
          <h2 style="font-size: 1.45rem; margin-top: var(--space-xl); margin-bottom: var(--space-xs);">Property Summary</h2>
          <table class="listing-specs-table">
            <tbody>
              ${listing.status ? `<tr><th scope="row">Status</th><td><span class="badge badge-active">${escapeHtml(listing.status)}</span></td></tr>` : ''}
              <tr>
                <th scope="row">Property Type</th>
                <td>${escapeHtml(listing.category)}</td>
              </tr>
              <tr>
                <th scope="row">Offering Price</th>
                <td class="tabular-nums" style="font-weight:700; color:var(--color-accent-warm);">${escapeHtml(listing.priceFormatted)}</td>
              </tr>
              <tr>
                <th scope="row">Location</th>
                <td>${escapeHtml(listing.address)}, ${escapeHtml(listing.city)}, ${escapeHtml(listing.state)} ${escapeHtml(listing.zip)}</td>
              </tr>
              <tr>
                <th scope="row">MLS Verification</th>
                <td>
                  <a href="${escapeHtml(listing.c21Link)}" target="_blank" rel="noopener noreferrer" style="color:var(--color-accent); text-decoration:underline; font-weight:600; display:inline-flex; align-items:center; gap:4px;">
                    View Official Century 21 Property Sheet
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                  </a>
                </td>
              </tr>
            </tbody>
          </table>

          <!-- Content Policy Note regarding missing fields -->
          <div style="background-color:var(--color-surface); border:1px solid var(--color-border); border-radius:var(--radius-sm); padding:1.25rem; margin-bottom:var(--space-2xl);">
            <h3 style="font-size:1.1rem; margin-bottom:0.35rem; color:var(--color-ink);">Interested in Detailed Property Specifications or Private Showing?</h3>
            <p class="text-sm text-muted" style="margin-bottom:0.75rem;">
              Complete property specifications, boundary surveys, and private viewing times are coordinated directly with Amberly Plyler.
            </p>
            <div style="display:flex; flex-wrap:wrap; gap:var(--space-sm);">
              <a href="/contact.html?property=${encodeURIComponent(listing.address)}" class="btn btn-primary btn-sm">Request Private Showing</a>
              <button type="button" class="btn btn-outline btn-sm" data-copy-text="${escapeHtml(listing.address)}, ${escapeHtml(listing.city)} TX (${listing.priceFormatted})" data-copy-label="Property address copied!">Copy Address</button>
            </div>
          </div>

          <!-- Embedded Payment Estimator -->
          <div data-calculator-root data-initial-price="${listing.price}" class="calc-inputs-card" style="margin-top:var(--space-2xl);">
            <div class="eyebrow eyebrow-warm">Financial Estimator</div>
            <h2 style="font-size: 1.5rem; margin-bottom: var(--space-xs);">Monthly Payment Estimate</h2>
            <p class="text-sm text-muted" style="margin-bottom: var(--space-lg);">
              Model your estimated payment for ${escapeHtml(listing.address)}. All tax and insurance assumptions are customizable regional estimates.
            </p>

            <div class="calc-form-grid-2">
              <!-- Price Input (Synchronized) -->
              <div class="form-group">
                <label for="calc-price-text" class="form-label">
                  <span>Home Price</span>
                </label>
                <div class="form-input-affix-wrapper">
                  <span class="form-input-prefix">$</span>
                  <input type="number" id="calc-price-text" class="form-input form-input-with-prefix tabular-nums" value="${listing.price}" min="50000" max="2000000" step="1000">
                </div>
                <div class="range-slider-wrap">
                  <input type="range" id="calc-price-range" min="50000" max="2000000" step="1000" value="${listing.price}" aria-label="Home price slider">
                </div>
              </div>

              <!-- Down Payment Input -->
              <div class="form-group">
                <label for="calc-down-text" class="form-label">
                  <span>Down Payment</span>
                  <span id="calc-down-display" class="tabular-nums" style="font-weight:700; color:var(--color-accent);">$99,980</span>
                </label>
                <div class="form-input-affix-wrapper">
                  <input type="number" id="calc-down-text" class="form-input form-input-with-suffix tabular-nums" value="20" min="0" max="100" step="1">
                  <span class="form-input-suffix">%</span>
                </div>
                <div class="range-slider-wrap">
                  <input type="range" id="calc-down-range" min="0" max="100" step="1" value="20" aria-label="Down payment percentage slider">
                </div>
              </div>
            </div>

            <!-- Loan Term Selector -->
            <div class="form-group">
              <label class="form-label"><span>Loan Term</span></label>
              <div class="segmented-group">
                <button type="button" class="segmented-btn active" data-term="30">30 Years</button>
                <button type="button" class="segmented-btn" data-term="20">20 Years</button>
                <button type="button" class="segmented-btn" data-term="15">15 Years</button>
              </div>
            </div>

            <div class="calc-form-grid-3">
              <!-- Interest Rate (Editable Estimate) -->
              <div class="form-group">
                <label for="calc-rate-text" class="form-label">
                  <span>Interest Rate</span>
                </label>
                <div class="form-input-affix-wrapper">
                  <input type="number" id="calc-rate-text" class="form-input form-input-with-suffix tabular-nums" value="6.50" min="0" max="15" step="0.05">
                  <span class="form-input-suffix">%</span>
                </div>
                <div class="form-helper-text">Editable market baseline</div>
              </div>

              <!-- Property Tax Rate (Editable Estimate) -->
              <div class="form-group">
                <label for="calc-tax-text" class="form-label">
                  <span>Estimated Tax Rate</span>
                </label>
                <div class="form-input-affix-wrapper">
                  <input type="number" id="calc-tax-text" class="form-input form-input-with-suffix tabular-nums" value="1.80" min="0" max="5" step="0.05">
                  <span class="form-input-suffix">%</span>
                </div>
                <div class="form-helper-text">Editable estimate (1.80%)</div>
              </div>

              <!-- Home Insurance Rate (Editable Estimate) -->
              <div class="form-group">
                <label for="calc-ins-text" class="form-label">
                  <span>Estimated Insurance</span>
                </label>
                <div class="form-input-affix-wrapper">
                  <input type="number" id="calc-ins-text" class="form-input form-input-with-suffix tabular-nums" value="0.50" min="0" max="3" step="0.05">
                  <span class="form-input-suffix">%</span>
                </div>
                <div class="form-helper-text">Editable estimate (0.50%)</div>
              </div>
            </div>

            <!-- Monthly Payment Results & Live Region -->
            <div style="margin-top:var(--space-md); padding:var(--space-md); background-color:var(--color-surface); border-radius:var(--radius-sm); border:1px solid var(--color-border);">
              <div style="display:flex; justify-content:space-between; align-items:baseline; margin-bottom:var(--space-sm);">
                <span style="font-weight:700; text-transform:uppercase; font-size:0.8rem; letter-spacing:0.08em; color:var(--color-ink-muted);">Estimated Total Payment:</span>
                <span id="calc-out-total" class="tabular-nums" style="font-family:var(--font-display); font-size:1.85rem; font-weight:700; color:var(--color-accent);">$0</span>
              </div>

              <!-- Visual Breakdown Bar -->
              <div class="calc-breakdown-bar" style="margin-bottom:var(--space-sm);">
                <div id="bar-segment-pi" class="bar-segment-pi" style="width: 72%;"></div>
                <div id="bar-segment-tax" class="bar-segment-tax" style="width: 22%;"></div>
                <div id="bar-segment-ins" class="bar-segment-ins" style="width: 6%;"></div>
              </div>

              <div style="display:flex; justify-content:space-between; font-size:0.85rem; color:var(--color-ink-muted);">
                <span>P&I: <strong id="calc-out-pi" class="tabular-nums" style="color:var(--color-ink);">$0</strong></span>
                <span>Taxes: <strong id="calc-out-tax" class="tabular-nums" style="color:var(--color-ink);">$0</strong></span>
                <span>Insurance: <strong id="calc-out-ins" class="tabular-nums" style="color:var(--color-ink);">$0</strong></span>
              </div>
            </div>

            <!-- Screen Reader Live Region -->
            <div id="calc-live-region" class="sr-only" aria-live="polite" aria-atomic="true"></div>

            <div class="credit-disclaimer-box">
              <strong>Statutory Disclosure:</strong> Informational estimate only. Not a commitment to lend or offer of credit. Actual rates, fees, taxes, and monthly obligations vary based on underwriting, credit evaluation, and Parker County appraisal district tax assessments.
            </div>
          </div>
        </div>

        <!-- Right Column: Sticky Showing Inquiry Card -->
        <aside class="showing-card" aria-label="Showing Inquiry Card">
          <div class="showing-agent-info">
            <img src="/src/assets/images/amberly-headshot-placeholder.svg" alt="Amberly Plyler Monogram Avatar" class="showing-agent-avatar" width="60" height="60">
            <div>
              <div style="font-family:var(--font-display); font-size:1.15rem; font-weight:700; color:var(--color-ink);">Amberly Plyler</div>
              <div style="font-size:0.8rem; font-weight:600; color:var(--color-accent); text-transform:uppercase; letter-spacing:0.06em;">REALTOR®</div>
              <div style="font-size:0.75rem; color:var(--color-ink-muted);">Century 21 Judge Fite Company</div>
            </div>
          </div>

          <div style="margin-bottom:var(--space-lg);">
            <div style="font-size:0.82rem; font-weight:700; text-transform:uppercase; letter-spacing:0.08em; color:var(--color-ink-muted); margin-bottom:0.25rem;">Direct Line</div>
            <a href="tel:16828039296" style="font-family:var(--font-mono); font-size:1.1rem; font-weight:600; color:var(--color-accent); display:block; margin-bottom:0.5rem;">(682) 803-9296</a>
            <div style="font-size:0.78rem; color:var(--color-ink-muted);">Office: (817) 596-9446</div>
          </div>

          <div style="display:flex; flex-direction:column; gap:var(--space-sm); margin-bottom:var(--space-lg);">
            <a href="tel:16828039296" class="btn btn-primary btn-block">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
              Call for Private Showing
            </a>
            <a href="mailto:amberlyplyler@judgefite.com?subject=Private%20Showing%20Request%3A%20${encodeURIComponent(listing.address)}&body=Hello%20Amberly%2C%0A%0AI%20am%20interested%20in%20arranging%20a%20showing%20for%20${encodeURIComponent(listing.address)}%20(${encodeURIComponent(listing.priceFormatted)})%20in%20${encodeURIComponent(listing.city)}%2C%20TX.%0A%0APlease%20contact%20me%20at%20your%20earliest%20convenience." class="btn btn-warm btn-block">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
              Email Showing Request
            </a>
            <button type="button" class="btn btn-outline btn-block" data-copy-text="${escapeHtml(listing.address)}, ${escapeHtml(listing.city)} TX ${escapeHtml(listing.zip)} - Listed at ${escapeHtml(listing.priceFormatted)}" data-copy-label="Listing details copied!">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
              Copy Property Details
            </button>
          </div>

          <div style="font-size:0.8rem; color:var(--color-ink-muted); line-height:1.45; border-top:1px solid var(--color-border); padding-top:var(--space-md);">
            <strong>Office:</strong> 1880 Santa Fe Drive, Suite 100, Weatherford, TX 76086.<br>
            Licensed Texas REALTOR® affiliated with Century 21 Judge Fite Company.
          </div>
        </aside>
      </div>
    </div>
  </main>

  <!-- Sticky Mobile Action Bar -->
  <aside class="mobile-action-bar" aria-label="Quick Actions">
    <div class="mobile-action-bar-inner">
      <a href="tel:16828039296" class="mobile-action-item">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
        <span>(682) 803-9296</span>
      </a>
      <a href="mailto:amberlyplyler@judgefite.com?subject=Inquiry%20for%20${encodeURIComponent(listing.address)}" class="mobile-action-item">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
        <span>Email Amberly</span>
      </a>
    </div>
  </aside>

  <!-- Site Footer -->
  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div class="footer-brand">
          <div class="site-logo">
            <span class="logo-name">AMBERLY PLYLER</span>
            <span class="logo-sub">Century 21 Judge Fite Company</span>
          </div>
          <p>
            Serving Weatherford, Aledo, Benbrook, and Parker County with heart and trusted guidance. Former caregiver turned REALTOR®, dedicated to protecting your family's dreams.
          </p>
        </div>

        <div>
          <div class="footer-heading">Quick Links</div>
          <div class="footer-links-list">
            <a href="/">Home</a>
            <a href="/listings.html">Properties</a>
            <a href="/about.html">About Amberly</a>
            <a href="/calculator.html">Mortgage Calculator</a>
            <a href="/contact.html">Contact</a>
          </div>
        </div>

        <div>
          <div class="footer-heading">Contact Details</div>
          <div class="footer-links-list">
            <div class="footer-contact-item">
              <a href="tel:16828039296">Direct: (682) 803-9296</a>
            </div>
            <div class="footer-contact-item">
              <a href="tel:18175969446">Office: (817) 596-9446</a>
            </div>
            <div class="footer-contact-item">
              <a href="mailto:amberlyplyler@judgefite.com">amberlyplyler@judgefite.com</a>
            </div>
            <div class="footer-contact-item">
              <a href="https://www.facebook.com/amberly.plyler.2025" target="_blank" rel="noopener noreferrer">Facebook Profile</a>
            </div>
          </div>
        </div>

        <div>
          <div class="footer-heading">Office Location</div>
          <address style="font-style:normal; font-size:0.9rem; color:var(--color-ink-muted); line-height:1.6;">
            Century 21 Judge Fite Company<br>
            1880 Santa Fe Drive, Suite 100<br>
            Weatherford, TX 76086
          </address>
        </div>
      </div>

      <!-- Regulatory Disclosures & TREC Notices -->
      <div class="footer-regulatory">
        <div class="footer-brokerage">
          <span class="equal-housing-badge">
            <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 48 48" fill="currentColor" aria-hidden="true"><path d="M24 4 L4 20 L8 20 L8 42 L40 42 L40 20 L44 20 Z M24 9.5 L36 19.5 L36 38 L12 38 L12 19.5 Z"/><rect x="17" y="24" width="14" height="3.5" rx="1"/><rect x="17" y="30.5" width="14" height="3.5" rx="1"/></svg>
            Equal Housing Opportunity
          </span>
          <span>·</span>
          <span>Century 21 Judge Fite Company Brokerage Attribution</span>
          <span>·</span>
          <!-- TREC License #[Pending] per docs/PLACEHOLDERS.md -->
          <span>Licensed Texas REALTOR®</span>
        </div>

        <div class="footer-legal-links">
          <a href="https://www.trec.texas.gov/sites/default/files/pdf-forms/IABS%201-0.pdf" target="_blank" rel="noopener noreferrer">Texas Real Estate Commission Information About Brokerage Services</a>
          <span>·</span>
          <a href="https://www.trec.texas.gov/forms/consumer-protection-notice" target="_blank" rel="noopener noreferrer">TREC Consumer Protection Notice</a>
        </div>
      </div>
    </div>
  </footer>

  <script type="module" src="/src/js/main.js"></script>
</body>
</html>
`;
}

for (const listing of listings) {
  const dirPath = path.join(rootDir, 'listings', listing.slug);
  fs.mkdirSync(dirPath, { recursive: true });
  const filePath = path.join(dirPath, 'index.html');
  const html = generateListingHtml(listing);
  fs.writeFileSync(filePath, html, 'utf8');
  console.log(`✅ Generated: /listings/${listing.slug}/index.html`);
}

console.log('✨ All static listing pages built successfully.');
