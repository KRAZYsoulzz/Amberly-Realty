/**
 * Homeward - the ONE place the app reads an agent's listings from: `getListings()`.
 *
 * Sources, in order:
 *   1. rows from `crm.listings` (the agent's own, synced from their listing source) once loaded via `setListings()`;
 *   2. the bundled `src/data/listings.json` ONLY for the build's configured owner (VITE_CRM_OWNER_SLUG), as a fallback
 *      while the table is empty or not reachable, so Amberly's version keeps her listings and nobody else sees them;
 *   3. clearly fake demo listings when nobody is signed in;
 *   4. otherwise an empty list.
 * Showings, liked houses, the dialogs and the Listings tab all read through `getListings()`.
 * Whenever a listing is shown, show `listingCredit()` / `listingDisclaimer()` (MLS attribution from details.attribution).
 */
import bundledListings from '../../data/listings.json' with { type: 'json' };
import { getProfile } from './profile.js';
import { FALLBACK_PHOTO, rowToListing } from './listing-rows.js';

export { fetchPublicListings, listingCredit, listingDisclaimer, listingPhoto, OWN_LISTINGS_PATH, rowToListing } from './listing-rows.js';

const ENV = (typeof import.meta !== 'undefined' && import.meta.env) || {};
const BUNDLED_OWNER_SLUG = String(ENV.VITE_CRM_OWNER_SLUG || '').trim().toLowerCase();

function demoListing(n, slug, address, price, mls) {
  return {
    id: `demo-listing-${n}`,
    rowId: `demo-row-${n}`,
    isActive: true,
    mlsNumber: mls,
    slug,
    address,
    city: 'Northfield',
    state: 'ST',
    zip: '00001',
    price,
    priceFormatted: `$${price.toLocaleString('en-US')}`,
    status: 'Active',
    heroIndex: 0,
    photos: [{ galleryUrl: FALLBACK_PHOTO, fullUrl: FALLBACK_PHOTO }],
    features: [],
    attribution: { credit: 'Demo listing - not a real property.', disclaimer: 'Sample data for trying out Homeward.' },
  };
}

/** Clearly fake listings for demo mode. */
export const DEMO_LISTINGS = [
  demoListing(1, '412-maple-street', '412 Maple Street', 399900, 'DEMO0001'),
  demoListing(2, '88-cedar-lane', '88 Cedar Lane', 339000, 'DEMO0002'),
  demoListing(3, '605-harbor-avenue', '605 Harbor Avenue', 265000, 'DEMO0003'),
];

let loaded = null; // listings from the database (already mapped); null = not loaded
let linked = []; // listings a seller client points at that are no longer active (not in `loaded`)

/** Remember inactive listings that clients are linked to, so a link keeps its photo and last status. */
export function setLinkedListings(rows) {
  linked = Array.isArray(rows) ? rows.map(rowToListing).filter((l) => l.rowId && l.address) : [];
}

/** Find a listing by its crm.listings row id (active ones first, then linked inactive ones). */
export function findListingByRowId(rowId) {
  const key = String(rowId ?? '');
  if (!key) return null;
  const all = getListings();
  return all.find((l) => l.rowId === key) || linked.find((l) => l.rowId === key) || null;
}

/** Replace the listings with rows loaded from the database. Pass null to clear. */
export function setListings(rows) {
  loaded = Array.isArray(rows) ? rows.map(rowToListing).filter((l) => l.id && l.address) : null;
  if (!Array.isArray(rows)) linked = [];
}

/** True when this signed-in agent is the owner whose listings are bundled with the build. */
function isBundledOwner(profile) {
  return Boolean(BUNDLED_OWNER_SLUG) && profile.loaded && String(profile.slug || '').toLowerCase() === BUNDLED_OWNER_SLUG;
}

/**
 * The listings to show right now (sync, safe to call from any renderer).
 * @returns {object[]}
 */
export function getListings() {
  const profile = getProfile();
  if (!profile.loaded) return DEMO_LISTINGS; // demo mode / not signed in
  if (loaded && loaded.length) return loaded;
  if (isBundledOwner(profile)) return bundledListings; // fallback for the build's own agent
  return loaded || [];
}

/** Find one listing by its id, or by its slug. */
export function findListing(idOrSlug) {
  const key = String(idOrSlug ?? '');
  if (!key) return null;
  const all = getListings();
  return all.find((l) => String(l.id) === key) || all.find((l) => l.slug === key) || null;
}
