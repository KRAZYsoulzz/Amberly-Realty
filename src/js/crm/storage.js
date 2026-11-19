/**
 * Amberly CRM ("Parker County Porchlight") — Reactive Store & Walled-Off Dual Adapter
 *
 * ISOLATION & RELIABILITY GUARANTEES:
 * 1. All Supabase PostgREST requests include `'Accept-Profile': 'crm'` and
 *    `'Content-Profile': 'crm'`, targeting ONLY the walled-off `crm` schema
 *    and NEVER touching `public` or `private` Hearth tables.
 * 2. Supabase sessions (`access_token`, `refresh_token`, `expires_at`) are persisted
 *    in `localStorage` so the installed PWA stays signed in across launches, with
 *    proactive auto-refresh 60s before token expiry and automatic 401 retry.
 * 3. Every write is tracked in `dirtyOps` until confirmed by Supabase. If a write fails,
 *    the store notifies `onWriteError` listeners so the UI shows a clear toast with a
 *    1-tap Retry button instead of fire-and-forget.
 * 4. `syncFromSupabase()` flushes pending `dirtyOps` and merges remote records with
 *    any unsynced local records rather than overwriting local work.
 */

import {
  addCalendarDays,
  addYearsCalendarDate,
  CRM_BROADCAST_CHANNEL,
  CRM_STORAGE_KEY,
  CRM_SUPABASE_SCHEMA,
  generateUuid,
  getTodayDateString,
  setCrmTimeZone,
  normalizeEmail,
  normalizePhone,
  ACTIVE_STAGE_KEYS,
  STAGE_DEFAULT_INTERVALS,
  defaultStageForRole,
  stageForRole,
} from './models.js';
import { normalizeLikedHouseInput } from './liked.js';
import { defaultArea, getProfile, profileTimeZone, REGISTER_ERRORS, resetProfile, setProfile, toRegisterSelfArgs } from './profile.js';
import { OWN_LISTINGS_PATH, setLinkedListings, setListings } from './listings.js';
import {
  AVATAR_BUCKET,
  avatarPath,
  blobToDataUrl,
  getAvatarCloudAvailable,
  setAvatarCloudAvailable,
  setSignedAvatarUrls,
} from './avatars.js';
import { buildDemoSeedState } from './seed-data.js';
import { DEFAULT_NOTIFICATION_PREFS, normalizeNotificationPrefs } from './notifications.js';

export const SESSION_STORAGE_KEY = 'amberly_crm_supabase_session_v1';
const LOCAL_OWNER_KEY = 'homeward_local_owner_v1';

/**
 * Recalculate `last_contacted_at` for a client from outbound/interactive contact logs (`channel !== 'inquiry'`).
 * @param {string} clientId
 * @param {Array<object>} contactLogs
 * @returns {string|null}
 */
function computeLatestOutboundContactIso(clientId, contactLogs) {
  let latestMs = -Infinity;
  let latestIso = null;
  for (const log of contactLogs) {
    if (log.client_id !== clientId || log.channel === 'inquiry') continue;
    const ms = Date.parse(log.contacted_at || log.created_at || '');
    if (Number.isFinite(ms) && ms > latestMs) {
      latestMs = ms;
      latestIso = log.contacted_at || log.created_at;
    }
  }
  return latestIso;
}

/**
 * Strip client-only generated columns before sending a client row to PostgREST.
 * @param {object} clientRecord
 * @param {string|null} fallbackOwnerId
 * @returns {object}
 */
function sanitizeClientForDb(clientRecord, fallbackOwnerId = null) {
  const { email_norm, phone_norm, _clear_archive, _clear_purchased, _clear_cols, avatar_data_url, ...rest } = clientRecord;
  void avatar_data_url; // local-mode photo, never sent to the database
  // The archive columns come from the newer migration. Omit them while empty so clients
  // that were never archived still save against a database that has not had it applied.
  // A restore sends explicit nulls (`_clear_archive`) so the stale archive values are cleared.
  if (!_clear_archive) {
    for (const key of ['archive_note', 'archived_at', 'archived_from_stage']) {
      if (rest[key] === null || rest[key] === undefined) delete rest[key];
    }
  }
  // Purchased-home columns come from the same migration. Same rule: omit while empty,
  // send explicit nulls only when the home was just removed (`_clear_purchased`).
  if (!_clear_purchased) {
    for (const key of PURCHASED_KEYS) {
      if (rest[key] === null || rest[key] === undefined) delete rest[key];
    }
  }
  // Follow-up labels and the photo path come from the avatars/follow-ups migration. Same rule:
  // omit while empty, send explicit nulls only for the columns listed in `_clear_cols`.
  const clearCols = new Set(Array.isArray(_clear_cols) ? _clear_cols : []);
  // Seller listing link columns come from the seller-stages migration. Same rule: omit while empty.
  for (const key of SELLER_LISTING_KEYS) {
    if ((rest[key] === null || rest[key] === undefined) && !clearCols.has(key)) delete rest[key];
  }
  const migrationMissing = getAvatarCloudAvailable() === false; // columns not there yet: never send them
  for (const key of EXTRA_CLIENT_KEYS) {
    if (migrationMissing || ((rest[key] === null || rest[key] === undefined) && !clearCols.has(key))) delete rest[key];
  }
  return {
    ...rest,
    owner_id: rest.owner_id || fallbackOwnerId,
  };
}

/** Client columns added by the 20261106 migration (follow-up reasons, photo). */
export const EXTRA_CLIENT_KEYS = ['followup_label', 'next_followup_on', 'next_followup_label', 'avatar_path'];

/** Client columns added by the seller-stages migration (the seller's own listing). */
export const SELLER_LISTING_KEYS = ['seller_listing_id', 'seller_listing_address', 'seller_listing_url', 'seller_listing_thumbnail_url'];

const PURCHASED_KEYS = [
  'purchased_address',
  'purchased_city',
  'purchased_listing_slug',
  'purchased_listing_url',
  'purchased_price',
  'purchased_closing_date',
  'purchased_thumbnail_url',
];

/**
 * Merge a remote table array with local records so unsynced local changes are never overwritten.
 * @param {Array<object>} localItems
 * @param {Array<object>} remoteItems
 * @param {string} tableName
 * @param {Array<object>} dirtyOps
 * @param {string} sortField
 * @param {'asc'|'desc'} sortDir
 * @returns {Array<object>}
 */
function mergeTableRecords(localItems, remoteItems, tableName, dirtyOps, sortField = 'created_at', sortDir = 'desc') {
  const deletedIds = new Set(
    dirtyOps
      .filter((op) => op.table === tableName && op.op === 'delete')
      .map((op) => op.recordId),
  );
  const dirtyUpsertIds = new Set(
    dirtyOps
      .filter((op) => op.table === tableName && op.op === 'upsert')
      .map((op) => op.recordId),
  );

  const mergedMap = new Map();

  for (const remote of Array.isArray(remoteItems) ? remoteItems : []) {
    if (!remote || !remote.id || deletedIds.has(remote.id)) continue;
    mergedMap.set(remote.id, remote);
  }

  for (const local of Array.isArray(localItems) ? localItems : []) {
    if (!local || !local.id || deletedIds.has(local.id)) continue;
    const existingRemote = mergedMap.get(local.id);

    if (!existingRemote) {
      // Preserve unsynced local records (or non-demo records created locally before sign-in)
      if (dirtyUpsertIds.has(local.id) || !local.is_demo) {
        mergedMap.set(local.id, local);
      }
      continue;
    }

    if (dirtyUpsertIds.has(local.id)) {
      mergedMap.set(local.id, local);
      continue;
    }

    const localTs = Date.parse(local.updated_at || local.created_at || '') || 0;
    const remoteTs = Date.parse(existingRemote.updated_at || existingRemote.created_at || '') || 0;
    if (localTs > remoteTs) {
      mergedMap.set(local.id, local);
    }
  }

  const list = Array.from(mergedMap.values());
  list.sort((a, b) => {
    const valA = String(a?.[sortField] || '');
    const valB = String(b?.[sortField] || '');
    return sortDir === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
  });
  return list;
}

/**
 * Create the Homeward CRM reactive store instance.
 */
