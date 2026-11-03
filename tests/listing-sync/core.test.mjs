import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listingToRow, syncAgentListings } from '../../scripts/lib/listing-sync-core.mjs';
import { parseListingDetail } from '../../scripts/lib/listing-parser.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const SOURCE = 'https://amberlyplyler.sites.c21.homes/listings/my-active-listings';
const OWNER = '00000000-0000-0000-0000-00000000000a';
const ORIGIN = 'https://amberlyplyler.sites.c21.homes';
const PAGES = {
  [SOURCE]: read('index.html'),
  [`${ORIGIN}/listing/TX/Weatherford/7101-Horseshoe-Bend-Trail-76087/219105104`]: read('detail-horseshoe.html'),
  [`${ORIGIN}/listing/TX/Mineral-Wells/605-28th-Avenue-76067/229137409`]: read('detail-28th.html'),
  [`${ORIGIN}/listing/TX/Fort-Worth/2856-Fox-Trail-Lane-76108/227294824`]: read('detail-28th.html').replace('229137409', '227294824').replace('605 28th Avenue', '2856 Fox Trail Lane'),
};
const silent = { log() {}, warn() {}, error() {} };
const noDns = async () => {};

function fakeDb({ existing = [] } = {}) {
  const db = {
    runs: [], upserts: [], uploads: [], deactivations: [], failedRuns: [],
    async startRun(r) { db.runs.push({ ...r, status: 'running' }); return db.runs.length; },
    async finishRun(id, patch) { Object.assign(db.runs[id - 1], patch); },
    async recordFailedRun(r) { db.failedRuns.push(r); },
    async getExistingListings() { return existing; },
    async upsertListing(row) { db.upserts.push(row); },
    async deactivateMissing(owner, seen) {
      db.deactivations.push({ owner, seen });
      return existing.filter((r) => r.is_active && !seen.includes(r.source_listing_id)).length;
    },
    async uploadPhoto(p, buf, type) { db.uploads.push({ p, size: buf.length, type }); return `https://store.example/public/${p}`; },
  };
  return db;
}

