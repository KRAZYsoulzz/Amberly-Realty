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
  formatPhoneDisplay,
  formatPriceRange,
  getCrmTimeZone,
  getTodayDateString,
  isoToChicagoDateString,
  KEY_DATE_TYPES,
  STAGE_MAP,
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

export const NOTIFICATION_DETAIL_LEVELS = Object.freeze(['minimal', 'standard', 'detailed']);

export const FOLLOWUP_ACTION_TYPE_ID = 'HOMEWARD_FOLLOWUP_ACTIONS';

export const DEFAULT_NOTIFICATION_PREFS = Object.freeze({
  push_enabled: true,
  push_followups_enabled: true,
  push_leads_enabled: true,
  push_key_dates_enabled: true,
  push_listings_enabled: true,
  push_detail_level: 'standard',
  digest_time_local: '08:00',
  daily_email_digest_enabled: false,
  daily_sms_digest_enabled: false,
  timezone: 'America/Chicago',
});

export const MAX_SCHEDULED_LOCAL_NOTIFICATIONS = 50;

/** Normalize notification detail level to 'minimal' | 'standard' | 'detailed'. */
export function normalizeDetailLevel(raw, fallback = 'standard') {
  const val = String(raw || '').trim().toLowerCase();
  return NOTIFICATION_DETAIL_LEVELS.includes(val) ? val : fallback;
}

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
    push_detail_level: normalizeDetailLevel(src.push_detail_level, DEFAULT_NOTIFICATION_PREFS.push_detail_level),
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

/** Compact age snippet for minimal mode ("14d since last contact" / "Not contacted yet"). */
function minimalLastContactPhrase(follow) {
  const days = follow?.daysAgo;
  if (days === null || days === undefined) return 'Not contacted yet';
  if (days <= 0) return 'Reached out today';
  return `${days}d since last contact`;
}

function stageAndRoleSummary(client) {
  const role = String(client?.client_role || '').trim();
  const stage = STAGE_MAP[client?.stage]?.label || '';
  return [role, stage].filter(Boolean).join(' \u00B7 ');
}

function clientExtraDetailLines(client, { latestNote = '' } = {}) {
  const lines = [];
  const metaParts = [];
  const roleStage = stageAndRoleSummary(client);
  if (roleStage) metaParts.push(roleStage);
  const rawAreas = Array.isArray(client?.areas) ? client.areas : client?.preferred_areas;
  const areas = Array.isArray(rawAreas) ? rawAreas.filter(Boolean).slice(0, 2).join(', ') : '';
  if (areas) metaParts.push(areas);
  const minP = client?.min_price ?? client?.budget_min;
  const maxP = client?.max_price ?? client?.budget_max;
  const price = minP || maxP ? formatPriceRange(minP, maxP) : '';
  if (price && price !== 'Budget TBD') metaParts.push(price);
  if (metaParts.length) lines.push(metaParts.join(' \u00B7 '));
  if (latestNote) lines.push(`Note: ${cleanLabel(latestNote, 90)}`);
  const phone = formatPhoneDisplay(client?.phone);
  if (phone) lines.push(`Phone: ${phone}`);
  return lines;
}

function getLatestNoteForClient(state, clientId) {
  if (!state || !clientId) return '';
  let bestText = '';
  let bestTs = '';
  for (const n of state.notes || []) {
    if (n?.client_id !== clientId || !n.body) continue;
    const ts = String(n.created_at || '');
    if (!bestText || ts > bestTs) {
      bestTs = ts;
      bestText = n.body;
    }
  }
  for (const l of state.contact_logs || []) {
    if (l?.client_id !== clientId || !l.note) continue;
    const ts = String(l.contacted_at || '');
    if (!bestText || ts > bestTs) {
      bestTs = ts;
      bestText = l.note;
    }
  }
  return bestText;
}

/**
 * Build title, body, and optional Android BigText (`largeBody`/`summaryText`) for a single client's
 * follow-up reminder, explicitly stating how long it has been since the agent last reached out.
 */
