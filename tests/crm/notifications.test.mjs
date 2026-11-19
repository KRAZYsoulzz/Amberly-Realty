import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildLocalSchedulePlan,
  buildTestNotificationSample,
  buildTodayNotifications,
  DEFAULT_NOTIFICATION_PREFS,
  formatFollowUpNotification,
  formatLastContactPhrase,
  MAX_SCHEDULED_LOCAL_NOTIFICATIONS,
  normalizeNotificationPrefs,
  normalizeTimeHHMM,
  NOTIFICATION_CHANNELS,
  stableNotificationId,
} from '../../src/js/crm/notifications.js';
import { computeFollowUpStatus } from '../../src/js/crm/models.js';
import {
  parseServiceAccount,
  resetFcmTokenCache,
  sendFcmMessage,
} from '../../scripts/lib/fcm.mjs';
import { runReminderCron } from '../../netlify/functions/push-reminders-cron.mjs';
import { handlePushWebhook, secretMatches } from '../../netlify/functions/push-webhook.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function makeClient(overrides = {}) {
  return {
    id: 'c-1',
    full_name: 'Sarah Jenkins',
    stage: 'touring',
    check_in_interval_days: 14,
    last_contacted_at: '2026-10-17T15:00:00Z',
    has_unread_lead: false,
    snoozed_until: null,
    followup_label: '',
    next_followup_label: '',
    next_followup_on: null,
    created_at: '2026-10-01T15:00:00Z',
    ...overrides,
  };
}

test('notification prefs: defaults, HH:MM:SS cleanup, invalid time fallback', () => {
  const def = normalizeNotificationPrefs(null);
  assert.deepEqual(def.push_enabled, true);
  assert.equal(def.push_followups_enabled, true);
  assert.equal(def.push_leads_enabled, true);
  assert.equal(def.push_key_dates_enabled, true);
  assert.equal(def.push_listings_enabled, true);
  assert.equal(def.digest_time_local, '08:00');

  assert.equal(normalizeTimeHHMM('07:30:00'), '07:30');
  assert.equal(normalizeTimeHHMM('9:05'), '09:05');
  assert.equal(normalizeTimeHHMM('99:99', '08:00'), '08:00');

  const custom = normalizeNotificationPrefs({
    push_enabled: true,
    push_leads_enabled: false,
    digest_time_local: '09:15:00',
  });
  assert.equal(custom.push_leads_enabled, false);
  assert.equal(custom.push_followups_enabled, true);
  assert.equal(custom.digest_time_local, '09:15');
});

test('follow-up reminder copy states who to reach out to and how long since last contact', () => {
  assert.equal(formatLastContactPhrase({ daysAgo: null }), 'Not contacted yet');
  assert.equal(formatLastContactPhrase({ daysAgo: 0 }), 'Last reached out today');
  assert.equal(formatLastContactPhrase({ daysAgo: 1 }), '1 day since you last reached out');
  assert.equal(formatLastContactPhrase({ daysAgo: 17 }), '17 days since you last reached out');

  const sarah = makeClient({
    full_name: 'Sarah Jenkins',
    last_contacted_at: '2026-10-17T15:00:00Z', // 17 days before 2026-11-03
    check_in_interval_days: 14,
  });
  const follow = computeFollowUpStatus(sarah, '2026-11-03');
  const msg = formatFollowUpNotification(sarah, follow);
  assert.equal(msg.title, 'Reach out to Sarah Jenkins');
  assert.match(msg.body, /17 days since you last reached out/);
  assert.match(msg.body, /3d overdue/);

  // Custom one-off follow-up label is included
  const customClient = makeClient({
    full_name: 'Colton Mercer',
    last_contacted_at: '2026-10-29T15:00:00Z',
    next_followup_on: '2026-11-03',
    next_followup_label: 'Send inspection report',
  });
  const customFollow = computeFollowUpStatus(customClient, '2026-11-03');
  const customMsg = formatFollowUpNotification(customClient, customFollow);
  assert.match(customMsg.body, /5 days since you last reached out/);
  assert.match(customMsg.body, /Due today/);
  assert.match(customMsg.body, /Send inspection report/);
});

