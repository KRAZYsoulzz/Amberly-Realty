/**
 * Build-time listing sync for the public website: scrapes one agent's Century 21 listing source and writes
 * src/data/listings.json (last-known-good is kept on any failure; the build never breaks because of this).
 *
 *   node scripts/sync-listings.mjs                       # uses LISTING_SOURCE_URL or the default below
 *   node scripts/sync-listings.mjs --source=https://<agent>.sites.c21.homes/listings/my-active-listings
 *   node scripts/sync-listings.mjs --out=path/to/listings.json
 *
 * The CRM database sync (per agent, every 12 hours) is netlify/functions/listing-sync-*.mjs and shares the same
 * parser (scripts/lib/listing-parser.mjs).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractListingUrls, parseListingDetail } from './lib/listing-parser.mjs';
import { parseSourceUrl, safeFetchText } from './lib/safe-fetch.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../');
const overridesPath = path.join(rootDir, 'src/data/overrides.json');

// Default source: the site owner's own listings page. Override per agent with --source or LISTING_SOURCE_URL.
const DEFAULT_SOURCE_URL = 'https://amberlyplyler.sites.c21.homes/listings/my-active-listings';

function arg(name) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : '';
}

const sourceUrl = arg('source') || process.env.LISTING_SOURCE_URL || DEFAULT_SOURCE_URL;
const listingsPath = path.resolve(arg('out') || path.join(rootDir, 'src/data/listings.json'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log(`Starting listing sync from ${sourceUrl}`);

  if (process.env.SYNC_OFFLINE_TEST === '1') throw new Error('Simulated network failure (SYNC_OFFLINE_TEST=1)');
  if (!parseSourceUrl(sourceUrl)) throw new Error('listing source must be a public https URL');

  // Overrides (never overwritten)
  let overrides = {};
  if (fs.existsSync(overridesPath)) {
    try {
      overrides = JSON.parse(fs.readFileSync(overridesPath, 'utf8'));
      console.log(`Loaded overrides for ${Object.keys(overrides).length} listings.`);
    } catch (e) {
      console.warn('Could not parse src/data/overrides.json, defaulting to {}:', e.message);
    }
  }

  const { text: indexHtml, url: finalUrl } = await safeFetchText(sourceUrl);
  const urls = extractListingUrls(indexHtml, finalUrl);
  console.log(`Found ${urls.length} listing URL(s) on the index page.`);

  if (urls.length === 0 && process.env.SYNC_ALLOW_EMPTY !== '1') {
    console.warn('Zero listings discovered on index page; retaining last-known-good listings.json');
    return;
  }

  const synced = [];
  for (let i = 0; i < urls.length; i++) {
    console.log(`[${i + 1}/${urls.length}] Scraping: ${urls[i]}`);
    try {
      const { text } = await safeFetchText(urls[i]);
      const listing = parseListingDetail(text, { url: urls[i], overrides });
      if (!listing) {
        console.warn(`Could not extract listing_detail from ${urls[i]}; skipping.`);
        continue;
      }
      synced.push(listing);
    } catch (err) {
      console.warn(`Error scraping listing ${urls[i]}: ${err.message}`);
    }
    if (i < urls.length - 1) await sleep(250);
  }

  if (synced.length === 0 && process.env.SYNC_ALLOW_EMPTY !== '1') {
    console.warn('Zero listings parsed from source; retaining last-known-good listings.json');
    return;
  }

  const tmpPath = `${listingsPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(synced, null, 2) + '\n', 'utf8');
  const verified = JSON.parse(fs.readFileSync(tmpPath, 'utf8'));
  if (!Array.isArray(verified) || (verified.length === 0 && process.env.SYNC_ALLOW_EMPTY !== '1')) {
    throw new Error('Temporary file validation failed');
  }
  fs.renameSync(tmpPath, listingsPath);
  console.log(`Successfully synced ${synced.length} listings to ${listingsPath}`);
}

main().catch((err) => {
  console.warn(`Sync failed; retaining last-known-good listings.json: ${err.message}`);
  process.exit(0);
});