export function formatFollowUpNotification(client, follow, { detailLevel = 'standard', latestNote = '' } = {}) {
  const level = normalizeDetailLevel(detailLevel);
  const name = String(client?.full_name || 'Client').trim() || 'Client';
  const customLabel = cleanLabel(
    client?.next_followup_label || client?.followup_label || '',
    level === 'detailed' ? 64 : 44,
  );

  const duePart =
    follow?.status === 'overdue'
      ? `${follow.overdueDays}d overdue`
      : follow?.status === 'due_today'
        ? 'Due today'
        : 'Follow-up';

  if (level === 'minimal') {
    return {
      title: `Reach out to ${name}`,
      body: `${minimalLastContactPhrase(follow)} \u00B7 ${duePart}`,
    };
  }

  const lastPhrase = formatLastContactPhrase(follow);
  const bodyParts = [];
  if (customLabel) bodyParts.push(`Next: ${customLabel}`);
  bodyParts.push(lastPhrase, duePart);
  const baseBody = bodyParts.join(' \u00B7 ');

  if (level === 'detailed') {
    const lines = [];
    if (customLabel) lines.push(`Next touch: ${customLabel}`);
    lines.push(`${lastPhrase} \u00B7 ${duePart}`);
    lines.push(...clientExtraDetailLines(client, { latestNote }));
    const summaryText = stageAndRoleSummary(client) || duePart;
    return {
      title: `Reach out to ${name}`,
      body: baseBody,
      largeBody: lines.join('\n'),
      summaryText,
    };
  }

  return {
    title: `Reach out to ${name}`,
    body: baseBody,
  };
}

/** Build title & body for a new website lead notification. */
export function formatNewLeadNotification(client, todayStr, { detailLevel = 'standard', latestNote = '' } = {}) {
  const level = normalizeDetailLevel(detailLevel);
  const name = String(client?.full_name || 'New lead').trim() || 'New lead';

  if (level === 'minimal') {
    return {
      title: `New lead: ${name}`,
      body: 'Not contacted yet',
    };
  }

  const source = cleanLabel(client?.lead_source || 'Website inquiry', 40);
  const createdDate = isoToChicagoDateString(client?.last_lead_inquiry_at || client?.created_at);
  const age = createdDate && todayStr ? Math.max(0, calendarDaysBetween(createdDate, todayStr)) : 0;
  const ageText = age === 0 ? 'Just arrived' : age === 1 ? '1 day ago' : `${age} days ago`;
  const baseBody = `${source} \u00B7 ${ageText} \u00B7 Not contacted yet`;

  if (level === 'detailed') {
    const lines = [baseBody, ...clientExtraDetailLines(client, { latestNote })];
    return {
      title: `New lead: ${name}`,
      body: baseBody,
      largeBody: lines.join('\n'),
      summaryText: 'New website lead',
    };
  }

  return {
    title: `New lead: ${name}`,
    body: baseBody,
  };
}

/** Build title & body for a key date notification (birthday, closing anniversary, custom). */
export function formatKeyDateNotification(client, kd, status, follow, { detailLevel = 'standard' } = {}) {
  const level = normalizeDetailLevel(detailLevel);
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

  if (level === 'minimal') {
    return { title, body: minimalLastContactPhrase(follow) };
  }

  const body = formatLastContactPhrase(follow);
  if (level === 'detailed') {
    const lines = [body];
    const kdNote = cleanLabel(kd?.notes || '', 90);
    if (kdNote) lines.push(kdNote);
    lines.push(...clientExtraDetailLines(client));
    return {
      title,
      body,
      largeBody: lines.join('\n'),
      summaryText: stageAndRoleSummary(client) || label,
    };
  }

  return { title, body };
}

/** Build title & body for a synced listing status change alert. */
export function formatListingAlertNotification({ address, status, clientName = '', detailLevel = 'standard' }) {
  const level = normalizeDetailLevel(detailLevel);
  const addr = cleanLabel(address || 'Synced listing', 50);
  const st = cleanLabel(status || 'Updated', 30);

  if (level === 'minimal') {
    return {
      title: `Listing update: ${addr}`,
      body: st,
    };
  }

  const baseBody = clientName ? `Status is now ${st} \u00B7 Linked to ${clientName}` : `Status is now ${st}`;
  if (level === 'detailed') {
    return {
      title: `Listing update: ${addr}`,
      body: baseBody,
      largeBody: `${baseBody}\nOpen Homeward to review and update the pipeline stage.`,
      summaryText: 'Listing sync',
    };
  }

  return {
    title: `Listing update: ${addr}`,
    body: baseBody,
  };
}