test('buildTodayNotifications: respects every toggle, excludes archived & snoozed, summarizes 4+ clients', () => {
  const today = '2026-11-03';
  const baseState = {
    notification_prefs: { ...DEFAULT_NOTIFICATION_PREFS },
    clients: [
      makeClient({ id: 'c1', full_name: 'Sarah Jenkins', last_contacted_at: '2026-10-17T15:00:00Z', check_in_interval_days: 14 }),
      makeClient({ id: 'c2', full_name: 'Archived Alex', stage: 'lost_archived', last_contacted_at: '2026-09-01T15:00:00Z' }),
      makeClient({ id: 'c3', full_name: 'Snoozed Sam', snoozed_until: '2026-11-10', last_contacted_at: '2026-09-01T15:00:00Z' }),
      makeClient({
        id: 'c4',
        full_name: 'New Lead Taylor',
        stage: 'lead',
        last_contacted_at: null,
        has_unread_lead: true,
        lead_source: '7101 Horseshoe Bend Trail',
        last_lead_inquiry_at: '2026-11-03T12:00:00Z',
      }),
    ],
    key_dates: [
      {
        id: 'kd1',
        client_id: 'c1',
        date_type: 'birthday',
        label: 'Birthday',
        event_date: '1990-11-10', // 7 days from 2026-11-03
        recurring_annual: true,
        reminder_days_before: 7,
      },
    ],
  };

  const all = buildTodayNotifications(baseState, today);
  assert.ok(all.some((n) => n.clientId === 'c1' && n.kind === 'followup_overdue'));
  assert.ok(all.some((n) => n.clientId === 'c1' && n.kind === 'key_date'));
  assert.ok(!all.some((n) => n.clientId === 'c2'), 'archived clients never notify');
  assert.ok(!all.some((n) => n.clientId === 'c3'), 'snoozed clients never notify');

  // Master toggle off -> zero notifications
  const masterOff = buildTodayNotifications(
    { ...baseState, notification_prefs: { ...DEFAULT_NOTIFICATION_PREFS, push_enabled: false } },
    today,
  );
  assert.equal(masterOff.length, 0);

  // Follow-ups toggle off -> no followup notifications, but lead + key_date still fire
  const followOff = buildTodayNotifications(
    { ...baseState, notification_prefs: { ...DEFAULT_NOTIFICATION_PREFS, push_followups_enabled: false } },
    today,
  );
  assert.ok(!followOff.some((n) => n.channelId === NOTIFICATION_CHANNELS.followups.id));
  assert.ok(followOff.some((n) => n.kind === 'new_lead' && n.clientId === 'c4'));
  assert.ok(followOff.some((n) => n.kind === 'key_date'));

  // Key dates toggle off -> no key_date notifications
  const kdOff = buildTodayNotifications(
    { ...baseState, notification_prefs: { ...DEFAULT_NOTIFICATION_PREFS, push_key_dates_enabled: false } },
    today,
  );
  assert.ok(!kdOff.some((n) => n.kind === 'key_date'));

  // 5 overdue clients -> top 2 individual + 1 summary naming the remaining 3 with (Xd ago)
  const manyState = {
    notification_prefs: { ...DEFAULT_NOTIFICATION_PREFS },
    clients: [1, 2, 3, 4, 5].map((n) =>
      makeClient({
        id: `m-${n}`,
        full_name: `Client ${n}`,
        last_contacted_at: `2026-10-${String(10 + n).padStart(2, '0')}T15:00:00Z`,
        check_in_interval_days: 7,
      }),
    ),
    key_dates: [],
  };
  const many = buildTodayNotifications(manyState, today);
  assert.equal(many.length, 3);
  assert.equal(many[2].kind, 'daily_digest');
  assert.match(many[2].title, /3 more clients/);
  assert.match(many[2].body, /\d+d ago/);
});

