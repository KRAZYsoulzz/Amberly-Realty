/**
 * Homeward - the signed-in agent's profile (name, brokerage, site, areas, brand bits).
 *
 * Nothing about any one agent is hardcoded in the app. A profile comes from:
 *   1. the `crm.agent_profiles` row (after sign-in), or
 *   2. optional build-time env defaults (VITE_CRM_AGENT_NAME, VITE_CRM_AGENT_BROKERAGE, VITE_CRM_AREA_LABEL,
 *      VITE_CRM_SITE_URL, VITE_CRM_OWNER_SLUG) used before sign-in and in demo mode, or
 *   3. generic blanks.
 * Pure helpers only; the store (storage.js) loads and saves the row.
 */

const ENV = (typeof import.meta !== 'undefined' && import.meta.env) || {};
const envStr = (k) => String(ENV[k] || '').trim();

/** Slugs agents may not claim (kept in sync with crm.register_self). */
export const RESERVED_SLUGS = [
  'admin', 'api', 'app', 'www', 'crm', 'demo', 'support', 'help', 'login', 'signin', 'signup', 'auth',
  'listings', 'contact', 'about', 'calculator', 'homeward', 'test', 'null', 'undefined', 'static', 'assets',
  'public', 'root',
];

function blankProfile() {
  return {
    slug: envStr('VITE_CRM_OWNER_SLUG'),
    display_name: envStr('VITE_CRM_AGENT_NAME'),
    brokerage: envStr('VITE_CRM_AGENT_BROKERAGE'),
    phone: '',
    public_email: '',
    website_url: envStr('VITE_CRM_SITE_URL'),
    listing_source_url: '',
    area_label: envStr('VITE_CRM_AREA_LABEL'),
    service_areas: [],
    brand: {},
    loaded: false,
  };
}

let current = blankProfile();
const listeners = new Set();

export function getProfile() {
  return current;
}

export function subscribeProfile(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  for (const fn of listeners) {
    try {
      fn(current);
    } catch {
      /* a listener must never break the app */
    }
  }
}

/** Merge a profile row (owners.slug + agent_profiles columns) over the blanks. */
export function setProfile(row = {}) {
  const base = blankProfile();
  current = {
    ...base,
    slug: String(row.slug || base.slug || ''),
    display_name: String(row.display_name || ''),
    brokerage: String(row.brokerage || ''),
    phone: String(row.phone || ''),
    public_email: String(row.public_email || ''),
    website_url: String(row.website_url || ''),
    listing_source_url: String(row.listing_source_url || ''),
    area_label: String(row.area_label || ''),
    service_areas: Array.isArray(row.service_areas) ? row.service_areas.map((a) => String(a)).filter(Boolean) : [],
    brand: row.brand && typeof row.brand === 'object' && !Array.isArray(row.brand) ? row.brand : {},
    loaded: true,
  };
  emit();
  return current;
}

/** Back to the blank/env profile (sign-out). */
export function resetProfile() {
  current = blankProfile();
  emit();
  return current;
}

/** "Amberly Plyler" -> "Amberly" ('' when there is no name). */
export function profileFirstName(profile = current) {
  return String(profile.display_name || '').trim().split(/\s+/)[0] || '';
}

/** Short place label for headers and empty states ('' when the agent has not set one). */
export function areaLabel(profile = current) {
  return String(profile.area_label || '').trim();
}

/** Areas offered as chips in the client form. */
export function getServiceAreas(profile = current) {
  return Array.isArray(profile.service_areas) ? profile.service_areas : [];
}

/** The area a new client starts with ('' when the agent has none set). */
export function defaultArea(profile = current) {
  return getServiceAreas(profile)[0] || '';
}

export function profileTimeZone(profile = current) {
  const tz = String(profile.brand?.timezone || '').trim();
  if (!tz) return '';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return '';
  }
}

/**
 * Public page for one of the agent's listings.
 * Uses the agent's website when set, then the listing's own page, then a same-site path
 * (which is right when the CRM is hosted alongside the agent's site).
 */
export function listingPageUrl(slug, listing = null, profile = current) {
  const s = encodeURIComponent(String(slug || ''));
  const site = String(profile.website_url || '').trim().replace(/\/+$/, '');
  if (site && /^https?:\/\//i.test(site)) return `${site}/listings/${s}/`;
  const own = String(listing?.url || listing?.c21Url || listing?.sourceUrl || '').trim();
  if (/^https:\/\//i.test(own)) return own;
  return `/listings/${s}/`;
}

/** Suggest a URL slug from a name: "Jo Q. Agent" -> "jo-q-agent". */
export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 64)
    .replace(/-+$/g, '');
}

