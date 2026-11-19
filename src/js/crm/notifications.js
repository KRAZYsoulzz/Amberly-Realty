/**
 * Homeward — Pure notification preference normalization, reminder copy, and schedule planner.
 * Shared by the Android APK local notification scheduler, Settings UI, and server-side FCM cron.
 * Zero DOM or Capacitor dependencies so it runs cleanly in both browser and Node.
 */
import {
  addCalendarDays,
  calendarDaysBetween,
  computeFollowUpStatus,
  computeKeyDateStatus,
  getCrmTimeZone,
  getTodayDateString,
  isoToChicagoDateString,
  KEY_DATE_TYPES,
} from './models.js';

export const NOTIFICATION_CHANNELS = Object.freeze({
  followups: {
    id: 'homeward_followups',
    name: 'Follow-up reminders',
    description: 'Reminders to reach out to clients who are due or overdue',
    importance: 4, // HIGH
  },
  leads: {
    id: 'homeward_leads',
    name: 'New website leads',
    description: 'Instant alerts when a new website inquiry arrives',
    importance: 4, // HIGH
  },
  key_dates: {
    id: 'homeward_key_dates',
    name: 'Key dates',
    description: 'Birthdays, closing anniversaries, and important dates',
    importance: 3, // DEFAULT
  },
  listings: {
    id: 'homeward_listings',
    name: 'Listing alerts',
    description: 'Status updates from synced property listings',
    importance: 3, // DEFAULT
  },
});

export const DEFAULT_NOTIFICATION_PREFS = Object.freeze({
  push_enabled: true,
  push_followups_enabled: true,
  push_leads_enabled: true,
  push_key_dates_enabled: true,
  push_listings_enabled: true,
  digest_time_local: '08:00',
  daily_email_digest_enabled: false,
  daily_sms_digest_enabled: false,
  timezone: 'America/Chicago',
});

export const MAX_SCHEDULED_LOCAL_NOTIFICATIONS = 50;

/** Normalize a HH:MM or HH:MM:SS time string into strict HH:MM (24-hour). */
export function normalizeTimeHHMM(raw, fallback = '08:00') {
  const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m) return fallback;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return fallback;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

/** Merge raw notification_prefs with safe defaults (backwards compatible with pre-push rows). */
export function normalizeNotificationPrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const bool = (key, def) => (typeof src[key] === 'boolean' ? src[key] : def);
  return {
    push_enabled: bool('push_enabled', DEFAULT_NOTIFICATION_PREFS.push_enabled),
    push_followups_enabled: bool('push_followups_enabled', DEFAULT_NOTIFICATION_PREFS.push_followups_enabled),
    push_leads_enabled: bool('push_leads_enabled', DEFAULT_NOTIFICATION_PREFS.push_leads_enabled),
    push_key_dates_enabled: bool('push_key_dates_enabled', DEFAULT_NOTIFICATION_PREFS.push_key_dates_enabled),
    push_listings_enabled: bool('push_listings_enabled', DEFAULT_NOTIFICATION_PREFS.push_listings_enabled),
    digest_time_local: normalizeTimeHHMM(src.digest_time_local, DEFAULT_NOTIFICATION_PREFS.digest_time_local),
    daily_email_digest_enabled: bool('daily_email_digest_enabled', DEFAULT_NOTIFICATION_PREFS.daily_email_digest_enabled),
    daily_sms_digest_enabled: bool('daily_sms_digest_enabled', DEFAULT_NOTIFICATION_PREFS.daily_sms_digest_enabled),
    timezone: String(src.timezone || getCrmTimeZone() || DEFAULT_NOTIFICATION_PREFS.timezone).trim() || 'America/Chicago',
  };
}

/**
 * Deterministic positive 31-bit integer ID in [10000, 999999999] for Android NotificationManager.
 * @param {string} key
 * @returns {number}
 */
export function stableNotificationId(key) {
  let hash = 2166136261;
  const str = String(key || '');
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return 10000 + ((hash >>> 0) % 900000000);
}

/**
 * Human-readable "how long since she last reached out" phrase for lock-screen reminders.
 * @param {{ daysAgo: number|null }} follow
 * @returns {string}
 */
