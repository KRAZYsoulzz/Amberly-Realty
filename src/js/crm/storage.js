/**
 * Amberly CRM ("Parker County Porchlight") — Reactive Store & Walled-Off Dual Adapter
 *
 * ISOLATION GUARANTEE:
 * All Supabase PostgREST requests include `'Accept-Profile': 'crm'` and
 * `'Content-Profile': 'crm'`, targeting ONLY the walled-off `crm` schema
 * (`crm.clients`, `crm.notes`, `crm.contact_logs`, `crm.key_dates`, `crm.showings`,
 * `crm.notification_prefs`) and NEVER touching `public` or `private` Hearth tables.
 */

import {
  addCalendarDays,
  CRM_BROADCAST_CHANNEL,
  CRM_STORAGE_KEY,
  CRM_SUPABASE_SCHEMA,
  generateUuid,
  getTodayDateString,
  normalizeEmail,
  normalizePhone,
  STAGE_DEFAULT_INTERVALS,
  upsertLeadIntoState,
} from './models.js';
import { buildDemoSeedState } from './seed-data.js';

const SESSION_STORAGE_KEY = 'amberly_crm_supabase_session_v1';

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
 * Create the Amberly CRM reactive store instance.
 */
export function createCrmStore() {
  const supabaseUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '')
      : '';
  const supabaseAnonKey =
    typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim()
      : '';

  const listeners = new Set();
  let broadcastChannel = null;

  let state = {
    version: 1,
    demo_seeded: false,
    demo_wiped: false,
    client_safe_view: false,
    mode: 'demo', // 'demo' | 'supabase'
    loading: false,
    syncStatus: 'Saved locally',
    error: null,
    authUser: null,
    supabaseConfigured: Boolean(supabaseUrl && supabaseAnonKey),
    clients: [],
    notes: [],
    contact_logs: [],
    key_dates: [],
    showings: [],
    notification_prefs: {
      daily_email_digest_enabled: true,
      daily_sms_digest_enabled: false,
      digest_time_local: '08:00',
    },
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

  function persistLocal() {
    try {
      const serializable = {
        version: 1,
        demo_seeded: state.demo_seeded,
        demo_wiped: state.demo_wiped,
        client_safe_view: state.client_safe_view,
        clients: state.clients,
        notes: state.notes,
        contact_logs: state.contact_logs,
        key_dates: state.key_dates,
        showings: state.showings,
        notification_prefs: state.notification_prefs,
        reminder_queue: state.reminder_queue,
      };
      window.localStorage.setItem(CRM_STORAGE_KEY, JSON.stringify(serializable));
    } catch (err) {
      state.error = `Local storage write failed: ${err?.message || 'Quota exceeded'}`;
    }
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
        };
        persistLocal();
        return;
      }

      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        state = { ...state, ...seed, demo_seeded: true, demo_wiped: false };
        persistLocal();
        return;
      }

      // If website leads were captured via lead-bridge before `/crm` was opened for the first time,
      // merge the `[DEMO]` seed dataset alongside those captured website leads unless `demo_wiped` is true.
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
          client_safe_view: Boolean(parsed.client_safe_view),
          clients: mergedClients,
          notes: [...(parsed.notes || []), ...seed.notes],
          contact_logs: [...(parsed.contact_logs || []), ...seed.contact_logs],
          key_dates: [...(parsed.key_dates || []), ...seed.key_dates],
          showings: [...(parsed.showings || []), ...seed.showings],
          notification_prefs: parsed.notification_prefs || seed.notification_prefs,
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
        client_safe_view: Boolean(parsed.client_safe_view),
        clients: Array.isArray(parsed.clients) ? parsed.clients : [],
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        contact_logs: Array.isArray(parsed.contact_logs) ? parsed.contact_logs : [],
        key_dates: Array.isArray(parsed.key_dates) ? parsed.key_dates : [],
        showings: Array.isArray(parsed.showings) ? parsed.showings : [],
        notification_prefs: parsed.notification_prefs || seed.notification_prefs,
        reminder_queue: Array.isArray(parsed.reminder_queue) ? parsed.reminder_queue : [],
      };
    } catch {
      state = { ...state, ...seed, demo_seeded: true, demo_wiped: false };
      persistLocal();
    }
  }

  /**
   * Execute a PostgREST request strictly against the walled-off `crm` schema.
   * Never queries or modifies `public` or `private` Hearth tables.
   */
  async function crmRestFetch(path, options = {}) {
    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error('Supabase URL and Anon Key are not configured.');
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
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Supabase CRM (${res.status}): ${errBody || res.statusText}`);
    }
    if (res.status === 204) return null;
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  async function syncFromSupabase() {
    if (state.mode !== 'supabase' || !state.authUser?.access_token) return;
    state.loading = true;
    state.syncStatus = 'Syncing crm schema…';
    notify();

    try {
      const [clients, notes, contact_logs, key_dates, showings] = await Promise.all([
        crmRestFetch('clients?select=*&order=created_at.desc'),
        crmRestFetch('notes?select=*&order=created_at.desc'),
        crmRestFetch('contact_logs?select=*&order=contacted_at.desc'),
        crmRestFetch('key_dates?select=*&order=event_date.asc'),
        crmRestFetch('showings?select=*&order=showing_date.desc'),
      ]);

      state = {
        ...state,
        loading: false,
        error: null,
        syncStatus: 'Synced · crm schema',
        clients: Array.isArray(clients) ? clients : [],
        notes: Array.isArray(notes) ? notes : [],
        contact_logs: Array.isArray(contact_logs) ? contact_logs : [],
        key_dates: Array.isArray(key_dates) ? key_dates : [],
        showings: Array.isArray(showings) ? showings : [],
      };
      persistLocal();
      notify();
    } catch (err) {
      state.loading = false;
      state.error = err?.message || 'Failed to sync from crm schema';
      state.syncStatus = 'Offline fallback · Saved locally';
      notify();
    }
  }

  function init() {
    hydrateFromLocalStorage();

    // Restore Supabase session if present
    try {
      const rawSession = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (rawSession && supabaseUrl && supabaseAnonKey) {
        const parsedSession = JSON.parse(rawSession);
        if (parsedSession?.access_token) {
          state.authUser = parsedSession;
          state.mode = 'supabase';
          syncFromSupabase();
        }
      }
    } catch {
      // Ignore sessionStorage error
    }

    // Listen for cross-tab website lead captures
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key === CRM_STORAGE_KEY) {
          hydrateFromLocalStorage();
          notify();
        }
      });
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

  async function signInWithSupabase({ email, password, magicLink = false }) {
    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error(
        'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are not set in .env. Using interactive Demo Mode.',
      );
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail) throw new Error('Please enter your email address.');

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
        const errJson = await res.json().catch(() => ({}));
        throw new Error(
          errJson.error_description || errJson.msg || 'Invalid email or password.',
        );
      }

      const session = await res.json();
      state.authUser = {
        id: session.user?.id,
        email: session.user?.email || cleanEmail,
        role: session.user?.role || 'crm_authenticated',
        access_token: session.access_token,
      };
      state.mode = 'supabase';
      state.loading = false;
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(state.authUser));
      await syncFromSupabase();
      return { signedIn: true, user: state.authUser };
    } catch (err) {
      state.loading = false;
      state.error = err?.message || 'Sign-in failed';
      notify();
      throw err;
    }
  }

  function signOut() {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    state.authUser = null;
    state.mode = 'demo';
    state.syncStatus = 'Demo Mode · Saved locally';
    hydrateFromLocalStorage();
    notify();
  }

  function enterDemoMode() {
    state.mode = 'demo';
    state.error = null;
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
    const incomingId = clientInput?.id || null;

    // Deduplicate by normalized email or 10-digit phone when adding a new client
    const duplicate = state.clients.find((c) => {
      if (incomingId && c.id === incomingId) return false;
      const cEmail = normalizeEmail(c.email);
      const cPhone = normalizePhone(c.phone);
      return (emailNorm && cEmail === emailNorm) || (phoneNorm && cPhone === phoneNorm);
    });

    const targetId = incomingId || duplicate?.id || generateUuid();
    const existing = state.clients.find((c) => c.id === targetId);
    const stage = clientInput?.stage || existing?.stage || 'lead';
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

    const record = {
      id: targetId,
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
      client_role: clientInput?.client_role || existing?.client_role || 'Buyer',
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
          : (existing?.areas ?? ['Weatherford']),
      must_haves:
        clientInput?.must_haves !== undefined
          ? parseArray(clientInput.must_haves)
          : (existing?.must_haves ?? []),
      tags:
        clientInput?.tags !== undefined ? parseArray(clientInput.tags) : (existing?.tags ?? []),
      check_in_interval_days: Math.max(
        1,
        Math.min(
          365,
          Number(
            clientInput?.check_in_interval_days ??
              existing?.check_in_interval_days ??
              defaultInterval,
          ) || defaultInterval,
        ),
      ),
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

    if (existing) {
      state.clients = state.clients.map((c) => (c.id === targetId ? record : c));
    } else {
      state.clients = [record, ...state.clients];
    }

    persistLocal();
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      const { email_norm, phone_norm, ...dbCols } = record;
      crmRestFetch('clients', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(dbCols),
      }).catch(() => {});
    }

    return { client: record, deduplicated: Boolean(!incomingId && duplicate) };
  }

  /**
   * Transition a client to a new pipeline stage.
   * Automatically adjusts `check_in_interval_days` if still at the previous stage's default,
   * and creates an annual `closing_anniversary` key date when transitioning to `closed`.
   */
  function updateClientStage(clientId, newStage, archiveReason = null) {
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

    const updatedClient = {
      ...existing,
      stage: newStage,
      archive_reason:
        newStage === 'lost_archived' ? archiveReason || existing.archive_reason || 'archived' : null,
      check_in_interval_days: nextInterval,
      has_unread_lead: false,
      updated_at: nowIso,
    };

    state.clients = state.clients.map((c) => (c.id === clientId ? updatedClient : c));

    let createdAnniversary = null;
    if (newStage === 'closed') {
      const hasAnniv = state.key_dates.some(
        (kd) => kd.client_id === clientId && kd.date_type === 'closing_anniversary',
      );
      if (!hasAnniv) {
        createdAnniversary = {
          id: generateUuid(),
          owner_id: updatedClient.owner_id,
          client_id: clientId,
          date_type: 'closing_anniversary',
          label: 'Closing Anniversary 🏡🎉',
          event_date: todayStr,
          recurring_annual: true,
          reminder_days_before: 7,
          last_acknowledged_year: null,
          is_demo: Boolean(updatedClient.is_demo),
          created_at: nowIso,
        };
        state.key_dates = [createdAnniversary, ...state.key_dates];
      }
    }

    persistLocal();
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      crmRestFetch(`clients?id=eq.${encodeURIComponent(clientId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          stage: updatedClient.stage,
          archive_reason: updatedClient.archive_reason,
          check_in_interval_days: updatedClient.check_in_interval_days,
          has_unread_lead: false,
        }),
      }).catch(() => {});

      if (createdAnniversary) {
        crmRestFetch('key_dates', {
          method: 'POST',
          body: JSON.stringify(createdAnniversary),
        }).catch(() => {});
      }
    }

    return {
      client: updatedClient,
      previousStage: prevStage,
      celebratoryClosed: newStage === 'closed' && prevStage !== 'closed',
      createdAnniversary,
    };
  }

  function deleteClient(clientId) {
    state.clients = state.clients.filter((c) => c.id !== clientId);
    state.notes = state.notes.filter((n) => n.client_id !== clientId);
    state.contact_logs = state.contact_logs.filter((l) => l.client_id !== clientId);
    state.key_dates = state.key_dates.filter((k) => k.client_id !== clientId);
    state.showings = state.showings.filter((s) => s.client_id !== clientId);
    persistLocal();
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      crmRestFetch(`clients?id=eq.${encodeURIComponent(clientId)}`, {
        method: 'DELETE',
      }).catch(() => {});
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
    persistLocal();
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      crmRestFetch('notes', {
        method: 'POST',
        body: JSON.stringify(noteRecord),
      }).catch(() => {});
    }

    return noteRecord;
  }

  function deleteNote(noteId) {
    state.notes = state.notes.filter((n) => n.id !== noteId);
    persistLocal();
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      crmRestFetch(`notes?id=eq.${encodeURIComponent(noteId)}`, {
        method: 'DELETE',
      }).catch(() => {});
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
    const previousLastContactedAt = client.last_contacted_at;
    const previousUnreadLead = client.has_unread_lead;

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

    if (channel !== 'inquiry') {
      const latestIso = computeLatestOutboundContactIso(clientId, state.contact_logs) || nowIso;
      state.clients = state.clients.map((c) =>
        c.id === clientId
          ? {
              ...c,
              last_contacted_at: latestIso,
              has_unread_lead: false,
              snoozed_until: null,
              updated_at: nowIso,
            }
          : c,
      );
    }

    persistLocal();
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      crmRestFetch('contact_logs', {
        method: 'POST',
        body: JSON.stringify(logEntry),
      }).catch(() => {});
    }

    return {
      logEntry,
      client: state.clients.find((c) => c.id === clientId),
      previousLastContactedAt,
      previousUnreadLead,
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

    persistLocal();
    notify();

    if (targetLog && state.mode === 'supabase' && state.authUser?.access_token) {
      crmRestFetch(`contact_logs?id=eq.${encodeURIComponent(logId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ outcome: targetLog.outcome, note: targetLog.note }),
      }).catch(() => {});
    }

    return targetLog;
  }

  function undoContactLog(logId) {
    const target = state.contact_logs.find((l) => l.id === logId);
    if (!target) return;

    state.contact_logs = state.contact_logs.filter((l) => l.id !== logId);
    const recalculatedIso = computeLatestOutboundContactIso(target.client_id, state.contact_logs);

    state.clients = state.clients.map((c) =>
      c.id === target.client_id
        ? {
            ...c,
            last_contacted_at: recalculatedIso,
          }
        : c,
    );

    persistLocal();
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      crmRestFetch(`contact_logs?id=eq.${encodeURIComponent(logId)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
  }

  /**
   * Log a property showing (linked either to `src/data/listings.json` or a custom address).
   * If the client is currently in stage `'lead'`, automatically advances them to `'touring'`.
   */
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
      property_city: String(showingInput?.property_city || 'Weatherford, TX').trim(),
      property_price:
        showingInput?.property_price !== undefined && showingInput?.property_price !== ''
          ? Number(showingInput.property_price)
          : null,
      property_thumb_url: showingInput?.property_thumb_url || null,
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

    // Auto-advance `lead` -> `touring` when logging first showing
    let autoAdvancedStage = false;
    if (client.stage === 'lead') {
      autoAdvancedStage = true;
      state.clients = state.clients.map((c) =>
        c.id === clientId
          ? {
              ...c,
              stage: 'touring',
              check_in_interval_days:
                c.check_in_interval_days === STAGE_DEFAULT_INTERVALS.lead
                  ? STAGE_DEFAULT_INTERVALS.touring
                  : c.check_in_interval_days,
              has_unread_lead: false,
              updated_at: nowIso,
            }
          : c,
      );
    }

    persistLocal();
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      crmRestFetch('showings', {
        method: 'POST',
        body: JSON.stringify(showingRecord),
      }).catch(() => {});
    }

    return { showing: showingRecord, autoAdvancedStage };
  }

  function deleteShowing(showingId) {
    state.showings = state.showings.filter((s) => s.id !== showingId);
    persistLocal();
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      crmRestFetch(`showings?id=eq.${encodeURIComponent(showingId)}`, {
        method: 'DELETE',
      }).catch(() => {});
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
    persistLocal();
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      crmRestFetch('key_dates', {
        method: 'POST',
        body: JSON.stringify(record),
      }).catch(() => {});
    }

    return record;
  }

  function deleteKeyDate(keyDateId) {
    state.key_dates = state.key_dates.filter((k) => k.id !== keyDateId);
    persistLocal();
    notify();

    if (state.mode === 'supabase' && state.authUser?.access_token) {
      crmRestFetch(`key_dates?id=eq.${encodeURIComponent(keyDateId)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
  }

  function snoozeClientFollowUp(clientId, days = 3) {
    const todayStr = getTodayDateString();
    const snoozedUntil = addCalendarDays(todayStr, days);
    state.clients = state.clients.map((c) =>
      c.id === clientId ? { ...c, snoozed_until: snoozedUntil } : c,
    );
    persistLocal();
    notify();
  }

  function markLeadRead(clientId) {
    state.clients = state.clients.map((c) =>
      c.id === clientId ? { ...c, has_unread_lead: false } : c,
    );
    persistLocal();
    notify();
  }

  function captureLeadInStore(payload) {
    const result = upsertLeadIntoState(state, payload, new Date().toISOString());
    state = {
      ...state,
      clients: result.state.clients,
      notes: result.state.notes,
      contact_logs: result.state.contact_logs,
    };
    persistLocal();
    notify();
    return result;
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

    state = {
      ...state,
      demo_seeded: true,
      demo_wiped: false,
      clients: [...nonDemoClients, ...seed.clients],
      notes: [...nonDemoNotes, ...seed.notes],
      contact_logs: [...nonDemoLogs, ...seed.contact_logs],
      key_dates: [...nonDemoDates, ...seed.key_dates],
      showings: [...nonDemoShowings, ...seed.showings],
      syncStatus: 'Demo data restored',
    };
    persistLocal();
    notify();
  }

  function setClientSafeView(enabled) {
    state.client_safe_view = Boolean(enabled);
    persistLocal();
    notify();
  }

  function updateNotificationPrefs(prefs) {
    state.notification_prefs = {
      ...state.notification_prefs,
      ...prefs,
    };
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
        notification_prefs: state.notification_prefs,
      },
      null,
      2,
    );
  }

  function importBackupJson(jsonStr) {
    const parsed = JSON.parse(jsonStr);
    if (!parsed || !Array.isArray(parsed.clients)) {
      throw new Error('Invalid Amberly CRM backup JSON file.');
    }
    state = {
      ...state,
      clients: parsed.clients,
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
      contact_logs: Array.isArray(parsed.contact_logs) ? parsed.contact_logs : [],
      key_dates: Array.isArray(parsed.key_dates) ? parsed.key_dates : [],
      showings: Array.isArray(parsed.showings) ? parsed.showings : [],
      notification_prefs: parsed.notification_prefs || state.notification_prefs,
      syncStatus: 'Backup imported',
    };
    persistLocal();
    notify();
  }

  return {
    getState: () => state,
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    init,
    signInWithSupabase,
    signOut,
    enterDemoMode,
    upsertClient,
    updateClientStage,
    deleteClient,
    addNote,
    deleteNote,
    logContact,
    updateContactOutcome,
    undoContactLog,
    addShowing,
    deleteShowing,
    addKeyDate,
    deleteKeyDate,
    snoozeClientFollowUp,
    markLeadRead,
    captureLeadInStore,
    wipeDemoData,
    resetDemoData,
    setClientSafeView,
    updateNotificationPrefs,
    exportBackupJson,
    importBackupJson,
  };
}