export function createCrmStore(opts = {}) {
  const supabaseUrl = String(
    opts.supabaseUrl ??
      (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_SUPABASE_URL : '') ??
      '',
  )
    .trim()
    .replace(/\/+$/, '');
  const supabaseAnonKey = String(
    opts.supabaseAnonKey ??
      (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_SUPABASE_ANON_KEY : '') ??
      '',
  ).trim();

  const listeners = new Set();
  const writeErrorListeners = new Set();
  let broadcastChannel = null;
  let refreshTimer = null;
  let refreshPromise = null;

  let state = {
    version: 1,
    demo_seeded: false,
    demo_wiped: false,
    demo_banner_dismissed: false,
    client_safe_view: false,
    mode: 'demo', // 'demo' | 'supabase'
    loading: false,
    syncStatus: 'Saved locally',
    error: null,
    lastSyncError: null,
    authUser: null,
    supabaseConfigured: Boolean(supabaseUrl && supabaseAnonKey),
    dirtyOps: [],
    clients: [],
    notes: [],
    contact_logs: [],
    key_dates: [],
    showings: [],
    liked_houses: [],
    notification_prefs: { ...DEFAULT_NOTIFICATION_PREFS },
    reminder_queue: [],
  };

  function notify() {
    for (const fn of listeners) {
      try {
        fn(state);
      } catch {
        // Ignore subscriber error
      }
    }
  }

  function emitWriteError(message, contextLabel = 'Cloud save') {
    state.lastSyncError = message;
    state.syncStatus = 'Sync failed · Pending retry';
    notify();
    for (const fn of writeErrorListeners) {
      try {
        fn({
          message,
          contextLabel,
          pendingCount: state.dirtyOps.length,
          retry: () => retryPendingWrites(),
        });
      } catch {
        // Ignore listener error
      }
    }
  }

  function persistLocal() {
    try {
      const serializable = {
        version: 1,
        demo_seeded: state.demo_seeded,
        demo_wiped: state.demo_wiped,
        demo_banner_dismissed: state.demo_banner_dismissed,
        client_safe_view: state.client_safe_view,
        dirtyOps: state.dirtyOps,
        clients: state.clients,
        notes: state.notes,
        contact_logs: state.contact_logs,
        key_dates: state.key_dates,
        showings: state.showings,
        liked_houses: state.liked_houses,
        notification_prefs: state.notification_prefs,
        reminder_queue: state.reminder_queue,
      };
      window.localStorage.setItem(CRM_STORAGE_KEY, JSON.stringify(serializable));
    } catch (err) {
      state.error = `Local storage write failed: ${err?.message || 'Quota exceeded'}`;
    }
  }

  function persistSession(sessionUser) {
    try {
      if (!sessionUser) {
        window.localStorage.removeItem(SESSION_STORAGE_KEY);
        window.sessionStorage?.removeItem?.(SESSION_STORAGE_KEY);
      } else {
        window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessionUser));
      }
    } catch {
      // Ignore storage error
    }
  }

  function readStoredSession() {
    try {
      const rawLocal = window.localStorage.getItem(SESSION_STORAGE_KEY);
      if (rawLocal) return JSON.parse(rawLocal);
      const rawSession = window.sessionStorage?.getItem?.(SESSION_STORAGE_KEY);
      if (rawSession) {
        const parsed = JSON.parse(rawSession);
        window.localStorage.setItem(SESSION_STORAGE_KEY, rawSession);
        window.sessionStorage?.removeItem?.(SESSION_STORAGE_KEY);
        return parsed;
      }
    } catch {
      // Ignore parse error
    }
    return null;
  }

  function enqueueDirtyOp(table, op, recordId, payload = null, patchFilter = null) {
    const filtered = state.dirtyOps.filter(
      (item) => !(item.table === table && item.recordId === recordId),
    );
    // Keep a pending "clear archive columns" marker when a later edit replaces the queued op.
    const prior = state.dirtyOps.find((item) => item.table === table && item.recordId === recordId);
    if (payload && op === 'upsert') {
      if (prior?.payload?._clear_archive && !payload._clear_archive) payload = { ...payload, _clear_archive: true };
      if (prior?.payload?._clear_purchased && !payload._clear_purchased) payload = { ...payload, _clear_purchased: true };
      const priorCols = prior?.payload?._clear_cols;
      if (Array.isArray(priorCols) && priorCols.length) {
        payload = { ...payload, _clear_cols: [...new Set([...(payload._clear_cols || []), ...priorCols])] };
      }
    }
    state.dirtyOps = [
      ...filtered,
      {
        id: generateUuid(),
        table,
        op,
        recordId,
        payload,
        patchFilter,
        timestamp: new Date().toISOString(),
      },
    ];
    persistLocal();
  }

  function clearDirtyOp(opId) {
    state.dirtyOps = state.dirtyOps.filter((item) => item.id !== opId);
    persistLocal();
  }

  function hydrateFromLocalStorage() {
    const todayStr = getTodayDateString();
    const seed = buildDemoSeedState(todayStr);

    try {
      const raw = window.localStorage.getItem(CRM_STORAGE_KEY);
      if (!raw) {
        state = {
          ...state,
          ...seed,
          demo_seeded: true,
          demo_wiped: false,
          demo_banner_dismissed: false,
          dirtyOps: [],
        };
        persistLocal();
        return;
      }

      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        state = {
          ...state,
          ...seed,
          demo_seeded: true,
          demo_wiped: false,
          demo_banner_dismissed: false,
          dirtyOps: [],
        };
        persistLocal();
        return;
      }

      const hasAnyDemo = Array.isArray(parsed.clients) && parsed.clients.some((c) => c.is_demo);
      if (!parsed.demo_wiped && !parsed.demo_seeded && !hasAnyDemo) {
        const existingIds = new Set((parsed.clients || []).map((c) => c.id));
        const mergedClients = [
          ...(parsed.clients || []),
          ...seed.clients.filter((c) => !existingIds.has(c.id)),
        ];
        state = {
          ...state,
          version: 1,
          demo_seeded: true,
          demo_wiped: false,
          demo_banner_dismissed: Boolean(parsed.demo_banner_dismissed),
          client_safe_view: false,
          dirtyOps: Array.isArray(parsed.dirtyOps) ? parsed.dirtyOps : [],
          clients: mergedClients,
          notes: [...(parsed.notes || []), ...seed.notes],
          contact_logs: [...(parsed.contact_logs || []), ...seed.contact_logs],
          key_dates: [...(parsed.key_dates || []), ...seed.key_dates],
          showings: [...(parsed.showings || []), ...seed.showings],
          liked_houses: [...(parsed.liked_houses || []), ...seed.liked_houses],
          notification_prefs: normalizeNotificationPrefs(parsed.notification_prefs || seed.notification_prefs),
          reminder_queue: parsed.reminder_queue || [],
        };
        persistLocal();
        return;
      }

      state = {
        ...state,
        version: 1,
        demo_seeded: Boolean(parsed.demo_seeded ?? true),
        demo_wiped: Boolean(parsed.demo_wiped),
        demo_banner_dismissed: Boolean(parsed.demo_banner_dismissed),
        client_safe_view: false,
        dirtyOps: Array.isArray(parsed.dirtyOps) ? parsed.dirtyOps : [],
        clients: Array.isArray(parsed.clients) ? parsed.clients : [],
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        contact_logs: Array.isArray(parsed.contact_logs) ? parsed.contact_logs : [],
        key_dates: Array.isArray(parsed.key_dates) ? parsed.key_dates : [],
        showings: Array.isArray(parsed.showings) ? parsed.showings : [],
        liked_houses: Array.isArray(parsed.liked_houses) ? parsed.liked_houses : [],
        notification_prefs: normalizeNotificationPrefs(parsed.notification_prefs || seed.notification_prefs),
        reminder_queue: Array.isArray(parsed.reminder_queue) ? parsed.reminder_queue : [],
      };
    } catch {
      state = {
        ...state,
        ...seed,
        demo_seeded: true,
        demo_wiped: false,
        demo_banner_dismissed: false,
        dirtyOps: [],
      };
      persistLocal();
    }
  }

  /**
   * Schedule automatic Supabase access_token refresh 60 seconds before expiry.
   */
  function scheduleTokenRefresh() {
    if (refreshTimer) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }
    if (!state.authUser?.refresh_token || !state.authUser?.expires_at) return;
    const msUntilExpiry = Number(state.authUser.expires_at) - Date.now();
    const refreshInMs = Math.max(5_000, msUntilExpiry - 60_000);
    refreshTimer = setTimeout(() => {
      refreshSupabaseSession().catch(() => {
        // Will retry on next API request or manual sync
      });
    }, refreshInMs);
  }

  /**
   * Refresh the active Supabase session using the stored `refresh_token`.
   */
  async function refreshSupabaseSession() {
    if (!supabaseUrl || !supabaseAnonKey || !state.authUser?.refresh_token) {
      throw new Error('No refresh token available.');
    }
    if (refreshPromise) return refreshPromise;

    refreshPromise = (async () => {
      const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: {
          apikey: supabaseAnonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          refresh_token: state.authUser.refresh_token,
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(
          errBody.error_description || errBody.msg || `Session refresh failed (${res.status})`,
        );
      }

      const session = await res.json();
      const expiresAtMs = session.expires_at
        ? Number(session.expires_at) * 1000
        : Date.now() + Number(session.expires_in || 3600) * 1000;

      state.authUser = {
        id: session.user?.id || state.authUser.id,
        email: session.user?.email || state.authUser.email,
        role: session.user?.role || 'authenticated',
        access_token: session.access_token,
        refresh_token: session.refresh_token || state.authUser.refresh_token,
        expires_at: expiresAtMs,
      };
      persistSession(state.authUser);
      scheduleTokenRefresh();
      notify();
      return state.authUser;
    })();

    try {
      return await refreshPromise;
    } finally {
      refreshPromise = null;
    }
  }

  /**
   * Execute a PostgREST request strictly against the walled-off `crm` schema.
   * Automatically refreshes expired tokens before calling and retries once on HTTP 401.
   */
  async function crmRestFetch(path, options = {}, isRetry = false) {
    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error('Supabase URL and Anon Key are not configured.');
    }

    if (
      state.authUser?.refresh_token &&
      state.authUser?.expires_at &&
      Date.now() >= Number(state.authUser.expires_at) - 60_000
    ) {
      try {
        await refreshSupabaseSession();
      } catch {
        // Proceed with current token; 401 handler below will catch if rejected
      }
    }

    const token = state.authUser?.access_token || supabaseAnonKey;
    const headers = {
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${token}`,
      'Accept-Profile': CRM_SUPABASE_SCHEMA,
      'Content-Profile': CRM_SUPABASE_SCHEMA,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    };

    const res = await fetch(`${supabaseUrl}/rest/v1/${path.replace(/^\/+/, '')}`, {
      ...options,
      headers,
    });

    if (res.status === 401 && !isRetry && state.authUser?.refresh_token) {
      await refreshSupabaseSession();
      return crmRestFetch(path, options, true);
    }

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Supabase CRM (${res.status}): ${errBody || res.statusText}`);
    }
    if (res.status === 204) return null;
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  /**
   * Execute a single dirty operation against Supabase `crm` schema.
   */
  async function executeDirtyOp(opItem) {
    const ownerId = state.authUser?.id || null;
    const { table, op, recordId, payload } = opItem;

    if (op === 'delete') {
      await crmRestFetch(`${table}?id=eq.${encodeURIComponent(recordId)}`, {
        method: 'DELETE',
      });
      return;
    }

    if (op === 'upsert') {
      const bodyObj =
        table === 'clients'
          ? sanitizeClientForDb(payload, ownerId)
          : { ...payload, owner_id: payload.owner_id || ownerId };
      // Optional newer column: leave it out while empty so an unmigrated database still saves tours.
      if (table === 'showings' && !bodyObj.property_listing_url) delete bodyObj.property_listing_url;
      await crmRestFetch(table, {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(bodyObj),
      });
    }
  }

  /**
   * Flush all queued `dirtyOps` to Supabase with 1 automatic retry on transient failure.
   */
  async function flushDirtyOps({ silentToast = false, contextLabel = 'Cloud save' } = {}) {
    if (state.mode !== 'supabase' || !state.authUser?.access_token) return { ok: true };
    if (state.dirtyOps.length === 0) return { ok: true };

    const queueSnapshot = [...state.dirtyOps];
    let firstError = null;
    for (const opItem of queueSnapshot) {
      let succeeded = false;
      let lastErr = null;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await executeDirtyOp(opItem);
          succeeded = true;
          break;
        } catch (err) {
          lastErr = err;
        }
      }

      if (succeeded) {
        clearDirtyOp(opItem.id);
      } else {
        const msg =
          lastErr?.message || `Couldn't sync ${contextLabel.toLowerCase()} to Supabase.`;
        if (!silentToast) {
          emitWriteError(msg, contextLabel);
        } else {
          state.lastSyncError = msg;
        }
        // Liked houses live in a newer table. If it is missing, keep the write queued and
        // keep flushing everything else instead of blocking the whole queue behind it.
        if (opItem.table === 'liked_houses') {
          firstError = firstError || msg;
          continue;
        }
        return { ok: false, error: msg };
      }
    }
    if (firstError) return { ok: false, error: firstError };

    state.lastSyncError = null;
    state.syncStatus = 'Synced · crm schema';
    notify();
    return { ok: true };
  }

  /**
   * Retry any pending failed writes and then merge-sync with Supabase.
   */
  async function retryPendingWrites() {
    const res = await flushDirtyOps({ silentToast: false, contextLabel: 'Retry sync' });
    if (res.ok) {
      await syncFromSupabase();
    }
    return res;
  }

  let syncRunsCache = { at: 0, value: null };
  /** Latest and last-good listing sync runs for the sync indicator (cached for a minute). */
  async function getSyncRuns() {
    if (state.mode !== 'supabase' || !state.authUser?.access_token) return { latest: null, lastGood: null };
    if (syncRunsCache.value && Date.now() - syncRunsCache.at < 60_000) return syncRunsCache.value;
    const cols = 'select=status,started_at,finished_at,error,upserted_count';
    const [latest, lastGood] = await Promise.all([
      crmRestFetch(`listing_sync_runs?${cols}&order=started_at.desc&limit=1`),
      crmRestFetch(`listing_sync_runs?${cols}&status=in.(success,partial)&order=started_at.desc&limit=1`),
    ]);
    syncRunsCache = { at: Date.now(), value: { latest: latest?.[0] || null, lastGood: lastGood?.[0] || null } };
    return syncRunsCache.value;
  }

  const SILENT_SYNC_COOLDOWN_MS = 10_000;
  let syncInFlight = null;
  let lastSyncCompletedAt = 0;
  let lastListingsSnapshot = '';
  let autoSyncBound = false;

  function computeSyncSnapshot(s) {
    return JSON.stringify([
      s.clients,
      s.notes,
      s.contact_logs,
      s.key_dates,
      s.showings,
      s.liked_houses,
      s.notification_prefs,
      s.dirtyOps.length,
    ]);
  }

  /**
   * Sync from the walled-off `crm` schema, flushing pending local writes first and
   * merging remote records with any remaining unsynced local records (never overwriting).
   *
   * When `{ silent: true }` is passed (foreground/focus/online auto-sync):
   * - Respects `minIntervalMs` (default 10s, bypassed when `force: true`, e.g. coming back online)
   * - Deduplicates concurrent in-flight syncs
   * - Skips `notify()` when nothing changed so open modals / half-typed notes are never disrupted
   */
  async function syncFromSupabase({ silent = false, force = false, minIntervalMs = SILENT_SYNC_COOLDOWN_MS } = {}) {
    if (state.mode !== 'supabase' || !state.authUser?.access_token) return;
    if (silent) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (syncInFlight) return syncInFlight;
      if (!force && Date.now() - lastSyncCompletedAt < minIntervalMs) return;
    } else if (syncInFlight) {
      return syncInFlight;
    }

    const beforeSnapshot = computeSyncSnapshot(state);
    const prevStatus = state.syncStatus;

    if (!silent) {
      state.loading = true;
      state.syncStatus = 'Syncing crm schema…';
      notify();
    }

    const run = (async () => {
      try {
        if (state.dirtyOps.length > 0) {
          await flushDirtyOps({ silentToast: true, contextLabel: 'Background sync' });
        }

        const likedPromise = crmRestFetch('liked_houses?select=*&order=created_at.desc').catch(
          () => null,
        );
        const prefsPromise = crmRestFetch('notification_prefs?select=*&limit=1').catch(() => null);
        // The agent's synced listings (crm.listings). Missing table or no rows: getListings() falls back.
        const listingsPromise = crmRestFetch(OWN_LISTINGS_PATH).catch(() => null);
        const [remoteClients, remoteNotes, remoteLogs, remoteDates, remoteShowings] =
          await Promise.all([
            crmRestFetch('clients?select=*&order=created_at.desc'),
            crmRestFetch('notes?select=*&order=created_at.desc'),
            crmRestFetch('contact_logs?select=*&order=contacted_at.desc'),
            crmRestFetch('key_dates?select=*&order=event_date.asc'),
            crmRestFetch('showings?select=*&order=showing_date.desc'),
          ]);

        const remoteListings = await listingsPromise;
        let listingsChanged = false;
        if (Array.isArray(remoteListings)) {
          const nextListingsSnap = JSON.stringify(remoteListings);
          listingsChanged = Boolean(lastListingsSnapshot) && nextListingsSnap !== lastListingsSnapshot;
          lastListingsSnapshot = nextListingsSnap;
          setListings(remoteListings);
          // Sellers can point at a listing that has since left the site: fetch just those so the link keeps its photo.
          const activeIds = new Set(remoteListings.map((r) => r.id));
          const wanted = [...new Set((Array.isArray(remoteClients) ? remoteClients : []).map((c) => c.seller_listing_id).filter((id) => id && !activeIds.has(id)))];
          if (wanted.length) {
            try {
              const extra = await crmRestFetch(`listings?select=*&id=in.(${wanted.map((id) => encodeURIComponent(id)).join(',')})`);
              setLinkedListings(extra);
            } catch {
              setLinkedListings([]);
            }
          } else {
            setLinkedListings([]);
          }
        }
        const remoteLiked = await likedPromise;
        const remotePrefsRows = await prefsPromise;
        const remotePrefs = Array.isArray(remotePrefsRows) && remotePrefsRows[0]
          ? normalizeNotificationPrefs({ ...state.notification_prefs, ...remotePrefsRows[0] })
          : state.notification_prefs;
        const mergedLiked = Array.isArray(remoteLiked)
          ? mergeTableRecords(state.liked_houses, remoteLiked, 'liked_houses', state.dirtyOps, 'created_at', 'desc')
          : state.liked_houses;

        const mergedClients = mergeTableRecords(
          state.clients,
          remoteClients,
          'clients',
          state.dirtyOps,
          'created_at',
          'desc',
        );
        const mergedNotes = mergeTableRecords(
          state.notes,
          remoteNotes,
          'notes',
          state.dirtyOps,
          'created_at',
          'desc',
        );
        const mergedLogs = mergeTableRecords(
          state.contact_logs,
          remoteLogs,
          'contact_logs',
          state.dirtyOps,
          'contacted_at',
          'desc',
        );
        const mergedDates = mergeTableRecords(
          state.key_dates,
          remoteDates,
          'key_dates',
          state.dirtyOps,
          'event_date',
          'asc',
        );
        const mergedShowings = mergeTableRecords(
          state.showings,
          remoteShowings,
          'showings',
          state.dirtyOps,
          'showing_date',
          'desc',
        );

        const nextStatus =
          state.dirtyOps.length > 0
            ? `Synced · ${state.dirtyOps.length} local change(s) pending`
            : 'Synced · crm schema';

        state = {
          ...state,
          loading: false,
          error: null,
          lastSyncError: state.dirtyOps.length > 0 ? state.lastSyncError : null,
          syncStatus: nextStatus,
          clients: mergedClients,
          notes: mergedNotes,
          contact_logs: mergedLogs,
          key_dates: mergedDates,
          showings: mergedShowings,
          liked_houses: mergedLiked,
          notification_prefs: remotePrefs,
        };

        const afterSnapshot = computeSyncSnapshot(state);
        const dataChanged = afterSnapshot !== beforeSnapshot || listingsChanged;
        const recoveredOffline = prevStatus.startsWith('Offline') && nextStatus !== prevStatus;

        if (!silent || dataChanged || recoveredOffline) {
          persistLocal();
        }
        // Photos need the avatars migration: its column shows up in the rows once it is applied.
        if (Array.isArray(remoteClients) && remoteClients.length) {
          setAvatarCloudAvailable('avatar_path' in remoteClients[0]);
        }
        if (!silent || dataChanged || recoveredOffline) {
          notify();
          if (getAvatarCloudAvailable()) refreshAvatarUrls();
        }
      } catch (err) {
        state.loading = false;
        if (!silent) {
          state.error = err?.message || 'Failed to sync from crm schema';
          state.syncStatus = 'Offline fallback · Saved locally';
          emitWriteError(state.error, 'Cloud sync');
        }
      } finally {
        lastSyncCompletedAt = Date.now();
        syncInFlight = null;
      }
    })();

    syncInFlight = run;
    return run;
  }

  function init() {
    hydrateFromLocalStorage();

    // Restore persistent Supabase session from localStorage so installed PWA stays signed in
    const savedSession = readStoredSession();
    if (savedSession?.access_token && supabaseUrl && supabaseAnonKey) {
      state.authUser = savedSession;
      state.mode = 'supabase';
      scheduleTokenRefresh();
      loadAgentProfile().finally(() => syncFromSupabase());
    }

    // Listen for cross-tab website lead captures & zero-cost foreground/reconnect silent auto-sync
    if (typeof window !== 'undefined' && !autoSyncBound) {
      autoSyncBound = true;
      window.addEventListener('storage', (e) => {
        if (e.key === CRM_STORAGE_KEY) {
          hydrateFromLocalStorage();
          notify();
        }
      });
      window.addEventListener('focus', () => {
        syncFromSupabase({ silent: true, minIntervalMs: 10_000 });
      });
      window.addEventListener('online', () => {
        syncFromSupabase({ silent: true, force: true });
      });
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            syncFromSupabase({ silent: true, minIntervalMs: 10_000 });
          }
        });
      }
    }

    if (typeof BroadcastChannel !== 'undefined' && !broadcastChannel) {
      broadcastChannel = new BroadcastChannel(CRM_BROADCAST_CHANNEL);
      broadcastChannel.addEventListener('message', (event) => {
        if (event?.data?.type === 'CRM_LEAD_CAPTURED') {
          hydrateFromLocalStorage();
          notify();
        }
      });
    }

    notify();
    return state;
  }

  function authError(message, code) {
    const err = new Error(message);
    err.code = code;
    return err;
  }

  /** true / false from crm.owners (RLS lets an owner read only their own row); null when unknown. */
  async function lookupOwner(accessToken, userId) {
    try {
      const res = await fetch(
        `${supabaseUrl}/rest/v1/owners?select=user_id&user_id=eq.${encodeURIComponent(userId)}&is_active=eq.true`,
        {
          headers: {
            apikey: supabaseAnonKey,
            Authorization: `Bearer ${accessToken}`,
            'Accept-Profile': CRM_SUPABASE_SCHEMA,
          },
        },
      );
      if (res.status === 401 || res.status === 403) return false;
      if (!res.ok) return null;
      const rows = await res.json();
      return Array.isArray(rows) && rows.length > 0;
    } catch {
      return null;
    }
  }

  /** A signed-in workspace with nothing in it yet (no demo banner, nothing queued to sync). */
  function emptyWorkspace() {
    state = {
      ...state,
      demo_seeded: true,
      demo_wiped: true,
      demo_banner_dismissed: true,
      dirtyOps: [],
      clients: [],
      notes: [],
      contact_logs: [],
      key_dates: [],
      showings: [],
      liked_houses: [],
    };
    persistLocal();
  }

  /** Local data belongs to one agent. If a different agent signs in on this device, start from a clean demo. */
  function claimLocalData(userId) {
    if (!userId) return;
    try {
      const prev = window.localStorage.getItem(LOCAL_OWNER_KEY);
      if (prev && prev !== userId) {
        emptyWorkspace(); // another agent's data is never shown here
      }
      window.localStorage.setItem(LOCAL_OWNER_KEY, userId);
    } catch {
      /* storage unavailable: nothing to protect */
    }
  }

  /**
   * Load the signed-in agent's name, brokerage, site, areas and slug (crm.owners + crm.agent_profiles).
   * Works before the profile migration too: the owner row alone gives a slug and a name.
   */
  async function loadAgentProfile() {
    const token = state.authUser?.access_token;
    const uid = state.authUser?.id;
    if (!token || !uid || !supabaseUrl || !supabaseAnonKey) return null;
    const headers = { apikey: supabaseAnonKey, Authorization: `Bearer ${token}`, 'Accept-Profile': CRM_SUPABASE_SCHEMA };
    const first = async (path) => {
      try {
        const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, { headers });
        if (!res.ok) return null;
        const rows = await res.json();
        return Array.isArray(rows) ? rows[0] || null : null;
      } catch {
        return null;
      }
    };
    const [ownerRow, profileRow] = await Promise.all([
      first(`owners?select=slug,display_name&user_id=eq.${encodeURIComponent(uid)}`),
      first(`agent_profiles?select=*&owner_id=eq.${encodeURIComponent(uid)}`),
    ]);
    if (!ownerRow && !profileRow) return null;
    const next = setProfile({ ...(ownerRow || {}), ...(profileRow || {}), slug: ownerRow?.slug || profileRow?.slug || '' });
    setCrmTimeZone(profileTimeZone(next));
    notify();
    return next;
  }

  /** Turn a Supabase session into the signed-in state. People without an agent profile yet go to onboarding. */
  async function establishSession(session, fallbackEmail = '') {
    const user = session.user || {};
    if (user.id) {
      const isOwner = await lookupOwner(session.access_token, user.id);
      if (isOwner === false) {
        // Signed in with Supabase but not an agent yet: keep the session in memory only and ask for a profile.
        linkSession = {
          access_token: session.access_token,
          refresh_token: session.refresh_token || null,
          expires_in: Number(session.expires_in) || 3600,
          user,
          type: 'signup',
        };
        throw authError('Finish setting up your agent profile.', 'needs_profile');
      }
      claimLocalData(user.id);
    }
    const expiresAtMs = session.expires_at
      ? Number(session.expires_at) * 1000
      : Date.now() + Number(session.expires_in || 3600) * 1000;
    state.authUser = {
      id: user.id,
      email: user.email || fallbackEmail,
      role: user.role || 'authenticated',
      access_token: session.access_token,
      refresh_token: session.refresh_token || null,
      expires_at: expiresAtMs,
    };
    state.mode = 'supabase';
    state.loading = false;
    persistSession(state.authUser);
    scheduleTokenRefresh();
    await loadAgentProfile();
    await syncFromSupabase();
    return { signedIn: true, user: state.authUser };
  }

  function requireSupabase() {
    if (!supabaseUrl || !supabaseAnonKey) {
      throw authError("Sign-in isn't set up on this device. Demo mode is on.", 'not_configured');
    }
  }

  async function signInWithSupabase({ email, password, magicLink = false }) {
    requireSupabase();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail) throw new Error('Enter your email.');
    if (!magicLink && !String(password || '')) throw new Error('Enter your password.');

    state.loading = true;
    state.error = null;
    notify();

    try {
      if (magicLink) {
        const res = await fetch(`${supabaseUrl}/auth/v1/otp`, {
          method: 'POST',
          headers: {
            apikey: supabaseAnonKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: cleanEmail,
            create_user: false,
          }),
        });
        if (!res.ok) {
          const msg = await res.text().catch(() => '');
          throw new Error(msg || 'Unable to send magic link.');
        }
        state.loading = false;
        state.syncStatus = `Magic link sent to ${cleanEmail}`;
        notify();
        return { magicLinkSent: true };
      }

      const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: {
          apikey: supabaseAnonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: cleanEmail, password: String(password || '') }),
      });

      if (!res.ok) {
        throw authError('Wrong email or password.', 'bad_credentials');
      }

      return await establishSession(await res.json(), cleanEmail);
    } catch (err) {
      state.loading = false;
      state.error = err?.message || 'Sign-in failed';
      notify();
      throw err;
    }
  }

  /** Sends a password reset email (Supabase shows the same answer whether or not the email exists). */
  async function sendPasswordReset(email) {
    requireSupabase();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail) throw new Error('Enter your email.');
    const redirect =
      typeof window !== 'undefined' ? `?redirect_to=${encodeURIComponent(`${window.location.origin}/crm`)}` : '';
    const res = await fetch(`${supabaseUrl}/auth/v1/recover${redirect}`, {
      method: 'POST',
      headers: { apikey: supabaseAnonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cleanEmail }),
    });
    if (!res.ok) {
      if (res.status === 429) throw new Error('Too many tries. Wait a minute and try again.');
      throw new Error("Couldn't send the email. Try again.");
    }
    return { sent: true };
  }

  /* Invite / reset links land on /crm#access_token=...&type=invite|recovery. */
  let linkSession = null;

  async function beginLinkSession({ access_token, refresh_token, expires_in, type }) {
    requireSupabase();
    const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${access_token}` },
    });
    if (!res.ok) throw authError('That link has expired. Ask for a new one.', 'link_expired');
    const user = await res.json();
    linkSession = {
      access_token,
      refresh_token: refresh_token || null,
      expires_in: Number(expires_in) || 3600,
      user,
      type,
    };
    return { email: user.email || '', type };
  }

  /** Save the new password (if given) and sign in. Accounts without a profile go on to onboarding (needs_profile). */
  async function finishLinkSession({ password = '' } = {}) {
    requireSupabase();
    if (!linkSession) throw authError('That link has expired. Ask for a new one.', 'link_expired');
    const link = linkSession;
    if (password) {
      const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
        method: 'PUT',
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${link.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const msg = String(body.msg || body.error_description || '');
        if (/same|different/i.test(msg)) throw new Error('Pick a different password than the old one.');
        if (/weak|short|least|characters/i.test(msg)) throw new Error('Use at least 8 characters.');
        throw new Error("Couldn't save the password. Try again.");
      }
    }
    try {
      const result = await establishSession(
        { access_token: link.access_token, refresh_token: link.refresh_token, expires_in: link.expires_in, user: link.user },
        link.user?.email || '',
      );
      linkSession = null;
      return result;
    } catch (err) {
      // needs_profile keeps the link session so the onboarding form can finish the sign-up.
      throw err;
    }
  }

  function cancelLinkSession() {
    linkSession = null;
  }

  /** The signed-in-but-not-yet-registered account waiting for onboarding, or null. */
  function getPendingSignup() {
    return linkSession?.access_token ? { email: linkSession.user?.email || '' } : null;
  }

  /**
   * Create an account. With a password: email + password (Supabase may ask them to confirm the email first).
   * Without one: a magic link that creates the account. Either way, onboarding (registerSelf) comes next.
   */
  async function signUpWithSupabase({ email, password = '' }) {
    requireSupabase();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) throw new Error('Enter a valid email.');
    const pw = String(password || '');
    if (pw && pw.length < 8) throw new Error('Use at least 8 characters.');
    const redirect = typeof window !== 'undefined' ? `?redirect_to=${encodeURIComponent(`${window.location.origin}/crm`)}` : '';
    const headers = { apikey: supabaseAnonKey, 'Content-Type': 'application/json' };
    const failure = async (res) => {
      if (res.status === 429) return new Error('Too many tries. Wait a minute and try again.');
      const body = await res.json().catch(() => ({}));
      const msg = String(body.msg || body.error_description || body.message || '');
      if (/weak|short|least|characters/i.test(msg)) return new Error('Use at least 8 characters.');
      if (/signups? (not allowed|are disabled)|disabled/i.test(msg)) return authError('Sign-up is closed right now.', 'signup_disabled');
      return new Error("Couldn't create the account. Try again.");
    };
    if (!pw) {
      const res = await fetch(`${supabaseUrl}/auth/v1/otp${redirect}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ email: cleanEmail, create_user: true }),
      });
      if (!res.ok) throw await failure(res);
      return { checkEmail: true, email: cleanEmail };
    }
    const res = await fetch(`${supabaseUrl}/auth/v1/signup${redirect}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ email: cleanEmail, password: pw }),
    });
    if (!res.ok) throw await failure(res);
    const data = await res.json().catch(() => ({}));
    // Same answer whether or not the email already has an account: no session means "check your email".
    if (data?.access_token) return await establishSession(data, cleanEmail);
    return { checkEmail: true, email: cleanEmail };
  }

  /**
   * Finish sign-up: create this account's agent profile (crm.register_self). Needs the session kept by
   * establishSession (needs_profile). On success the agent is signed in with an empty, private workspace.
   * @param {object} value cleaned form value from validateProfileInput
   */
  async function registerSelf(value) {
    requireSupabase();
    const link = linkSession;
    if (!link?.access_token) throw authError('That session ended. Sign in again to finish setup.', 'link_expired');
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/register_self`, {
      method: 'POST',
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${link.access_token}`,
        'Content-Type': 'application/json',
        'Content-Profile': CRM_SUPABASE_SCHEMA,
        'Accept-Profile': CRM_SUPABASE_SCHEMA,
      },
      body: JSON.stringify(toRegisterSelfArgs(value)),
    });
    if (res.status === 404) throw authError("Sign-up isn't open yet.", 'not_available');
    if (res.status === 401 || res.status === 403) throw authError('That session ended. Sign in again to finish setup.', 'link_expired');
    if (!res.ok) throw new Error("Couldn't finish setup. Try again.");
    const out = await res.json().catch(() => null);
    if (!out?.ok) throw authError(REGISTER_ERRORS[out?.error] || "Couldn't finish setup. Try again.", out?.error || 'register_failed');
    const result = await establishSession(
      { access_token: link.access_token, refresh_token: link.refresh_token, expires_in: link.expires_in, user: link.user },
      link.user?.email || '',
    );
    linkSession = null;
    // A new workspace starts empty: drop the fake demo records but keep anything they added themselves.
    state = {
      ...state,
      demo_wiped: true,
      demo_banner_dismissed: true,
      clients: state.clients.filter((c) => !c.is_demo),
      notes: state.notes.filter((n) => !n.is_demo),
      contact_logs: state.contact_logs.filter((l) => !l.is_demo),
      key_dates: state.key_dates.filter((k) => !k.is_demo),
      showings: state.showings.filter((s) => !s.is_demo),
      liked_houses: state.liked_houses.filter((h) => !h.is_demo),
      syncStatus: 'Synced \u00b7 crm schema',
    };
    persistLocal();
    notify();
    return result;
  }

  /** Save edits to the signed-in agent's own profile (the slug never changes here). */
  async function saveProfile(value) {
    if (!state.authUser?.id) throw authError('Sign in first.', 'not_signed_in');
    const orNull = (v) => (v === '' || v === undefined ? null : v);
    const body = {
      display_name: value.display_name,
      brokerage: orNull(value.brokerage),
      phone: orNull(value.phone),
      public_email: orNull(value.public_email),
      website_url: orNull(value.website_url),
      listing_source_url: orNull(value.listing_source_url),
      area_label: orNull(value.area_label),
      service_areas: value.service_areas || [],
      brand: value.brand || {},
    };
    const rows = await crmRestFetch(`agent_profiles?owner_id=eq.${encodeURIComponent(state.authUser.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(body),
    });
    if (!Array.isArray(rows) || rows.length === 0) throw new Error("Couldn't save your profile.");
    const next = setProfile({ ...rows[0], slug: getProfile().slug });
    setCrmTimeZone(profileTimeZone(next));
    notify();
    return next;
  }

  function signOut() {
    if (refreshTimer) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }
    persistSession(null);
    resetProfile();
    setListings(null);
    linkSession = null;
    // Shared devices: a signed-out device shows the generic demo, not the last agent's clients (unless changes are still waiting to sync).
    if (state.mode === 'supabase' && !(state.dirtyOps || []).length) {
      const seed = buildDemoSeedState(getTodayDateString());
      state = {
        ...state,
        demo_seeded: true,
        demo_wiped: false,
        demo_banner_dismissed: false,
        clients: seed.clients,
        notes: seed.notes,
        contact_logs: seed.contact_logs,
        key_dates: seed.key_dates,
        showings: seed.showings,
        liked_houses: seed.liked_houses,
      };
      persistLocal();
    }
    state.authUser = null;
    state.mode = 'demo';
    state.syncStatus = 'Demo Mode · Saved locally';
    hydrateFromLocalStorage();
    notify();
  }

  function upsertClient(clientInput) {
    const nowIso = new Date().toISOString();
    const fullName = String(clientInput?.full_name || '').trim();
    if (!fullName) {
      throw new Error('Client full name is required.');
    }

    const emailNorm = normalizeEmail(clientInput?.email);
    const phoneNorm = normalizePhone(clientInput?.phone);
    const incomingId = clientInput?.id || clientInput?.client_id || null;

    // Deduplicate by normalized email or 10-digit phone when adding a new client
    const duplicate = state.clients.find((c) => {
      if (incomingId && c.id === incomingId) return false;
      const cEmail = normalizeEmail(c.email);
      const cPhone = normalizePhone(c.phone);
      return (emailNorm && cEmail === emailNorm) || (phoneNorm && cPhone === phoneNorm);
    });

    const targetId = incomingId || duplicate?.id || generateUuid();
    const existing = state.clients.find((c) => c.id === targetId);
    const role = clientInput?.client_role || existing?.client_role || 'Buyer';
    const stage = stageForRole(clientInput?.stage || existing?.stage || defaultStageForRole(role), role);
    const defaultInterval = STAGE_DEFAULT_INTERVALS[stage] || 14;

    const parseArray = (val) => {
      if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
      if (typeof val === 'string') {
        return val
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean);
      }
      return [];
    };

    const rawInterval = clientInput?.check_in_interval_days;
    const parsedInterval =
      rawInterval !== undefined && rawInterval !== null && String(rawInterval).trim() !== ''
        ? Number(rawInterval)
        : NaN;
    const resolvedInterval =
      Number.isFinite(parsedInterval) && parsedInterval >= 1
        ? Math.max(1, Math.min(365, Math.round(parsedInterval)))
        : existing?.check_in_interval_days || defaultInterval;

    const record = {
      id: targetId,
      ...Object.fromEntries(PURCHASED_KEYS.map((k) => [k, existing?.[k] ?? null])),
      ...Object.fromEntries(SELLER_LISTING_KEYS.map((k) => [k, existing?.[k] ?? null])),
      ...Object.fromEntries(EXTRA_CLIENT_KEYS.map((k) => [k, existing?.[k] ?? null])),
      ...(existing?.avatar_data_url ? { avatar_data_url: existing.avatar_data_url } : {}),
      owner_id: existing?.owner_id || state.authUser?.id || null,
      full_name: fullName,
      email: String(clientInput?.email ?? existing?.email ?? '').trim() || null,
      email_norm: emailNorm || existing?.email_norm || null,
      phone: String(clientInput?.phone ?? existing?.phone ?? '').trim() || null,
      phone_norm: phoneNorm || existing?.phone_norm || null,
      stage,
      archive_reason:
        stage === 'lost_archived'
          ? clientInput?.archive_reason || existing?.archive_reason || 'archived'
          : null,
      archive_note: stage === 'lost_archived' ? (existing?.archive_note ?? null) : null,
      archived_at: stage === 'lost_archived' ? (existing?.archived_at ?? null) : null,
      archived_from_stage: stage === 'lost_archived' ? (existing?.archived_from_stage ?? null) : null,
      client_role: role,
      preferred_contact: clientInput?.preferred_contact || existing?.preferred_contact || 'Text',
      source_page: clientInput?.source_page ?? existing?.source_page ?? null,
      source_listing_id: clientInput?.source_listing_id ?? existing?.source_listing_id ?? null,
      source_label:
        String(clientInput?.source_label ?? existing?.source_label ?? 'Manual Add').trim() ||
        'Manual Add',
      min_price:
        clientInput?.min_price !== undefined && clientInput?.min_price !== ''
          ? Number(clientInput.min_price)
          : (existing?.min_price ?? null),
      max_price:
        clientInput?.max_price !== undefined && clientInput?.max_price !== ''
          ? Number(clientInput.max_price)
          : (existing?.max_price ?? null),
      min_beds:
        clientInput?.min_beds !== undefined && clientInput?.min_beds !== ''
          ? Number(clientInput.min_beds)
          : (existing?.min_beds ?? null),
      min_baths:
        clientInput?.min_baths !== undefined && clientInput?.min_baths !== ''
          ? Number(clientInput.min_baths)
          : (existing?.min_baths ?? null),
      home_type: clientInput?.home_type || existing?.home_type || 'Single Family',
      areas:
        clientInput?.areas !== undefined
          ? parseArray(clientInput.areas)
          : (existing?.areas ?? (defaultArea() ? [defaultArea()] : [])),
      must_haves:
        clientInput?.must_haves !== undefined
          ? parseArray(clientInput.must_haves)
          : (existing?.must_haves ?? []),
      tags:
        clientInput?.tags !== undefined ? parseArray(clientInput.tags) : (existing?.tags ?? []),
      check_in_interval_days: resolvedInterval,
      snoozed_until: clientInput?.snoozed_until ?? existing?.snoozed_until ?? null,
      last_contacted_at:
        clientInput?.last_contacted_at !== undefined
          ? clientInput.last_contacted_at
          : (existing?.last_contacted_at ?? null),
      has_unread_lead:
        clientInput?.has_unread_lead !== undefined
          ? Boolean(clientInput.has_unread_lead)
          : Boolean(existing?.has_unread_lead ?? false),
      last_lead_inquiry_at:
        clientInput?.last_lead_inquiry_at ?? existing?.last_lead_inquiry_at ?? null,
      is_demo: existing ? Boolean(existing.is_demo) : Boolean(clientInput?.is_demo ?? false),
      created_at: existing?.created_at || nowIso,
      updated_at: nowIso,
    };

    // Optional columns: only touched when the caller sends them; an explicit blank/null clears them.
    const clearCols = [];
    for (const key of SELLER_LISTING_KEYS) {
      if (clientInput && key in clientInput) {
        const next = clientInput[key] === '' || clientInput[key] === undefined ? null : clientInput[key];
        if (next === null && existing?.[key] != null) clearCols.push(key);
        record[key] = next;
      }
    }
    if (clientInput && 'next_followup_on' in clientInput) {
      const d = String(clientInput.next_followup_on ?? '').slice(0, 10);
      const nextDate = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
      if (nextDate === null && existing?.next_followup_on != null) clearCols.push('next_followup_on');
      record.next_followup_on = nextDate;
      if (nextDate && nextDate !== existing?.next_followup_on && record.snoozed_until) {
        record.snoozed_until = null;
        clearCols.push('snoozed_until');
      }
    }
    if (clientInput && 'next_followup_label' in clientInput) {
      const nextLabel =
        String(clientInput.next_followup_label ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 60) || null;
      if (nextLabel === null && existing?.next_followup_label != null) clearCols.push('next_followup_label');
      record.next_followup_label = nextLabel;
    }

    if (existing) {
      state.clients = state.clients.map((c) => (c.id === targetId ? record : c));
    } else {
      state.clients = [record, ...state.clients];
    }

    enqueueDirtyOp('clients', 'upsert', record.id, clearCols.length ? { ...record, _clear_cols: clearCols } : record);
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: `Client ${record.full_name}` });
    }

    return { client: record, deduplicated: Boolean(!incomingId && duplicate) };
  }

  /**
   * Transition a client to a new pipeline stage.
   * Automatically adjusts `check_in_interval_days` if still at the previous stage's default,
   * and creates an annual `closing_anniversary` key date set to NEXT YEAR (`closing_date + 1 year`, recurring yearly)
   * when transitioning to `closed`.
   */
  function updateClientStage(clientId, newStage, archiveReason = null, archiveNote = null) {
    const existing = state.clients.find((c) => c.id === clientId);
    if (!existing) return null;

    const prevStage = existing.stage;
    const prevDefault = STAGE_DEFAULT_INTERVALS[prevStage] || 14;
    const nextDefault = STAGE_DEFAULT_INTERVALS[newStage] || 14;
    const nextInterval =
      existing.check_in_interval_days === prevDefault
        ? nextDefault
        : existing.check_in_interval_days;

    const nowIso = new Date().toISOString();
    const todayStr = getTodayDateString();
    const nextAnniversaryDateStr = addYearsCalendarDate(todayStr, 1);

    const updatedClient = {
      ...existing,
      stage: newStage,
      archive_reason:
        newStage === 'lost_archived' ? archiveReason || existing.archive_reason || 'archived' : null,
      archive_note:
        newStage === 'lost_archived'
          ? String(archiveNote ?? existing.archive_note ?? '').trim().slice(0, 240) || null
          : null,
      archived_at:
        newStage === 'lost_archived'
          ? prevStage === 'lost_archived'
            ? existing.archived_at || nowIso
            : nowIso
          : null,
      archived_from_stage:
        newStage === 'lost_archived'
          ? prevStage === 'lost_archived'
            ? existing.archived_from_stage || null
            : prevStage
          : null,
      snoozed_until: newStage === 'lost_archived' ? null : existing.snoozed_until,
      check_in_interval_days: nextInterval,
      has_unread_lead: false,
      updated_at: nowIso,
    };

    state.clients = state.clients.map((c) => (c.id === clientId ? updatedClient : c));
    const leavingArchive = prevStage === 'lost_archived' && newStage !== 'lost_archived';
    enqueueDirtyOp(
      'clients',
      'upsert',
      updatedClient.id,
      leavingArchive ? { ...updatedClient, _clear_archive: true } : updatedClient,
    );

    let createdAnniversary = null;
    if (newStage === 'closed' || newStage === 'seller_closed') {
      const hasAnniv = state.key_dates.some(
        (kd) => kd.client_id === clientId && kd.date_type === 'closing_anniversary',
      );
      if (!hasAnniv) {
        createdAnniversary = {
          id: generateUuid(),
          owner_id: updatedClient.owner_id || state.authUser?.id || null,
          client_id: clientId,
          date_type: 'closing_anniversary',
          label: '1-year closing anniversary',
          event_date: nextAnniversaryDateStr,
          recurring_annual: true,
          reminder_days_before: 7,
          last_acknowledged_year: null,
          is_demo: Boolean(updatedClient.is_demo),
          created_at: nowIso,
        };
        state.key_dates = [createdAnniversary, ...state.key_dates];
        enqueueDirtyOp('key_dates', 'upsert', createdAnniversary.id, createdAnniversary);
      }
    }

    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: `Stage update for ${updatedClient.full_name}` });
    }

    return {
      client: updatedClient,
      previousStage: prevStage,
      celebratoryClosed: (newStage === 'closed' || newStage === 'seller_closed') && prevStage !== newStage,
      createdAnniversary,
    };
  }

  /**
   * Archive a client (stage `lost_archived`) with an optional reason and note.
   * @param {string} clientId
   * @param {{reason?: 'lost'|'archived', note?: string}} [opts]
   */
  function archiveClient(clientId, { reason = 'archived', note = '' } = {}) {
    const safeReason = reason === 'lost' ? 'lost' : 'archived';
    return updateClientStage(clientId, 'lost_archived', safeReason, note);
  }

  /**
   * Restore an archived client to the stage they were in before (or Lead).
   * @param {string} clientId
   */
  function restoreClient(clientId) {
    const existing = state.clients.find((c) => c.id === clientId);
    if (!existing || existing.stage !== 'lost_archived') return null;
    const target = ACTIVE_STAGE_KEYS.includes(existing.archived_from_stage)
      ? existing.archived_from_stage
      : 'lead';
    return updateClientStage(clientId, target);
  }

  function addLikedHouse(clientId, input) {
    const client = state.clients.find((c) => c.id === clientId);
    if (!client) throw new Error('Client not found.');
    const clean = normalizeLikedHouseInput(input);
    const nowIso = new Date().toISOString();
    const record = {
      id: generateUuid(),
      owner_id: client.owner_id || state.authUser?.id || null,
      client_id: clientId,
      ...clean,
      is_demo: Boolean(client.is_demo),
      created_at: nowIso,
      updated_at: nowIso,
    };
    state.liked_houses = [record, ...state.liked_houses];
    enqueueDirtyOp('liked_houses', 'upsert', record.id, record);
    notify();
    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Liked house' });
    }
    return record;
  }

  function updateLikedHouse(houseId, input) {
    const existing = state.liked_houses.find((h) => h.id === houseId);
    if (!existing) return null;
    const clean = normalizeLikedHouseInput({ ...existing, ...input });
    const record = { ...existing, ...clean, updated_at: new Date().toISOString() };
    state.liked_houses = state.liked_houses.map((h) => (h.id === houseId ? record : h));
    enqueueDirtyOp('liked_houses', 'upsert', record.id, record);
    notify();
    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Liked house' });
    }
    return record;
  }

  function deleteLikedHouse(houseId) {
    state.liked_houses = state.liked_houses.filter((h) => h.id !== houseId);
    enqueueDirtyOp('liked_houses', 'delete', houseId);
    notify();
    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Remove liked house' });
    }
  }

  function deleteClient(clientId) {
    state.clients = state.clients.filter((c) => c.id !== clientId);
    state.notes = state.notes.filter((n) => n.client_id !== clientId);
    state.contact_logs = state.contact_logs.filter((l) => l.client_id !== clientId);
    state.key_dates = state.key_dates.filter((k) => k.client_id !== clientId);
    state.showings = state.showings.filter((s) => s.client_id !== clientId);
    state.liked_houses = state.liked_houses.filter((h) => h.client_id !== clientId);

    enqueueDirtyOp('clients', 'delete', clientId);
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Delete client' });
    }
  }

  function addNote(clientId, body, viaVoice = false) {
    const cleanBody = String(body || '').trim();
    if (!cleanBody) throw new Error('Note text cannot be empty.');
    const client = state.clients.find((c) => c.id === clientId);
    const nowIso = new Date().toISOString();

    const noteRecord = {
      id: generateUuid(),
      owner_id: client?.owner_id || state.authUser?.id || null,
      client_id: clientId,
      body: cleanBody,
      via_voice: Boolean(viaVoice),
      is_demo: Boolean(client?.is_demo),
      created_at: nowIso,
    };

    state.notes = [noteRecord, ...state.notes];
    enqueueDirtyOp('notes', 'upsert', noteRecord.id, noteRecord);
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Save note' });
    }

    return noteRecord;
  }

  function deleteNote(noteId) {
    state.notes = state.notes.filter((n) => n.id !== noteId);
    enqueueDirtyOp('notes', 'delete', noteId);
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Delete note' });
    }
  }

  /**
   * Log a call, text, email, or meeting with a client.
   * Immediately updates `last_contacted_at` (when `channel !== 'inquiry'`) and clears `has_unread_lead`.
   */
  function logContact(clientId, { channel = 'call', outcome = 'Connected', note = '', contactedAt } = {}) {
    const client = state.clients.find((c) => c.id === clientId);
    if (!client) throw new Error('Client not found.');

    const nowIso = contactedAt || new Date().toISOString();

    const logEntry = {
      id: generateUuid(),
      owner_id: client.owner_id || state.authUser?.id || null,
      client_id: clientId,
      channel,
      outcome: String(outcome || 'Connected').trim(),
      note: String(note || '').trim(),
      contacted_at: nowIso,
      is_demo: Boolean(client.is_demo),
      created_at: nowIso,
    };

    state.contact_logs = [logEntry, ...state.contact_logs];
    enqueueDirtyOp('contact_logs', 'upsert', logEntry.id, logEntry);

    if (channel !== 'inquiry') {
      const latestIso = computeLatestOutboundContactIso(clientId, state.contact_logs) || nowIso;
      let updatedClientRecord = null;
      let hadReminder = false;
      state.clients = state.clients.map((c) => {
        if (c.id !== clientId) return c;
        updatedClientRecord = {
          ...c,
          last_contacted_at: latestIso,
          has_unread_lead: false,
          snoozed_until: null,
          // A one-off reminder is done once she has been in touch.
          next_followup_on: null,
          next_followup_label: null,
          updated_at: nowIso,
        };
        hadReminder = Boolean(c.next_followup_on || c.next_followup_label);
        return updatedClientRecord;
      });
      if (updatedClientRecord) {
        enqueueDirtyOp(
          'clients',
          'upsert',
          updatedClientRecord.id,
          hadReminder
            ? { ...updatedClientRecord, _clear_cols: ['next_followup_on', 'next_followup_label'] }
            : updatedClientRecord,
        );
      }
    }

    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Log contact' });
    }

    return {
      logEntry,
      client: state.clients.find((c) => c.id === clientId),
    };
  }

  function updateContactOutcome(logId, outcome, note) {
    let targetLog = null;
    state.contact_logs = state.contact_logs.map((l) => {
      if (l.id !== logId) return l;
      targetLog = {
        ...l,
        outcome: outcome !== undefined ? String(outcome).trim() : l.outcome,
        note: note !== undefined ? String(note).trim() : l.note,
      };
      return targetLog;
    });

    if (targetLog) {
      enqueueDirtyOp('contact_logs', 'upsert', targetLog.id, targetLog);
    }
    notify();

    if (targetLog && state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Update contact outcome' });
    }

    return targetLog;
  }

  function undoContactLog(logId) {
    const target = state.contact_logs.find((l) => l.id === logId);
    if (!target) return;

    state.contact_logs = state.contact_logs.filter((l) => l.id !== logId);
    const recalculatedIso = computeLatestOutboundContactIso(target.client_id, state.contact_logs);

    let updatedClientRecord = null;
    state.clients = state.clients.map((c) => {
      if (c.id !== target.client_id) return c;
      updatedClientRecord = {
        ...c,
        last_contacted_at: recalculatedIso,
        updated_at: new Date().toISOString(),
      };
      return updatedClientRecord;
    });

    enqueueDirtyOp('contact_logs', 'delete', logId);
    if (updatedClientRecord) {
      enqueueDirtyOp('clients', 'upsert', updatedClientRecord.id, updatedClientRecord);
    }
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Undo contact log' });
    }
  }

  /**
   * Log a property showing (linked either to `src/data/listings.json` or a custom address).
   * If the client is currently in stage `'lead'`, automatically advances them to `'touring'`.
   */
  function setShowingThumbnail(showingId, url) {
    const showing = state.showings.find((x) => x.id === showingId);
    if (!showing || !url) return null;
    const next = { ...showing, property_thumb_url: String(url).slice(0, 500) };
    state.showings = state.showings.map((x) => (x.id === showingId ? next : x));
    enqueueDirtyOp('showings', 'upsert', showingId, next);
    notify();
    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Tour photo' });
    }
    return next;
  }

  function addShowing(showingInput) {
    const clientId = showingInput?.client_id;
    const client = state.clients.find((c) => c.id === clientId);
    if (!client) throw new Error('Please select a client for this showing.');

    const address = String(showingInput?.property_address || '').trim();
    if (!address) throw new Error('Property address is required.');

    const nowIso = new Date().toISOString();
    const todayStr = getTodayDateString();

    const showingRecord = {
      id: generateUuid(),
      owner_id: client.owner_id || state.authUser?.id || null,
      client_id: clientId,
      listing_id: showingInput?.listing_id || null,
      listing_slug: showingInput?.listing_slug || null,
      mls_number: showingInput?.mls_number || null,
      property_address: address,
      property_city: String(showingInput?.property_city || '').trim(),
      property_price:
        showingInput?.property_price !== undefined && showingInput?.property_price !== ''
          ? Number(showingInput.property_price)
          : null,
      property_thumb_url: showingInput?.property_thumb_url || null,
      property_listing_url: showingInput?.property_listing_url || null,
      showing_instructions: String(showingInput?.showing_instructions || '').trim(),
      is_amberly_listing: Boolean(showingInput?.is_amberly_listing),
      showing_date: String(showingInput?.showing_date || todayStr).slice(0, 10),
      rating: Math.max(1, Math.min(5, Number(showingInput?.rating) || 4)),
      interest_level: showingInput?.interest_level || 'Loved it',
      feedback: String(showingInput?.feedback || '').trim(),
      is_demo: Boolean(client.is_demo),
      created_at: nowIso,
    };

    state.showings = [showingRecord, ...state.showings];
    enqueueDirtyOp('showings', 'upsert', showingRecord.id, showingRecord);

    let autoAdvancedStage = false;
    if (client.stage === 'lead') {
      autoAdvancedStage = true;
      let updatedClientRecord = null;
      state.clients = state.clients.map((c) => {
        if (c.id !== clientId) return c;
        updatedClientRecord = {
          ...c,
          stage: 'touring',
          check_in_interval_days:
            c.check_in_interval_days === STAGE_DEFAULT_INTERVALS.lead
              ? STAGE_DEFAULT_INTERVALS.touring
              : c.check_in_interval_days,
          has_unread_lead: false,
          updated_at: nowIso,
        };
        return updatedClientRecord;
      });
      if (updatedClientRecord) {
        enqueueDirtyOp('clients', 'upsert', updatedClientRecord.id, updatedClientRecord);
      }
    }

    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Log showing' });
    }

    return { showing: showingRecord, autoAdvancedStage };
  }

  function updateShowing(showingId, patch = {}) {
    const existing = state.showings.find((s) => s.id === showingId);
    if (!existing) throw new Error('That tour no longer exists.');
    const address = String(patch.property_address ?? existing.property_address ?? '').trim();
    if (!address) throw new Error('Property address is required.');
    const nextClientId = patch.client_id || existing.client_id;
    const client = state.clients.find((c) => c.id === nextClientId);
    if (!client) throw new Error('Please select a client for this showing.');

    const next = {
      ...existing,
      client_id: nextClientId,
      listing_id: patch.listing_id !== undefined ? patch.listing_id : existing.listing_id,
      listing_slug: patch.listing_slug !== undefined ? patch.listing_slug : existing.listing_slug,
      mls_number: patch.mls_number !== undefined ? patch.mls_number : existing.mls_number,
      property_address: address,
      property_city:
        patch.property_city !== undefined ? String(patch.property_city || '').trim() : existing.property_city,
      property_price:
        patch.property_price !== undefined
          ? patch.property_price !== '' && patch.property_price !== null
            ? Number(patch.property_price)
            : null
          : existing.property_price,
      property_thumb_url:
        patch.property_thumb_url !== undefined ? patch.property_thumb_url || null : existing.property_thumb_url,
      property_listing_url:
        patch.property_listing_url !== undefined ? patch.property_listing_url || null : existing.property_listing_url,
      showing_instructions:
        patch.showing_instructions !== undefined
          ? String(patch.showing_instructions || '').trim()
          : existing.showing_instructions,
      is_amberly_listing:
        patch.is_amberly_listing !== undefined ? Boolean(patch.is_amberly_listing) : existing.is_amberly_listing,
      showing_date: String(patch.showing_date || existing.showing_date).slice(0, 10),
      rating: Math.max(1, Math.min(5, Number(patch.rating ?? existing.rating) || 4)),
      interest_level: patch.interest_level || existing.interest_level || 'Loved it',
      feedback: patch.feedback !== undefined ? String(patch.feedback || '').trim() : existing.feedback,
    };

    state.showings = state.showings.map((s) => (s.id === showingId ? next : s));
    enqueueDirtyOp('showings', 'upsert', next.id, next);
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Update showing' });
    }
    return next;
  }

  function deleteShowing(showingId) {
    state.showings = state.showings.filter((s) => s.id !== showingId);
    enqueueDirtyOp('showings', 'delete', showingId);
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Delete showing' });
    }
  }

  function addKeyDate(keyDateInput) {
    const clientId = keyDateInput?.client_id;
    const client = state.clients.find((c) => c.id === clientId);
    if (!client) throw new Error('Please select a client for this key date.');

    const label = String(keyDateInput?.label || '').trim();
    const eventDate = String(keyDateInput?.event_date || '').slice(0, 10);
    if (!label || !eventDate) {
      throw new Error('Key date label and date are required.');
    }

    const nowIso = new Date().toISOString();
    const dateType = keyDateInput?.date_type || 'custom';
    const record = {
      id: generateUuid(),
      owner_id: client.owner_id || state.authUser?.id || null,
      client_id: clientId,
      date_type: dateType,
      label,
      event_date: eventDate,
      recurring_annual:
        keyDateInput?.recurring_annual !== undefined
          ? Boolean(keyDateInput.recurring_annual)
          : dateType === 'birthday' || dateType === 'closing_anniversary',
      reminder_days_before: Math.max(
        0,
        Math.min(90, Number(keyDateInput?.reminder_days_before ?? 7)),
      ),
      last_acknowledged_year: null,
      is_demo: Boolean(client.is_demo),
      created_at: nowIso,
    };

    state.key_dates = [record, ...state.key_dates];
    enqueueDirtyOp('key_dates', 'upsert', record.id, record);
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Save key date' });
    }

    return record;
  }

  function updateKeyDate(keyDateId, patch) {
    const existing = state.key_dates.find((k) => k.id === keyDateId);
    if (!existing) throw new Error('That key date no longer exists.');
    const label = String(patch?.label ?? existing.label).trim();
    const eventDate = String(patch?.event_date ?? existing.event_date).slice(0, 10);
    if (!label || !eventDate) throw new Error('Key date label and date are required.');
    const record = {
      ...existing,
      date_type: patch?.date_type || existing.date_type,
      label,
      event_date: eventDate,
      recurring_annual:
        patch?.recurring_annual !== undefined ? Boolean(patch.recurring_annual) : existing.recurring_annual,
      reminder_days_before: Math.max(0, Math.min(90, Number(patch?.reminder_days_before ?? existing.reminder_days_before ?? 7))),
    };
    state.key_dates = state.key_dates.map((k) => (k.id === keyDateId ? record : k));
    enqueueDirtyOp('key_dates', 'upsert', record.id, record);
    notify();
    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Save key date' });
    }
    return record;
  }

  function deleteKeyDate(keyDateId) {
    state.key_dates = state.key_dates.filter((k) => k.id !== keyDateId);
    enqueueDirtyOp('key_dates', 'delete', keyDateId);
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Delete key date' });
    }
  }

  /**
   * Set or clear the home a client bought. Pass null to clear.
   * @param {string} clientId
   * @param {object|null} input from normalizePurchasedHomeInput
   */
  function setPurchasedHome(clientId, input) {
    let updated = null;
    const empty = Object.fromEntries(PURCHASED_KEYS.map((k) => [k, null]));
    state.clients = state.clients.map((c) => {
      if (c.id !== clientId) return c;
      updated = { ...c, ...empty, ...(input || {}), updated_at: new Date().toISOString() };
      return updated;
    });
    if (!updated) throw new Error('Client not found.');
    enqueueDirtyOp('clients', 'upsert', updated.id, input ? updated : { ...updated, _clear_purchased: true });
    notify();
    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Save purchased home' });
    }
    return updated;
  }

  /**
   * Edit what a follow-up is for.
   * @param {string} clientId
   * @param {{followup_label?: string, check_in_interval_days?: number, next_followup_on?: string, next_followup_label?: string}} input
   *   empty string clears a field
   */
  function setClientFollowUp(clientId, input = {}) {
    let updated = null;
    const clear = [];
    const clean = (v, max = 60) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
    state.clients = state.clients.map((c) => {
      if (c.id !== clientId) return c;
      const next = { ...c, updated_at: new Date().toISOString() };
      if (input.followup_label !== undefined) next.followup_label = clean(input.followup_label) || null;
      if (input.next_followup_label !== undefined) next.next_followup_label = clean(input.next_followup_label) || null;
      if (input.next_followup_on !== undefined) {
        const d = String(input.next_followup_on || '').slice(0, 10);
        next.next_followup_on = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
        if (next.next_followup_on) {
          next.snoozed_until = null;
          if (c.snoozed_until) clear.push('snoozed_until');
        }
      }
      if (input.check_in_interval_days !== undefined) {
        const raw = input.check_in_interval_days;
        const parsed = raw !== null && String(raw).trim() !== '' ? Number(raw) : NaN;
        if (Number.isFinite(parsed) && parsed >= 1) {
          next.check_in_interval_days = Math.max(1, Math.min(365, Math.round(parsed)));
        }
      }
      for (const key of ['followup_label', 'next_followup_on', 'next_followup_label']) {
        if (next[key] === null && c[key]) clear.push(key);
      }
      updated = clear.length ? { ...next, _clear_cols: clear } : next;
      return next;
    });
    if (!updated) throw new Error('Client not found.');
    enqueueDirtyOp('clients', 'upsert', updated.id, updated);
    notify();
    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Save follow-up' });
    }
    return updated;
  }

  /* ----- client photos ----- */

  async function storageFetch(pathAfterStorage, options = {}) {
    if (!supabaseUrl || !supabaseAnonKey || !state.authUser?.access_token) {
      throw new Error('Sign in to use photos.');
    }
    if (state.authUser.refresh_token && state.authUser.expires_at && Date.now() >= Number(state.authUser.expires_at) - 60_000) {
      try {
        await refreshSupabaseSession();
      } catch {
        // fall through with the current token
      }
    }
    return fetch(`${supabaseUrl}/storage/v1/${pathAfterStorage}`, {
      ...options,
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${state.authUser.access_token}`,
        ...(options.headers || {}),
      },
    });
  }

  /** Fresh signed URLs for every client photo (private bucket). */
  async function refreshAvatarUrls() {
    if (state.mode !== 'supabase' || !state.authUser?.access_token) return;
    const paths = state.clients.filter((c) => c.avatar_path).map((c) => c.avatar_path);
    if (!paths.length) {
      setSignedAvatarUrls(new Map());
      return;
    }
    try {
      const res = await storageFetch(`object/sign/${AVATAR_BUCKET}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn: 3600, paths }),
      });
      if (!res.ok) {
        if (res.status === 400 || res.status === 404) setAvatarCloudAvailable(false);
        return;
      }
      const rows = await res.json();
      const byPath = new Map();
      for (const row of Array.isArray(rows) ? rows : []) {
        if (row?.signedURL && !row.error) byPath.set(row.path, `${supabaseUrl}/storage/v1${row.signedURL}`);
      }
      const map = new Map();
      for (const c of state.clients) {
        if (c.avatar_path && byPath.has(c.avatar_path)) map.set(c.id, byPath.get(c.avatar_path));
      }
      setSignedAvatarUrls(map);
      notify();
    } catch {
      // keep initials when offline
    }
  }

  /** Can the photo upload be shown? Local mode always; cloud mode only once the migration is in. */
  function canEditFollowUpLabels() {
    return state.mode !== 'supabase' || getAvatarCloudAvailable() !== false;
  }

  function canUploadAvatar() {
    if (state.mode !== 'supabase') return true;
    return Boolean(state.authUser?.access_token) && getAvatarCloudAvailable() === true;
  }

  /**
   * Save (blob) or remove (null) a client photo.
   * @param {string} clientId
   * @param {Blob|null} blob 256px webp
   */
  async function setClientAvatar(clientId, blob) {
    const client = state.clients.find((c) => c.id === clientId);
    if (!client) throw new Error('Client not found.');
    const nowIso = new Date().toISOString();

    if (state.mode !== 'supabase') {
      const dataUrl = blob ? await blobToDataUrl(blob) : null;
      state.clients = state.clients.map((c) => {
        if (c.id !== clientId) return c;
        const next = { ...c, updated_at: nowIso };
        if (dataUrl) next.avatar_data_url = dataUrl;
        else delete next.avatar_data_url;
        return next;
      });
      persistLocal();
      notify();
      return;
    }

    if (!canUploadAvatar()) throw new Error("Photos aren't set up yet.");
    const ownerId = state.authUser.id;
    const path = avatarPath(ownerId, clientId);
    if (blob) {
      const res = await storageFetch(`object/${AVATAR_BUCKET}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/webp', 'x-upsert': 'true', 'cache-control': '3600' },
        body: blob,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        if (res.status === 404 || /bucket not found/i.test(text)) {
          setAvatarCloudAvailable(false);
          notify();
          throw new Error("Photos aren't set up yet.");
        }
        throw new Error("Couldn't save that photo. Try again.");
      }
    } else if (client.avatar_path) {
      await storageFetch(`object/${AVATAR_BUCKET}/${client.avatar_path}`, { method: 'DELETE' }).catch(() => {});
    }
    let updated = null;
    state.clients = state.clients.map((c) => {
      if (c.id !== clientId) return c;
      const next = { ...c, avatar_path: blob ? path : null, updated_at: nowIso };
      updated = !blob && c.avatar_path ? { ...next, _clear_cols: ['avatar_path'] } : next;
      return next;
    });
    enqueueDirtyOp('clients', 'upsert', clientId, updated);
    notify();
    flushDirtyOps({ contextLabel: 'Save photo' });
    refreshAvatarUrls();
  }

  function snoozeClientFollowUp(clientId, days = 3) {
    const todayStr = getTodayDateString();
    const snoozedUntil = addCalendarDays(todayStr, days);
    let updatedClientRecord = null;
    state.clients = state.clients.map((c) => {
      if (c.id !== clientId) return c;
      updatedClientRecord = {
        ...c,
        snoozed_until: snoozedUntil,
        updated_at: new Date().toISOString(),
      };
      return updatedClientRecord;
    });
    if (updatedClientRecord) {
      enqueueDirtyOp('clients', 'upsert', updatedClientRecord.id, updatedClientRecord);
    }
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Snooze reminder' });
    }
  }

  function markLeadRead(clientId) {
    const target = state.clients.find((c) => c.id === clientId);
    if (!target || !target.has_unread_lead) return;
    let updatedClientRecord = null;
    state.clients = state.clients.map((c) => {
      if (c.id !== clientId) return c;
      updatedClientRecord = {
        ...c,
        has_unread_lead: false,
        updated_at: new Date().toISOString(),
      };
      return updatedClientRecord;
    });
    if (updatedClientRecord) {
      enqueueDirtyOp('clients', 'upsert', updatedClientRecord.id, updatedClientRecord);
    }
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      flushDirtyOps({ contextLabel: 'Mark lead read' });
    }
  }

  /**
   * Wipe all `[DEMO]` records (`is_demo: true`) while preserving any non-demo records.
   */
  function wipeDemoData() {
    state = {
      ...state,
      demo_wiped: true,
      clients: state.clients.filter((c) => !c.is_demo),
      notes: state.notes.filter((n) => !n.is_demo),
      contact_logs: state.contact_logs.filter((l) => !l.is_demo),
      key_dates: state.key_dates.filter((k) => !k.is_demo),
      showings: state.showings.filter((s) => !s.is_demo),
      liked_houses: state.liked_houses.filter((h) => !h.is_demo),
      syncStatus: 'Demo data wiped',
    };
    persistLocal();
    notify();
  }

  /**
   * Restore the canonical `[DEMO]` dataset (`buildDemoSeedState()`).
   */
  function resetDemoData() {
    const seed = buildDemoSeedState(getTodayDateString());
    const nonDemoClients = state.clients.filter((c) => !c.is_demo);
    const nonDemoNotes = state.notes.filter((n) => !n.is_demo);
    const nonDemoLogs = state.contact_logs.filter((l) => !l.is_demo);
    const nonDemoDates = state.key_dates.filter((k) => !k.is_demo);
    const nonDemoShowings = state.showings.filter((s) => !s.is_demo);
    const nonDemoLiked = state.liked_houses.filter((h) => !h.is_demo);

    state = {
      ...state,
      demo_seeded: true,
      demo_wiped: false,
      demo_banner_dismissed: false,
      clients: [...nonDemoClients, ...seed.clients],
      notes: [...nonDemoNotes, ...seed.notes],
      contact_logs: [...nonDemoLogs, ...seed.contact_logs],
      key_dates: [...nonDemoDates, ...seed.key_dates],
      showings: [...nonDemoShowings, ...seed.showings],
      liked_houses: [...nonDemoLiked, ...seed.liked_houses],
      syncStatus: 'Demo data restored',
    };
    persistLocal();
    notify();
  }

  function setDemoBannerDismissed(dismissed = true) {
    state.demo_banner_dismissed = Boolean(dismissed);
    persistLocal();
    notify();
  }

  function updateNotificationPrefs(patch = {}) {
    const next = normalizeNotificationPrefs({
      ...state.notification_prefs,
      ...patch,
      timezone: patch.timezone || profileTimeZone(getProfile()) || state.notification_prefs?.timezone,
    });
    state = { ...state, notification_prefs: next };
    persistLocal();
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token && state.authUser?.id) {
      const fullPayload = {
        owner_id: state.authUser.id,
        push_enabled: next.push_enabled,
        push_followups_enabled: next.push_followups_enabled,
        push_leads_enabled: next.push_leads_enabled,
        push_key_dates_enabled: next.push_key_dates_enabled,
        push_listings_enabled: next.push_listings_enabled,
        push_detail_level: next.push_detail_level,
        digest_time_local: next.digest_time_local,
        daily_email_digest_enabled: next.daily_email_digest_enabled,
        daily_sms_digest_enabled: next.daily_sms_digest_enabled,
        timezone: next.timezone,
      };
      crmRestFetch('notification_prefs?on_conflict=owner_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(fullPayload),
      }).catch(() => {
        // Fallback if push migration columns haven't been applied to the remote DB yet
        crmRestFetch('notification_prefs?on_conflict=owner_id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({
            owner_id: state.authUser.id,
            digest_time_local: next.digest_time_local,
            daily_email_digest_enabled: next.daily_email_digest_enabled,
            daily_sms_digest_enabled: next.daily_sms_digest_enabled,
          }),
        }).catch(() => {});
      });
    }
    return next;
  }

  async function registerPushToken(token, platform = 'android', deviceLabel = '') {
    const clean = String(token || '').trim();
    if (!clean || clean.length < 20) return { ok: false };
    if (state.mode !== 'supabase' || !state.authUser?.access_token || !state.authUser?.id) {
      return { ok: false, reason: 'not_signed_in' };
    }
    try {
      await crmRestFetch('push_tokens?on_conflict=owner_id,token', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
          owner_id: state.authUser.id,
          token: clean,
          platform: ['android', 'ios', 'web'].includes(platform) ? platform : 'android',
          device_label: String(deviceLabel || '').slice(0, 120),
          is_active: true,
          last_seen_at: new Date().toISOString(),
        }),
      });
      return { ok: true };
    } catch {
      // Table may not be migrated yet; local notifications continue unaffected
      return { ok: false, reason: 'remote_unavailable' };
    }
  }

  function setClientSafeView(enabled) {
    state.client_safe_view = Boolean(enabled);
    persistLocal();
    notify();
  }

  function exportBackupJson() {
    return JSON.stringify(
      {
        version: 1,
        exported_at: new Date().toISOString(),
        schema: CRM_SUPABASE_SCHEMA,
        clients: state.clients,
        notes: state.notes,
        contact_logs: state.contact_logs,
        key_dates: state.key_dates,
        showings: state.showings,
        liked_houses: state.liked_houses,
        notification_prefs: state.notification_prefs,
      },
      null,
      2,
    );
  }

  return {
    getState: () => state,
    getLikedHouses: (clientId) =>
      (state.liked_houses || []).filter((h) => h.client_id === clientId),
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    onWriteError: (fn) => {
      writeErrorListeners.add(fn);
      return () => writeErrorListeners.delete(fn);
    },
    init,
    signInWithSupabase,
    sendPasswordReset,
    beginLinkSession,
    finishLinkSession,
    cancelLinkSession,
    getPendingSignup,
    signUpWithSupabase,
    registerSelf,
    saveProfile,
    loadAgentProfile,
    refreshSupabaseSession,
    syncFromSupabase,
    getSyncRuns,
    retryPendingWrites,
    signOut,
    upsertClient,
    updateClientStage,
    archiveClient,
    restoreClient,
    addLikedHouse,
    updateLikedHouse,
    deleteLikedHouse,
    deleteClient,
    addNote,
    deleteNote,
    logContact,
    updateContactOutcome,
    undoContactLog,
    addShowing,
    updateShowing,
    setShowingThumbnail,
    deleteShowing,
    addKeyDate,
    updateKeyDate,
    setPurchasedHome,
    setClientFollowUp,
    setClientAvatar,
    canUploadAvatar,
    canEditFollowUpLabels,
    refreshAvatarUrls,
    deleteKeyDate,
    snoozeClientFollowUp,
    markLeadRead,
    wipeDemoData,
    resetDemoData,
    setDemoBannerDismissed,
    updateNotificationPrefs,
    registerPushToken,
    setClientSafeView,
    exportBackupJson,
  };
}
