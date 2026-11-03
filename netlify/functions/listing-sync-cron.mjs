/**
 * listing-sync-cron: scheduled every 12 hours (00:00 and 12:00 UTC), which meets the NTREIS rule that
 * listing data is refreshed at least every 12 hours.
 *
 * Scheduled functions are cut off after 30 seconds, so this one only does the cheap part: it lists the agents
 * that have a listing source and hands each one to `listing-sync-background` (15 minute limit).
 * If it cannot even do that, it logs loudly and throws so the failure shows in Netlify's function log.
 *
 * Needs (Netlify env, never committed): SUPABASE_URL (or VITE_SUPABASE_URL), SUPABASE_SERVICE_ROLE_KEY,
 * LISTING_SYNC_SECRET. `URL` is set by Netlify.
 */
import { createSupabaseDb } from '../../scripts/lib/listing-sync-db.mjs';

export const config = { schedule: '0 */12 * * *' };

export async function dispatchAll({ env = process.env, fetchImpl = fetch, db, log = console } = {}) {
  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const secret = env.LISTING_SYNC_SECRET;
  const siteUrl = String(env.URL || env.DEPLOY_PRIME_URL || '').replace(/\/+$/, '');
  if (!supabaseUrl || !serviceKey || !secret || !siteUrl) {
    const missing = [
      !supabaseUrl && 'SUPABASE_URL',
      !serviceKey && 'SUPABASE_SERVICE_ROLE_KEY',
      !secret && 'LISTING_SYNC_SECRET',
      !siteUrl && 'URL',
    ].filter(Boolean);
    throw new Error(`listing sync is not configured; missing env: ${missing.join(', ')}`);
  }

  const store = db || createSupabaseDb({ url: supabaseUrl, serviceKey, fetchImpl });
  const agents = await store.listAgents();
  log.log(`[listing-sync-cron] ${agents.length} agent(s) with a listing source`);

  let dispatched = 0;
  let failed = 0;
  for (const agent of agents) {
    try {
      const res = await fetchImpl(`${siteUrl}/.netlify/functions/listing-sync-background`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-listing-sync-secret': secret },
        body: JSON.stringify({ ownerId: agent.owner_id }),
      });
      if (res.status !== 202 && !res.ok) throw new Error(`HTTP ${res.status}`);
      dispatched += 1;
    } catch (err) {
      failed += 1;
      log.error(`[listing-sync-cron] could not start sync for agent ${agent.owner_id}: ${err.message}`);
      try {
        await store.recordFailedRun({
          ownerId: agent.owner_id,
          sourceUrl: agent.listing_source_url,
          error: `sync could not be started: ${err.message}`,
        });
      } catch (recordErr) {
        log.error(`[listing-sync-cron] could not record the failure: ${recordErr.message}`);
      }
    }
  }
  if (failed > 0) throw new Error(`${failed} of ${agents.length} agent syncs could not be started`);
  return { agents: agents.length, dispatched };
}

export default async () => {
  try {
    await dispatchAll();
  } catch (err) {
    console.error(`[listing-sync-cron] FAILED: ${err.message}`);
    throw err;
  }
};
