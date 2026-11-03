import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  RESERVED_SLUGS, getProfile, setProfile, resetProfile, slugify, isValidSlug, validateProfileInput,
  toRegisterSelfArgs, profileFirstName, areaLabel, listingPageUrl,
} from '../../src/js/crm/profile.js';
import { rowToListing, listingCredit, listingDisclaimer, listingPhoto, fetchPublicListings, FALLBACK_PHOTO } from '../../src/js/crm/listing-rows.js';

describe('agent profile', () => {
  it('slugify makes a clean address name', () => {
    assert.equal(slugify('Jordan Rivera'), 'jordan-rivera');
    assert.equal(slugify("  O'Neil & Sons!! "), 'o-neil-and-sons');
    assert.equal(slugify(''), '');
  });

  it('slug rules match the database (3-64 chars, lowercase, single dashes, not reserved)', () => {
    assert.ok(isValidSlug('jordan-rivera'));
    for (const bad of ['ab', 'Jordan', 'a--b', '-ab', 'ab-', 'a b', 'x'.repeat(65), '../etc']) assert.ok(!isValidSlug(bad), bad);
    assert.ok(RESERVED_SLUGS.includes('admin'));
  });

  it('validateProfileInput cleans values and reports the first problems', () => {
    const ok = validateProfileInput({ display_name: ' Jordan   Rivera ', slug: 'Jordan-Rivera', service_areas: 'A, B, A, ,C', website_url: 'jordan.example.com', listing_source_url: 'https://jordan.example.com/l' }, { requireSlug: true });
    assert.equal(ok.ok, true);
    assert.equal(ok.value.display_name, 'Jordan Rivera');
    assert.equal(ok.value.slug, 'jordan-rivera');
    assert.deepEqual(ok.value.service_areas, ['A', 'B', 'C']);
    assert.match(ok.value.website_url, /^https:\/\/jordan\.example\.com/);

    const bad = validateProfileInput({ display_name: '', slug: 'admin', public_email: 'nope', listing_source_url: 'http://x.example.com' }, { requireSlug: true });
    assert.equal(bad.ok, false);
    for (const k of ['display_name', 'slug', 'public_email', 'listing_source_url']) assert.ok(bad.errors[k], k);
    // Editing never validates (or sends) a slug.
    assert.equal(validateProfileInput({ display_name: 'Jo' }, { requireSlug: false }).ok, true);
  });

  it('javascript: and other non-web URLs are refused', () => {
    assert.equal(validateProfileInput({ display_name: 'Jo', website_url: 'javascript:alert(1)' }).ok, false);
    assert.equal(validateProfileInput({ display_name: 'Jo', listing_source_url: 'ftp://x.example.com' }).ok, false);
  });

  it('register_self args never carry an owner id', () => {
    const { value } = validateProfileInput({ display_name: 'Jo Rivera', slug: 'jo-rivera' }, { requireSlug: true });
    const args = toRegisterSelfArgs(value);
    assert.equal(args.p_slug, 'jo-rivera');
    assert.equal(args.p_display_name, 'Jo Rivera');
    assert.ok(Object.keys(args).every((k) => k.startsWith('p_')));
    assert.ok(!Object.keys(args).some((k) => /owner|user/.test(k)));
  });

  it('profile store: generic before sign-in, own values after, cleared on reset', () => {
    resetProfile();
    assert.equal(getProfile().loaded, false);
    assert.doesNotMatch(JSON.stringify(getProfile()), /Amberly|Plyler|Weatherford|Judge Fite/i);
    setProfile({ slug: 'jo-rivera', display_name: 'Jo Rivera', area_label: 'Northfield County', service_areas: ['Northfield'] });
    assert.equal(getProfile().loaded, true);
    assert.equal(profileFirstName(), 'Jo');
    assert.equal(areaLabel(), 'Northfield County');
    assert.equal(listingPageUrl('1-main-st', { slug: '1-main-st' }, getProfile()).includes('1-main-st'), true);
    resetProfile();
    assert.equal(getProfile().loaded, false);
    assert.equal(profileFirstName(), '');
  });
});

describe('listing rows (crm.listings / public_listings)', () => {
  const row = {
    source_listing_id: 'L-9', slug: '9-oak', address: '9 Oak St', city: 'Northfield', state: 'ST', price: 300000, original_price: 320000, mls: 'M9', beds: 3, baths: 2.5,
    photos: [{ url: 'https://img.example.com/a.jpg' }], hero_index: 0,
    details: { attribution: { credit: 'Courtesy of Test MLS', disclaimer: 'Disclaimer.' }, features: ['Pool'] },
  };

  it('maps a row to the app shape', () => {
    const l = rowToListing(row);
    assert.equal(l.id, 'L-9');
    assert.equal(l.mlsNumber, 'M9');
    assert.equal(l.priceFormatted, '$300,000');
    assert.equal(l.originalPriceFormatted, '$320,000');
    assert.equal(l.bathrooms, 2.5);
    assert.equal(l.photos[0].galleryUrl, 'https://img.example.com/a.jpg');
    assert.deepEqual(l.features, ['Pool']);
  });

  it('attribution is carried through for display', () => {
    const l = rowToListing(row);
    assert.equal(listingCredit(l), 'Courtesy of Test MLS');
    assert.equal(listingDisclaimer(l), 'Disclaimer.');
    assert.equal(listingCredit(rowToListing({ ...row, details: {} })), '');
  });

  it('empty and odd rows do not throw; photo falls back', () => {
    const l = rowToListing({});
    assert.equal(l.id, '');
    assert.equal(listingPhoto(l), FALLBACK_PHOTO);
    assert.equal(rowToListing({ price: null }).priceFormatted, '');
  });

  it('public read posts the slug to the crm RPC and returns [] on any failure', async () => {
    let seen;
    const ok = await fetchPublicListings({ supabaseUrl: 'https://x.supabase.co/', anonKey: 'k', slug: ' Jo-Rivera ', fetchImpl: async (url, init) => { seen = { url, init }; return { ok: true, json: async () => [row] }; } });
    assert.equal(ok.length, 1);
    assert.equal(seen.url, 'https://x.supabase.co/rest/v1/rpc/public_listings');
    assert.deepEqual(JSON.parse(seen.init.body), { p_agent_slug: 'jo-rivera' });
    assert.equal(seen.init.headers['Content-Profile'], 'crm');
    assert.deepEqual(await fetchPublicListings({ supabaseUrl: 'https://x', anonKey: 'k', slug: 'a', fetchImpl: async () => { throw new Error('down'); } }), []);
    assert.deepEqual(await fetchPublicListings({ supabaseUrl: 'https://x', anonKey: 'k', slug: '', fetchImpl: async () => { throw new Error('no call'); } }), []);
  });
});