export function isValidSlug(slug) {
  const s = String(slug || '');
  return /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/.test(s) && !s.includes('--') && !RESERVED_SLUGS.includes(s);
}

function cleanUrl(text, { httpsOnly = false } = {}) {
  const raw = String(text || '').trim();
  if (!raw) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (httpsOnly ? url.protocol !== 'https:' : !/^https?:$/.test(url.protocol)) return null;
  if (!url.hostname.includes('.')) return null;
  return url.href.length <= 300 ? url.href.replace(/\/$/, url.pathname === '/' && !url.search ? '' : '/') : null;
}

/**
 * Validate and clean the sign-up / profile form. Mirrors the database checks in crm.register_self.
 * @returns {{ok: boolean, errors: Record<string,string>, value: object}}
 */
export function validateProfileInput(input = {}, { requireSlug = true } = {}) {
  const errors = {};
  const display_name = String(input.display_name || '').trim().replace(/\s+/g, ' ');
  if (!display_name) errors.display_name = 'Add your name.';
  else if (display_name.length > 120) errors.display_name = 'Use 120 characters or fewer.';

  const slug = String(input.slug || '').trim().toLowerCase();
  if (requireSlug) {
    if (!slug) errors.slug = 'Pick a web address.';
    else if (RESERVED_SLUGS.includes(slug)) errors.slug = 'That address is reserved. Try another.';
    else if (!isValidSlug(slug)) errors.slug = 'Use 3 to 64 letters, numbers or single dashes.';
  }

  const brokerage = String(input.brokerage || '').trim().slice(0, 160);
  const phone = String(input.phone || '').trim();
  if (phone.length > 40) errors.phone = 'That phone number is too long.';
  const public_email = String(input.public_email || '').trim().toLowerCase();
  if (public_email && !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(public_email)) errors.public_email = 'That email does not look right.';

  const website_url = cleanUrl(input.website_url);
  if (website_url === null) errors.website_url = 'Use a full web address, like yoursite.com.';
  const listing_source_url = cleanUrl(input.listing_source_url, { httpsOnly: true });
  if (listing_source_url === null) errors.listing_source_url = 'Use a full https address.';

  const area_label = String(input.area_label || '').trim().slice(0, 80);
  const areasRaw = Array.isArray(input.service_areas) ? input.service_areas : String(input.service_areas || '').split(',');
  const service_areas = Array.from(new Set(areasRaw.map((a) => String(a).trim().slice(0, 60)).filter(Boolean))).slice(0, 40);

  const brand = {};
  const tagline = String(input.tagline ?? input.brand?.tagline ?? '').trim().slice(0, 120);
  if (tagline) brand.tagline = tagline;
  const timezone = String(input.timezone ?? input.brand?.timezone ?? '').trim();
  if (timezone) brand.timezone = timezone.slice(0, 64);

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: {
      slug,
      display_name,
      brokerage,
      phone,
      public_email,
      website_url: website_url || '',
      listing_source_url: listing_source_url || '',
      area_label,
      service_areas,
      brand,
    },
  };
}

/** Map a sign-up form value to the arguments of crm.register_self. */
export function toRegisterSelfArgs(value) {
  const orNull = (v) => (v === '' || v === undefined ? null : v);
  return {
    p_slug: value.slug,
    p_display_name: value.display_name,
    p_brokerage: orNull(value.brokerage),
    p_phone: orNull(value.phone),
    p_public_email: orNull(value.public_email),
    p_website_url: orNull(value.website_url),
    p_listing_source_url: orNull(value.listing_source_url),
    p_area_label: orNull(value.area_label),
    p_service_areas: value.service_areas || [],
    p_brand: value.brand || {},
  };
}

export const REGISTER_ERRORS = {
  not_signed_in: 'Sign in first.',
  anonymous_not_allowed: 'Use a real email to sign up.',
  no_email: 'Your account has no email.',
  email_not_confirmed: 'Confirm your email first, then finish setup.',
  already_registered: 'This account is already set up.',
  invalid_name: 'Add your name.',
  invalid_slug: 'Use 3 to 64 letters, numbers or single dashes.',
  slug_reserved: 'That address is reserved. Try another.',
  slug_taken: 'That address is taken. Try another.',
  invalid_brand: 'Those brand details are not valid.',
  too_many_areas: 'Use 40 areas or fewer.',
  invalid_url: 'Check your web addresses.',
};
