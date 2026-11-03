import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../');

const listingsPath = path.join(rootDir, 'src/data/listings.json');
const testimonialsPath = path.join(rootDir, 'src/data/testimonials.json');
const reviewsMetaPath = path.join(rootDir, 'src/data/reviews-meta.json');
const listingsDir = path.join(rootDir, 'listings');
const indexPath = path.join(rootDir, 'index.html');
const aboutPath = path.join(rootDir, 'about.html');
const listingsCatalogPath = path.join(rootDir, 'listings.html');

console.log('🏗️ Generating static listing pages and injecting live data...');

if (!fs.existsSync(listingsPath)) {
  console.error(`❌ Cannot find ${listingsPath}`);
  process.exit(1);
}

const listings = JSON.parse(fs.readFileSync(listingsPath, 'utf8'));

let testimonials = [];
if (fs.existsSync(testimonialsPath)) {
  try {
    testimonials = JSON.parse(fs.readFileSync(testimonialsPath, 'utf8'));
  } catch (e) {
    console.warn('⚠️ Could not parse testimonials.json:', e.message);
  }
}

let reviewsMeta = null;
if (fs.existsSync(reviewsMetaPath)) {
  try {
    reviewsMeta = JSON.parse(fs.readFileSync(reviewsMetaPath, 'utf8'));
  } catch (e) {
    console.warn('⚠️ Could not parse reviews-meta.json:', e.message);
  }
}

