import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../');

const listingsPath = path.join(rootDir, 'src/data/listings.json');
const overridesPath = path.join(rootDir, 'src/data/overrides.json');

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Cache-Control': 'no-cache'
};

const BASE_URL = 'https://amberlyplyler.sites.c21.homes';
const INDEX_URL = `${BASE_URL}/listings/my-active-listings`;

function toSlug(address) {
  return String(address || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function parsePrice(val) {
  return Number.parseInt(String(val || '').replace(/[^0-9]/g, ''), 10) || 0;
}

function parseIntSafe(val, fallback = null) {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Number.parseInt(String(val).replace(/[^0-9-]/g, ''), 10);
  return Number.isNaN(n) ? fallback : n;
}

function parseFloatSafe(val, fallback = null) {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Number.parseFloat(String(val).replace(/[^0-9.-]/g, ''));
  return Number.isNaN(n) ? fallback : n;
}

function extractListingDetailJson(html) {
  const match = /listing_detail\s*:\s*\{/.exec(html);
  if (!match) return null;
  const startIndex = match.index + match[0].length - 1; // index of '{'
  let depth = 0;
  let inString = false;
  let stringChar = '';
  let escape = false;

  for (let i = startIndex; i < html.length; i++) {
    const char = html[i];

    if (inString) {
      if (escape) {
        escape = false;
      } else if (char === '\\') {
        escape = true;
      } else if (char === stringChar) {
        inString = false;
      }
    } else {
      if (char === '"' || char === "'") {
        inString = true;
        stringChar = char;
      } else if (char === '{') {
        depth++;
      } else if (char === '}') {
        depth--;
        if (depth === 0) {
          const jsonText = html.slice(startIndex, i + 1);
          try {
            return JSON.parse(jsonText);
          } catch (e) {
            console.warn('JSON.parse failed on balanced slice:', e.message);
            return null;
          }
        }
      }
    }
  }
  return null;
}

function extractLdJson(html) {
  const matches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  const items = [];
  for (const match of matches) {
    try {
      const parsed = JSON.parse(match[1]);
      if (parsed['@graph'] && Array.isArray(parsed['@graph'])) {
        items.push(...parsed['@graph']);
      } else if (Array.isArray(parsed)) {
        items.push(...parsed);
      } else if (parsed && typeof parsed === 'object') {
        items.push(parsed);
      }
    } catch (e) {}
  }
  return items;
}

async function fetchWithRetry(url, options = {}, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(url, {
        ...options,
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}`);
      }
      return await res.text();
    } catch (err) {
      clearTimeout(timeoutId);
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
}

async function main() {
  console.log('🔄 Starting C21 listing sync...');

  // Support offline test simulation
  if (process.env.SYNC_OFFLINE_TEST === '1') {
    throw new Error('Simulated network failure (SYNC_OFFLINE_TEST=1)');
  }

  // Read overrides (never overwritten)
  let overrides = {};
  if (fs.existsSync(overridesPath)) {
    try {
      overrides = JSON.parse(fs.readFileSync(overridesPath, 'utf8'));
      console.log(`📌 Loaded overrides for ${Object.keys(overrides).length} listings.`);
    } catch (e) {
      console.warn('⚠️ Could not parse src/data/overrides.json, defaulting to {}:', e.message);
    }
  } else {
    console.log('ℹ️ src/data/overrides.json not found, using empty overrides.');
  }

  // 1. Fetch index page
  console.log(`🌐 Fetching active listings index: ${INDEX_URL}`);
  const indexHtml = await fetchWithRetry(INDEX_URL, { headers: BROWSER_HEADERS });

  // 2. Extract listing URLs
  const linkMatches = [...indexHtml.matchAll(/\/listing\/[A-Z]{2}\/[^"'\s<>]+/g)].map((m) => m[0]);
  const uniqueUrls = Array.from(new Set(linkMatches)).map((u) => (u.startsWith('http') ? u : `${BASE_URL}${u}`));

  console.log(`🔍 Found ${uniqueUrls.length} listing URL(s) on index page.`);

  if (uniqueUrls.length === 0) {
    if (process.env.SYNC_ALLOW_EMPTY !== '1') {
      console.warn('⚠️ Zero listings discovered on index page; retaining last-known-good listings.json');
      process.exit(0);
    }
  }

  // 3. Sequentially fetch each listing detail page
  const syncedListings = [];

  for (let i = 0; i < uniqueUrls.length; i++) {
    const listingUrl = uniqueUrls[i];
    console.log(`📥 [${i + 1}/${uniqueUrls.length}] Scraping: ${listingUrl}`);

    try {
      const detailHtml = await fetchWithRetry(listingUrl, { headers: BROWSER_HEADERS });
      const detail = extractListingDetailJson(detailHtml);

      if (!detail) {
        console.warn(`⚠️ Could not extract listing_detail from ${listingUrl}; skipping.`);
        continue;
      }

      const ldJsonItems = extractLdJson(detailHtml);
      const houseLd = ldJsonItems.find((item) => item['@type'] === 'House' || item['@type'] === 'SingleFamilyResidence' || item['@type'] === 'Residence') || {};

      const listingId = String(detail.listingid || detail.listing_id || '').trim();
      const mlsNumber = String(detail.mlsnumber || detail.mls_number || '').trim();
      const address = String(detail.location?.address || detail.address || '').trim();
      const city = String(detail.location?.city || detail.city || 'Weatherford').trim();
      const state = String(detail.location?.state || detail.state || 'TX').trim();
      const zip = String(detail.location?.zip || detail.zip || '').trim();
      const rawCounty = detail.location?.county || 'Parker';
      const county = rawCounty.includes('County') ? rawCounty : `${rawCounty} County`;

      const slug = toSlug(address);

      const price = parsePrice(detail.price || detail.list_price || detail.display_price);
      const originalPrice = parsePrice(detail.original_list_price) || price;
      const priceReduced = originalPrice > price;
      const priceDropAmount = priceReduced ? originalPrice - price : 0;

      const bedrooms = parseIntSafe(detail.bedrooms, null);
      const bathrooms = parseFloatSafe(detail.bathrooms, null);
      const bathsFull = parseIntSafe(detail.bathroom_details?.full_baths || detail.baths_full, bathrooms !== null ? Math.floor(bathrooms) : null);
      const bathsHalf = parseIntSafe(detail.bathroom_details?.half_baths || detail.baths_half, 0);

      const sqft = parseIntSafe(detail.living_area || detail.sqr_footage, null);
      const lotSqft = parseIntSafe(detail.lot_sqr_footage, null);
      const lotAcreage = detail.acreage ? String(detail.acreage) : null;
      const yearBuilt = parseIntSafe(detail.year_build || detail.year_built || houseLd.yearBuilt, null);
      const garageSpaces = parseIntSafe(detail.garage_spaces, 0);
      const hoaFee = parsePrice(detail.hoa_fees);

      const subdivision = String(detail.subdivision || '').trim();
      const schoolDistrict = String(detail.school_district || '').trim();
      const elementarySchool = String(detail.elementary_school || '').trim();

      const latitude = parseFloatSafe(detail.location?.latitude || houseLd.geo?.latitude, null);
      const longitude = parseFloatSafe(detail.location?.longitude || houseLd.geo?.longitude, null);

      const description = String(detail.comments || detail.description || '').replace(/\r\n/g, '\n').trim();

      // Normalize features
      const features = (detail.features || []).map((f) => {
        const cat = f.feature_description || f.category || 'Features';
        const items = (f.subfeatures || []).map((sf) => sf.subfeature_name || sf).filter(Boolean);
        return { category: cat, items };
      });

      // Price history
      const priceHistory = (detail.price_history || []).map((ph) => ({
        date: ph.date || '',
        price: parsePrice(ph.list_price)
      }));

      // Photos
      const photos = (detail.images || []).map((img) => ({
        fullUrl: img.full_url || '',
        galleryUrl: img.gallery_url || img.full_url || '',
        thumbUrl: img.thumb_url || img.small_url || img.gallery_url || '',
        width: parseIntSafe(img.width, 1200),
        height: parseIntSafe(img.height, 800)
      }));

      // Fallback if photos array is empty
      if (photos.length === 0) {
        photos.push({
          fullUrl: '/listing-fallback.svg',
          galleryUrl: '/listing-fallback.svg',
          thumbUrl: '/listing-fallback.svg',
          width: 1200,
          height: 800
        });
      }

      // Hero selection with overrides and clamping
      const overrideHeroIndex = overrides[listingId]?.heroIndex;
      let heroIndex = Number.isInteger(overrideHeroIndex) ? overrideHeroIndex : 0;
      if (heroIndex < 0 || heroIndex >= photos.length) {
        heroIndex = 0;
      }

      // Primary hero image
      const primaryPhoto = photos[heroIndex] || photos[0];
      const heroImageUrl = primaryPhoto.galleryUrl || primaryPhoto.fullUrl;

      // Attribution
      const listingAgent = String(detail.listing_agentname || 'Amberly Plyler').trim();
      const listingOffice = String(detail.mls_listing_officename || 'Century 21 Judge Fite Company').trim();
      const credit = String(detail.credit || `Listed by ${listingAgent}, ${listingOffice}`).trim();
      const disclaimer = String(detail.disclaimer || 'Based on information from the North Texas Real Estate Information Systems (NTREIS). All information provided is deemed reliable but is not guaranteed and should be independently verified.').trim();

      const normalized = {
        id: listingId,
        mlsNumber,
        slug,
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
        priceDropAmount,
        status: String(detail.status_name_for_view || detail.status || 'Active').trim(),
        propertyType: String(detail.property_type || 'Single Family Residence').trim(),
        bedrooms,
        bathrooms,
        bathsFull,
        bathsHalf,
        sqft,
        lotSqft,
        lotAcreage,
        yearBuilt,
        garageSpaces,
        hoaFee,
        subdivision,
        schoolDistrict,
        elementarySchool,
        location: {
          latitude,
          longitude
        },
        description,
        features,
        priceHistory,
        heroIndex,
        photos,

        // Backward compatibility aliases for validate-data.js and templates
        image: heroImageUrl,
        c21Link: listingUrl,
        c21Url: listingUrl,
        category: String(detail.property_type || 'Single Family Residence').trim(),
        beds: bedrooms,
        baths: bathrooms,

        attribution: {
          listingAgent,
          listingOffice,
          credit,
          disclaimer
        }
      };

      syncedListings.push(normalized);
    } catch (itemErr) {
      console.warn(`⚠️ Error scraping listing ${listingUrl}: ${itemErr.message}`);
    }

    // Polite delay 250ms
    if (i < uniqueUrls.length - 1) {
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  if (syncedListings.length === 0 && process.env.SYNC_ALLOW_EMPTY !== '1') {
    console.warn('⚠️ Zero listings parsed from source; retaining last-known-good listings.json');
    process.exit(0);
  }

  // Atomic write to listings.json
  const tmpPath = `${listingsPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(syncedListings, null, 2) + '\n', 'utf8');

  // Verify temp file before replace
  const verified = JSON.parse(fs.readFileSync(tmpPath, 'utf8'));
  if (!Array.isArray(verified) || (verified.length === 0 && process.env.SYNC_ALLOW_EMPTY !== '1')) {
    throw new Error('Temporary file validation failed');
  }

  fs.renameSync(tmpPath, listingsPath);
  console.log(`✅ Successfully synced ${syncedListings.length} listings to ${listingsPath}`);
}

main().catch((err) => {
  console.warn(`⚠️ Sync failed; retaining last-known-good listings.json: ${err.message}`);
  process.exit(0);
});