export function formatLastContactPhrase(follow) {
  const days = follow?.daysAgo;
  if (days === null || days === undefined) return 'Not contacted yet';
  if (days <= 0) return 'Last reached out today';
  if (days === 1) return '1 day since you last reached out';
  return `${days} days since you last reached out`;
}

/** Compact age snippet for multi-client summary notifications. */
function shortAgo(follow) {
  const days = follow?.daysAgo;
  if (days === null || days === undefined) return 'not contacted';
  if (days <= 0) return 'today';
  return `${days}d ago`;
}

function cleanLabel(text, max = 36) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1).trim()}\u2026` : s;
}

/**
 * Build title & body for a single client's follow-up reminder, explicitly stating
 * how long it has been since the agent last reached out.
 */
export function formatFollowUpNotification(client, follow) {
  const name = String(client?.full_name || 'Client').trim() || 'Client';
  const lastPhrase = formatLastContactPhrase(follow);
  const customLabel = cleanLabel(
    (follow?.custom ? client?.next_followup_label : '') || client?.followup_label || '',
  );

  const duePart =
    follow?.status === 'overdue'
      ? `${follow.overdueDays}d overdue`
      : follow?.status === 'due_today'
        ? 'Due today'
        : 'Follow-up';

  const bodyParts = [lastPhrase, duePart];
  if (customLabel) bodyParts.push(customLabel);

  return {
    title: `Reach out to ${name}`,
    body: bodyParts.join(' \u00B7 '),
  };
}

/** Build title & body for a new website lead notification. */
export function formatNewLeadNotification(client, todayStr) {
  const name = String(client?.full_name || 'New lead').trim() || 'New lead';
  const source = cleanLabel(client?.lead_source || 'Website inquiry', 40);
  const createdDate = isoToChicagoDateString(client?.last_lead_inquiry_at || client?.created_at);
  const age = createdDate && todayStr ? Math.max(0, calendarDaysBetween(createdDate, todayStr)) : 0;
  const ageText = age === 0 ? 'Just arrived' : age === 1 ? '1 day ago' : `${age} days ago`;
  return {
    title: `New lead: ${name}`,
    body: `${source} \u00B7 ${ageText} \u00B7 Not contacted yet`,
  };
}

/** Build title & body for a key date notification (birthday, closing anniversary, custom). */
export function formatKeyDateNotification(client, kd, status, follow) {
  const name = String(client?.full_name || 'Client').trim() || 'Client';
  const typeMeta = KEY_DATE_TYPES.find((k) => k.key === kd?.date_type);
  const label = cleanLabel(kd?.label || typeMeta?.label || 'Key date', 40);
  const when =
    status.daysUntil === 0
      ? 'today'
      : status.daysUntil === 1
        ? 'tomorrow'
        : `in ${status.daysUntil} days`;
  const title = `${name}: ${label} ${when}`;
  const body = formatLastContactPhrase(follow);
  return { title, body };
}

/** Build title & body for a synced listing status change alert. */
export function formatListingAlertNotification({ address, status, clientName = '' }) {
  const addr = cleanLabel(address || 'Synced listing', 50);
  const st = cleanLabel(status || 'Updated', 30);
  return {
    title: `Listing update: ${addr}`,
    body: clientName ? `Status is now ${st} \u00B7 Linked to ${clientName}` : `Status is now ${st}`,
  };
}

/**
 * Convert a local calendar date `YYYY-MM-DD` and `HH:MM` in the device's local clock to a JS Date.
 * (Used for on-device `@capacitor/local-notifications` scheduling, which uses device local time.)
 */
export function buildLocalScheduleDate(dateStr, hhmm) {
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  const [hh, mm] = normalizeTimeHHMM(hhmm).split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh, mm, 0, 0);
}

function isSnoozedOn(client, dateStr) {
  return Boolean(client?.snoozed_until) && calendarDaysBetween(dateStr, client.snoozed_until) > 0;
}

/**
 * Build the complete list of notifications due right now for a given date (used by both
 * server-side FCM daily cron and the in-app "Test" preview button).
 *
 * @param {object} state CRM state (`clients`, `key_dates`, `notification_prefs`)
 * @param {string} [todayStr] YYYY-MM-DD in agent timezone
 * @returns {Array<{
 *   dedupeKey: string,
 *   kind: 'followup_overdue'|'followup_due'|'daily_digest'|'new_lead'|'key_date',
 *   channelId: string,
 *   title: string,
 *   body: string,
 *   clientId: string|null,
 *   tab: string,
 * }>}
 */
export function buildTodayNotifications(state, todayStr = getTodayDateString()) {
  const prefs = normalizeNotificationPrefs(state?.notification_prefs);
  if (!prefs.push_enabled) return [];

  const clients = (state?.clients || []).filter((c) => c && c.stage !== 'lost_archived');
  const clientById = new Map(clients.map((c) => [c.id, c]));
  const items = [];
  const notifiedFollowupClients = new Set();

  // 1. Follow-up reminders (due today & overdue, with exact "days since last reached out")
  if (prefs.push_followups_enabled) {
    const dueList = [];
    for (const client of clients) {
      if (isSnoozedOn(client, todayStr)) continue;
      const follow = computeFollowUpStatus(client, todayStr);
      if (follow.status === 'overdue' || follow.status === 'due_today') {
        dueList.push({ client, follow });
      }
    }

    // Most overdue first, then longest since last contact
    dueList.sort((a, b) => {
      if (b.follow.overdueDays !== a.follow.overdueDays) {
        return b.follow.overdueDays - a.follow.overdueDays;
      }
      return (b.follow.daysAgo ?? 9999) - (a.follow.daysAgo ?? 9999);
    });

    if (dueList.length > 0 && dueList.length <= 3) {
      for (const { client, follow } of dueList) {
        const { title, body } = formatFollowUpNotification(client, follow);
        notifiedFollowupClients.add(client.id);
        items.push({
          dedupeKey: `followup:${client.id}:${todayStr}`,
          kind: follow.status === 'overdue' ? 'followup_overdue' : 'followup_due',
          channelId: NOTIFICATION_CHANNELS.followups.id,
          title,
          body,
          clientId: client.id,
          tab: 'today',
        });
      }
    } else if (dueList.length >= 4) {
      // Top 2 urgent individual reminders + 1 compact summary of the rest
      for (const { client, follow } of dueList.slice(0, 2)) {
        const { title, body } = formatFollowUpNotification(client, follow);
        notifiedFollowupClients.add(client.id);
        items.push({
          dedupeKey: `followup:${client.id}:${todayStr}`,
          kind: follow.status === 'overdue' ? 'followup_overdue' : 'followup_due',
          channelId: NOTIFICATION_CHANNELS.followups.id,
          title,
          body,
          clientId: client.id,
          tab: 'today',
        });
      }
      const rest = dueList.slice(2);
      rest.forEach(({ client }) => notifiedFollowupClients.add(client.id));
      const preview = rest
        .slice(0, 3)
        .map(({ client, follow }) => `${client.full_name} (${shortAgo(follow)})`)
        .join(', ');
      const extraCount = rest.length > 3 ? ` + ${rest.length - 3} more` : '';
      items.push({
        dedupeKey: `digest:${todayStr}`,
        kind: 'daily_digest',
        channelId: NOTIFICATION_CHANNELS.followups.id,
        title: `${rest.length} more ${rest.length === 1 ? 'client' : 'clients'} to reach out to`,
        body: `${preview}${extraCount}`,
        clientId: null,
        tab: 'today',
      });
    }
  }

  // 2. New leads not yet contacted (when leads toggle is ON and not already alerted above)
  if (prefs.push_leads_enabled) {
    for (const client of clients) {
      if (notifiedFollowupClients.has(client.id) || isSnoozedOn(client, todayStr)) continue;
      const isNew =
        Boolean(client.has_unread_lead) ||
        (!client.last_contacted_at && (client.stage === 'lead' || client.stage === 'seller_lead'));
      if (!isNew) continue;
      const { title, body } = formatNewLeadNotification(client, todayStr);
      items.push({
        dedupeKey: `lead:${client.id}:${todayStr}`,
        kind: 'new_lead',
        channelId: NOTIFICATION_CHANNELS.leads.id,
        title,
        body,
        clientId: client.id,
        tab: 'today',
      });
    }
  }

  // 3. Key dates (exact advance reminder day OR day-of)
  if (prefs.push_key_dates_enabled) {
    for (const kd of state?.key_dates || []) {
      const client = clientById.get(kd.client_id);
      if (!client || !kd.event_date) continue;
      const status = computeKeyDateStatus(kd, todayStr);
      const leadDays = Math.max(0, Number(kd.reminder_days_before ?? 7));
      const shouldNotify = status.daysUntil === 0 || (leadDays > 0 && status.daysUntil === leadDays);
      if (!shouldNotify) continue;
      const follow = computeFollowUpStatus(client, todayStr);
      const { title, body } = formatKeyDateNotification(client, kd, status, follow);
      items.push({
        dedupeKey: `keydate:${kd.id}:${todayStr}`,
        kind: 'key_date',
        channelId: NOTIFICATION_CHANNELS.key_dates.id,
        title,
        body,
        clientId: client.id,
        tab: 'keydates',
      });
    }
  }

  return items;
}

/**
 * Build a rolling multi-day schedule of on-device Android local notifications so reminders fire
 * reliably even when the phone is offline or the app hasn't been opened for days.
 *
 * @param {object} state CRM state
 * @param {{ now?: Date, horizonDays?: number, todayStr?: string }} [opts]
 * @returns {Array<{
 *   id: number,
 *   title: string,
 *   body: string,
 *   channelId: string,
 *   schedule: { at: Date, allowWhileIdle: boolean },
 *   extra: { clientId: string|null, tab: string, kind: string, dedupeKey: string },
 * }>}
 */
export function buildLocalSchedulePlan(state, { now = new Date(), horizonDays = 14, todayStr } = {}) {
  const prefs = normalizeNotificationPrefs(state?.notification_prefs);
  if (!prefs.push_enabled) return [];

  const baseToday = todayStr || getTodayDateString(now);
  const clients = (state?.clients || []).filter((c) => c && c.stage !== 'lost_archived');
  const clientById = new Map(clients.map((c) => [c.id, c]));
  const scheduled = [];
  let firstFutureDaySeen = false;

  for (let offset = 0; offset <= horizonDays; offset += 1) {
    if (scheduled.length >= MAX_SCHEDULED_LOCAL_NOTIFICATIONS) break;
    const dateStr = addCalendarDays(baseToday, offset);
    const fireAt = buildLocalScheduleDate(dateStr, prefs.digest_time_local);
    // Never schedule in the past (Android fires past alarms immediately on reschedule)
    if (fireAt.getTime() <= now.getTime() + 15000) continue;

    const isFirstUpcomingMorning = !firstFutureDaySeen;
    firstFutureDaySeen = true;

    // On the very next upcoming morning, include overdue + due_today + new leads.
    // On subsequent days in the horizon, schedule clients on the exact day they newly become due
    // (plus key dates on their exact reminder/event days) so overdue clients aren't spammed 14x in a row.
    if (isFirstUpcomingMorning) {
      const todayItems = buildTodayNotifications(state, dateStr);
      for (const item of todayItems) {
        if (scheduled.length >= MAX_SCHEDULED_LOCAL_NOTIFICATIONS) break;
        scheduled.push({
          id: stableNotificationId(item.dedupeKey),
          title: item.title,
          body: item.body,
          channelId: item.channelId,
          schedule: { at: fireAt, allowWhileIdle: true },
          extra: {
            clientId: item.clientId,
            tab: item.tab,
            kind: item.kind,
            dedupeKey: item.dedupeKey,
          },
        });
      }
      continue;
    }

    // Future days: clients newly turning due_today
    if (prefs.push_followups_enabled) {
      const newlyDue = [];
      for (const client of clients) {
        if (isSnoozedOn(client, dateStr)) continue;
        const follow = computeFollowUpStatus(client, dateStr);
        if (follow.status === 'due_today') {
          newlyDue.push({ client, follow });
        }
      }
      if (newlyDue.length > 0 && newlyDue.length <= 3) {
        for (const { client, follow } of newlyDue) {
          if (scheduled.length >= MAX_SCHEDULED_LOCAL_NOTIFICATIONS) break;
          const { title, body } = formatFollowUpNotification(client, follow);
          const dedupeKey = `followup:${client.id}:${dateStr}`;
          scheduled.push({
            id: stableNotificationId(dedupeKey),
            title,
            body,
            channelId: NOTIFICATION_CHANNELS.followups.id,
            schedule: { at: fireAt, allowWhileIdle: true },
            extra: { clientId: client.id, tab: 'today', kind: 'followup_due', dedupeKey },
          });
        }
      } else if (newlyDue.length >= 4 && scheduled.length < MAX_SCHEDULED_LOCAL_NOTIFICATIONS) {
        const preview = newlyDue
          .slice(0, 3)
          .map(({ client, follow }) => `${client.full_name} (${shortAgo(follow)})`)
          .join(', ');
        const extraCount = newlyDue.length > 3 ? ` + ${newlyDue.length - 3} more` : '';
        const dedupeKey = `digest:${dateStr}`;
        scheduled.push({
          id: stableNotificationId(dedupeKey),
          title: `${newlyDue.length} clients to reach out to today`,
          body: `${preview}${extraCount}`,
          channelId: NOTIFICATION_CHANNELS.followups.id,
          schedule: { at: fireAt, allowWhileIdle: true },
          extra: { clientId: null, tab: 'today', kind: 'daily_digest', dedupeKey },
        });
      }
    }

    // Future days: key dates hitting reminder_days_before or day-of
    if (prefs.push_key_dates_enabled) {
      for (const kd of state?.key_dates || []) {
        if (scheduled.length >= MAX_SCHEDULED_LOCAL_NOTIFICATIONS) break;
        const client = clientById.get(kd.client_id);
        if (!client || !kd.event_date) continue;
        const status = computeKeyDateStatus(kd, dateStr);
        const leadDays = Math.max(0, Number(kd.reminder_days_before ?? 7));
        if (status.daysUntil !== 0 && !(leadDays > 0 && status.daysUntil === leadDays)) continue;
        const follow = computeFollowUpStatus(client, dateStr);
        const { title, body } = formatKeyDateNotification(client, kd, status, follow);
        const dedupeKey = `keydate:${kd.id}:${dateStr}`;
        scheduled.push({
          id: stableNotificationId(dedupeKey),
          title,
          body,
          channelId: NOTIFICATION_CHANNELS.key_dates.id,
          schedule: { at: fireAt, allowWhileIdle: true },
          extra: { clientId: client.id, tab: 'keydates', kind: 'key_date', dedupeKey },
        });
      }
    }
  }

  return scheduled;
}

/**
 * Pick a realistic sample follow-up notification for the in-app "Send test" button.
 */
export function buildTestNotificationSample(state, todayStr = getTodayDateString()) {
  const todayItems = buildTodayNotifications(
    { ...state, notification_prefs: { ...normalizeNotificationPrefs(state?.notification_prefs), push_enabled: true, push_followups_enabled: true } },
    todayStr,
  );
  if (todayItems.length > 0) {
    return todayItems[0];
  }
  const active = (state?.clients || []).find((c) => c && c.stage !== 'lost_archived');
  if (active) {
    const follow = computeFollowUpStatus(active, todayStr);
    const { title, body } = formatFollowUpNotification(active, {
      ...follow,
      status: follow.status === 'overdue' ? 'overdue' : 'due_today',
    });
    return {
      dedupeKey: `test:${active.id}`,
      kind: 'followup_due',
      channelId: NOTIFICATION_CHANNELS.followups.id,
      title,
      body,
      clientId: active.id,
      tab: 'today',
    };
  }
  return {
    dedupeKey: 'test:sample',
    kind: 'followup_due',
    channelId: NOTIFICATION_CHANNELS.followups.id,
    title: 'Reach out to Sarah Jenkins',
    body: '14 days since you last reached out \u00B7 Due today',
    clientId: null,
    tab: 'today',
  };
}
