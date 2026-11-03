/**
 * Amberly CRM ("Parker County Porchlight") — Public Website Lead Capture Bridge
 * Imported by `src/js/contact.js` on `contact.html` and `/listings/<slug>/index.html`.
 *
 * BUNDLE ISOLATION & HONESTY GUARANTEE:
 * - Depends ONLY on `./models.js` (~2 KB). Never imports `seed-data.js` or `storage.js`.
 * - Routes all Supabase RPC traffic exclusively to the walled-off `crm` schema
 *   (`Accept-Profile: crm`, `Content-Profile: crm`).
 * - Never swallows network or RPC errors: `ok` and `persistedRemote` are `true`
 *   ONLY when `crm.capture_website_lead` succeeds in Supabase.
 */

import {
  CRM_BROADCAST_CHANNEL,
  CRM_STORAGE_KEY,
  CRM_SUPABASE_SCHEMA,
  normalizeEmail,
  normalizePhone,
  upsertLeadIntoState,
} from './models.js';

const EMAIL_FORMAT_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

/**
 * Read or initialize the local CRM storage envelope without pulling in demo seed data.
 * @returns {object}
 */
function readRawEnvelope() {
  try {
    const raw = window.localStorage.getItem(CRM_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // Ignore storage read errors in restricted browsing contexts
  }
  return {
    version: 1,
    demo_seeded: false,
    demo_wiped: false,
    client_safe_view: false,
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
}

/**
 * Map a `crm.capture_website_lead` error code to a clear, user-friendly explanation.
 * @param {string} code
 * @returns {string}
 */
function mapRpcErrorToFriendlyMessage(code) {
  switch (code) {
    case 'invalid_name':
      return 'Please enter your name (up to 120 characters).';
    case 'invalid_email':
      return 'Please enter a valid email address.';
    case 'invalid_phone':
    case 'invalid_phone_10_digits':
      return 'Please enter a valid 10-digit US phone number.';
    case 'missing_contact':
      return 'Please provide a valid email address or 10-digit US phone number.';
    case 'rate_limited':
      return 'Too many inquiries were sent recently. Please call or text directly.';
    case 'owner_not_configured':
      return 'Online inquiry routing is still being set up.';
    case 'spam_detected':
      return 'Unable to process this submission.';
    default:
      return "We couldn't send your inquiry right now.";
  }
}

/**
 * Capture a website lead from `contact.html` or `/listings/<slug>/index.html`.
 * Returns `ok: true` and `persistedRemote: true` ONLY when the lead is confirmed saved in Supabase.
 *
 * @param {{
 *   name: string,
 *   email?: string,
 *   phone?: string,
 *   inquiryType?: string,
 *   property?: string,
 *   sourcePage?: string,
 *   sourceListingId?: string|null,
 *   message?: string,
 *   honeypot?: string,
 *   ownerSlug?: string,
 *   ownerId?: string|null
 * }} payload
 * @returns {Promise<{
 *   ok: boolean,
 *   persistedRemote: boolean,
 *   persistedLocal: boolean,
 *   client?: object|null,
 *   deduplicated?: boolean,
 *   error?: string,
 *   message?: string
 * }>}
 */
export async function captureWebsiteLead(payload) {
  const honeypot = String(payload?.honeypot || '').trim();
  if (honeypot) {
    return {
      ok: false,
      persistedRemote: false,
      persistedLocal: false,
      error: 'spam_detected',
      message: mapRpcErrorToFriendlyMessage('spam_detected'),
    };
  }

  const name = String(payload?.name || '').trim();
  const rawEmail = String(payload?.email || '').trim();
  const rawPhone = String(payload?.phone || '').trim();
  const emailNorm = normalizeEmail(rawEmail);
  const phoneNorm = normalizePhone(rawPhone);

  if (!name || name.length > 120) {
    return {
      ok: false,
      persistedRemote: false,
      persistedLocal: false,
      error: 'invalid_name',
      message: mapRpcErrorToFriendlyMessage('invalid_name'),
    };
  }

  if (rawEmail && (rawEmail.length > 254 || !EMAIL_FORMAT_REGEX.test(rawEmail))) {
    return {
      ok: false,
      persistedRemote: false,
      persistedLocal: false,
      error: 'invalid_email',
      message: mapRpcErrorToFriendlyMessage('invalid_email'),
    };
  }

  if (rawPhone && (!phoneNorm || phoneNorm.length !== 10)) {
    return {
      ok: false,
      persistedRemote: false,
      persistedLocal: false,
      error: 'invalid_phone_10_digits',
      message: mapRpcErrorToFriendlyMessage('invalid_phone_10_digits'),
    };
  }

  if (!emailNorm && !phoneNorm) {
    return {
      ok: false,
      persistedRemote: false,
      persistedLocal: false,
      error: 'missing_contact',
      message: mapRpcErrorToFriendlyMessage('missing_contact'),
    };
  }

  const nowIso = new Date().toISOString();
  let localResult = null;
  let persistedLocal = false;

  try {
    const currentEnvelope = readRawEnvelope();
    localResult = upsertLeadIntoState(currentEnvelope, payload, nowIso);
    window.localStorage.setItem(CRM_STORAGE_KEY, JSON.stringify(localResult.state));
    persistedLocal = true;

    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(CRM_BROADCAST_CHANNEL);
      bc.postMessage({
        type: 'CRM_LEAD_CAPTURED',
        clientId: localResult.client.id,
        deduplicated: localResult.deduplicated,
        timestamp: nowIso,
      });
      bc.close();
    }
  } catch (err) {
    console.warn('[Homeward Lead Bridge] Local storage mirror failed:', err);
  }

  const supabaseUrl =
    (typeof window !== 'undefined' && window.__AMBERLY_SUPABASE_URL__) ||
    (typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '')
      : '');
  const supabaseKey =
    (typeof window !== 'undefined' && window.__AMBERLY_SUPABASE_ANON_KEY__) ||
    (typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim()
      : '');
  // Every site names the agent it belongs to. There is no default agent.
  const ownerSlug = String(
    payload?.ownerSlug ||
      (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_CRM_OWNER_SLUG : '') ||
      '',
  )
    .trim()
    .toLowerCase();

  if (!ownerSlug) {
    const message =
      'This site is not linked to an agent (VITE_CRM_OWNER_SLUG is not set), so this inquiry could not be delivered online.';
    console.error(`[Homeward Lead Bridge] ${message}`);
    return {
      ok: false,
      persistedRemote: false,
      persistedLocal,
      client: localResult?.client || null,
      deduplicated: Boolean(localResult?.deduplicated),
      error: 'owner_slug_missing',
      message,
    };
  }

  if (!supabaseUrl || !supabaseKey || typeof fetch !== 'function') {
    const missingMsg =
      'Supabase environment variables (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) are not configured, so this inquiry could not be delivered online.';
    console.error(`[Homeward Lead Bridge] ${missingMsg}`);
    return {
      ok: false,
      persistedRemote: false,
      persistedLocal,
      client: localResult?.client || null,
      deduplicated: Boolean(localResult?.deduplicated),
      error: 'supabase_env_missing',
      message: missingMsg,
    };
  }

  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/capture_website_lead`, {
      method: 'POST',
      keepalive: true,
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json',
        'Accept-Profile': CRM_SUPABASE_SCHEMA,
        'Content-Profile': CRM_SUPABASE_SCHEMA,
      },
      body: JSON.stringify({
        p_name: name,
        p_email: rawEmail || null,
        p_phone: rawPhone || null,
        p_inquiry_type: String(payload?.inquiryType || 'General Consultation').slice(0, 80),
        p_property: String(payload?.property || '').slice(0, 200),
        p_source_page: String(
          payload?.sourcePage || window.location.pathname || '/contact.html',
        ).slice(0, 200),
        p_source_listing_id: payload?.sourceListingId
          ? String(payload.sourceListingId).slice(0, 64)
          : null,
        p_message: String(payload?.message || '').slice(0, 2000),
        p_owner_slug: ownerSlug,
        p_owner_id: payload?.ownerId || null,
        p_honeypot: honeypot,
      }),
    });

    if (!response.ok) {
      let errDetail = '';
      try {
        const errJson = await response.json();
        errDetail = errJson?.message || errJson?.hint || errJson?.error || '';
      } catch {
        errDetail = await response.text().catch(() => '');
      }
      console.error(
        `[Homeward Lead Bridge] Supabase RPC HTTP ${response.status}:`,
        errDetail || response.statusText,
      );
      return {
        ok: false,
        persistedRemote: false,
        persistedLocal,
        client: localResult?.client || null,
        deduplicated: Boolean(localResult?.deduplicated),
        error: `http_${response.status}`,
        message: "We couldn't save your inquiry online right now.",
      };
    }

    const rpcResult = await response.json().catch(() => null);
    if (!rpcResult || rpcResult.ok !== true) {
      const errCode = rpcResult?.error || 'rpc_rejected';
      console.error('[Homeward Lead Bridge] Supabase RPC rejected lead:', rpcResult);
      return {
        ok: false,
        persistedRemote: false,
        persistedLocal,
        client: localResult?.client || null,
        deduplicated: Boolean(localResult?.deduplicated),
        error: errCode,
        message: mapRpcErrorToFriendlyMessage(errCode),
      };
    }

    return {
      ok: true,
      persistedRemote: true,
      persistedLocal,
      client: localResult?.client || null,
      deduplicated: Boolean(rpcResult.deduplicated ?? localResult?.deduplicated),
    };
  } catch (networkErr) {
    console.error('[Homeward Lead Bridge] Network error saving lead to Supabase:', networkErr);
    return {
      ok: false,
      persistedRemote: false,
      persistedLocal,
      client: localResult?.client || null,
      deduplicated: Boolean(localResult?.deduplicated),
      error: 'network_error',
      message: "We couldn't connect to save your inquiry online right now.",
    };
  }
}