test('buildLocalSchedulePlan: skips past times, schedules future due dates, respects 50 cap', () => {
  const now = new Date(2026, 10, 3, 14, 0, 0); // 2026-11-03 2:00 PM local (past 08:00)
  const state = {
    notification_prefs: { ...DEFAULT_NOTIFICATION_PREFS, digest_time_local: '08:00' },
    clients: [
      makeClient({ id: 'overdue-1', full_name: 'Overdue Olivia', last_contacted_at: '2026-10-15T15:00:00Z', check_in_interval_days: 14 }),
      makeClient({ id: 'soon-1', full_name: 'Upcoming Uma', last_contacted_at: '2026-10-25T15:00:00Z', check_in_interval_days: 14 }), // due 2026-11-08
    ],
    key_dates: [],
  };
  const plan = buildLocalSchedulePlan(state, { now, horizonDays: 14, todayStr: '2026-11-03' });
  assert.ok(plan.length >= 2);
  for (const item of plan) {
    assert.ok(item.schedule.at.getTime() > now.getTime(), 'must never schedule in the past');
  }
  // Overdue client fires once on the first future morning (Nov 4), not 14 times
  const oliviaCount = plan.filter((n) => n.extra.clientId === 'overdue-1').length;
  assert.equal(oliviaCount, 1);
  // Upcoming client fires on exact due date (Nov 8)
  const uma = plan.find((n) => n.extra.clientId === 'soon-1');
  assert.ok(uma, 'Upcoming client should be scheduled on their due date');
  assert.equal(uma.schedule.at.getDate(), 8);
  assert.match(uma.body, /14 days since you last reached out/);
  assert.ok(plan.length <= MAX_SCHEDULED_LOCAL_NOTIFICATIONS);
  assert.equal(stableNotificationId('same-key'), stableNotificationId('same-key'));

  const sample = buildTestNotificationSample(state, '2026-11-03');
  assert.match(sample.title, /Reach out to/);
});

test('migration 20261110000000_homeward_push_notifications.sql: crm-only, RLS, zero anon grants, idempotent', () => {
  const sql = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261110000000_homeward_push_notifications.sql'),
    'utf8',
  );
  assert.ok(!sql.startsWith('\uFEFF'), 'no BOM');
  assert.match(sql, /\bBEGIN;/);
  assert.match(sql, /\bCOMMIT;/);
  const nonComments = sql.replace(/--.*$/gm, '');
  assert.ok(!/\bpublic\./i.test(nonComments), 'never touches public schema');
  assert.ok(!/\bprivate\./i.test(nonComments), 'never touches private schema');
  assert.ok(!/pgrst\.db_schemas/i.test(nonComments), 'never overwrites pgrst.db_schemas');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS crm\.push_tokens/);
  assert.match(sql, /ALTER TABLE crm\.push_tokens ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /crm\.is_crm_owner\(\) AND owner_id = auth\.uid\(\)/);
  assert.match(sql, /REVOKE ALL ON TABLE crm\.push_tokens FROM PUBLIC, anon/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS push_followups_enabled/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS push_leads_enabled/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS push_key_dates_enabled/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS push_listings_enabled/);
});

