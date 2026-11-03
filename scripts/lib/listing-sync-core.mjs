/**
 * One agent's listing sync: read the agent's listing source, upsert listings, copy photos to our own storage,
 * mark listings that left the source as inactive (never delete), and record the run.
 * All I/O goes through `db` and `fetchImpl`, so this is unit-testable without a network.
 */
import crypto from 'node:crypto';
import {
  extractListingUrls,
  listingIdFromUrl,
  parseListingDetail,
} from './listing-parser.mjs';
import { parseSourceUrl, safeFetch, safeFetchText } from './safe-fetch.mjs';

const MAX_PHOTOS_PER_LISTING = 60;
const MAX_INDEX_PAGES = 10;
const PHOTO_TYPES = /^image\/(jpeg|png|webp)$/;
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Follow `?page=N` links inside the index page's pagination block (same origin only). */
export function extractPaginationUrls(indexHtml, sourceUrl) {
  const block = /<div[^>]*class=["'][^"']*pagination[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(String(indexHtml || ''));
  if (!block) return [];
  let origin;
  try {
    origin = new URL(sourceUrl).origin;
  } catch {
    return [];
  }
  const urls = [];
  for (const m of block[1].matchAll(/href=["']([^"']+)["']/gi)) {
    try {
      const abs = new URL(m[1].replace(/&amp;/g, '&'), sourceUrl);
      if (abs.origin !== origin || !/[?&]page=\d+/.test(abs.search)) continue;
      abs.hash = '';
      if (!urls.includes(abs.toString())) urls.push(abs.toString());
    } catch { /* skip */ }
  }
  return urls;
}

export function listingToRow(listing, ownerId, photos, nowIso) {
  return {
    owner_id: ownerId,
    source_listing_id: listing.id,
    mls: listing.mlsNumber || null,
    slug: listing.slug || null,
    address: listing.address,
    city: listing.city || null,
    state: listing.state || null,
    zip: listing.zip || null,
    county: listing.county || null,
    price: listing.price || null,
    original_price: listing.originalPrice || null,
    status: listing.status || 'Active',
    is_active: true,
    deactivated_at: null,
    property_type: listing.propertyType || null,
    beds: listing.bedrooms,
    baths: listing.bathrooms,
    sqft: listing.sqft,
    lot_sqft: listing.lotSqft,
    year_built: listing.yearBuilt,
    description: listing.description || null,
    photos,
    hero_index: listing.heroIndex || 0,
    url: listing.c21Url || null,
    details: {
      features: listing.features,
      priceHistory: listing.priceHistory,
      priceReduced: listing.priceReduced,
      bathsFull: listing.bathsFull,
      bathsHalf: listing.bathsHalf,
      lotAcreage: listing.lotAcreage,
      garageSpaces: listing.garageSpaces,
      hoaFee: listing.hoaFee,
      subdivision: listing.subdivision,
      schoolDistrict: listing.schoolDistrict,
      elementarySchool: listing.elementarySchool,
      latitude: listing.location?.latitude ?? null,
      longitude: listing.location?.longitude ?? null,
      attribution: listing.attribution,
    },
    source_updated_at: listing.sourceUpdatedAt,
    synced_at: nowIso,
    last_seen_at: nowIso,
  };
}

function photoPath(ownerId, listingId, index, sourceUrl, contentType) {
  const hash = crypto.createHash('sha1').update(sourceUrl).digest('hex').slice(0, 12);
  const safeId = String(listingId).replace(/[^A-Za-z0-9_-]/g, '_');
  return `${ownerId}/${safeId}/${String(index).padStart(2, '0')}-${hash}.${EXT[contentType] || 'jpg'}`;
}

/** Copy a listing's photos to our storage. Photos already copied (same source URL) are reused. */
async function copyPhotos({ listing, ownerId, existingPhotos, db, safeFetchOpts, stats, log }) {
  const known = new Map((Array.isArray(existingPhotos) ? existingPhotos : []).filter((p) => p?.copied).map((p) => [p.sourceUrl, p]));
  const wanted = listing.photos.filter((p) => /^https:\/\//.test(p.galleryUrl)).slice(0, MAX_PHOTOS_PER_LISTING);
  const out = new Array(wanted.length);
  let next = 0;

  async function worker() {
    for (;;) {
      const i = next++;
      if (i >= wanted.length) return;
      const p = wanted[i];
      const reuse = known.get(p.galleryUrl);
      if (reuse) {
        out[i] = { ...reuse, width: p.width, height: p.height };
        continue;
      }
      try {
        const res = await safeFetch(p.galleryUrl, { ...safeFetchOpts, maxBytes: 8 * 1024 * 1024, allowedTypes: PHOTO_TYPES });
        const path = photoPath(ownerId, listing.id, i, p.galleryUrl, res.contentType);
        const url = await db.uploadPhoto(path, res.buffer, res.contentType);
        out[i] = { url, path, sourceUrl: p.galleryUrl, width: p.width, height: p.height, copied: true };
        stats.photosCopied += 1;
      } catch (err) {
        // Keep the source link as a fallback so the listing still shows a picture; try again next run.
        stats.photoFailures += 1;
        log.warn(`photo copy failed for listing ${listing.id} #${i}: ${err.message}`);
        out[i] = { url: p.galleryUrl, path: null, sourceUrl: p.galleryUrl, width: p.width, height: p.height, copied: false };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, wanted.length) }, worker));
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Runs one agent's sync and ALWAYS records the outcome. Never throws for per-agent problems: returns
 * { status, error, ...stats }. Status is 'success', 'partial' (some pages or photos failed) or 'failed'.
 */
export async function syncAgentListings({
  ownerId,
  sourceUrl,
  db,
  fetchImpl = fetch,
  assertHost,
  now = () => new Date(),
  politeDelayMs = 250,
  deadlineMs = 12 * 60 * 1000,
  log = console,
}) {
  const startedAt = Date.now();
  const stats = { found: 0, upserted: 0, deactivated: 0, photosCopied: 0, photoFailures: 0, listingFailures: 0 };
  const safeFetchOpts = { fetchImpl, ...(assertHost ? { assertHost } : {}) };
  const errors = [];
  let runId = null;

  const finish = async (status, error) => {
    const result = { status, error: error || null, ...stats };
    const patch = {
      status,
      error: error ? String(error).slice(0, 1000) : null,
      found_count: stats.found,
      upserted_count: stats.upserted,
      deactivated_count: stats.deactivated,
      photos_copied: stats.photosCopied,
      photo_failures: stats.photoFailures,
      details: { listingFailures: stats.listingFailures, errors: errors.slice(0, 10) },
    };
    try {
      if (runId) await db.finishRun(runId, patch);
      else await db.recordFailedRun({ ownerId, sourceUrl, error: error || 'unknown error' });
    } catch (recordErr) {
      log.error(`[listing-sync] could not record run for ${ownerId}: ${recordErr.message}`);
    }
    if (status === 'failed') log.error(`[listing-sync] FAILED for agent ${ownerId}: ${error}`);
    else if (status === 'partial') log.warn(`[listing-sync] partial for agent ${ownerId}: ${JSON.stringify(result)}`);
    else log.log(`[listing-sync] ok for agent ${ownerId}: ${JSON.stringify(result)}`);
    return result;
  };

  try {
    if (!parseSourceUrl(sourceUrl)) throw new Error('listing source URL is missing or not a public https address');
    runId = await db.startRun({ ownerId, sourceUrl });

    // 1. Index page(s) -> detail URLs
    const detailUrls = [];
    const visited = new Set();
    let queue = [sourceUrl];
    while (queue.length && visited.size < MAX_INDEX_PAGES) {
      const pageUrl = queue.shift();
      if (visited.has(pageUrl)) continue;
      visited.add(pageUrl);
      const { text, url: finalUrl } = await safeFetchText(pageUrl, safeFetchOpts);
      for (const u of extractListingUrls(text, finalUrl)) if (!detailUrls.includes(u)) detailUrls.push(u);
      queue.push(...extractPaginationUrls(text, finalUrl).filter((u) => !visited.has(u)));
    }
    stats.found = detailUrls.length;
    if (detailUrls.length === 0) {
      throw new Error('no listings found on the source page (page layout may have changed); nothing was changed');
    }
    const seenIds = detailUrls.map(listingIdFromUrl).filter(Boolean);

    // 2. Each detail page -> upsert (photos copied first)
    const existing = await db.getExistingListings(ownerId);
    const existingById = new Map(existing.map((r) => [r.source_listing_id, r]));
    let timedOut = false;

    for (let i = 0; i < detailUrls.length; i += 1) {
      if (Date.now() - startedAt > deadlineMs) {
        timedOut = true;
        errors.push('time budget reached before every listing was processed');
        break;
      }
      const url = detailUrls[i];
      try {
        const { text } = await safeFetchText(url, safeFetchOpts);
        const listing = parseListingDetail(text, { url });
        if (!listing || !listing.id || !listing.address) throw new Error('page has no readable listing_detail');
        const photos = await copyPhotos({
          listing, ownerId, existingPhotos: existingById.get(listing.id)?.photos, db, safeFetchOpts, stats, log,
        });
        await db.upsertListing(listingToRow(listing, ownerId, photos, now().toISOString()));
        stats.upserted += 1;
      } catch (err) {
        stats.listingFailures += 1;
        errors.push(`${url}: ${err.message}`);
        log.warn(`[listing-sync] listing failed ${url}: ${err.message}`);
      }
      if (i < detailUrls.length - 1 && politeDelayMs) await sleep(politeDelayMs);
    }

    if (stats.upserted === 0) throw new Error(`every listing failed to sync (${errors[0] || 'unknown'})`);

    // 3. Anything we had as active that is no longer on the source becomes inactive. Skipped if the run was cut short,
    //    and refused if it would hide most of the agent's listings at once (a changed page layout looks like that).
    if (!timedOut) {
      const activeBefore = existing.filter((r) => r.is_active).length;
      const wouldHide = existing.filter((r) => r.is_active && !seenIds.includes(r.source_listing_id)).length;
      if (activeBefore >= 4 && wouldHide > activeBefore / 2) {
        errors.push(`not deactivating ${wouldHide} of ${activeBefore} active listings in one run (looks like a layout change)`);
        return await finish('partial', errors[errors.length - 1]);
      }
      if (wouldHide > 0) stats.deactivated = await db.deactivateMissing(ownerId, seenIds);
    }

    const clean = stats.listingFailures === 0 && stats.photoFailures === 0 && !timedOut;
    return await finish(clean ? 'success' : 'partial', clean ? null : errors[0] || `${stats.photoFailures} photo(s) could not be copied`);
  } catch (err) {
    return await finish('failed', err.message);
  }
}
