/**
 * Today buckets: every active client lands in exactly ONE section.
 * Order of precedence: Overdue > Due today > New leads > Key dates.
 * Archived clients never appear.
 */
import {
  calendarDaysBetween,
  computeFollowUpStatus,
  computeKeyDateStatus,
  getFriendlyFirstName,
  KEY_DATE_TYPES,
} from './models.js';

function isSnoozed(client, todayStr) {
  return Boolean(client?.snoozed_until) && calendarDaysBetween(todayStr, client.snoozed_until) > 0;
}

function leadTime(client) {
  return String(client.last_lead_inquiry_at || client.created_at || '');
}

/**
 * @param {object} state store state
 * @param {string} todayStr YYYY-MM-DD in Chicago
 * @param {Array<object>} clients clients that passed search and filters (archived are dropped here)
 * @returns {{
 *   overdue: Array<{client: object, follow: object}>,
 *   dueToday: Array<{client: object, follow: object}>,
 *   newLeads: Array<{client: object, follow: object}>,
 *   keyDates: Array<{client: object, kd: object, status: object, more: number}>,
 *   chipsByClient: Map<string, string>,
 *   total: number
 * }}
 */
export function buildTodayBuckets(state, todayStr, clients) {
  const active = clients.filter((c) => c.stage !== 'lost_archived');
  const placed = new Set();
  const overdue = [];
  const dueToday = [];
  const newLeads = [];

  for (const client of active) {
    const follow = computeFollowUpStatus(client, todayStr);
    const snoozed = isSnoozed(client, todayStr);
    const everContacted = Boolean(client.last_contacted_at);
    const isNewLead = Boolean(client.has_unread_lead) || (client.stage === 'lead' && !everContacted);

    if (!snoozed && follow.status === 'overdue') {
      overdue.push({ client, follow });
    } else if (!snoozed && follow.status === 'due_today' && everContacted) {
      dueToday.push({ client, follow });
    } else if (!snoozed && isNewLead) {
      newLeads.push({ client, follow });
    } else if (!snoozed && follow.status === 'due_today') {
      dueToday.push({ client, follow });
    } else {
      continue;
    }
    placed.add(client.id);
  }

  overdue.sort((a, b) => b.follow.overdueDays - a.follow.overdueDays);
  dueToday.sort((a, b) => a.client.full_name.localeCompare(b.client.full_name));
  newLeads.sort((a, b) => leadTime(b.client).localeCompare(leadTime(a.client)));

  // Key dates: soonest per client. Clients already placed get a chip instead of a second card.
  const activeIds = new Set(active.map((c) => c.id));
  const byClient = new Map();
  for (const kd of state.key_dates || []) {
    if (!activeIds.has(kd.client_id)) continue;
    const status = computeKeyDateStatus(kd, todayStr);
    if (!status.isUpcoming || status.daysUntil < -7) continue;
    if (!byClient.has(kd.client_id)) byClient.set(kd.client_id, []);
    byClient.get(kd.client_id).push({ kd, status });
  }

  const chipsByClient = new Map();
  const keyDates = [];
  for (const [clientId, items] of byClient) {
    items.sort((a, b) => a.status.daysUntil - b.status.daysUntil);
    const client = active.find((c) => c.id === clientId);
    if (!client) continue;
    if (placed.has(clientId)) {
      const first = items[0];
      const typeMeta = KEY_DATE_TYPES.find((k) => k.key === first.kd.date_type);
      chipsByClient.set(clientId, {
        label: `${first.kd.label} · ${first.status.badgeLabel}`,
        icon: typeMeta?.icon || 'keydates',
      });
    } else {
      keyDates.push({ client, kd: items[0].kd, status: items[0].status, more: items.length - 1 });
    }
  }
  keyDates.sort((a, b) => a.status.daysUntil - b.status.daysUntil);

  return {
    overdue,
    dueToday,
    newLeads,
    keyDates,
    chipsByClient,
    total: overdue.length + dueToday.length + newLeads.length + keyDates.length,
  };
}

/** One short sentence for the Today hero. No names. */
export function todaySummary(buckets) {
  const urgent = buckets.overdue.length + buckets.dueToday.length;
  if (urgent === 0 && buckets.newLeads.length === 0 && buckets.keyDates.length === 0) return 'You are all caught up.';
  const parts = [];
  if (urgent) parts.push(`${urgent} to follow up`);
  if (buckets.newLeads.length) parts.push(`${buckets.newLeads.length} new`);
  if (buckets.keyDates.length && parts.length === 0) parts.push(`${buckets.keyDates.length} key date${buckets.keyDates.length === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

export { getFriendlyFirstName };
