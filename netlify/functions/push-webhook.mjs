/**
 * push-webhook: real-time FCM push sender for instant events:
 *   - `type: "new_lead"` (triggered by a Supabase Database Webhook on crm.clients / crm.contact_logs)
 *   - `type: "listing_status"` (triggered when listing sync detects a linked listing status change)
 *
 * Protected by constant-time secret header `x-push-webhook-secret` matching `PUSH_WEBHOOK_SECRET`.
 * Respects each agent's per-type toggles in `crm.notification_prefs`.
 */
import crypto from 'node:crypto';
import {
  formatListingAlertNotification,
  formatNewLeadNotification,
  NOTIFICATION_CHANNELS,
  normalizeNotificationPrefs,
} from '../../src/js/crm/notifications.js';
import { getTodayDateString } from '../../src/js/crm/models.js';
import { sendFcmMessage } from '../../scripts/lib/fcm.mjs';

const CRM_SCHEMA = 'crm';

export function secretMatches(provided, expected) {
  const a = Buffer.from(String(provided || ''), 'utf8');
  const b = Buffer.from(String(expected || ''), 'utf8');
  if (!a.length || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function fetchOwnerPushContext({ url, serviceKey, ownerId, fetchImpl = fetch }) {
  const base = String(url).replace(/\/+$/, '');
  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Accept-Profile': CRM_SCHEMA,
    'Content-Profile': CRM_SCHEMA,
  };
  const [tokRes, prefRes] = await Promise.all([
    fetchImpl(
      `${base}/rest/v1/push_tokens?select=id,token&owner_id=eq.${encodeURIComponent(ownerId)}&is_active=eq.true`,
      { headers },
    ),
    fetchImpl(
      `${base}/rest/v1/notification_prefs?select=*&owner_id=eq.${encodeURIComponent(ownerId)}&limit=1`,
      { headers },
    ),
  ]);
  const tokens = tokRes.ok ? await tokRes.json() : [];
  const prefRows = prefRes.ok ? await prefRes.json() : [];
  return {
    tokens: Array.isArray(tokens) ? tokens : [],
    prefs: normalizeNotificationPrefs(prefRows?.[0] || {}),
    deactivateToken: (id) =>
      fetchImpl(`${base}/rest/v1/push_tokens?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { ...headers, 'content-type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ is_active: false }),
      }).catch(() => {}),
  };
}

export async function handlePushWebhook(
  request,
  { env = process.env, fetchImpl = fetch, sendPush = sendFcmMessage } = {},
) {
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }
  const secret = env.PUSH_WEBHOOK_SECRET;
  const provided = request.headers.get('x-push-webhook-secret');
  if (!secret || !secretMatches(provided, secret)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const serviceAccount = env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!supabaseUrl || !serviceKey || !serviceAccount) {
    return new Response(JSON.stringify({ ok: false, skipped: 'push_not_configured' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return new Response(JSON.stringify({ error: 'Invalid JSON' }), { status: 400 });
  }

  // Support both direct payloads and native Supabase Database Webhook shape ({ record: {...} })
  const rec = body.record && typeof body.record === 'object' ? body.record : body;
  const type = body.eventType || (body.table === 'clients' ? 'new_lead' : body.type);
  const ownerId = rec.owner_id || body.ownerId;
  if (!ownerId || !['new_lead', 'listing_status'].includes(type)) {
    return new Response(JSON.stringify({ error: 'Missing ownerId or unsupported type' }), {
      status: 400,
    });
  }

  const ctx = await fetchOwnerPushContext({ url: supabaseUrl, serviceKey, ownerId, fetchImpl });
  if (!ctx.prefs.push_enabled || !ctx.tokens.length) {
    return new Response(JSON.stringify({ ok: true, sent: 0, reason: 'disabled_or_no_tokens' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }

  if (type === 'new_lead' && !ctx.prefs.push_leads_enabled) {
    return new Response(JSON.stringify({ ok: true, sent: 0, reason: 'leads_toggle_off' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }
  if (type === 'listing_status' && !ctx.prefs.push_listings_enabled) {
    return new Response(JSON.stringify({ ok: true, sent: 0, reason: 'listings_toggle_off' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }

  const detailLevel = ctx.prefs.push_detail_level;
  const msg =
    type === 'new_lead'
      ? {
          ...formatNewLeadNotification(rec, getTodayDateString(), { detailLevel }),
          channelId: NOTIFICATION_CHANNELS.leads.id,
          data: { clientId: rec.id || '', tab: 'today', kind: 'new_lead' },
        }
      : {
          ...formatListingAlertNotification({
            address: rec.address,
            status: rec.status,
            clientName: rec.clientName || '',
            detailLevel,
          }),
          channelId: NOTIFICATION_CHANNELS.listings.id,
          data: { clientId: rec.clientId || '', tab: 'pipeline', kind: 'listing_status' },
        };

  let sent = 0;
  for (const dev of ctx.tokens) {
    const res = await sendPush({
      serviceAccount,
      token: dev.token,
      title: msg.title,
      body: msg.largeBody || msg.body,
      channelId: msg.channelId,
      data: msg.data,
      fetchImpl,
    });
    if (res.ok) sent += 1;
    else if (res.unregistered) await ctx.deactivateToken(dev.id);
  }

  return new Response(JSON.stringify({ ok: true, sent }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

export default (request) => handlePushWebhook(request);
