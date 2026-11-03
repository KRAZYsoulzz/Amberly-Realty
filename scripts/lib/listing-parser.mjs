/**
 * Pure parsing helpers for Century 21 agent-site listings. No network, no file system, no secrets.
 * Used by scripts/sync-listings.mjs (writes src/data/listings.json for the public site) and by the
 * Netlify listing sync (writes crm.listings). Works for any agent whose listing source is a C21
 * agent site that embeds `listing_detail: {...}` on each detail page.
 */

export function toSlug(address) {
  return String(address || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function parsePrice(val) {
  return Number.parseInt(String(val || '').replace(/[^0-9]/g, ''), 10) || 0;
}

export function parseIntSafe(val, fallback = null) {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Number.parseInt(String(val).replace(/[^0-9-]/g, ''), 10);
  return Number.isNaN(n) ? fallback : n;
}

export function parseFloatSafe(val, fallback = null) {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Number.parseFloat(String(val).replace(/[^0-9.-]/g, ''));
  return Number.isNaN(n) ? fallback : n;
}

/** Pulls the balanced `listing_detail: { ... }` object out of a detail page. Returns null if absent or unparseable. */
export function extractListingDetailJson(html) {
  const match = /listing_detail\s*:\s*\{/.exec(String(html || ''));
  if (!match) return null;
  const startIndex = match.index + match[0].length - 1; // index of '{'
  let depth = 0;
  let inString = false;
  let stringChar = '';
  let escape = false;

  for (let i = startIndex; i < html.length; i++) {
    const char = html[i];
    if (inString) {
      if (escape) escape = false;
      else if (char === '\\') escape = true;
      else if (char === stringChar) inString = false;
    } else if (char === '"' || char === "'") {
      inString = true;
      stringChar = char;
    } else if (char === '{') {
      depth++;
    } else if (char === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(startIndex, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export function extractLdJson(html) {
  const matches = String(html || '').matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  const items = [];
  for (const match of matches) {
    try {
      const parsed = JSON.parse(match[1]);
      if (parsed['@graph'] && Array.isArray(parsed['@graph'])) items.push(...parsed['@graph']);
      else if (Array.isArray(parsed)) items.push(...parsed);
      else if (parsed && typeof parsed === 'object') items.push(parsed);
    } catch {
      /* ignore malformed ld+json blocks */
    }
  }
  return items;
}

/**
 * Listing detail URLs found on an index page. Only links on the SAME origin as `sourceUrl` are kept
 * (a source page must not be able to point the sync at other hosts). Returns absolute URLs, de-duplicated, in page order.
 */
export function extractListingUrls(indexHtml, sourceUrl) {
  let origin;
  try {
    origin = new URL(sourceUrl).origin;
  } catch {
    return [];
  }
  const found = String(indexHtml || '').matchAll(/(?:https?:\/\/[a-z0-9.-]+)?\/listing\/[A-Z]{2}\/[^"'\s<>\\]+/g);
  const urls = [];
  for (const m of found) {
    let abs;
    try {
      abs = new URL(m[0], origin);
    } catch {
      continue;
    }
    if (abs.origin !== origin) continue;
    abs.hash = '';
    const href = abs.toString();
    if (!urls.includes(href)) urls.push(href);
  }
  return urls;
}

/** The C21 listing id is the last path segment of a detail URL. */
export function listingIdFromUrl(url) {
  try {
    const seg = new URL(url).pathname.split('/').filter(Boolean).pop() || '';
    return /^[A-Za-z0-9_-]+$/.test(seg) ? seg : '';
  } catch {
    return '';
  }
}

/**
 * Turns a detail page into the normalized listing object (same shape src/data/listings.json has always used,
 * plus `sourceUpdatedAt`). Returns null when the page has no listing_detail.
 * `overrides` is the per-listing override map ({ [listingId]: { heroIndex } }) used by the public site only.
 */
export function parseListingDetail(html, { url = '', overrides = {} } = {}) {
  const detail = extractListingDetailJson(html);
  if (!detail) return null;

  const ldJsonItems = extractLdJson(html);
  const houseLd =
    ldJsonItems.find((item) => ['House', 'SingleFamilyResidence', 'Residence'].includes(item['@type'])) || {};

  const listingId = String(detail.listingid || detail.listing_id || listingIdFromUrl(url) || '').trim();
  const mlsNumber = String(detail.mlsnumber || detail.mls_number || '').trim();
  const address = String(detail.location?.address || detail.address || '').trim();
  const city = String(detail.location?.city || detail.city || '').trim();
  const state = String(detail.location?.state || detail.state || '').trim();
  const zip = String(detail.location?.zip || detail.zip || '').trim();
  const rawCounty = String(detail.location?.county || '').trim();
  const county = rawCounty ? (rawCounty.includes('County') ? rawCounty : `${rawCounty} County`) : '';

  const price = parsePrice(detail.price || detail.list_price || detail.display_price);
  const originalPrice = parsePrice(detail.original_list_price) || price;
  const priceReduced = originalPrice > price;

  const bedrooms = parseIntSafe(detail.bedrooms, null);
  const bathrooms = parseFloatSafe(detail.bathrooms, null);
  const bathsFull = parseIntSafe(
    detail.bathroom_details?.full_baths || detail.baths_full,
    bathrooms !== null ? Math.floor(bathrooms) : null,
  );
  const bathsHalf = parseIntSafe(detail.bathroom_details?.half_baths || detail.baths_half, 0);

  const features = (detail.features || []).map((f) => ({
    category: f.feature_description || f.category || 'Features',
    items: (f.subfeatures || []).map((sf) => sf.subfeature_name || sf).filter(Boolean),
  }));

  const priceHistory = (detail.price_history || []).map((ph) => ({
    date: ph.date || '',
    price: parsePrice(ph.list_price),
  }));

  const photos = (detail.images || [])
    .map((img) => ({
      fullUrl: img.full_url || '',
      galleryUrl: img.gallery_url || img.full_url || '',
      thumbUrl: img.thumb_url || img.small_url || img.gallery_url || '',
      width: parseIntSafe(img.width, 1200),
      height: parseIntSafe(img.height, 800),
    }))
    .filter((p) => p.galleryUrl || p.thumbUrl);

  if (photos.length === 0) {
    photos.push({
      fullUrl: '/listing-fallback.svg',
      galleryUrl: '/listing-fallback.svg',
      thumbUrl: '/listing-fallback.svg',
      width: 1200,
      height: 800,
    });
  }

  const overrideHeroIndex = overrides[listingId]?.heroIndex;
  let heroIndex = Number.isInteger(overrideHeroIndex) ? overrideHeroIndex : 0;
  if (heroIndex < 0 || heroIndex >= photos.length) heroIndex = 0;
  const primaryPhoto = photos[heroIndex] || photos[0];

  const listingAgent = String(detail.listing_agentname || '').trim();
  const listingOffice = String(detail.mls_listing_officename || '').trim();
  const credit = String(
    detail.credit || (listingAgent ? `Listed by ${listingAgent}${listingOffice ? `, ${listingOffice}` : ''}` : ''),
  ).trim();
  const disclaimer = String(
    detail.disclaimer ||
      'Based on information from the North Texas Real Estate Information Systems (NTREIS). All information provided is deemed reliable but is not guaranteed and should be independently verified.',
  ).trim();

  const propertyType = String(detail.property_type || 'Single Family Residence').trim();
  const sourceUpdatedRaw = detail.data_last_updated || detail.vendor_last_modified_date || '';
  const sourceUpdatedMs = Date.parse(sourceUpdatedRaw);

  return {
    id: listingId,
    mlsNumber,
    slug: toSlug(address),
    address,
    city,
    state,
    zip,
    county,
    price,
    priceFormatted: `$${price.toLocaleString('en-US')}`,
    originalPrice,
    originalPriceFormatted: `$${originalPrice.toLocaleString('en-US')}`,
    priceReduced,
    priceDropAmount: priceReduced ? originalPrice - price : 0,
    status: String(detail.status_name_for_view || detail.status || 'Active').trim(),
    propertyType,
    bedrooms,
    bathrooms,
    bathsFull,
    bathsHalf,
    sqft: parseIntSafe(detail.living_area || detail.sqr_footage, null),
    lotSqft: parseIntSafe(detail.lot_sqr_footage, null),
    lotAcreage: detail.acreage ? String(detail.acreage) : null,
    yearBuilt: parseIntSafe(detail.year_build || detail.year_built || houseLd.yearBuilt, null),
    garageSpaces: parseIntSafe(detail.garage_spaces, 0),
    hoaFee: parsePrice(detail.hoa_fees),
    subdivision: String(detail.subdivision || '').trim(),
    schoolDistrict: String(detail.school_district || '').trim(),
    elementarySchool: String(detail.elementary_school || '').trim(),
    location: {
      latitude: parseFloatSafe(detail.location?.latitude || houseLd.geo?.latitude, null),
      longitude: parseFloatSafe(detail.location?.longitude || houseLd.geo?.longitude, null),
    },
    description: String(detail.comments || detail.description || '').replace(/\r\n/g, '\n').trim(),
    features,
    priceHistory,
    heroIndex,
    photos,
    sourceUpdatedAt: Number.isNaN(sourceUpdatedMs) ? null : new Date(sourceUpdatedMs).toISOString(),

    // Backward-compatibility aliases for validate-data.js and the page templates
    image: primaryPhoto.galleryUrl || primaryPhoto.fullUrl,
    c21Link: url,
    c21Url: url,
    category: propertyType,
    beds: bedrooms,
    baths: bathrooms,

    attribution: { listingAgent, listingOffice, credit, disclaimer },
  };
}

/** True when the page holds nothing usable: no listing_detail JSON at all. */
export function looksLikeListingPage(html) {
  return /listing_detail\s*:\s*\{/.test(String(html || ''));
}
