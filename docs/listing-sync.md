# Listing sync (per agent, every 12 hours)

Status: code and migration are written and tested locally. **Nothing is applied, deployed or pushed.**

## How it works
1. `listing-sync-cron` (Netlify scheduled function, `0 */12 * * *` UTC = 00:00 and 12:00; the NTREIS refresh rule) lists the agents in
   `crm.agent_profiles` that have a `listing_source_url` and POSTs each one to `listing-sync-background` (scheduled functions are cut off
   at 30 s; background functions get 15 min).
2. `listing-sync-background` checks the shared secret, then runs `scripts/lib/listing-sync-core.mjs` for that agent:
   read the source index (follows `?page=N` links), read every detail page, upsert into `crm.listings`, copy photos into the public
   `crm-listing-photos` bucket (`{owner_id}/{listing_id}/{nn}-{hash}.jpg`; photos already copied are reused), mark listings that are no
   longer on the source `is_active = false` (rows are **never deleted**), and write one `crm.listing_sync_runs` row.
3. Safety rails: https only, private/loopback/link-local addresses refused on every redirect hop, detail links must be on the source's own
   origin, 8 MB / image-type cap on photos, no deactivation when the source returns nothing or when one run would hide more than half of
   an agent's (4+) active listings, no deactivation when the run ran out of time or a detail page failed.
4. Failure: the run row gets `status='failed'` + `error`, and `console.error('[listing-sync] FAILED ...')` goes to the function log. The cron
   function throws if it cannot start an agent, so Netlify shows it as a failed function run.

The public website build still uses `scripts/sync-listings.mjs` (writes `src/data/listings.json`); it now takes `--source=URL` /
`LISTING_SOURCE_URL` and shares the same parser. Its default source is still Amberly's page.

## Netlify environment variables (set in the Netlify UI; never commit them)
| name | what |
| --- | --- |
| `SUPABASE_URL` | project URL (or `VITE_SUPABASE_URL`, already set) |
| `SUPABASE_SERVICE_ROLE_KEY` | service role key. Server-only: never `VITE_`-prefixed |
| `LISTING_SYNC_SECRET` | any long random string; shared by the two functions |

## To wire up
- Apply `supabase/migrations/20261108000000_crm_listings_sync.sql` **after** the multi-tenant migration that creates `crm.agent_profiles`.
  It needs `agent_profiles.owner_id` and adds `listing_source_url` and `slug` if they are missing.
- Set `listing_source_url` on each agent's profile (Amberly: `https://amberlyplyler.sites.c21.homes/listings/my-active-listings`) and a unique `slug`.
- Set the three env vars, deploy, then in Netlify > Functions > `listing-sync-cron` press "Run now" and check `crm.listing_sync_runs`.
- Mount the indicator wherever wanted:
  `mountSyncIndicator(el, { fetchRuns: createRunFetcher({ supabaseUrl, anonKey, getToken }) })` from `src/js/crm/sync-status.js`.
- Websites read active listings with `POST /rest/v1/rpc/public_listings` (`Content-Profile: crm`, body `{"p_agent_slug":"amberly"}`, anon key).
- Showings / Liked Houses can read `crm.listings` (own rows) instead of `listings.json` once the app is switched over.

## Known limits
- Photo and page URLs are checked with a DNS lookup before the request; a DNS answer that changes in between is not caught.
- Photos of listings that have left the source stay in the bucket (nothing is deleted); a cleanup job can come later.
- Pagination links are followed only if they look like `?page=N` inside a `.pagination` block (Amberly's page has none to test against).
- Copying MLS data/photos is a gray area under the MLS/C21 rules; each agent should confirm with their broker. NTREIS attribution and
  disclaimer are stored in `details.attribution` and must be shown wherever the listing is shown.