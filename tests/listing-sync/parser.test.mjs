import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extractListingDetailJson,
  extractListingUrls,
  listingIdFromUrl,
  looksLikeListingPage,
  parseListingDetail,
  toSlug,
} from '../../scripts/lib/listing-parser.mjs';
import { extractPaginationUrls } from '../../scripts/lib/listing-sync-core.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const SOURCE = 'https://amberlyplyler.sites.c21.homes/listings/my-active-listings';
const HORSESHOE = 'https://amberlyplyler.sites.c21.homes/listing/TX/Weatherford/7101-Horseshoe-Bend-Trail-76087/219105104';
const MINERAL = 'https://amberlyplyler.sites.c21.homes/listing/TX/Mineral-Wells/605-28th-Avenue-76067/229137409';

describe('extractListingUrls (real index fixture)', () => {
  const urls = extractListingUrls(read('index.html'), SOURCE);
  it('finds each active listing once, as absolute same-origin URLs', () => {
    assert.ok(urls.length >= 3);
    assert.ok(urls.includes(HORSESHOE));
    assert.ok(urls.includes(MINERAL));
    assert.equal(new Set(urls).size, urls.length);
    for (const u of urls) assert.equal(new URL(u).origin, 'https://amberlyplyler.sites.c21.homes');
  });
  it('ignores links to other hosts and junk', () => {
    const html = `<a href="https://evil.example/listing/TX/X/1-Main/1">x</a><a href="/listing/TX/Dallas/1-Main-St-75001/777">ok</a>`;
    assert.deepEqual(extractListingUrls(html, SOURCE), ['https://amberlyplyler.sites.c21.homes/listing/TX/Dallas/1-Main-St-75001/777']);
    assert.deepEqual(extractListingUrls(html, 'not a url'), []);
    assert.deepEqual(extractListingUrls('', SOURCE), []);
  });
  it('works for another agent’s site (same parser, any source URL)', () => {
    const html = '<a href="/listing/TX/Austin/9-Oak-Ln-78701/123456">a</a>';
    assert.deepEqual(extractListingUrls(html, 'https://someoneelse.sites.c21.homes/listings/my-active-listings'), [
      'https://someoneelse.sites.c21.homes/listing/TX/Austin/9-Oak-Ln-78701/123456',
    ]);
  });
  it('reads the listing id from the URL', () => {
    assert.equal(listingIdFromUrl(HORSESHOE), '219105104');
    assert.equal(listingIdFromUrl('nope'), '');
  });
});

describe('extractPaginationUrls', () => {
  it('is empty for the real fixture (single page)', () => {
    assert.deepEqual(extractPaginationUrls(read('index.html'), SOURCE), []);
  });
  it('follows same-origin ?page=N links inside the pagination block only', () => {
    const html = `<a href="/elsewhere?page=9">no</a><div class="pagination"><ul><li><a href="/listings/my-active-listings?page=2">2</a></li><li><a href="https://evil.example/x?page=3">3</a></li><li><a href="/about">about</a></li></ul></div>`;
    assert.deepEqual(extractPaginationUrls(html, SOURCE), ['https://amberlyplyler.sites.c21.homes/listings/my-active-listings?page=2']);
  });
});

