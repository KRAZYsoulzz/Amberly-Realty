/**
 * Liked houses: pure helpers (no DOM, no storage) so they are easy to test.
 * A liked house is a home a client loved: one of the agent's listings, or any typed address.
 */

import { listingPageUrl } from './profile.js';

const MAX_ADDRESS = 240;
const MAX_NOTE = 280;
const MAX_URL = 500;

/**
 * Return a safe http(s) URL string, or '' when the input is empty or not http(s).
 * @param {unknown} raw
 * @returns {string}
 */
export function cleanHttpUrl(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    if (!url.hostname.includes('.')) return '';
    return url.toString().slice(0, MAX_URL);
  } catch {
    return '';
  }
}

/**
 * Safe image URL: http(s) or a path on this site. Anything else gives ''.
 * @param {unknown} raw
 * @returns {string}
 */
export function cleanImageUrl(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  if (text.startsWith('/') && !text.startsWith('//')) return text.slice(0, MAX_URL);
  return cleanHttpUrl(text);
}

/** Hero photo of one of the agent's synced listings ('' when it has none). */
export function listingHeroUrl(listing) {
  return cleanImageUrl(listing?.photos?.[listing?.heroIndex || 0]?.galleryUrl || listing?.photos?.[0]?.galleryUrl);
}

/**
 * Validate and normalize liked-house form input. Throws an Error with a short message on bad input.
 * @param {object} input
 * @returns {object} fields to store (no id / client / timestamps)
 */
export function normalizeLikedHouseInput(input = {}) {
  const address = String(input.address ?? '').trim().slice(0, MAX_ADDRESS);
  if (!address) throw new Error('Address is required.');

  const rawUrl = String(input.listing_url ?? '').trim();
  const listingUrl = cleanHttpUrl(rawUrl);
  if (rawUrl && !listingUrl) throw new Error('Link must start with http.');

  const slug = String(input.listing_slug ?? '').trim().slice(0, 160) || null;
  const price = Number(input.price);

  return {
    address,
    city: String(input.city ?? '').trim().slice(0, 120) || null,
    price: Number.isFinite(price) && price > 0 ? Math.round(price) : null,
    listing_id: String(input.listing_id ?? '').trim().slice(0, 80) || null,
    listing_slug: slug,
    listing_url: listingUrl || null,
    is_amberly_listing: Boolean(slug),
    thumbnail_url: cleanImageUrl(input.thumbnail_url) || null,
    note: String(input.note ?? '').trim().slice(0, MAX_NOTE),
  };
}

/**
 * Where an address should link.
 * 1. The agent's own listing -> their site's listing page (profile website, else a same-site path).
 * 2. A saved listing link -> that link.
 * 3. Otherwise a map search for the address.
 * @param {object} house
 * @returns {{href: string, external: boolean, kind: 'amberly'|'saved'|'map'}}
 */
export function getLikedHouseHref(house) {
  if (house?.listing_slug) {
    const href = listingPageUrl(house.listing_slug);
    return { href, external: /^https?:\/\//i.test(href), kind: 'amberly' };
  }
  const saved = cleanHttpUrl(house?.listing_url);
  if (saved) return { href: saved, external: true, kind: 'saved' };
  const query = [house?.address, house?.city].filter(Boolean).join(', ');
  return {
    href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`,
    external: true,
    kind: 'map',
  };
}

/**
 * Validate the "Purchased home" form. Throws an Error with a short message on bad input.
 * @param {object} input
 * @returns {object} client columns (purchased_*)
 */
export function normalizePurchasedHomeInput(input = {}) {
  const address = String(input.address ?? '').trim().slice(0, MAX_ADDRESS);
  if (!address) throw new Error('Address is required.');
  const rawUrl = String(input.listing_url ?? '').trim();
  const listingUrl = cleanHttpUrl(rawUrl);
  if (rawUrl && !listingUrl) throw new Error('Link must start with http.');
  const rawDate = String(input.closing_date ?? '').trim();
  if (rawDate && !/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) throw new Error('Use a real closing date.');
  const price = Number(String(input.price ?? '').replace(/[^0-9.]/g, ''));
  const slug = String(input.listing_slug ?? '').trim().slice(0, 160) || null;
  return {
    purchased_address: address,
    purchased_city: String(input.city ?? '').trim().slice(0, 120) || null,
    purchased_listing_slug: slug,
    purchased_listing_url: slug ? null : listingUrl || null,
    purchased_price: Number.isFinite(price) && price > 0 ? Math.round(price) : null,
    purchased_thumbnail_url: cleanImageUrl(input.thumbnail_url) || null,
    purchased_closing_date: rawDate || null,
  };
}

/** Link for a client's purchased home, same rules as liked houses. */
export function getPurchasedHomeHref(client) {
  return getLikedHouseHref({
    address: client?.purchased_address,
    city: client?.purchased_city,
    listing_slug: client?.purchased_listing_slug,
    listing_url: client?.purchased_listing_url,
  });
}