function fakeFetch({ pages = PAGES, photoStatus = 200, failPhotosMatching = null } = {}) {
  const calls = [];
  const impl = async (url) => {
    calls.push(String(url));
    const u = String(url);
    if (u in pages) return new Response(pages[u], { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (/moxi\.onl/.test(u)) {
      if (failPhotosMatching && failPhotosMatching.test(u)) return new Response('x', { status: 500 });
      return new Response(Buffer.from([0xff, 0xd8, 0xff, 0xd9]), { status: photoStatus, headers: { 'content-type': 'image/jpeg' } });
    }
    return new Response('not found', { status: 404 });
  };
  impl.calls = calls;
  return impl;
}

const run = (db, over = {}) =>
  syncAgentListings({ ownerId: OWNER, sourceUrl: SOURCE, db, fetchImpl: fakeFetch(), assertHost: noDns, politeDelayMs: 0, log: silent, ...over });

describe('syncAgentListings', () => {
  it('upserts every listing, copies photos, records a successful run', async () => {
    const db = fakeDb();
    const res = await run(db);
    assert.equal(res.status, 'success');
    assert.equal(res.found, 3);
    assert.equal(db.upserts.length, 3);
    assert.ok(db.uploads.length > 50);
    assert.equal(res.photosCopied, db.uploads.length);
    assert.equal(db.deactivations.length, 0);
    assert.equal(db.runs.length, 1);
    assert.equal(db.runs[0].status, 'success');
    assert.equal(db.runs[0].found_count, 3);
    assert.equal(db.runs[0].upserted_count, 3);
    assert.equal(db.runs[0].error, null);

    const row = db.upserts.find((r) => r.source_listing_id === '219105104');
    assert.equal(row.owner_id, OWNER);
    assert.equal(row.address, '7101 Horseshoe Bend Trail');
    assert.equal(row.price, 399900);
    assert.equal(row.mls, '21102922');
    assert.equal(row.is_active, true);
    assert.equal(row.deactivated_at, null);
    assert.equal(row.beds, 4);
    assert.equal(row.photos.length, 40);
    assert.ok(row.photos.every((p) => p.copied && p.url.startsWith('https://store.example/public/')));
    assert.ok(row.photos.every((p) => p.path.startsWith(`${OWNER}/219105104/`)));
    assert.match(row.source_updated_at, /^\d{4}-/);
    assert.ok(row.details.attribution.disclaimer);
    // owner-scoped storage paths only
    assert.ok(db.uploads.every((u) => u.p.startsWith(`${OWNER}/`) && /\.(jpg|png|webp)$/.test(u.p)));
  });

  it('never stores agent contact data or private remarks', async () => {
    const db = fakeDb();
    await run(db);
    const blob = JSON.stringify(db.upserts);
    assert.ok(!/private_remarks|mainphone|\(682\)|\(817\)/.test(blob));
  });

  it('does not re-download photos it already copied', async () => {
    const first = fakeDb();
    await run(first);
    const existing = first.upserts.map((r) => ({ source_listing_id: r.source_listing_id, is_active: true, photos: r.photos }));
    const second = fakeDb({ existing });
    const fetchImpl = fakeFetch();
    const res = await run(second, { fetchImpl });
    assert.equal(res.status, 'success');
    assert.equal(second.uploads.length, 0);
    assert.equal(fetchImpl.calls.filter((u) => /moxi\.onl/.test(u)).length, 0);
    assert.equal(second.upserts.length, 3);
  });

  it('marks listings that left the source as inactive, and never deletes', async () => {
    const existing = [
      { source_listing_id: '219105104', is_active: true, photos: [] },
      { source_listing_id: 'SOLD-1', is_active: true, photos: [] },
      { source_listing_id: 'OLD-2', is_active: false, photos: [] },
    ];
    const db = fakeDb({ existing });
    const res = await run(db);
    assert.equal(res.deactivated, 1);
    assert.deepEqual(db.deactivations[0].seen.sort(), ['219105104', '227294824', '229137409']);
    assert.equal(db.deactivations[0].owner, OWNER);
    assert.equal(typeof db.deleteListing, 'undefined'); // the db interface has no delete at all
    assert.equal(db.runs[0].deactivated_count, 1);
  });

  it('refuses to hide most of an agent’s listings at once (layout-change guard)', async () => {
    const existing = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ source_listing_id: id, is_active: true, photos: [] }));
    const db = fakeDb({ existing });
    const res = await run(db);
    assert.equal(res.status, 'partial');
    assert.equal(db.deactivations.length, 0);
    assert.match(res.error, /not deactivating 5 of 5/);
  });

  it('fails loudly and changes nothing when the source has no listings', async () => {
    const db = fakeDb({ existing: [{ source_listing_id: '1', is_active: true, photos: [] }] });
    const errors = [];
    const res = await run(db, { fetchImpl: fakeFetch({ pages: { [SOURCE]: '<html>maintenance</html>' } }), log: { ...silent, error: (m) => errors.push(m) } });
    assert.equal(res.status, 'failed');
    assert.match(res.error, /no listings found/);
    assert.equal(db.upserts.length, 0);
    assert.equal(db.deactivations.length, 0);
    assert.equal(db.runs[0].status, 'failed');
    assert.match(db.runs[0].error, /no listings found/);
    assert.ok(errors.some((m) => /FAILED/.test(m)));
  });

  it('records a failure when the source is down', async () => {
    const db = fakeDb();
    const fetchImpl = async () => new Response('boom', { status: 503 });
    const res = await run(db, { fetchImpl });
    assert.equal(res.status, 'failed');
    assert.match(db.runs[0].error, /HTTP 503/);
    assert.equal(db.upserts.length, 0);
  });

  it('records a failed run (without starting one) for a bad source URL', async () => {
    const db = fakeDb();
    const res = await run(db, { sourceUrl: 'http://169.254.169.254/latest' });
    assert.equal(res.status, 'failed');
    assert.equal(db.runs.length, 0);
    assert.equal(db.failedRuns.length, 1);
    assert.match(db.failedRuns[0].error, /public https/);
  });

  it('keeps going when one listing page is broken, and reports partial', async () => {
    const bad = { ...PAGES, [`${ORIGIN}/listing/TX/Fort-Worth/2856-Fox-Trail-Lane-76108/227294824`]: '<html>no data</html>' };
    const db = fakeDb();
    const res = await run(db, { fetchImpl: fakeFetch({ pages: bad }) });
    assert.equal(res.status, 'partial');
    assert.equal(res.upserted, 2);
    assert.equal(res.listingFailures, 1);
    assert.equal(db.deactivations.length, 0);
    assert.equal(db.runs[0].status, 'partial');
  });

  it('a broken detail page never causes its listing to be deactivated', async () => {
    const bad = { ...PAGES, [`${ORIGIN}/listing/TX/Fort-Worth/2856-Fox-Trail-Lane-76108/227294824`]: '<html>no data</html>' };
    const existing = [{ source_listing_id: '227294824', is_active: true, photos: [] }];
    const db = fakeDb({ existing });
    await run(db, { fetchImpl: fakeFetch({ pages: bad }) });
    assert.equal(db.deactivations.length, 0);
  });

  it('falls back to the source photo link when a copy fails, and reports partial', async () => {
    const db = fakeDb();
    const res = await run(db, { fetchImpl: fakeFetch({ failPhotosMatching: /0_3_gallery/ }) });
    assert.equal(res.status, 'partial');
    assert.ok(res.photoFailures > 0);
    const uncopied = db.upserts.flatMap((r) => r.photos).filter((p) => !p.copied);
    assert.ok(uncopied.length > 0);
    assert.ok(uncopied.every((p) => p.url.startsWith('https://') && p.path === null));
  });

  it('rejects non-image photo responses', async () => {
    const pages = PAGES;
    const fetchImpl = async (url) => {
      if (String(url) in pages) return new Response(pages[url], { status: 200, headers: { 'content-type': 'text/html' } });
      return new Response('<html>not an image</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    };
    const db = fakeDb();
    const res = await run(db, { fetchImpl });
    assert.equal(db.uploads.length, 0);
    assert.equal(res.status, 'partial');
  });

  it('stops early when the time budget runs out and does not deactivate anything', async () => {
    const existing = [{ source_listing_id: 'SOLD-1', is_active: true, photos: [] }];
    const db = fakeDb({ existing });
    const res = await run(db, { deadlineMs: -1 });
    // nothing was processed: the run must report failure, not a silent success, and must not hide anything    assert.equal(res.status, 'failed');
    assert.equal(db.deactivations.length, 0);
  });
});

describe('listingToRow', () => {
  it('maps the parsed listing to crm.listings columns', () => {
    const l = parseListingDetail(read('detail-28th.html'), { url: `${ORIGIN}/listing/TX/Mineral-Wells/605-28th-Avenue-76067/229137409` });
    const row = listingToRow(l, OWNER, [], '2026-11-03T00:00:00.000Z');
    assert.deepEqual(
      Object.keys(row).sort(),
      ['address', 'baths', 'beds', 'city', 'county', 'deactivated_at', 'description', 'details', 'hero_index', 'is_active', 'last_seen_at', 'lot_sqft',
        'mls', 'original_price', 'owner_id', 'photos', 'price', 'property_type', 'slug', 'source_listing_id', 'source_updated_at', 'sqft', 'state',
        'status', 'synced_at', 'url', 'year_built', 'zip'].sort(),
    );
    assert.equal(row.synced_at, '2026-11-03T00:00:00.000Z');
    assert.equal(row.url, l.c21Url);
  });
});