describe('extractListingDetailJson / parseListingDetail (real detail fixtures)', () => {
  it('extracts the balanced listing_detail object', () => {
    const detail = extractListingDetailJson(read('detail-horseshoe.html'));
    assert.equal(String(detail.listingid), '219105104');
    assert.equal(looksLikeListingPage(read('detail-horseshoe.html')), true);
    assert.equal(looksLikeListingPage(read('index.html')), false);
  });
  it('returns null for pages without a listing', () => {
    assert.equal(extractListingDetailJson('<html>nothing</html>'), null);
    assert.equal(extractListingDetailJson('listing_detail: {"a": '), null);
    assert.equal(parseListingDetail('<html></html>', { url: 'x' }), null);
  });
  it('handles braces and quotes inside strings', () => {
    const html = `x listing_detail: {"comments":"a } brace and \\"quote\\" { here","listingid":5} y`;
    assert.equal(extractListingDetailJson(html).listingid, 5);
  });

  it('parses 7101 Horseshoe Bend Trail', () => {
    const l = parseListingDetail(read('detail-horseshoe.html'), { url: HORSESHOE });
    assert.equal(l.id, '219105104');
    assert.equal(l.mlsNumber, '21102922');
    assert.equal(l.address, '7101 Horseshoe Bend Trail');
    assert.equal(l.slug, '7101-horseshoe-bend-trail');
    assert.equal(l.city, 'Weatherford');
    assert.equal(l.state, 'TX');
    assert.equal(l.zip, '76087');
    assert.equal(l.county, 'Parker County');
    assert.equal(l.price, 399900);
    assert.equal(l.originalPrice, 575000);
    assert.equal(l.priceReduced, true);
    assert.equal(l.priceDropAmount, 575000 - 399900);
    assert.equal(l.priceFormatted, '$399,900');
    assert.equal(l.status, 'Active');
    assert.equal(l.bedrooms, 4);
    assert.equal(l.bathrooms, 2);
    assert.equal(l.sqft, 2500);
    assert.equal(l.yearBuilt, 1972);
    assert.equal(l.garageSpaces, 2);
    assert.equal(l.lotSqft, 43560);
    assert.equal(l.schoolDistrict, 'Weatherford Isd');
    assert.match(l.description, /log cabin/);
    assert.equal(l.c21Url, HORSESHOE);
    assert.equal(l.beds, l.bedrooms);
    assert.equal(l.baths, l.bathrooms);
    assert.ok(l.features.length > 0 && l.features[0].category);
    assert.ok(l.priceHistory.length > 0 && l.priceHistory[0].price > 0);
    assert.ok(Number.isFinite(l.location.latitude) && Number.isFinite(l.location.longitude));
    assert.match(l.attribution.credit, /NTREIS/);
    assert.match(l.attribution.disclaimer, /NTREIS/);
    // source freshness comes through as an ISO timestamp
    assert.match(l.sourceUpdatedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('parses photos (40 on this listing), hero index and the overrides map', () => {
    const l = parseListingDetail(read('detail-horseshoe.html'), { url: HORSESHOE });
    assert.equal(l.photos.length, 40);
    for (const p of l.photos) {
      assert.match(p.galleryUrl, /^https:\/\//);
      assert.ok(p.width > 0 && p.height > 0);
    }
    assert.equal(l.heroIndex, 0);
    assert.equal(l.image, l.photos[0].galleryUrl);

    const withOverride = parseListingDetail(read('detail-horseshoe.html'), { url: HORSESHOE, overrides: { 219105104: { heroIndex: 7 } } });
    assert.equal(withOverride.heroIndex, 7);
    assert.equal(withOverride.image, withOverride.photos[7].galleryUrl);

    const outOfRange = parseListingDetail(read('detail-horseshoe.html'), { url: HORSESHOE, overrides: { 219105104: { heroIndex: 999 } } });
    assert.equal(outOfRange.heroIndex, 0);
  });

  it('parses 605 28th Avenue (a second real page, different county)', () => {
    const l = parseListingDetail(read('detail-28th.html'), { url: MINERAL });
    assert.equal(l.id, '229137409');
    assert.equal(l.address, '605 28th Avenue');
    assert.equal(l.city, 'Mineral Wells');
    assert.equal(l.county, 'Palo Pinto County');
    assert.equal(l.price, 265000);
    assert.ok(l.photos.length > 5);
    assert.ok(l.mlsNumber);
  });

  it('does not invent Amberly-specific defaults for another agent', () => {
    const html = 'x listing_detail: {"listingid":42,"location":{"address":"1 Test St"},"price":100000} y';
    const l = parseListingDetail(html, { url: 'https://other.sites.c21.homes/listing/TX/Waco/1-Test-St-76701/42' });
    assert.equal(l.id, '42');
    assert.equal(l.city, '');
    assert.equal(l.county, '');
    assert.equal(l.attribution.listingAgent, '');
    assert.equal(l.attribution.listingOffice, '');
    assert.ok(!JSON.stringify(l).includes('Amberly'));
    assert.ok(!JSON.stringify(l).includes('Weatherford'));
    // no photos in the source -> the site fallback image, never a crash
    assert.equal(l.photos.length, 1);
    assert.equal(l.photos[0].galleryUrl, '/listing-fallback.svg');
  });

  it('falls back to the id in the URL when the page has none', () => {
    const html = 'x listing_detail: {"location":{"address":"2 Test St"}} y';
    assert.equal(parseListingDetail(html, { url: 'https://o.sites.c21.homes/listing/TX/A/2-Test-St/555' }).id, '555');
  });
});

describe('toSlug', () => {
  it('makes url-safe slugs', () => {
    assert.equal(toSlug('605 28th Avenue'), '605-28th-avenue');
    assert.equal(toSlug('  A & B, St. '), 'a-b-st');
    assert.equal(toSlug(null), '');
  });
});