// 1. Reconcile and prune stale listing directories on disk
if (fs.existsSync(listingsDir)) {
  const activeSlugs = new Set(listings.map((l) => l.slug));
  const existingDirs = fs.readdirSync(listingsDir, { withFileTypes: true });

  for (const entry of existingDirs) {
    if (entry.isDirectory() && !activeSlugs.has(entry.name)) {
      const stalePath = path.join(listingsDir, entry.name);
      console.log(`🧹 Pruning stale listing directory: ${stalePath}`);
      fs.rmSync(stalePath, { recursive: true, force: true });
    }
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function renderListingCard(listing) {
  const heroPhoto = (listing.photos && listing.photos[listing.heroIndex]) || (listing.photos && listing.photos[0]) || {
    galleryUrl: '/listing-fallback.svg',
    width: 600,
    height: 400
  };

  const badges = [];
  if (listing.bedrooms) {
    badges.push(`<span class="badge badge-outline">${listing.bedrooms} Beds</span>`);
  }
  if (listing.bathrooms) {
    badges.push(`<span class="badge badge-outline">${listing.bathrooms} Baths</span>`);
  }
  if (listing.sqft) {
    badges.push(`<span class="badge badge-outline">${listing.sqft.toLocaleString()} Sq Ft</span>`);
  }

  const snippet = escapeHtml((listing.description || '').slice(0, 150));

  return `          <article class="listing-card">
            <div class="listing-card-media">
              <img
                src="${escapeHtml(heroPhoto.galleryUrl)}"
                alt="Exterior view of ${escapeHtml(listing.address)} in ${escapeHtml(listing.city)}, Texas"
                class="listing-card-img"
                loading="lazy"
                decoding="async"
                width="${heroPhoto.width || 600}"
                height="${heroPhoto.height || 400}"
                referrerpolicy="no-referrer"
                onerror="this.onerror=null; this.src='/listing-fallback.svg';"
              >
              ${listing.priceReduced ? `<span class="badge badge-warm listing-card-badge">Price Reduced</span>` : ''}
            </div>
            <div class="listing-card-body">
              <div class="listing-card-price tabular-nums">${escapeHtml(listing.priceFormatted)}</div>
              <h3 class="listing-card-address">${escapeHtml(listing.address)}</h3>
              <div class="listing-card-location">${escapeHtml(listing.city)}, ${escapeHtml(listing.state)} ${escapeHtml(listing.zip)} · ${escapeHtml(listing.county)}</div>
              ${badges.length > 0 ? `<div style="display:flex; gap:0.4rem; margin:var(--space-xs) 0 var(--space-sm); flex-wrap:wrap;">${badges.join('')}</div>` : ''}
              <p class="text-sm text-muted" style="margin-bottom:var(--space-md); display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden;">
                ${snippet}...
              </p>
              <div class="listing-card-footer">
                <span class="badge badge-outline">${escapeHtml(listing.propertyType || listing.category || 'Residential')}</span>
                <a href="/listings/${listing.slug}/" class="listing-card-link-text">
                  <span>View Details</span>
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
                </a>
              </div>
            </div>
          </article>`;
}

function renderPortfolioStats(listingsList) {
  const count = listingsList.length;
  const countText = count > 0 ? `${count} Active ${count === 1 ? 'Property' : 'Properties'}` : 'Currently Updating Portfolio';

  const prices = listingsList.map((l) => l.price).filter((p) => typeof p === 'number' && p > 0);
  let priceRangeText = '';
  if (prices.length > 0) {
    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    priceRangeText = minPrice === maxPrice
      ? `$${minPrice.toLocaleString('en-US')}`
      : `$${minPrice.toLocaleString('en-US')} – $${maxPrice.toLocaleString('en-US')}`;
  }

  return `        <div class="portfolio-stats-bar">
          <div class="stat-item">
            <div style="font-family:var(--font-mono); font-size:1.4rem; font-weight:700; color:var(--color-accent);">${countText}</div>
            <div style="font-size:0.8rem; text-transform:uppercase; letter-spacing:0.08em; color:var(--color-ink-muted);">Portfolio Status</div>
          </div>
          ${priceRangeText ? `
          <div class="stat-item">
            <div style="font-family:var(--font-mono); font-size:1.4rem; font-weight:700; color:var(--color-ink);">${priceRangeText}</div>
            <div style="font-size:0.8rem; text-transform:uppercase; letter-spacing:0.08em; color:var(--color-ink-muted);">Price Range</div>
          </div>
          ` : ''}
          <div class="stat-item">
            <div style="font-family:var(--font-display); font-size:1.4rem; font-weight:700; color:var(--color-ink);">Parker County &amp; Greater DFW</div>
            <div style="font-size:0.8rem; text-transform:uppercase; letter-spacing:0.08em; color:var(--color-ink-muted);">Regional Focus</div>
          </div>
        </div>`;
}

function formatReviewDateUtc(isoDate) {
  const d = new Date(isoDate);
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  return `${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

const floorplansDir = path.join(rootDir, 'src/data/floorplans');

/**
 * Interactive 3D floor plan section. Data lives in src/data/floorplans/<id>.json
 * (hand-curated trace; the listing sync never touches it). Listings without a
 * plan file, or whose gallery no longer has the plan photo, get no section.
 */
function loadFloorplan(listing) {
  const file = path.join(floorplansDir, `${listing.id}.json`);
  if (!fs.existsSync(file)) return null;
  try {
    const plan = JSON.parse(fs.readFileSync(file, 'utf8'));
    const photo = (listing.photos || [])[plan.source.photoIndex];
    if (!photo) {
      console.warn(`Floor plan for ${listing.id}: photo index ${plan.source.photoIndex} not in gallery, skipping.`);
      return null;
    }
    const want = String(plan.source.rawUrl).match(/\/(\d+_\d+)_raw\.jpg/);
    if (want && !String(photo.fullUrl).includes(`/${want[1]}_`)) {
      console.warn(`Floor plan for ${listing.id}: gallery photo ${plan.source.photoIndex} changed since it was traced. Re-check src/data/floorplans/${listing.id}.json.`);
    }
    return plan;
  } catch (e) {
    console.warn(`Floor plan for ${listing.id} unreadable: ${e.message}`);
    return null;
  }
}

function renderFloorplanSection(listing) {
  const plan = loadFloorplan(listing);
  if (!plan) return '';
  const rooms = plan.floors.reduce((n, f) => n + (f.rooms || []).filter((r) => r.label !== 'Open to below').length, 0);
  const multi = plan.floors.length > 1;
  const hasFurniture = plan.floors.some((f) => (f.furniture || []).length > 0);
  const floorButtons = multi
    ? `<div class="fp3d-seg" role="group" aria-label="Floor">
            <button type="button" class="fp3d-btn" data-floor="all" data-needs-3d aria-pressed="true" aria-label="All floors">All</button>
            ${plan.floors.map((f) => `<button type="button" class="fp3d-btn" data-floor="${escapeHtml(f.id)}" data-needs-3d aria-pressed="false" aria-label="${escapeHtml(f.name)}">${escapeHtml(String(f.name).replace(/\s*floor$/i, ''))}</button>`).join('\n            ')}
          </div>`
    : '';
  const icon = (paths) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths}</svg>`;
  return `
          <!-- Interactive 3D floor plan -->
          <section class="floorplan-section" id="floor-plan-3d" aria-labelledby="floor-plan-3d-heading">
            <h2 id="floor-plan-3d-heading" style="font-size: 1.45rem; margin-top: var(--space-2xl); margin-bottom: var(--space-xs);">Floor Plan in 3D</h2>
            <p class="text-sm text-muted">Drag to turn, pinch to zoom, and tap a room for its size. Walls are traced from the published floor plan; room sizes are the printed ones.</p>
            <div class="fp3d" data-plan-id="${escapeHtml(String(listing.id))}" data-mode="2d">
              <div class="fp3d-toolbar" role="toolbar" aria-label="Floor plan view controls">
                <div class="fp3d-seg" role="group" aria-label="View">
                  <button type="button" class="fp3d-btn" data-mode="3d" aria-pressed="false" aria-label="3D model">3D</button>
                  <button type="button" class="fp3d-btn" data-mode="2d" aria-pressed="true" aria-label="Original plan image">Plan</button>
                </div>
                ${floorButtons}
                <div class="fp3d-icons" role="group" aria-label="Model controls">
                  <button type="button" class="fp3d-icon" data-action="rotate" data-needs-3d aria-pressed="false" aria-label="Auto-rotate" title="Auto-rotate">${icon('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>')}</button>
                  <button type="button" class="fp3d-icon" data-action="labels" data-needs-3d aria-pressed="false" aria-label="Room names on the floor" title="Room names">${icon('<path d="M5 7V4h14v3"/><path d="M12 4v16"/><path d="M9 20h6"/>')}</button>
                  ${hasFurniture ? `<button type="button" class="fp3d-icon" data-action="furnish" data-needs-3d aria-pressed="false" aria-label="Show illustrative furniture" title="Furnish">${icon('<path d="M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3"/><path d="M3 14a2 2 0 0 1 4 0v1h10v-1a2 2 0 0 1 4 0v4H3z"/><path d="M6 18v2M18 18v2"/>')}</button>` : ''}
                  <button type="button" class="fp3d-icon" data-action="reset" data-needs-3d aria-label="Reset view" title="Reset view">${icon('<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>')}</button>
                </div>
              </div>
              <div class="fp3d-stage">
                <img class="fp3d-image" src="${escapeHtml(plan.source.rawUrl)}" width="${plan.source.width}" height="${plan.source.height}" loading="lazy" alt="Floor plan of ${escapeHtml(listing.address)} with ${rooms} labelled rooms and their dimensions">
                <div class="fp3d-canvas" hidden tabindex="0" role="group" aria-label="Interactive 3D model of the floor plan, ${rooms} rooms. Drag to rotate. Arrow keys move the view, plus and minus zoom."></div>
                <div class="fp3d-zoom">
                  <button type="button" class="fp3d-zoom-btn" data-action="zoom-in" data-needs-3d aria-label="Zoom in">+</button>
                  <button type="button" class="fp3d-zoom-btn" data-action="zoom-out" data-needs-3d aria-label="Zoom out">&minus;</button>
                </div>
                <p class="fp3d-status" role="status" hidden></p>
              </div>
              <div class="fp3d-chip" data-active="0">
                <div class="fp3d-chip-text" role="status" aria-live="polite"><span class="fp3d-chip-name">Tap a room for its name and size</span><span class="fp3d-chip-dims" hidden></span></div>
                <div class="fp3d-chip-nav">
                  <button type="button" data-action="room-prev" data-needs-3d aria-label="Previous room">&lsaquo;</button>
                  <button type="button" data-action="room-next" data-needs-3d aria-label="Next room">&rsaquo;</button>
                </div>
              </div>
              <p class="fp3d-note" hidden>Furniture is illustrative only and does not show what the home contains.</p>
              <p class="fp3d-credit text-sm text-muted">${escapeHtml(plan.source.credit)} The 3D model is an approximation and not a survey; walls are shown cut away at about 5&nbsp;ft so every room stays visible.</p>
            </div>
          </section>
`;
}

function renderStarSvg() {
  return `<svg class="review-star-icon" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="#D4A017" stroke="#D4A017" stroke-width="1" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
}

function renderReviewCard(review, idx, variant = 'grid') {
  const text = String(review.text || '').replace(/\r\n/g, '\n').trim();
  const starCount = review.stars || 5;
  const starsHtml = Array.from({ length: starCount }, renderStarSvg).join('');
  const sideLabel = escapeHtml(review.side || 'Client') + ' review';
  const dateFormatted = formatReviewDateUtc(review.date);
  const quoteId = 'review-quote-' + idx;
  const isFeatured = variant === 'featured';

  return '          <article class="review-card' + (isFeatured ? ' review-card-featured' : '') + '"' + (isFeatured ? '' : ' data-review-clamp') + '>\n' +
    '            <div class="review-card-header">\n' +
    '              <div class="review-stars" role="img" aria-label="' + starCount + ' out of 5 stars">' + starsHtml + '</div>\n' +
    '              <span class="review-side-chip">' + sideLabel + '</span>\n' +
    '            </div>\n' +
    '            <blockquote class="review-quote">\n' +
    '              <p id="' + quoteId + '" class="review-text">' + escapeHtml(text) + '</p>\n' +
    '            </blockquote>\n' +
    (isFeatured ? '' : '            <button type="button" class="review-toggle" aria-expanded="false" aria-controls="' + quoteId + '" hidden>Read more</button>\n') +
    '            <footer class="review-card-footer">\n' +
    '              <cite class="review-author-name">' + escapeHtml(review.name) + '</cite>\n' +
    '              <div class="review-meta-line"><time class="review-date" datetime="' + escapeHtml(review.date) + '">' + dateFormatted + '</time><span class="review-source">Century 21</span></div>\n' +
    '            </footer>\n' +
    '          </article>';
}

function renderReviewsSection(testimonialsList, meta) {
  if (!testimonialsList || testimonialsList.length === 0) {
    return '';
  }

  const count = meta?.count || testimonialsList.length;
  const avg = Number(meta?.average || 5).toFixed(1);
  const sourceUrl = meta?.sourceUrl || 'https://www.century21.com/agent/detail/tx/weatherford/agents/amberly-plyler/aid-P00200000000034ez7URLcNXcaD2tX2GVNnFAAxH';

  // Featured review: the newest one that reads comfortably in full (<= 900 chars), else the newest.
  let featuredIdx = testimonialsList.findIndex((r) => String(r.text || '').length <= 900);
  if (featuredIdx < 0) featuredIdx = 0;
  const featured = testimonialsList[featuredIdx];
  const others = testimonialsList.filter((_, i) => i !== featuredIdx);

  const featuredHtml = renderReviewCard(featured, 0, 'featured');
  const othersHtml = others.map((r, i) => renderReviewCard(r, i + 1, 'grid')).join('\n\n');
  const gridClass = 'reviews-grid' + (others.length === 0 ? ' is-empty' : '');

  return '    <!-- Client Reviews Section -->\n' +
    '    <section id="client-reviews" class="section reviews-section" aria-labelledby="client-reviews-heading">\n' +
    '      <div class="container">\n' +
    '        <div class="section-header text-center">\n' +
    '          <div class="eyebrow eyebrow-warm">Client Reviews</div>\n' +
    '          <h2 id="client-reviews-heading">What clients say about working with Amberly</h2>\n' +
    '          <div class="reviews-aggregate">\n' +
    '            <span class="reviews-aggregate-stat">' + avg + ' out of 5 \u00B7 ' + count + ' reviews on Century 21</span>\n' +
    '            <span class="reviews-aggregate-sep" aria-hidden="true">\u00B7</span>\n' +
    '            <a href="' + escapeHtml(sourceUrl) + '" target="_blank" rel="noopener" class="reviews-c21-link"><span>Read them on century21.com</span>' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg></a>\n' +
    '          </div>\n' +
    '        </div>\n\n' +
    '        <div class="reviews-layout' + (others.length === 0 ? ' reviews-layout-solo' : '') + '">\n' +
    featuredHtml + '\n' +
    (others.length ? '          <div class="' + gridClass + '">\n' + othersHtml + '\n          </div>\n' : '') +
    '        </div>\n' +
    '      </div>\n' +
    '    </section>';
}

function generateListingHtml(listing) {
  const pageTitle = `${listing.priceFormatted} - ${listing.address}, ${listing.city} TX | Amberly Plyler Realty`;
  const metaDesc = `Residential property at ${listing.address} in ${listing.city}, TX. Listed at ${listing.priceFormatted}. Contact Amberly Plyler with Century 21 Judge Fite Company for private showings.`;
  const canonicalUrl = `https://amberlyplyler.com/listings/${listing.slug}/`;

  const heroIndex = Number.isInteger(listing.heroIndex) && listing.heroIndex >= 0 && listing.heroIndex < listing.photos.length
    ? listing.heroIndex
    : 0;
  const heroPhoto = listing.photos[heroIndex] || listing.photos[0] || {
    fullUrl: '/listing-fallback.svg',
    galleryUrl: '/listing-fallback.svg',
    width: 1200,
    height: 800
  };

  // JSON-LD Schemas
  const agentSchema = {
    "@context": "https://schema.org",
    "@type": "RealEstateAgent",
    "name": "Amberly Plyler, Real Estate Salesperson",
    "jobTitle": "Real Estate Salesperson",
    "image": "https://amberlyplyler.com/src/assets/images/amberly-plyler.webp",
    "hasCredential": {
      "@type": "EducationalOccupationalCredential",
      "credentialCategory": "license",
      "recognizedBy": {
        "@type": "AdministrativeArea",
        "name": "Texas"
      },
      "identifier": "0844490"
    },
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

  if (listing.bedrooms) residenceSchema.numberOfRooms = listing.bedrooms;
  if (listing.sqft) {
    residenceSchema.floorSize = {
      "@type": "QuantitativeValue",
      "value": listing.sqft,
      "unitCode": "FTK"
    };
  }

  // Badges markup
  const badgesHtml = [];
  if (listing.status) {
    badgesHtml.push(`<span class="badge badge-active">${escapeHtml(listing.status)}</span>`);
  }
  if (listing.priceReduced) {
    badgesHtml.push(`<span class="badge badge-warm">Reduced $${listing.priceDropAmount.toLocaleString()} (from ${listing.originalPriceFormatted})</span>`);
  }
  if (listing.bedrooms !== null && listing.bedrooms !== undefined) {
    badgesHtml.push(`<span class="badge badge-outline">${listing.bedrooms} Beds</span>`);
  }
  if (listing.bathrooms !== null && listing.bathrooms !== undefined) {
    badgesHtml.push(`<span class="badge badge-outline">${listing.bathrooms} Baths</span>`);
  }
  if (listing.sqft !== null && listing.sqft !== undefined) {
    badgesHtml.push(`<span class="badge badge-outline">${Number(listing.sqft).toLocaleString()} Sq Ft</span>`);
  }

  // Description paragraphs
  const descParagraphs = (listing.description || '')
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p style="margin-bottom:var(--space-md); line-height:1.7;">${escapeHtml(p)}</p>`)
    .join('\n');

  // Down payment default 20%
  const downPaymentAmount = Math.round(listing.price * 0.2).toLocaleString('en-US');

  // Photo gallery thumbnails (display up to 8 with "+X more" on the last)
  const maxThumbnails = 8;
  const totalPhotos = listing.photos.length;
  const galleryItemsHtml = listing.photos.slice(0, maxThumbnails).map((photo, idx) => {
    const isLastWithMore = idx === maxThumbnails - 1 && totalPhotos > maxThumbnails;
    const remainingCount = totalPhotos - maxThumbnails + 1;

    return `          <button type="button" class="gallery-item" data-gallery-index="${idx}" aria-label="View photo ${idx + 1} of ${totalPhotos}">
            <img
              src="${escapeHtml(photo.galleryUrl)}"
              alt="${escapeHtml(listing.address)} - Photo ${idx + 1}"
              class="gallery-thumb-img"
              width="${photo.width || 1200}"
              height="${photo.height || 800}"
              loading="lazy"
              decoding="async"
              referrerpolicy="no-referrer"
              onerror="this.onerror=null; this.src='/listing-fallback.svg';"
            >
            ${isLastWithMore ? `
              <div class="gallery-view-more-overlay">
                <span>+${remainingCount} More</span>
                <span style="font-size:0.85rem; font-weight:500;">View All ${totalPhotos}</span>
              </div>
            ` : ''}
          </button>`;
  }).join('\n');

  // Categorized features
  let featuresHtml = '';
  if (Array.isArray(listing.features) && listing.features.length > 0) {
    featuresHtml = `
          <h2 style="font-size:1.45rem; margin-top:var(--space-2xl); margin-bottom:var(--space-xs);">Property Features &amp; Amenities</h2>
          <div class="features-grid">
            ${listing.features.map((f) => `
              <div class="feature-category">
                <h3>${escapeHtml(f.category)}</h3>
                <ul>
                  ${(f.items || []).map((item) => `<li>${escapeHtml(item)}</li>`).join('\n')}
                </ul>
              </div>
            `).join('\n')}
          </div>`;
  }

  // Price history table
  let priceHistoryHtml = '';
  if (Array.isArray(listing.priceHistory) && listing.priceHistory.length > 1) {
    priceHistoryHtml = `
          <h3 style="font-size:1.25rem; margin-top:var(--space-xl); margin-bottom:var(--space-xs);">Price History</h3>
          <table class="listing-specs-table" style="margin-bottom:var(--space-xl);">
            <thead>
              <tr>
                <th scope="col" style="text-align:left; background-color:var(--color-surface); font-weight:700;">Date</th>
                <th scope="col" style="text-align:right; background-color:var(--color-surface); font-weight:700;">Price</th>
              </tr>
            </thead>
            <tbody>
              ${listing.priceHistory.map((ph) => `
                <tr>
                  <td>${escapeHtml(ph.date)}</td>
                  <td class="tabular-nums" style="text-align:right; font-weight:600; color:var(--color-ink);">$${Number(ph.price).toLocaleString()}</td>
                </tr>
              `).join('\n')}
            </tbody>
          </table>`;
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
  <meta property="og:image" content="${escapeHtml(heroPhoto.galleryUrl)}">

  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(pageTitle)}">
  <meta name="twitter:description" content="${escapeHtml(metaDesc)}">
  <meta name="twitter:image" content="${escapeHtml(heroPhoto.galleryUrl)}">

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
        <span class="logo-sub">Real Estate Salesperson · Century 21 Judge Fite Company</span>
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
          <span class="logo-sub">Real Estate Salesperson · C21 Judge Fite</span>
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
            src="${escapeHtml(heroPhoto.fullUrl || heroPhoto.galleryUrl)}"
            alt="Exterior view of ${escapeHtml(listing.address)} in ${escapeHtml(listing.city)}, Texas"
            width="${heroPhoto.width || 1200}"
            height="${heroPhoto.height || 800}"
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
          Photo ${heroIndex + 1} of ${totalPhotos} via Century 21
        </span>
        <a href="${escapeHtml(listing.c21Link)}" target="_blank" rel="noopener noreferrer" class="hero-c21-link">
          <span>View full listing sheet on Century 21</span>
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
        </a>
      </div>

      <!-- 2-Column Detail Grid -->
      <div class="listing-detail-layout">
        <!-- Left Column: Specs & Embedded Calculator -->
        <div class="listing-main-content">
          <div class="eyebrow">${escapeHtml(listing.propertyType || listing.category || 'Residential')}</div>
          <h1 style="margin-bottom: var(--space-xs);">${escapeHtml(listing.address)}</h1>
          <p class="text-lead text-muted" style="margin-bottom: var(--space-lg);">
            ${escapeHtml(listing.city)}, ${escapeHtml(listing.state)} ${escapeHtml(listing.zip)} · ${escapeHtml(listing.county)}
          </p>

          ${badgesHtml.length > 0 ? `<div style="display:flex; flex-wrap:wrap; gap:0.5rem; margin-bottom:var(--space-lg);">${badgesHtml.join('')}</div>` : ''}

          <!-- Photo Gallery Preview Section -->
          <section class="gallery-section" aria-label="Property Gallery Preview">
            <div style="display:flex; justify-content:space-between; align-items:baseline; margin-bottom:var(--space-xs); flex-wrap:wrap; gap:0.5rem;">
              <h2 style="font-size: 1.45rem; margin:0;">Property Photos (${totalPhotos})</h2>
              <button type="button" class="btn btn-outline btn-sm view-all-photos-btn">View All ${totalPhotos} Photos</button>
            </div>
            <p class="text-sm text-muted">Click any image to launch the full-screen photo gallery.</p>
            <div class="gallery-grid">
              ${galleryItemsHtml}
            </div>
          </section>

${renderFloorplanSection(listing)}
          <!-- Verified Property Specifications Table -->
          <h2 style="font-size: 1.45rem; margin-top: var(--space-2xl); margin-bottom: var(--space-xs);">Property Summary</h2>
          <table class="listing-specs-table">
            <tbody>
              ${listing.status ? `<tr><th scope="row">Status</th><td><span class="badge badge-active">${escapeHtml(listing.status)}</span></td></tr>` : ''}
              <tr>
                <th scope="row">Offering Price</th>
                <td class="tabular-nums" style="font-weight:700; color:var(--color-accent-warm);">
                  ${escapeHtml(listing.priceFormatted)}
                  ${listing.priceReduced ? `<span style="font-size:0.85rem; font-weight:normal; color:var(--color-ink-muted); margin-left:0.5rem;">(Original: ${escapeHtml(listing.originalPriceFormatted)})</span>` : ''}
                </td>
              </tr>
              <tr>
                <th scope="row">MLS Number</th>
                <td class="tabular-nums">${escapeHtml(listing.mlsNumber || '—')}</td>
              </tr>
              <tr>
                <th scope="row">Bedrooms</th>
                <td>${listing.bedrooms ? `${listing.bedrooms} Beds` : '—'}</td>
              </tr>
              <tr>
                <th scope="row">Bathrooms</th>
                <td>${listing.bathrooms ? `${listing.bathrooms} Baths (${listing.bathsFull || 0} Full${listing.bathsHalf ? `, ${listing.bathsHalf} Half` : ''})` : '—'}</td>
              </tr>
              <tr>
                <th scope="row">Living Area</th>
                <td class="tabular-nums">${listing.sqft ? `${listing.sqft.toLocaleString()} sq ft` : '—'}</td>
              </tr>
              <tr>
                <th scope="row">Lot Size</th>
                <td>${listing.lotAcreage ? `${listing.lotAcreage} ${Number(listing.lotAcreage) === 1 ? 'Acre' : 'Acres'}` : ''}${listing.lotSqft ? ` (${listing.lotSqft.toLocaleString()} sq ft)` : (listing.lotAcreage ? '' : '—')}</td>
              </tr>
              <tr>
                <th scope="row">Year Built</th>
                <td class="tabular-nums">${listing.yearBuilt || '—'}</td>
              </tr>
              <tr>
                <th scope="row">Garage Spaces</th>
                <td>${listing.garageSpaces ? `${listing.garageSpaces}-Car Garage` : 'None / Not Specified'}</td>
              </tr>
              <tr>
                <th scope="row">HOA Dues</th>
                <td>${listing.hoaFee > 0 ? `$${listing.hoaFee.toLocaleString()} / Annually` : 'None'}</td>
              </tr>
              <tr>
                <th scope="row">School District</th>
                <td>${listing.schoolDistrict ? `${escapeHtml(listing.schoolDistrict)}${listing.elementarySchool ? ` · ${escapeHtml(listing.elementarySchool)} Elementary` : ''}` : '—'}</td>
              </tr>
              <tr>
                <th scope="row">Subdivision</th>
                <td>${escapeHtml(listing.subdivision || '—')}</td>
              </tr>
              <tr>
                <th scope="row">Location</th>
                <td>${escapeHtml(listing.address)}, ${escapeHtml(listing.city)}, ${escapeHtml(listing.state)} ${escapeHtml(listing.zip)}</td>
              </tr>
            </tbody>
          </table>

          ${priceHistoryHtml}

          <!-- Narrative Description -->
          <h2 style="font-size: 1.45rem; margin-top: var(--space-2xl); margin-bottom: var(--space-md);">About This Property</h2>
          <div style="font-size: 1.05rem; color: var(--color-ink); margin-bottom: var(--space-xl);">
            ${descParagraphs}
          </div>

          ${featuresHtml}

          <!-- NTREIS Attribution & Regulatory Disclosures -->
          <div class="mls-attribution-box" style="margin-top: var(--space-2xl); padding: var(--space-md); background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-sm); font-size: 0.82rem; color: var(--color-ink-muted); line-height: 1.55;">
            <p style="font-weight: 700; margin-bottom: 0.35rem; color: var(--color-ink);">${escapeHtml(listing.attribution.credit)}</p>
            <p style="margin-bottom: 0.25rem;">MLS #: <strong>${escapeHtml(listing.mlsNumber)}</strong></p>
            <p style="margin-bottom: 0;">${escapeHtml(listing.attribution.disclaimer)}</p>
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
                  <span>Down Payment (20%)</span>
                  <span id="calc-down-display" class="tabular-nums" style="font-weight:700; color:var(--color-accent);">$${downPaymentAmount}</span>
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
                <span>P&amp;I: <strong id="calc-out-pi" class="tabular-nums" style="color:var(--color-ink);">$0</strong></span>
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
            <img src="/src/assets/images/amberly-plyler.webp" alt="Amberly Plyler, Real Estate Salesperson" class="showing-agent-avatar" width="60" height="60" style="object-fit:cover;">
            <div>
              <div style="font-family:var(--font-display); font-size:1.15rem; font-weight:700; color:var(--color-ink);">Amberly Plyler</div>
              <div style="font-size:0.8rem; font-weight:600; color:var(--color-accent); text-transform:uppercase; letter-spacing:0.06em;">Real Estate Salesperson</div>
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

          <form
            class="listing-inquiry-form"
            data-source-page="/listings/${escapeHtml(listing.slug)}/"
            data-listing-id="${escapeHtml(String(listing.id))}"
            data-listing-slug="${escapeHtml(listing.slug)}"
            data-listing-address="${escapeHtml(listing.address)}"
            style="border-top:1px solid var(--color-border); padding-top:var(--space-md); margin-bottom:var(--space-md);"
            novalidate
          >
            <div style="font-family:var(--font-display); font-size:1.05rem; font-weight:700; color:var(--color-ink); margin-bottom:0.25rem;">
              Ask Amberly About This Home
            </div>
            <p class="text-sm text-muted" style="font-size:0.8rem; margin-bottom:var(--space-sm);">
              Request a private tour or ask a question about ${escapeHtml(listing.address)}.
            </p>
            <div class="sr-only" aria-hidden="true">
              <label for="listing-inq-website-${escapeHtml(String(listing.id))}">Website</label>
              <input type="text" id="listing-inq-website-${escapeHtml(String(listing.id))}" name="website_url" class="inq-honeypot" tabindex="-1" autocomplete="off">
            </div>
            <div class="listing-form-error" style="color:var(--color-accent-warm); font-size:0.8rem; font-weight:600; margin-bottom:0.4rem;" role="alert" aria-live="polite"></div>
            <div class="listing-form-success" style="display:none; padding:0.55rem 0.75rem; border-radius:var(--radius-sm); background-color:var(--color-surface); border:1px solid var(--color-accent); color:var(--color-accent); font-size:0.82rem; font-weight:600; margin-bottom:0.6rem;" role="status" aria-live="polite"></div>
            <div class="form-group" style="margin-bottom:0.6rem;">
              <label class="form-label" for="listing-inq-name-${escapeHtml(String(listing.id))}" style="font-size:0.78rem;">Your Name *</label>
              <input type="text" id="listing-inq-name-${escapeHtml(String(listing.id))}" class="form-input inq-name" placeholder="Full Name" required>
            </div>
            <div class="form-group" style="margin-bottom:0.6rem;">
              <label class="form-label" for="listing-inq-phone-${escapeHtml(String(listing.id))}" style="font-size:0.78rem;">Phone Number *</label>
              <input type="tel" id="listing-inq-phone-${escapeHtml(String(listing.id))}" class="form-input inq-phone" placeholder="(682) 000-0000">
            </div>
            <div class="form-group" style="margin-bottom:0.6rem;">
              <label class="form-label" for="listing-inq-email-${escapeHtml(String(listing.id))}" style="font-size:0.78rem;">Email Address</label>
              <input type="email" id="listing-inq-email-${escapeHtml(String(listing.id))}" class="form-input inq-email" placeholder="name@example.com">
            </div>
            <div class="form-group" style="margin-bottom:0.75rem;">
              <label class="form-label" for="listing-inq-msg-${escapeHtml(String(listing.id))}" style="font-size:0.78rem;">Message / Preferred Tour Time</label>
              <textarea id="listing-inq-msg-${escapeHtml(String(listing.id))}" class="form-textarea inq-message" rows="2" placeholder="I'd love to tour ${escapeHtml(listing.address)}..."></textarea>
            </div>
            <button type="submit" class="btn btn-primary btn-block btn-listing-inquire">
              <span>Request Showing / Send Note</span>
            </button>
          </form>

          <div style="font-size:0.8rem; color:var(--color-ink-muted); line-height:1.45; border-top:1px solid var(--color-border); padding-top:var(--space-md);">
            <strong>Office:</strong> 1880 Santa Fe Drive, Suite 100, Weatherford, TX 76086.<br>
            Real Estate Salesperson affiliated with Century 21 Judge Fite Company.<br>
            <span style="font-weight:600; color:var(--color-accent);">Licensed in TX: 0844490</span>
          </div>
        </aside>
      </div>
    </div>
  </main>

  <!-- Photo Gallery Accessible Lightbox Dialog -->
  <dialog id="gallery-lightbox" class="lightbox-dialog" aria-label="Property Photo Gallery" data-address="${escapeHtml(listing.address)}">
    <button type="button" class="lightbox-close" aria-label="Close photo gallery">✕</button>
    <button type="button" class="lightbox-nav-btn lightbox-prev" aria-label="Previous photo">‹</button>
    <button type="button" class="lightbox-nav-btn lightbox-next" aria-label="Next photo">›</button>
    <div class="lightbox-content-wrap">
      <div class="lightbox-img-container">
        <img id="lightbox-img" src="${escapeHtml(heroPhoto.fullUrl || heroPhoto.galleryUrl)}" alt="${escapeHtml(listing.address)} - Photo 1 of ${totalPhotos}" width="${heroPhoto.width || 1200}" height="${heroPhoto.height || 800}">
      </div>
      <div id="lightbox-counter" class="lightbox-counter" aria-live="polite">Photo 1 of ${totalPhotos}</div>
    </div>
  </dialog>

  <!-- Embedded Gallery Data for Lightbox -->
  <script id="gallery-data" type="application/json">
${JSON.stringify(listing.photos)}
  </script>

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
            <span class="logo-sub">Real Estate Salesperson · Century 21 Judge Fite Company</span>
          </div>
          <p>
            Serving Weatherford, Aledo, Benbrook, and Parker County with heart and trusted guidance. Former caregiver turned Real Estate Salesperson, dedicated to protecting your family's dreams.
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
          <span>Licensed in TX: 0844490</span>
        </div>

        <div class="footer-legal-links">
          <a href="https://drive.google.com/file/d/1KpQQNBFUzA9-Snl8BdVpEzfHjuEf2i9V/view?usp=sharing" target="_blank" rel="noopener noreferrer">Texas Real Estate Commission Information About Brokerage Services</a>
          <span>·</span>
          <a href="https://www.trec.texas.gov/sites/default/files/pdf-forms/CN%201-5_0.pdf" target="_blank" rel="noopener noreferrer">TREC Consumer Protection Notice</a>
        </div>
      </div>
    </div>
  </footer>

  <script type="module" src="/src/js/main.js"></script>
</body>
</html>
`;
}

// 2. Generate static listing detail pages
for (const listing of listings) {
  const dirPath = path.join(rootDir, 'listings', listing.slug);
  fs.mkdirSync(dirPath, { recursive: true });
  const filePath = path.join(dirPath, 'index.html');
  const html = generateListingHtml(listing);
  fs.writeFileSync(filePath, html, 'utf8');
  console.log(`✅ Generated: /listings/${listing.slug}/index.html`);
}

// 3. Inject active listing cards and reviews into index.html, about.html, and listings.html
const listingCardsHtml = listings.map(renderListingCard).join('\n\n');
const portfolioStatsHtml = renderPortfolioStats(listings);

const reviewsSectionHtml = renderReviewsSection(testimonials, reviewsMeta);
const reviewsReplacement = reviewsSectionHtml
  ? `<!-- INJECT:REVIEWS_START -->\n${reviewsSectionHtml}\n    <!-- INJECT:REVIEWS_END -->`
  : `<!-- INJECT:REVIEWS_START -->\n    <!-- INJECT:REVIEWS_END -->`;
const reviewsRegex = /<!-- INJECT:REVIEWS_START -->[\s\S]*?<!-- INJECT:REVIEWS_END -->/;

// Inject into index.html
if (fs.existsSync(indexPath)) {
  let indexContent = fs.readFileSync(indexPath, 'utf8');

  // Inject featured listings
  const featuredRegex = /<!-- INJECT:FEATURED_LISTINGS_START -->[\s\S]*?<!-- INJECT:FEATURED_LISTINGS_END -->/;
  if (featuredRegex.test(indexContent)) {
    indexContent = indexContent.replace(
      featuredRegex,
      `<!-- INJECT:FEATURED_LISTINGS_START -->\n${listingCardsHtml}\n          <!-- INJECT:FEATURED_LISTINGS_END -->`
    );
  }

  // Inject portfolio stats
  const statsRegex = /<!-- INJECT:PORTFOLIO_STATS_START -->[\s\S]*?<!-- INJECT:PORTFOLIO_STATS_END -->/;
  if (statsRegex.test(indexContent)) {
    indexContent = indexContent.replace(
      statsRegex,
      `<!-- INJECT:PORTFOLIO_STATS_START -->\n${portfolioStatsHtml}\n        <!-- INJECT:PORTFOLIO_STATS_END -->`
    );
  }

  // Inject client reviews
  if (reviewsRegex.test(indexContent)) {
    indexContent = indexContent.replace(reviewsRegex, reviewsReplacement);
  }

  fs.writeFileSync(indexPath, indexContent, 'utf8');
  console.log(`✅ Injected active listings, live stats, and reviews into index.html`);
}

// Inject into about.html
if (fs.existsSync(aboutPath)) {
  let aboutContent = fs.readFileSync(aboutPath, 'utf8');
  if (reviewsRegex.test(aboutContent)) {
    aboutContent = aboutContent.replace(reviewsRegex, reviewsReplacement);
    fs.writeFileSync(aboutPath, aboutContent, 'utf8');
    console.log(`✅ Injected client reviews into about.html`);
  }
}

// Inject into listings.html
if (fs.existsSync(listingsCatalogPath)) {
  let catalogContent = fs.readFileSync(listingsCatalogPath, 'utf8');

  const catalogRegex = /<!-- INJECT:CATALOG_GRID_START -->[\s\S]*?<!-- INJECT:CATALOG_GRID_END -->/;
  if (catalogRegex.test(catalogContent)) {
    catalogContent = catalogContent.replace(
      catalogRegex,
      `<!-- INJECT:CATALOG_GRID_START -->\n${listingCardsHtml}\n        <!-- INJECT:CATALOG_GRID_END -->`
    );
  }

  fs.writeFileSync(listingsCatalogPath, catalogContent, 'utf8');
  console.log(`✅ Injected active listings catalog into listings.html`);
}

console.log('✨ All static listing pages and injected templates built successfully.');
