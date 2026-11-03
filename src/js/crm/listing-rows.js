/**
 * Pure helpers for listing rows (no bundled JSON, no DOM) so they can be unit-tested under plain Node.
 * Maps `crm.listings` / `crm.public_listings` rows to the app's listing shape and reads MLS attribution.
 */

export const FALLBACK_PHOTO = '/listing-fallback.svg';

/** Hero photo URL of a listing, or the fallback image. */
export function listingPhoto(listing) {
  return listing?.photos?.[listing?.heroIndex || 0]?.galleryUrl || listing?.photos?.[0]?.galleryUrl || FALLBACK_PHOTO;
}

function money(n) {
  return Number.isFinite(Number(n)) && n !== null ? `$${Number(n).toLocaleString('en-US')}` : '';
}

/**
 * Map one `crm.listings` row (or one row of the anon `crm.public_listings` RPC) to the listing shape the app uses.
 * @param {object} row
 */
export function rowToListing(row = {}) {
  const details = row.details && typeof row.details === 'object' ? row.details : {};
  const photos = (Array.isArray(row.photos) ? row.photos : [])
    .map((p) => {
      const url = String(p?.url || p?.galleryUrl || '').trim();
      return url ? { ...p, galleryUrl: url, fullUrl: String(p.fullUrl || url), thumbUrl: String(p.thumbUrl || url) } : null;
    })
    .filter(Boolean);
  const price = row.price === null || row.price === undefined ? null : Number(row.price);
  const originalPrice = row.original_price === null || row.original_price === undefined ? null : Number(row.original_price);
  const baths = row.baths === null || row.baths === undefined ? null : Number(row.baths);
  return {
    ...details,
    id: String(row.source_listing_id ?? row.id ?? ''),
    rowId: row.id ? String(row.id) : '',
    isActive: row.is_active !== false,
    mlsNumber: row.mls || '',
    slug: row.slug || '',
    address: row.address || '',
    city: row.city || '',
    state: row.state || '',
    zip: row.zip || '',
    county: row.county || '',
    price,
    priceFormatted: money(price),
    originalPrice,
    originalPriceFormatted: money(originalPrice),
    status: row.status || 'Active',
    propertyType: row.property_type || '',
    bedrooms: row.beds ?? null,
    bathrooms: baths,
    beds: row.beds ?? null,
    baths,
    sqft: row.sqft ?? null,
    lotSqft: row.lot_sqft ?? null,
    yearBuilt: row.year_built ?? null,
    description: row.description || '',
    photos,
    heroIndex: Number.isInteger(row.hero_index) && row.hero_index < photos.length ? row.hero_index : 0,
    url: row.url || '',
    c21Url: row.url || '',
    features: Array.isArray(details.features) ? details.features : [],
    attribution: details.attribution && typeof details.attribution === 'object' ? details.attribution : null,
  };
}

/** MLS credit line (details.attribution.credit) or ''. Show wherever a listing displays. */
export function listingCredit(listing) {
  return String(listing?.attribution?.credit || '').trim();
}

/** Full MLS disclaimer (details.attribution.disclaimer) or ''. */
export function listingDisclaimer(listing) {
  return String(listing?.attribution?.disclaimer || '').trim();
}

/** PostgREST path for the signed-in agent's own active listings (RLS limits it to them). */
export const OWN_LISTINGS_PATH = 'listings?select=*&is_active=eq.true&order=price.desc.nullslast';

/**
 * Anonymous read of one agent's active listings by slug (for a public site or a demo). No login needed.
 * @param {{supabaseUrl: string, anonKey: string, slug: string, fetchImpl?: typeof fetch}} opts
 * @returns {Promise<object[]>} mapped listings ([] on any problem)
 */
export async function fetchPublicListings({ supabaseUrl, anonKey, slug, fetchImpl = fetch }) {
  const clean = String(slug || '').trim().toLowerCase();
  if (!supabaseUrl || !anonKey || !clean) return [];
  try {
    const res = await fetchImpl(`${String(supabaseUrl).replace(/\/+$/, '')}/rest/v1/rpc/public_listings`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json', 'Content-Profile': 'crm', 'Accept-Profile': 'crm' },
      body: JSON.stringify({ p_agent_slug: clean }),
    });
    if (!res.ok) return [];
    const rows = await res.json();
    return Array.isArray(rows) ? rows.map(rowToListing).filter((l) => l.id && l.address) : [];
  } catch {
    return [];
  }
}
