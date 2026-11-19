/**
 * push-reminders-cron: scheduled hourly (`0 * * * *`).
 * Checks each Homeward agent's notification preferences (`crm.notification_prefs`) and timezone.
 * When the current local hour matches `digest_time_local` (e.g. 08:00), builds that agent's
 * due/overdue follow-up reminders (with exact "X days since you last reached out"), new leads,
 * and key-date reminders, deduplicates via `crm.reminder_queue`, and delivers via FCM HTTP v1.
 *
 * Strictly targets the `crm` schema. Never touches `public` or `private` Hearth tables.
 *
 * Env vars required in Netlify (never committed):
 *   SUPABASE_URL (or VITE_SUPABASE_URL)
 *   SUPABASE_SERVICE_ROLE_KEY
 *   FIREBASE_SERVICE_ACCOUNT_JSON (raw or base64 service-account JSON)
 */
import {
  buildTodayNotifications,
  normalizeNotificationPrefs,
} from '../../src/js/crm/notifications.js';
import { sendFcmMessage } from '../../scripts/lib/fcm.mjs';

export const config = { schedule: '0 * * * *' };

const CRM_SCHEMA = 'crm';

function localClockInZone(now, timeZone) {
  let tz = String(timeZone || 'America/Chicago').trim() || 'America/Chicago';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
  } catch {
    tz = 'America/Chicago';
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value || '00';
  const hourNum = Number(get('hour')) % 24;
  return {
    dateStr: `${get('year')}-${get('month')}-${get('day')}`,
    hour: hourNum,
    tz,
  };
}

