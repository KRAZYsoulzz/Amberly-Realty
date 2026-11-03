/**
 * Clients page sort. Pure helpers (no DOM) plus the saved choice in localStorage.
 */
import {
  ACTIVE_STAGES,
  addCalendarDays,
  computeKeyDateStatus,
  isoToChicagoDateString,
} from './models.js';

export const SORT_STORAGE_KEY = 'amberly_crm_sort_v1';

export const SORT_OPTIONS = [
  { key: 'followup', label: 'Next follow-up' },
  { key: 'name', label: 'Name A-Z' },
  { key: 'last_contacted', label: 'Last contacted (oldest first)' },
  { key: 'recent', label: 'Recently added' },
  { key: 'stage', label: 'Stage' },
  { key: 'keydate', label: 'Key date soon' },
];
export const DEFAULT_SORT = 'followup';

export function isSortKey(key) {
  return SORT_OPTIONS.some((o) => o.key === key);
}

export function loadSort(storage = globalThis.localStorage) {
  try {
    const v = storage?.getItem(SORT_STORAGE_KEY);
    return isSortKey(v) ? v : DEFAULT_SORT;
  } catch {
    return DEFAULT_SORT;
  }
}
export function saveSort(key, storage = globalThis.localStorage) {
  try {
    storage?.setItem(SORT_STORAGE_KEY, key);
  } catch {
    // private mode: choice just won't stick
  }
}

/** The day her next check-in is due (YYYY-MM-DD). Never-contacted clients are due now. */
export function nextFollowUpDate(client, todayStr) {
  const custom = String(client?.next_followup_on || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(custom)) return custom;
  const snoozed = String(client?.snoozed_until || '').slice(0, 10);
  if (snoozed && snoozed > todayStr) return snoozed;
  const last = isoToChicagoDateString(client?.last_contacted_at);
  if (!last) return '0000-00-00';
  return addCalendarDays(last, Number(client?.check_in_interval_days) || 14);
}

/** Days until the soonest key date for this client (past one-off dates are ignored); Infinity when none. */
export function soonestKeyDateDays(client, keyDates, todayStr) {
  let best = Infinity;
  for (const kd of keyDates || []) {
    if (kd.client_id !== client.id || !kd.event_date) continue;
    const { daysUntil } = computeKeyDateStatus(kd, todayStr);
    if (daysUntil >= 0 && daysUntil < best) best = daysUntil;
  }
  return best;
}

const byName = (a, b) =>
  String(a.full_name || '').localeCompare(String(b.full_name || ''), undefined, { sensitivity: 'base' });

/** Returns a new, sorted array. Ties fall back to name so the order is stable. */
export function sortClients(clients, key, state, todayStr) {
  const list = [...clients];
  const stageIndex = (c) => {
    const i = ACTIVE_STAGES.findIndex((s) => s.key === c.stage);
    return i < 0 ? 99 : i;
  };
  const cmp = {
    name: byName,
    last_contacted: (a, b) => {
      const av = a.last_contacted_at ? Date.parse(a.last_contacted_at) : -Infinity; // never contacted first
      const bv = b.last_contacted_at ? Date.parse(b.last_contacted_at) : -Infinity;
      if (av === bv) return 0;
      return av < bv ? -1 : 1;
    },
    recent: (a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')),
    stage: (a, b) => stageIndex(a) - stageIndex(b),
    followup: (a, b) => {
      const ad = nextFollowUpDate(a, todayStr);
      const bd = nextFollowUpDate(b, todayStr);
      return ad < bd ? -1 : ad > bd ? 1 : 0;
    },
    keydate: (a, b) => {
      const ad = soonestKeyDateDays(a, state.key_dates, todayStr);
      const bd = soonestKeyDateDays(b, state.key_dates, todayStr);
      if (ad === bd) return 0;
      return ad < bd ? -1 : 1;
    },
  }[isSortKey(key) ? key : DEFAULT_SORT];
  return list.sort((a, b) => cmp(a, b) || byName(a, b));
}
