/**
 * Today buckets: every active client lands in exactly ONE section.
 * Order of precedence: Overdue > Due today > New leads > Key dates.
 * Archived clients never appear.
 */
import {
  calendarDaysBetween,
  isoToChicagoDateString,
  STAGE_MAP,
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


/* ---------- why is this card here? ---------- */

const DAY_CARD_LABELS = {
  birthday: 'Birthday card',
  closing_anniversary: 'Anniversary card',
  option_deadline: 'Option deadline',
  closing_date: 'Closing date',
};

function shortLabel(text, max = 20) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trim()}\u2026` : clean;
}

function dayAge(n) {
  return n <= 0 ? 'today' : `${n}d`;
}

function isLeap(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/** The most recent time a yearly date happened (today counts). null when it has not happened yet. */
function lastOccurrence(kd, todayStr) {
  const [origY, m, d] = String(kd.event_date).slice(0, 10).split('-').map(Number);
  const [ty] = todayStr.split('-').map(Number);
  const build = (y) => `${y}-${String(m).padStart(2, '0')}-${String(m === 2 && d === 29 && !isLeap(y) ? 28 : d).padStart(2, '0')}`;
  let cand = build(ty);
  if (calendarDaysBetween(todayStr, cand) > 0) cand = build(ty - 1);
  const y = Number(cand.slice(0, 4));
  return origY && y < origY ? null : cand;
}

/**
 * Every real reason this client needs attention today, most important first:
 * the reason the card is in its section comes first, the rest follow by how late they are.
 * @returns {{kind:string, icon:string, label:string, days:number}[]}
 */
export function buildReasons(state, client, bucket, follow, todayStr) {
  const reasons = [];
  const lastContact = isoToChicagoDateString(client.last_contacted_at);
  const everContacted = Boolean(client.last_contacted_at);

  // 1. Follow-up / new lead (why the card sits in its section). A label she typed wins over the auto text.
  const defaultLabel = shortLabel(client.followup_label, 24);
  const oneOffLabel = shortLabel(client.next_followup_label, 24);
  const when = follow.status === 'overdue' ? `${follow.overdueDays}d late` : 'due today';
  if (follow.custom && (follow.status === 'overdue' || follow.status === 'due_today')) {
    reasons.push({ kind: 'followup', icon: 'contact', label: `${oneOffLabel || defaultLabel || 'Follow-up'} \u00B7 ${when}`, days: follow.overdueDays || 0, primary: true, custom: Boolean(oneOffLabel || defaultLabel) });
  } else if (!everContacted) {
    const born = isoToChicagoDateString(leadTime(client)) || todayStr;
    const age = Math.max(0, calendarDaysBetween(born, todayStr));
    reasons.push({ kind: 'new', icon: 'lead', label: `New lead not contacted \u00B7 ${dayAge(age)}`, days: age, primary: true });
  } else if (follow.status === 'overdue' || follow.status === 'due_today') {
    reasons.push({ kind: 'followup', icon: 'contact', label: `${oneOffLabel || defaultLabel || 'Follow-up'} \u00B7 ${when}`, days: follow.overdueDays || 0, primary: true, custom: Boolean(oneOffLabel || defaultLabel) });
  } else if (client.has_unread_lead) {
    const born = isoToChicagoDateString(leadTime(client)) || todayStr;
    const age = Math.max(0, calendarDaysBetween(born, todayStr));
    reasons.push({ kind: 'new', icon: 'lead', label: `New inquiry \u00B7 ${dayAge(age)}`, days: age, primary: true });
  }

  // 2. Showing feedback still missing (last 14 days)
  for (const sh of state.showings || []) {
    if (sh.client_id !== client.id || String(sh.feedback || '').trim()) continue;
    const age = calendarDaysBetween(String(sh.showing_date).slice(0, 10), todayStr);
    if (age >= 0 && age <= 14) {
      reasons.push({ kind: 'feedback', icon: 'showings', label: `Showing feedback \u00B7 ${dayAge(age)}`, days: age });
    }
  }

  // 3. Key dates that were missed or are due today
  for (const kd of state.key_dates || []) {
    if (kd.client_id !== client.id || !kd.event_date) continue;
    const typeMeta = KEY_DATE_TYPES.find((k) => k.key === kd.date_type);
    const base = DAY_CARD_LABELS[kd.date_type] || shortLabel(kd.label);
    const status = computeKeyDateStatus(kd, todayStr);
    if (kd.recurring_annual) {
      const last = lastOccurrence(kd, todayStr);
      if (!last) continue;
      const since = calendarDaysBetween(last, todayStr);
      if (since > 7) continue;
      const contactedSince = lastContact && calendarDaysBetween(last, lastContact) >= 0;
      if (contactedSince) continue;
      reasons.push({ kind: 'keydate', icon: typeMeta?.icon || 'keydates', label: `${base} \u00B7 ${dayAge(since)}`, days: since });
    } else if (status.isOverdue && status.daysUntil >= -14) {
      reasons.push({ kind: 'keydate', icon: typeMeta?.icon || 'keydates', label: `${base} \u00B7 ${Math.abs(status.daysUntil)}d`, days: Math.abs(status.daysUntil) });
    } else if (status.isToday) {
      reasons.push({ kind: 'keydate', icon: typeMeta?.icon || 'keydates', label: `${base} \u00B7 today`, days: 0 });
    }
  }

  // 4. Stuck in a stage: no contact for twice the check-in gap
  const interval = Math.max(1, Number(client.check_in_interval_days) || 14);
  if (everContacted && ['touring', 'offer', 'under_contract', 'listing_prep', 'seller_active', 'seller_under_contract'].includes(client.stage) && follow.daysAgo >= interval * 2) {
    reasons.push({ kind: 'stage', icon: 'pipeline', label: `Stage check-in: ${STAGE_MAP[client.stage].shortLabel} ${follow.daysAgo}d`, days: follow.daysAgo });
  }

  const [first, ...rest] = reasons;
  rest.sort((a, b) => b.days - a.days);
  const all = first ? [first, ...rest] : [];
  void bucket;
  return all;
}

function withReason(state, item, bucket, todayStr) {
  const all = buildReasons(state, item.client, bucket, item.follow, todayStr);
  return { ...item, reason: all.length ? { primary: all[0], more: all.length - 1, all } : null };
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
    const isNewLead = Boolean(client.has_unread_lead) || ((client.stage === 'lead' || client.stage === 'seller_lead') && !everContacted);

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

  for (const [list, name] of [[overdue, 'overdue'], [dueToday, 'due'], [newLeads, 'new']]) {
    list.forEach((item, i) => {
      list[i] = withReason(state, item, name, todayStr);
    });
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