function createCrmServiceClient({ url, serviceKey, fetchImpl = fetch }) {
  const base = String(url).replace(/\/+$/, '');
  const req = async (path, options = {}) => {
    const res = await fetchImpl(`${base}/rest/v1/${path}`, {
      ...options,
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Accept-Profile': CRM_SCHEMA,
        'Content-Profile': CRM_SCHEMA,
        ...(options.body ? { 'content-type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Supabase crm REST ${res.status}: ${txt.slice(0, 180)}`);
    }
    if (res.status === 204) return null;
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  };
  return {
    listActiveTokens: () => req('push_tokens?select=id,owner_id,token,platform&is_active=eq.true'),
    getOwnerPrefs: (ownerId) =>
      req(`notification_prefs?select=*&owner_id=eq.${encodeURIComponent(ownerId)}&limit=1`),
    getOwnerClients: (ownerId) =>
      req(`clients?select=*&owner_id=eq.${encodeURIComponent(ownerId)}&stage=neq.lost_archived`),
    getOwnerKeyDates: (ownerId) =>
      req(`key_dates?select=*&owner_id=eq.${encodeURIComponent(ownerId)}`),
    getOwnerContactLogs: (ownerId) =>
      req(
        `contact_logs?select=client_id,channel,outcome,note,contacted_at&owner_id=eq.${encodeURIComponent(ownerId)}&order=contacted_at.desc&limit=200`,
      ),
    getSentDedupeKeys: (ownerId, dateStr) =>
      req(
        `reminder_queue?select=dedupe_key&owner_id=eq.${encodeURIComponent(ownerId)}&scheduled_for=eq.${encodeURIComponent(dateStr)}&delivery_status=eq.sent`,
      ),
    recordDelivery: (row) =>
      req('reminder_queue?on_conflict=owner_id,dedupe_key', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(row),
      }),
    deactivateToken: (tokenId) =>
      req(`push_tokens?id=eq.${encodeURIComponent(tokenId)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ is_active: false }),
      }),
  };
}

export async function runReminderCron({
  env = process.env,
  now = new Date(),
  fetchImpl = fetch,
  db,
  sendPush = sendFcmMessage,
  forceHourMatch = false,
  log = console,
} = {}) {
  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const serviceAccount = env.FIREBASE_SERVICE_ACCOUNT_JSON;

  if (!supabaseUrl || !serviceKey || !serviceAccount) {
    const missing = [
      !supabaseUrl && 'SUPABASE_URL',
      !serviceKey && 'SUPABASE_SERVICE_ROLE_KEY',
      !serviceAccount && 'FIREBASE_SERVICE_ACCOUNT_JSON',
    ].filter(Boolean);
    log.log(`[push-reminders-cron] skipping — missing env: ${missing.join(', ')}`);
    return { skipped: true, missing };
  }

  const store = db || createCrmServiceClient({ url: supabaseUrl, serviceKey, fetchImpl });
  const tokens = (await store.listActiveTokens()) || [];
  if (!tokens.length) return { owners: 0, sent: 0, failed: 0 };

  const tokensByOwner = new Map();
  for (const t of tokens) {
    if (!tokensByOwner.has(t.owner_id)) tokensByOwner.set(t.owner_id, []);
    tokensByOwner.get(t.owner_id).push(t);
  }

  let sent = 0;
  let failed = 0;

  for (const [ownerId, ownerTokens] of tokensByOwner.entries()) {
    const prefRows = (await store.getOwnerPrefs(ownerId)) || [];
    const prefs = normalizeNotificationPrefs(prefRows[0] || {});
    if (!prefs.push_enabled) continue;

    const clock = localClockInZone(now, prefs.timezone);
    const targetHour = Number(prefs.digest_time_local.split(':')[0]);
    if (!forceHourMatch && clock.hour !== targetHour) continue;

    const [clients, keyDates, contactLogs, alreadySentRows] = await Promise.all([
      store.getOwnerClients(ownerId),
      store.getOwnerKeyDates(ownerId),
      store.getOwnerContactLogs ? store.getOwnerContactLogs(ownerId) : [],
      store.getSentDedupeKeys(ownerId, clock.dateStr),
    ]);

    const sentKeys = new Set((alreadySentRows || []).map((r) => r.dedupe_key).filter(Boolean));
    const notifications = buildTodayNotifications(
      {
        clients: clients || [],
        key_dates: keyDates || [],
        contact_logs: contactLogs || [],
        notification_prefs: prefs,
      },
      clock.dateStr,
    );

    for (const item of notifications) {
      if (sentKeys.has(item.dedupeKey)) continue;
      let anyDelivered = false;
      let lastError = null;

      for (const dev of ownerTokens) {
        try {
          const res = await sendPush({
            serviceAccount,
            token: dev.token,
            title: item.title,
            body: item.largeBody || item.body,
            channelId: item.channelId,
            data: {
              clientId: item.clientId || '',
              tab: item.tab || 'today',
              kind: item.kind,
            },
            fetchImpl,
          });
          if (res.ok) {
            anyDelivered = true;
          } else {
            lastError = res.error || 'send_failed';
            if (res.unregistered) {
              await store.deactivateToken(dev.id).catch(() => {});
            }
          }
        } catch (err) {
          lastError = err?.message || 'unexpected_error';
        }
      }

      if (anyDelivered) sent += 1;
      else failed += 1;

      await store
        .recordDelivery({
          owner_id: ownerId,
          client_id: item.clientId || null,
          reminder_kind: item.kind,
          scheduled_for: clock.dateStr,
          channel: 'android_fcm',
          delivery_status: anyDelivered ? 'sent' : 'failed',
          dedupe_key: item.dedupeKey,
          sent_at: anyDelivered ? now.toISOString() : null,
          error_text: anyDelivered ? null : String(lastError || '').slice(0, 400),
          payload: { title: item.title, body: item.body },
        })
        .catch((err) => log.error(`[push-reminders-cron] queue write failed: ${err.message}`));
    }
  }

  log.log(`[push-reminders-cron] done: owners=${tokensByOwner.size} sent=${sent} failed=${failed}`);
  return { owners: tokensByOwner.size, sent, failed };
}

export default async () => runReminderCron();