/** Build a multi-client summary notification for 4+ due follow-ups. */
function formatSummaryDigestNotification(list, { title, detailLevel = 'standard' }) {
  const level = normalizeDetailLevel(detailLevel);
  if (level === 'minimal') {
    return {
      title,
      body: "Tap to view today's follow-ups",
    };
  }
  const preview = list
    .slice(0, 3)
    .map(({ client, follow }) => `${client.full_name} (${shortAgo(follow)})`)
    .join(', ');
  const extraCount = list.length > 3 ? ` + ${list.length - 3} more` : '';
  const body = `${preview}${extraCount}`;

  if (level === 'detailed') {
    const lines = list.slice(0, 6).map(({ client, follow }) => {
      const stage = STAGE_MAP[client?.stage]?.shortLabel || '';
      const due = follow?.status === 'overdue' ? `${follow.overdueDays}d overdue` : 'Due today';
      return `${client.full_name} \u2014 ${shortAgo(follow)} \u00B7 ${due}${stage ? ` \u00B7 ${stage}` : ''}`;
    });
    if (list.length > 6) lines.push(`+ ${list.length - 6} more in Homeward`);
    return {
      title,
      body,
      largeBody: lines.join('\n'),
      summaryText: `${list.length} due`,
    };
  }

  return { title, body };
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
function spreadRich(msg) {
  return {
    title: msg.title,
    body: msg.body,
    ...(msg.largeBody ? { largeBody: msg.largeBody } : {}),
    ...(msg.summaryText ? { summaryText: msg.summaryText } : {}),
  };
}

export function buildTodayNotifications(state, todayStr = getTodayDateString()) {
  const prefs = normalizeNotificationPrefs(state?.notification_prefs);
  if (!prefs.push_enabled) return [];

  const detailLevel = prefs.push_detail_level;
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
        const latestNote = detailLevel === 'detailed' ? getLatestNoteForClient(state, client.id) : '';
        const msg = formatFollowUpNotification(client, follow, { detailLevel, latestNote });
        notifiedFollowupClients.add(client.id);
        items.push({
          dedupeKey: `followup:${client.id}:${todayStr}`,
          kind: follow.status === 'overdue' ? 'followup_overdue' : 'followup_due',
          channelId: NOTIFICATION_CHANNELS.followups.id,
          actionTypeId: FOLLOWUP_ACTION_TYPE_ID,
          ...spreadRich(msg),
          clientId: client.id,
          tab: 'today',
        });
      }
    } else if (dueList.length >= 4) {
      // Top 2 urgent individual reminders + 1 compact summary of the rest
      for (const { client, follow } of dueList.slice(0, 2)) {
        const latestNote = detailLevel === 'detailed' ? getLatestNoteForClient(state, client.id) : '';
        const msg = formatFollowUpNotification(client, follow, { detailLevel, latestNote });
        notifiedFollowupClients.add(client.id);
        items.push({
          dedupeKey: `followup:${client.id}:${todayStr}`,
          kind: follow.status === 'overdue' ? 'followup_overdue' : 'followup_due',
          channelId: NOTIFICATION_CHANNELS.followups.id,
          actionTypeId: FOLLOWUP_ACTION_TYPE_ID,
          ...spreadRich(msg),
          clientId: client.id,
          tab: 'today',
        });
      }
      const rest = dueList.slice(2);
      rest.forEach(({ client }) => notifiedFollowupClients.add(client.id));
      const summary = formatSummaryDigestNotification(rest, {
        title: `${rest.length} more ${rest.length === 1 ? 'client' : 'clients'} to reach out to`,
        detailLevel,
      });
      items.push({
        dedupeKey: `digest:${todayStr}`,
        kind: 'daily_digest',
        channelId: NOTIFICATION_CHANNELS.followups.id,
        ...spreadRich(summary),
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
      const latestNote = detailLevel === 'detailed' ? getLatestNoteForClient(state, client.id) : '';
      const msg = formatNewLeadNotification(client, todayStr, { detailLevel, latestNote });
      items.push({
        dedupeKey: `lead:${client.id}:${todayStr}`,
        kind: 'new_lead',
        channelId: NOTIFICATION_CHANNELS.leads.id,
        ...spreadRich(msg),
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
      const msg = formatKeyDateNotification(client, kd, status, follow, { detailLevel });
      items.push({
        dedupeKey: `keydate:${kd.id}:${todayStr}`,
        kind: 'key_date',
        channelId: NOTIFICATION_CHANNELS.key_dates.id,
        ...spreadRich(msg),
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
 */
export function buildLocalSchedulePlan(state, { now = new Date(), horizonDays = 14, todayStr } = {}) {
  const prefs = normalizeNotificationPrefs(state?.notification_prefs);
  if (!prefs.push_enabled) return [];

  const detailLevel = prefs.push_detail_level;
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

    if (isFirstUpcomingMorning) {
      const todayItems = buildTodayNotifications(state, dateStr);
      for (const item of todayItems) {
        if (scheduled.length >= MAX_SCHEDULED_LOCAL_NOTIFICATIONS) break;
        scheduled.push({
          id: stableNotificationId(item.dedupeKey),
          ...spreadRich(item),
          channelId: item.channelId,
          ...(item.actionTypeId ? { actionTypeId: item.actionTypeId } : {}),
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
          const latestNote = detailLevel === 'detailed' ? getLatestNoteForClient(state, client.id) : '';
          const msg = formatFollowUpNotification(client, follow, { detailLevel, latestNote });
          const dedupeKey = `followup:${client.id}:${dateStr}`;
          scheduled.push({
            id: stableNotificationId(dedupeKey),
            ...spreadRich(msg),
            channelId: NOTIFICATION_CHANNELS.followups.id,
            actionTypeId: FOLLOWUP_ACTION_TYPE_ID,
            schedule: { at: fireAt, allowWhileIdle: true },
            extra: { clientId: client.id, tab: 'today', kind: 'followup_due', dedupeKey },
          });
        }
      } else if (newlyDue.length >= 4 && scheduled.length < MAX_SCHEDULED_LOCAL_NOTIFICATIONS) {
        const summary = formatSummaryDigestNotification(newlyDue, {
          title: `${newlyDue.length} clients to reach out to today`,
          detailLevel,
        });
        const dedupeKey = `digest:${dateStr}`;
        scheduled.push({
          id: stableNotificationId(dedupeKey),
          ...spreadRich(summary),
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
        const msg = formatKeyDateNotification(client, kd, status, follow, { detailLevel });
        const dedupeKey = `keydate:${kd.id}:${dateStr}`;
        scheduled.push({
          id: stableNotificationId(dedupeKey),
          ...spreadRich(msg),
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
 * Pick a realistic sample follow-up notification for the in-app "Send test" button and Settings preview.
 */
export function buildTestNotificationSample(state, todayStr = getTodayDateString()) {
  const prefs = normalizeNotificationPrefs(state?.notification_prefs);
  const detailLevel = prefs.push_detail_level;
  const todayItems = buildTodayNotifications(
    { ...state, notification_prefs: { ...prefs, push_enabled: true, push_followups_enabled: true } },
    todayStr,
  );
  if (todayItems.length > 0) {
    return todayItems[0];
  }
  const active = (state?.clients || []).find((c) => c && c.stage !== 'lost_archived');
  if (active) {
    const follow = computeFollowUpStatus(active, todayStr);
    const latestNote = detailLevel === 'detailed' ? getLatestNoteForClient(state, active.id) : '';
    const msg = formatFollowUpNotification(
      active,
      { ...follow, status: follow.status === 'overdue' ? 'overdue' : 'due_today' },
      { detailLevel, latestNote },
    );
    return {
      dedupeKey: `test:${active.id}`,
      kind: 'followup_due',
      channelId: NOTIFICATION_CHANNELS.followups.id,
      actionTypeId: FOLLOWUP_ACTION_TYPE_ID,
      ...spreadRich(msg),
      clientId: active.id,
      tab: 'today',
    };
  }
  const fallback = formatFollowUpNotification(
    {
      full_name: 'Sarah Jenkins',
      client_role: 'Buyer',
      stage: 'touring',
      preferred_areas: ['Aledo'],
      budget_min: 450000,
      budget_max: 550000,
      phone: '8175550192',
      followup_label: 'Check pre-approval letter',
    },
    { status: 'due_today', daysAgo: 14, overdueDays: 0 },
    { detailLevel, latestNote: 'Loved the backyard on Oak Creek Ln' },
  );
  return {
    dedupeKey: 'test:sample',
    kind: 'followup_due',
    channelId: NOTIFICATION_CHANNELS.followups.id,
    actionTypeId: FOLLOWUP_ACTION_TYPE_ID,
    ...spreadRich(fallback),
    clientId: null,
    tab: 'today',
  };
}