test('FCM HTTP v1 client + reminder cron + real-time push webhook (mocked fetch, zero network)', async () => {
  resetFcmTokenCache();
  const { privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  const sa = parseServiceAccount(
    JSON.stringify({
      project_id: 'homeward-test-proj',
      client_email: 'fcm@homeward-test-proj.iam.gserviceaccount.com',
      private_key: privateKey,
    }),
  );

  // 1. Direct FCM send + UNREGISTERED detection
  let fcmCalls = 0;
  const mockFetch = async (url, opts) => {
    if (String(url).includes('oauth2.googleapis.com')) {
      return new Response(JSON.stringify({ access_token: 'mock-oauth-tok', expires_in: 3600 }), { status: 200 });
    }
    fcmCalls += 1;
    const body = JSON.parse(opts.body);
    if (body.message.token === 'dead-token-123456789012345') {
      return new Response(
        JSON.stringify({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }),
        { status: 404 },
      );
    }
    assert.equal(body.message.android.notification.channel_id, 'homeward_followups');
    return new Response(JSON.stringify({ name: 'projects/homeward-test-proj/messages/1' }), { status: 200 });
  };

  const okRes = await sendFcmMessage({
    serviceAccount: sa,
    token: 'live-token-123456789012345',
    title: 'Reach out to Sarah Jenkins',
    body: '17 days since you last reached out · 3d overdue',
    fetchImpl: mockFetch,
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.unregistered, false);

  const deadRes = await sendFcmMessage({
    serviceAccount: sa,
    token: 'dead-token-123456789012345',
    title: 'Reach out to Sarah Jenkins',
    body: '17 days since you last reached out',
    fetchImpl: mockFetch,
  });
  assert.equal(deadRes.ok, false);
  assert.equal(deadRes.unregistered, true);
  assert.equal(fcmCalls, 2);

  // 2. Cron respects local hour, deduplicates, and deactivates dead tokens
  const deactivated = [];
  const recorded = [];
  const sentPayloads = [];
  const mockDb = {
    listActiveTokens: async () => [
      { id: 't1', owner_id: 'owner-1', token: 'live-token-123456789012345', platform: 'android' },
      { id: 't2', owner_id: 'owner-1', token: 'dead-token-123456789012345', platform: 'android' },
    ],
    getOwnerPrefs: async () => [
      { ...DEFAULT_NOTIFICATION_PREFS, digest_time_local: '08:00:00', timezone: 'America/Chicago' },
    ],
    getOwnerClients: async () => [
      makeClient({ id: 'c-sarah', full_name: 'Sarah Jenkins', last_contacted_at: '2026-10-17T15:00:00Z' }),
    ],
    getOwnerKeyDates: async () => [],
    getSentDedupeKeys: async () => [],
    recordDelivery: async (row) => recorded.push(row),
    deactivateToken: async (id) => deactivated.push(id),
  };

  // 14:00 UTC on 2026-11-03 is 08:00 CST in America/Chicago!
  const cronRes = await runReminderCron({
    env: {
      SUPABASE_URL: 'https://mock.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'svc-key',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
    },
    now: new Date('2026-11-03T14:05:00Z'),
    db: mockDb,
    sendPush: async (args) => {
      sentPayloads.push(args);
      if (args.token.startsWith('dead-')) return { ok: false, unregistered: true, error: 'UNREGISTERED' };
      return { ok: true, unregistered: false };
    },
    log: { log() {}, error() {} },
  });
  assert.equal(cronRes.sent, 1);
  assert.deepEqual(deactivated, ['t2']);
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].channel, 'android_fcm');
  assert.match(sentPayloads[0].body, /17 days since you last reached out/);

  // Wrong hour (19:00 UTC = 13:00 CST) -> sends nothing
  const wrongHour = await runReminderCron({
    env: {
      SUPABASE_URL: 'https://mock.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'svc-key',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
    },
    now: new Date('2026-11-03T19:05:00Z'),
    db: mockDb,
    sendPush: async () => {
      throw new Error('should not send outside configured hour');
    },
    log: { log() {}, error() {} },
  });
  assert.equal(wrongHour.sent, 0);

  // 3. Push webhook auth + toggle enforcement
  assert.equal(secretMatches('abc', 'abc'), true);
  assert.equal(secretMatches('abc', 'abd'), false);

  const badAuthRes = await handlePushWebhook(
    new Request('https://example.com/.netlify/functions/push-webhook', {
      method: 'POST',
      headers: { 'x-push-webhook-secret': 'wrong' },
      body: '{}',
    }),
    { env: { PUSH_WEBHOOK_SECRET: 'real-secret' } },
  );
  assert.equal(badAuthRes.status, 401);

  const webhookSent = [];
  const goodWebhookRes = await handlePushWebhook(
    new Request('https://example.com/.netlify/functions/push-webhook', {
      method: 'POST',
      headers: { 'x-push-webhook-secret': 'real-secret', 'content-type': 'application/json' },
      body: JSON.stringify({
        type: 'new_lead',
        ownerId: 'owner-1',
        record: { id: 'lead-1', owner_id: 'owner-1', full_name: 'Marcus Vance', lead_source: 'Contact form' },
      }),
    }),
    {
      env: {
        PUSH_WEBHOOK_SECRET: 'real-secret',
        SUPABASE_URL: 'https://mock.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'svc-key',
        FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
      },
      fetchImpl: async (url) => {
        if (String(url).includes('push_tokens')) {
          return new Response(JSON.stringify([{ id: 't1', token: 'live-token-123456789012345' }]), { status: 200 });
        }
        return new Response(JSON.stringify([{ ...DEFAULT_NOTIFICATION_PREFS, push_leads_enabled: true }]), { status: 200 });
      },
      sendPush: async (args) => {
        webhookSent.push(args);
        return { ok: true, unregistered: false };
      },
    },
  );
  assert.equal(goodWebhookRes.status, 200);
  const webhookJson = await goodWebhookRes.json();
  assert.equal(webhookJson.sent, 1);
  assert.equal(webhookSent[0].title, 'New lead: Marcus Vance');
  assert.equal(webhookSent[0].channelId, 'homeward_leads');
});
