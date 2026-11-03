/**
 * listing-sync-background: background function (15 minute limit, hence the `-background` suffix).
 * POST { ownerId } with header `x-listing-sync-secret` -> runs one agent's listing sync and records the run.
 * Netlify answers 202 immediately; the outcome is in `crm.listing_sync_runs` and the function log.
 * Called by `listing-sync-cron`; the secret keeps everyone else from triggering syncs.
 */
import crypto from 'node:crypto';
import { createSupabaseDb } from '../../scripts/lib/listing-sync-db.mjs';
import { syncAgentListings } from '../../scripts/lib/listing-sync-core.mjs';

const MIN_GAP_MS = 10 * 60 * 1000; // ignore repeat triggers for the same agent within 10 minutes

export function secretMatches(given, expected) {
  if (!given || !expected) return false;
  const a = crypto.createHash('sha256').update(String(given)).digest();
  const b = crypto.createHash('sha256').update(String(expected)).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function handleSync({ req, env = process.env, fetchImpl = fetch, db, sync = syncAgentListings, log = console }) {
  if (!secretMatches(req.headers.get('x-listing-sync-secret'), env.LISTING_SYNC_SECRET)) {
    log.error('[listing-sync-background] rejected: missing or wrong secret');
    return { ok: false, reason: 'unauthorized' };
  }
  let ownerId = '';
  try {
    ownerId = String((await req.json()).ownerId || '');
  } catch { /* handled below */ }
  if (!/^[0-9a-f-]{36}$/i.test(ownerId)) {
    log.error('[listing-sync-background] rejected: bad ownerId');
    return { ok: false, reason: 'bad_request' };
  }

  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const store = db || createSupabaseDb({ url: supabaseUrl, serviceKey: env.SUPABASE_SERVICE_ROLE_KEY, fetchImpl });

  try {
    const agent = await store.getAgent(ownerId);
    if (!agent?.listing_source_url) {
      await store.recordFailedRun({ ownerId, sourceUrl: null, error: 'no listing source URL is set for this agent' });
      log.error(`[listing-sync-background] agent ${ownerId} has no listing source URL`);
      return { ok: false, reason: 'no_source' };
    }
    const last = await store.lastRun(ownerId);
    if (last && last.status === 'running' && Date.now() - Date.parse(last.started_at) < MIN_GAP_MS) {
      log.warn(`[listing-sync-background] a sync for ${ownerId} is already running; skipping`);
      return { ok: false, reason: 'already_running' };
    }
    const result = await sync({ ownerId, sourceUrl: agent.listing_source_url, db: store, fetchImpl, log });
    return { ok: result.status !== 'failed', result };
  } catch (err) {
    log.error(`[listing-sync-background] FAILED for agent ${ownerId}: ${err.message}`);
    try {
      await store.recordFailedRun({ ownerId, sourceUrl: null, error: err.message });
    } catch { /* already logged */ }
    return { ok: false, reason: 'error' };
  }
}

export default async (req) => {
  await handleSync({ req });
};
