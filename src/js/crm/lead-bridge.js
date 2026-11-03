/**
 * Amberly CRM ("Parker County Porchlight") — Public Website Lead Capture Bridge
 * Imported by `src/js/contact.js` on `contact.html` and `/listings/<slug>/index.html`.
 *
 * BUNDLE ISOLATION GUARANTEE:
 * Depends ONLY on `./models.js` (~2 KB). Never imports `seed-data.js` or `storage.js`.
 * Routes all Supabase RPC traffic exclusively to the walled-off `crm` schema
 * (`Accept-Profile: crm`, `Content-Profile: crm`).
 */

import {
  CRM_BROADCAST_CHANNEL,
  CRM_STORAGE_KEY,
  CRM_SUPABASE_SCHEMA,
  normalizeEmail,
  normalizePhone,
  upsertLeadIntoState,
} from './models.js';

/**
 * Read or initialize the local CRM storage envelope without pulling in demo seed data.
 * (`storage.js` automatically merges demo seed records on first `/crm` boot if `demo_wiped` is false.)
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
 * Capture a website lead from `contact.html` or `/listings/<slug>/index.html`.
 * Deduplicates deterministically by normalized email OR 10-digit US phone.
 *
 * @param {{
 *   name: string,
 *   email?: string,
 *   phone?: string,
 *   inquiryType?: string,
 *   property?: string,
 *   sourcePage?: string,
 *   sourceListingId?: string|null,
 *   message?: string
 * }} payload
 * @returns {{ ok: boolean, client?: object, deduplicated?: boolean, error?: string }}
 */
export function captureWebsiteLead(payload) {
  const name = String(payload?.name || '').trim();
  const emailNorm = normalizeEmail(payload?.email);
  const phoneNorm = normalizePhone(payload?.phone);

  if (!name || (!emailNorm && !phoneNorm)) {
    return { ok: false, error: 'missing_contact' };
  }

  const nowIso = new Date().toISOString();
  let result;

  try {
    const currentEnvelope = readRawEnvelope();
    result = upsertLeadIntoState(currentEnvelope, payload, nowIso);
    window.localStorage.setItem(CRM_STORAGE_KEY, JSON.stringify(result.state));

    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(CRM_BROADCAST_CHANNEL);
      bc.postMessage({
        type: 'CRM_LEAD_CAPTURED',
        clientId: result.client.id,
        deduplicated: result.deduplicated,
        timestamp: nowIso,
      });
      bc.close();
    }
  } catch (err) {
    return { ok: false, error: err?.message || 'local_capture_failed' };
  }

  // Also invoke the walled-off `crm.capture_website_lead` Supabase RPC when configured
  const supabaseUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '')
      : '';
  const supabaseKey =
    typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim()
      : '';

  if (supabaseUrl && supabaseKey && typeof fetch === 'function') {
    fetch(`${supabaseUrl}/rest/v1/rpc/capture_website_lead`, {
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
        p_email: payload?.email || null,
        p_phone: payload?.phone || null,
        p_inquiry_type: payload?.inquiryType || 'General Consultation',
        p_property: payload?.property || '',
        p_source_page: payload?.sourcePage || window.location.pathname || '/contact.html',
        p_source_listing_id: payload?.sourceListingId || null,
        p_message: payload?.message || '',
      }),
    }).catch(() => {
      // Non-blocking in demo/offline environments
    });
  }

  return {
    ok: true,
    client: result.client,
    deduplicated: result.deduplicated,
  };
}
