/**
 * Amberly CRM ("Parker County Porchlight") — Pure Domain Models & Helpers
 * Zero DOM or storage side effects; safe to import in both `/crm` and public lead bridge.
 */

import { defaultArea } from './profile.js';

export const CRM_STORAGE_KEY = 'amberly_crm_v1';
export const CRM_BROADCAST_CHANNEL = 'amberly_crm_channel';
export const CRM_SUPABASE_SCHEMA = 'crm';

export const BUYER_STAGES = [
  {
    key: 'lead',
    icon: 'lead',
    label: 'Lead',
    shortLabel: 'Lead',
    defaultIntervalDays: 7,
    description: 'New inquiry or referral awaiting initial qualification',
  },
  {
    key: 'touring',
    icon: 'showings',
    label: 'Touring',
    shortLabel: 'Touring',
    defaultIntervalDays: 7,
    description: 'Actively touring homes or preparing listing',
  },
  {
    key: 'offer',
    icon: 'note',
    label: 'Offer',
    shortLabel: 'Offer',
    defaultIntervalDays: 3,
    description: 'Writing, submitting, or negotiating an offer',
  },
  {
    key: 'under_contract',
    icon: 'keydates',
    label: 'Under Contract',
    shortLabel: 'Contract',
    defaultIntervalDays: 5,
    description: 'Executed TREC contract — Option, Inspection, Appraisal & Title',
  },
  {
    key: 'closed',
    icon: 'heart',
    label: 'Closed',
    shortLabel: 'Closed',
    defaultIntervalDays: 60,
    description: 'Deal closed & funded! Keep warm for referrals & anniversaries',
  },
].map((s) => ({ ...s, pipeline: 'buyers' }));

/** Seller pipeline: Lead, Listing appt, Listing prep (photos and paperwork), Active, Under contract, Closed. */
export const SELLER_STAGES = [
  { key: 'seller_lead', icon: 'lead', label: 'Lead', shortLabel: 'Lead', defaultIntervalDays: 7, description: 'New seller inquiry or referral' },
  { key: 'listing_appt', icon: 'today', label: 'Listing appt', shortLabel: 'Appt', defaultIntervalDays: 3, description: 'Listing appointment booked or done' },
  { key: 'listing_prep', icon: 'note', label: 'Listing prep', shortLabel: 'Prep', defaultIntervalDays: 5, description: 'Photos and paperwork before it goes live' },
  { key: 'seller_active', icon: 'showings', label: 'Active', shortLabel: 'Active', defaultIntervalDays: 7, description: 'On the market' },
  { key: 'seller_under_contract', icon: 'keydates', label: 'Under contract', shortLabel: 'Contract', defaultIntervalDays: 5, description: 'Accepted offer, working to close' },
  { key: 'seller_closed', icon: 'heart', label: 'Closed', shortLabel: 'Closed', defaultIntervalDays: 60, description: 'Sold and funded. Keep warm for referrals' },
].map((s) => ({ ...s, pipeline: 'sellers' }));

export const STAGES = [
  ...BUYER_STAGES,
  ...SELLER_STAGES,
  {
    key: 'lost_archived',
    icon: 'archived',
    label: 'Lost / Archived',
    shortLabel: 'Archived',
    defaultIntervalDays: 90,
    description: 'Paused search, lost deal, or archived past client',
  },
];

/** Every stage shown on a pipeline board (archived clients live in their own view). */
export const ACTIVE_STAGES = STAGES.filter((s) => s.key !== 'lost_archived');
export const ACTIVE_STAGE_KEYS = ACTIVE_STAGES.map((s) => s.key);
export const ARCHIVE_STAGE_KEY = 'lost_archived';
export const BUYER_STAGE_KEYS = BUYER_STAGES.map((s) => s.key);
export const SELLER_STAGE_KEYS = SELLER_STAGES.map((s) => s.key);

export const STAGE_MAP = Object.fromEntries(STAGES.map((s) => [s.key, s]));

export const STAGE_DEFAULT_INTERVALS = Object.fromEntries(
  STAGES.map((s) => [s.key, s.defaultIntervalDays]),
);

export const PIPELINES = [
  { key: 'buyers', label: 'Buyers', stages: BUYER_STAGES },
  { key: 'sellers', label: 'Sellers', stages: SELLER_STAGES },
];

/** 'buyers' | 'sellers' | null for a stage key. */
export function pipelineOf(stageKey) {
  return STAGE_MAP[stageKey]?.pipeline || null;
}

export function stagesForPipeline(pipelineKey) {
  return pipelineKey === 'sellers' ? SELLER_STAGES : BUYER_STAGES;
}

/** 'buyer' | 'seller' | 'both' for a client_role value ('Buyer', 'Seller', 'Buyer & Seller'). */
export function roleKind(role) {
  const r = String(role || 'Buyer').trim().toLowerCase();
  if (r.includes('&') || r.includes(' and ') || r.includes('both')) return 'both';
  return r.startsWith('seller') ? 'seller' : 'buyer';
}

/** Stages a client of this role can be in. Buyer & Seller clients can use both sets, buyer stages first. */
export function stagesForRole(role) {
  const kind = roleKind(role);
  if (kind === 'both') return ACTIVE_STAGES;
  return kind === 'seller' ? SELLER_STAGES : BUYER_STAGES;
}

/** Like stagesForRole, plus the client's current stage if it sits outside the role's set (old or odd data). */
export function stagesForClient(client) {
  const base = stagesForRole(client?.client_role);
  const cur = STAGE_MAP[client?.stage];
  if (!cur || cur.key === 'lost_archived' || base.includes(cur)) return base;
  return ACTIVE_STAGES.filter((s) => base.includes(s) || s.key === cur.key);
}

const BUYER_TO_SELLER = {
  lead: 'seller_lead',
  touring: 'listing_prep',
  offer: 'seller_active',
  under_contract: 'seller_under_contract',
  closed: 'seller_closed',
};
const SELLER_TO_BUYER = {
  seller_lead: 'lead',
  listing_appt: 'lead',
  listing_prep: 'touring',
  seller_active: 'offer',
  seller_under_contract: 'under_contract',
  seller_closed: 'closed',
};

/** The nearest stage in the other pipeline (used when a client's role changes). */
export function convertStage(stageKey, toPipeline) {
  if (!STAGE_MAP[stageKey] || stageKey === 'lost_archived') return stageKey;
  if (pipelineOf(stageKey) === toPipeline) return stageKey;
  return (toPipeline === 'sellers' ? BUYER_TO_SELLER : SELLER_TO_BUYER)[stageKey] || stageKey;
}

export function defaultStageForRole(role) {
  return roleKind(role) === 'seller' ? 'seller_lead' : 'lead';
}

/** Keep a stage valid for a role: buyers get buyer stages, sellers get seller stages, both can use any. */
export function stageForRole(stageKey, role) {
  if (!stageKey) return defaultStageForRole(role);
  if (stageKey === 'lost_archived') return stageKey;
  const kind = roleKind(role);
  if (kind === 'both') return stageKey;
  return convertStage(stageKey, kind === 'seller' ? 'sellers' : 'buyers');
}

/** Menu label for a stage. Combined menus (Buyer & Seller, filters) tag seller stages so two "Lead"s are clear. */
export function stageMenuLabel(stageKey, prefixSeller = false) {
  const meta = STAGE_MAP[stageKey];
  if (!meta) return stageKey;
  return prefixSeller && meta.pipeline === 'sellers' ? `Seller: ${meta.label}` : meta.label;
}

export const HOME_TYPES = [
  'Single Family',
  'Acreage / Ranch',
  'Waterfront',
  'New Construction',
  'Historic / Craftsman',
  'Land / Lot',
];

export const CONTACT_OUTCOMES = [
  'Connected',
  'Left Voicemail',
  'Scheduled Showing',
  'Sent Listings',
  'Follow-Up Needed',
  'Answered Questions',
];

export const KEY_DATE_TYPES = [
  { key: 'birthday', label: 'Birthday', icon: 'birthday', defaultRecurring: true },
  { key: 'closing_anniversary', label: 'Closing anniversary', icon: 'today', defaultRecurring: true },
  { key: 'option_deadline', label: 'Option deadline', icon: 'snooze', defaultRecurring: false },
  { key: 'closing_date', label: 'Closing date', icon: 'showings', defaultRecurring: false },
  { key: 'custom', label: 'Custom date', icon: 'keydates', defaultRecurring: false },
];

/**
 * HTML-escape user/lead strings to prevent XSS.
 * @param {unknown} str
 * @returns {string}
 */
export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Strip emoji/pictographs and variation selectors from stored legacy text so the UI stays icon-only.
 * @param {unknown} str
 * @returns {string}
 */
export function plain(str) {
  return String(str ?? '')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{231A}-\u{23FF}]/gu, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Deterministic UUID v4 generator with fallback for older environments.
 * @returns {string}
 */
export function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Normalize an email address for deterministic deduplication.
 * @param {string|null|undefined} email
 * @returns {string|null}
 */
export function normalizeEmail(email) {
  const clean = String(email ?? '').trim().toLowerCase();
  return clean.length > 0 ? clean : null;
}

/**
 * Normalize a US phone number for deterministic deduplication.
 * Matches `crm.normalize_us_phone(text)` in PostgreSQL character-for-character:
 * 1. Strips trailing extension suffix (`ext 12`, `ext. 4`, `x102`)
 * 2. Strips all non-digits
 * 3. Strips leading US country code `1` when 11 digits long
 * 4. Returns null unless exactly 10 digits remain
 * @param {string|null|undefined} phone
 * @returns {string|null}
 */
export function normalizePhone(phone) {
  const raw = String(phone ?? '').trim();
  if (!raw) return null;
  const withoutExt = raw.slice(0, 80).replace(/(?:ext\.?|x)\s*\d+\s*$/i, '');
  let digits = withoutExt.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) {
    digits = digits.slice(1);
  }
  if (digits.length !== 10) return null;
  return digits;
}

/**
 * Format a raw or normalized phone string as `(XXX) XXX-XXXX`.
 * @param {string|null|undefined} phone
 * @returns {string}
 */
export function formatPhoneDisplay(phone) {
  const norm = normalizePhone(phone);
  if (!norm) return String(phone ?? '').trim() || 'No phone';
  if (norm.length === 10) {
    return `(${norm.slice(0, 3)}) ${norm.slice(3, 6)}-${norm.slice(6)}`;
  }
  return String(phone ?? '').trim();
}

/**
 * Format a numeric dollar value cleanly (`$399,900` or `$425k`).
 * @param {number|string|null|undefined} num
 * @param {boolean} [compact=false]
 * @returns {string}
 */
export function formatCurrency(num, compact = false) {
  const val = Number(num);
  if (!Number.isFinite(val) || val <= 0) return '';
  if (compact && val >= 1000) {
    const k = Math.round(val / 1000);
    return `$${k.toLocaleString('en-US')}k`;
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(val);
}

/**
 * Format min/max buyer budget range (`$325k–$450k`).
 * @param {number|null|undefined} minPrice
 * @param {number|null|undefined} maxPrice
 * @returns {string}
 */
export function formatPriceRange(minPrice, maxPrice) {
  const minStr = formatCurrency(minPrice, true);
  const maxStr = formatCurrency(maxPrice, true);
  if (minStr && maxStr) return `${minStr}–${maxStr}`;
  if (maxStr) return `Up to ${maxStr}`;
  if (minStr) return `${minStr}+`;
  return 'Flexible budget';
}

let crmTimeZone = 'America/Chicago';

/** Set the agent's IANA time zone (from their profile). Invalid names are ignored. Returns the zone in use. */
export function setCrmTimeZone(tz) {
  const name = String(tz || '').trim();
  if (name) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: name });
      crmTimeZone = name;
    } catch {
      /* keep the current zone */
    }
  }
  return crmTimeZone;
}

export function getCrmTimeZone() {
  return crmTimeZone;
}

/**
 * Return today's calendar date string (`YYYY-MM-DD`) in the agent's time zone (default `America/Chicago`; see setCrmTimeZone).
 * @param {Date} [now=new Date()]
 * @returns {string}
 */
export function getTodayDateString(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: crmTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

/**
 * Convert an ISO timestamp (or `YYYY-MM-DD` string) to its calendar date in the agent's time zone, `YYYY-MM-DD`.
 * @param {string|null|undefined} isoOrDate
 * @returns {string|null}
 */
export function isoToChicagoDateString(isoOrDate) {
  const raw = String(isoOrDate ?? '').trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return getTodayDateString(parsed);
}

/**
 * Compute exact integer calendar days from `dateStrA` to `dateStrB` (`B - A`).
 * Uses UTC noon normalization to prevent DST or UTC-midnight off-by-one shifts.
 * @param {string} dateStrA - `YYYY-MM-DD`
 * @param {string} dateStrB - `YYYY-MM-DD`
 * @returns {number}
 */
export function calendarDaysBetween(dateStrA, dateStrB) {
  const [yA, mA, dA] = String(dateStrA).slice(0, 10).split('-').map(Number);
  const [yB, mB, dB] = String(dateStrB).slice(0, 10).split('-').map(Number);
  const utcA = Date.UTC(yA, (mA || 1) - 1, dA || 1, 12, 0, 0);
  const utcB = Date.UTC(yB, (mB || 1) - 1, dB || 1, 12, 0, 0);
  return Math.round((utcB - utcA) / 86400000);
}

/**
 * Add `deltaDays` to a `YYYY-MM-DD` string and return `YYYY-MM-DD`.
 * @param {string} dateStr
 * @param {number} deltaDays
 * @returns {string}
 */
export function addCalendarDays(dateStr, deltaDays) {
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + Number(deltaDays || 0), 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Add `deltaYears` to a `YYYY-MM-DD` string and return `YYYY-MM-DD` (clamping Feb 29 -> Feb 28 on non-leap years).
 * Used to set a newly closed client's Closing Anniversary to `closing_date + 1 year`.
 * @param {string} dateStr
 * @param {number} [deltaYears=1]
 * @returns {string}
 */
export function addYearsCalendarDate(dateStr, deltaYears = 1) {
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  const targetYear = (y || 2026) + Number(deltaYears || 1);
  const month = m || 1;
  const isLeap = (targetYear % 4 === 0 && targetYear % 100 !== 0) || targetYear % 400 === 0;
  const day = month === 2 && d === 29 && !isLeap ? 28 : d || 1;
  return `${targetYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Return the first name of a client for warm conversational prompts ("Sarah" from "Sarah Jenkins" or "Mason & Chloe" from "Mason & Chloe Sterling").
 * @param {string} fullName
 * @returns {string}
 */
export function getFriendlyFirstName(fullName) {
  const clean = String(fullName ?? '').trim();
  if (!clean) return 'there';
  if (clean.includes('&')) {
    const parts = clean.split('&');
    const first = parts[0].trim().split(/\s+/)[0];
    const second = parts[1].trim().split(/\s+/)[0];
    return second ? `${first} & ${second}` : first;
  }
  return clean.split(/\s+/)[0];
}

/**
 * Compute follow-up reminder status and `"Last contact X days ago"` display metadata.
 * @param {object} client
 * @param {string} [todayStr=getTodayDateString()]
 * @returns {{
 *   status: 'overdue'|'due_today'|'upcoming'|'muted',
 *   daysAgo: number|null,
 *   daysUntilDue: number|null,
 *   overdueDays: number,
 *   lastContactedLabel: string,
 *   urgencyLabel: string,
 *   friendlyPrompt: string,
 *   sortWeight: number
 * }}
 */
export function computeFollowUpStatus(client, todayStr = getTodayDateString()) {
  const firstName = getFriendlyFirstName(client?.full_name);
  const interval = Math.max(1, Number(client?.check_in_interval_days) || 14);
  // Every archived client is muted (lost or archived), so none show in reminders.
  const isLost = client?.stage === 'lost_archived';

  const lastDateStr = isoToChicagoDateString(client?.last_contacted_at);
  let daysAgo = null;
  let lastContactedLabel = 'Not contacted yet';

  if (lastDateStr) {
    daysAgo = Math.max(0, calendarDaysBetween(lastDateStr, todayStr));
    if (daysAgo === 0) {
      lastContactedLabel = 'Last contact today';
    } else if (daysAgo === 1) {
      lastContactedLabel = 'Last contact 1 day ago';
    } else {
      lastContactedLabel = `Last contact ${daysAgo} days ago`;
    }
  }

  if (isLost) {
    return {
      status: 'muted',
      daysAgo,
      daysUntilDue: null,
      overdueDays: 0,
      lastContactedLabel,
      urgencyLabel: 'Archived',
      friendlyPrompt: `Archived record for ${firstName}`,
      sortWeight: -9999,
    };
  }

  // Respect active snooze
  if (client?.snoozed_until && calendarDaysBetween(todayStr, client.snoozed_until) > 0) {
    const snoozeDays = calendarDaysBetween(todayStr, client.snoozed_until);
    return {
      status: 'upcoming',
      daysAgo,
      daysUntilDue: snoozeDays,
      overdueDays: 0,
      lastContactedLabel,
      urgencyLabel: `Snoozed (${snoozeDays}d)`,
      friendlyPrompt: `Check in with ${firstName} in ${snoozeDays}d`,
      sortWeight: -snoozeDays,
    };
  }

  // A one-off reminder with its own due date replaces the usual cadence until she is next in touch.
  const customDue = String(client?.next_followup_on || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(customDue)) {
    const until = calendarDaysBetween(todayStr, customDue);
    if (until < 0) {
      return {
        status: 'overdue',
        custom: true,
        daysAgo,
        daysUntilDue: until,
        overdueDays: -until,
        lastContactedLabel,
        urgencyLabel: `Overdue by ${-until}d`,
        friendlyPrompt: `Check in with ${firstName}`,
        sortWeight: 2000 - until,
      };
    }
    if (until === 0) {
      return {
        status: 'due_today',
        custom: true,
        daysAgo,
        daysUntilDue: 0,
        overdueDays: 0,
        lastContactedLabel,
        urgencyLabel: 'Due today',
        friendlyPrompt: `Check in with ${firstName}`,
        sortWeight: 1000,
      };
    }
    return {
      status: 'upcoming',
      custom: true,
      daysAgo,
      daysUntilDue: until,
      overdueDays: 0,
      lastContactedLabel,
      urgencyLabel: `Next check-in in ${until}d`,
      friendlyPrompt: `Check in with ${firstName} in ${until}d`,
      sortWeight: -until,
    };
  }

  // Brand-new lead or client never contacted yet
  if (daysAgo === null) {
    return {
      status: 'due_today',
      daysAgo: null,
      daysUntilDue: 0,
      overdueDays: 0,
      lastContactedLabel,
      urgencyLabel: 'New lead',
      friendlyPrompt: `Check in with ${firstName}`,
      sortWeight: 1500,
    };
  }

  const daysUntilDue = interval - daysAgo;
  if (daysUntilDue < 0) {
    const overdueDays = Math.abs(daysUntilDue);
    return {
      status: 'overdue',
      daysAgo,
      daysUntilDue,
      overdueDays,
      lastContactedLabel,
      urgencyLabel: `Overdue by ${overdueDays}d`,
      friendlyPrompt: `Check in with ${firstName}`,
      sortWeight: 2000 + overdueDays,
    };
  }

  if (daysUntilDue === 0) {
    return {
      status: 'due_today',
      daysAgo,
      daysUntilDue: 0,
      overdueDays: 0,
      lastContactedLabel,
      urgencyLabel: 'Due today',
      friendlyPrompt: `Check in with ${firstName}`,
      sortWeight: 1000,
    };
  }

  return {
    status: 'upcoming',
    daysAgo,
    daysUntilDue,
    overdueDays: 0,
    lastContactedLabel,
    urgencyLabel: `Next check-in in ${daysUntilDue}d`,
    friendlyPrompt: `Check in with ${firstName} in ${daysUntilDue}d`,
    sortWeight: -daysUntilDue,
  };
}

/**
 * Helper to check if a year is a leap year.
 * @param {number} year
 * @returns {boolean}
 */
function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * True when a key date falls on `dateStr` (YYYY-MM-DD). Recurring dates repeat every year
 * from their first year; Feb 29 falls on Feb 28 in non-leap years.
 */
export function keyDateOccursOn(keyDate, dateStr) {
  const raw = String(keyDate?.event_date || '').slice(0, 10);
  if (!raw) return false;
  if (!keyDate.recurring_annual) return raw === dateStr;
  const [oy, om, od] = raw.split('-').map(Number);
  const [y, m, d] = dateStr.split('-').map(Number);
  if (y < oy || m !== om) return false;
  const day = om === 2 && od === 29 && !isLeapYear(y) ? 28 : od;
  return d === day;
}

/**
 * Compute next occurrence and advance reminder status for a Key Date.
 * @param {object} keyDate
 * @param {string} [todayStr=getTodayDateString()]
 * @returns {{
 *   nextOccurrenceStr: string,
 *   daysUntil: number,
 *   isUpcoming: boolean,
 *   isToday: boolean,
 *   isOverdue: boolean,
 *   badgeLabel: string,
 *   yearsCount: number|null
 * }}
 */
export function computeKeyDateStatus(keyDate, todayStr = getTodayDateString()) {
  const rawDate = String(keyDate?.event_date || todayStr).slice(0, 10);
  const [origY, origM, origD] = rawDate.split('-').map(Number);
  const [todayY] = todayStr.split('-').map(Number);
  const reminderDays = Number(keyDate?.reminder_days_before ?? 7);

  let nextOccurrenceStr = rawDate;
  let yearsCount = null;

  if (keyDate?.recurring_annual) {
    const buildCandidate = (yr) => {
      const clampedDay = origM === 2 && origD === 29 && !isLeapYear(yr) ? 28 : origD;
      return `${yr}-${String(origM).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
    };
    let candidateYear = Math.max(todayY, origY || todayY);
    let candidate = buildCandidate(candidateYear);
    if (calendarDaysBetween(todayStr, candidate) < 0) {
      candidateYear += 1;
      candidate = buildCandidate(candidateYear);
    }
    nextOccurrenceStr = candidate;
    if (origY && candidateYear > origY) {
      yearsCount = candidateYear - origY;
    }
  }

  const daysUntil = calendarDaysBetween(todayStr, nextOccurrenceStr);
  const isToday = daysUntil === 0;
  const isOverdue = !keyDate?.recurring_annual && daysUntil < 0;
  const isUpcoming = (daysUntil >= 0 && daysUntil <= reminderDays) || isOverdue;

  let badgeLabel = '';
  if (isToday) {
    badgeLabel = 'Today';
  } else if (isOverdue) {
    badgeLabel = `${Math.abs(daysUntil)}d past`;
  } else if (daysUntil === 1) {
    badgeLabel = 'Tomorrow';
  } else {
    badgeLabel = `In ${daysUntil} days`;
  }

  return {
    nextOccurrenceStr,
    daysUntil,
    isUpcoming,
    isToday,
    isOverdue,
    badgeLabel,
    yearsCount,
  };
}

/**
 * Decode XML carriage return entities (`&#X0d;`, `&#x0d;`) from synced `listings.json` Showing Instructions.
 * @param {object|null|undefined} listing
 * @returns {string}
 */
export function extractShowingInstructions(listing) {
  if (!listing || !Array.isArray(listing.features)) return '';
  const group = listing.features.find(
    (f) => String(f?.category || '').toLowerCase() === 'showing instructions',
  );
  if (!group || !Array.isArray(group.items)) return '';
  return group.items
    .map((item) =>
      String(item || '')
        .replace(/&#x0d;/gi, ' ')
        .replace(/\r?\n/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
    .join(' · ');
}

/**
 * Deterministically insert or deduplicate/merge an incoming website lead into a CRM state object.
 * Used by both `src/js/crm/lead-bridge.js` (public forms) and `src/js/crm/storage.js` (CRM store).
 *
 * @param {object} state - Mutable or cloned `amberly_crm_v1` state envelope
 * @param {object} payload - `{ name, email, phone, inquiryType, property, sourcePage, sourceListingId, message }`
 * @param {string} [nowIso=new Date().toISOString()]
 * @returns {{ state: object, client: object, deduplicated: boolean }}
 */
export function upsertLeadIntoState(state, payload, nowIso = new Date().toISOString()) {
  const name = String(payload?.name || '').trim().slice(0, 240);
  const rawEmail = String(payload?.email || '').trim().slice(0, 240);
  const rawPhone = String(payload?.phone || '').trim().slice(0, 80);
  const emailNorm = normalizeEmail(rawEmail);
  const phoneNorm = normalizePhone(rawPhone);

  if (!name || (!emailNorm && !phoneNorm)) {
    throw new Error('Lead requires a name and either an email address or a phone number.');
  }

  const inquiryType = String(payload?.inquiryType || 'General Consultation').trim().slice(0, 120);
  const property = String(payload?.property || '').trim().slice(0, 240);
  const sourcePage = String(payload?.sourcePage || '/contact.html').trim().slice(0, 240);
  const sourceListingId = payload?.sourceListingId
    ? String(payload.sourceListingId).trim().slice(0, 80)
    : null;
  const message = String(payload?.message || '').trim().slice(0, 4000);

  const clientRole = inquiryType === 'Selling a Property' ? 'Seller' : 'Buyer';
  const sourceTag = property
    ? property
    : sourcePage.includes('/listings/')
      ? 'Listing Inquiry'
      : 'Website Contact Form';

  const noteBody = `[Website Inquiry · ${sourcePage}] (${inquiryType})${
    property ? ` Re: ${property}` : ''
  }: ${message || 'Requested follow-up.'}`;

  const clients = Array.isArray(state.clients) ? [...state.clients] : [];
  const notes = Array.isArray(state.notes) ? [...state.notes] : [];
  const contactLogs = Array.isArray(state.contact_logs) ? [...state.contact_logs] : [];

  // Deduplicate by normalized email OR normalized 10-digit phone
  const existingIdx = clients.findIndex((c) => {
    const cEmail = normalizeEmail(c.email);
    const cPhone = normalizePhone(c.phone);
    return (emailNorm && cEmail === emailNorm) || (phoneNorm && cPhone === phoneNorm);
  });

  let targetClient;
  let deduplicated = false;

  if (existingIdx >= 0) {
    deduplicated = true;
    const prev = clients[existingIdx];
    // Security: Do NOT allow public/anon inquiries to mutate existing client tags or append to notes.
    // Only backfill a missing email or 10-digit phone and mark `has_unread_lead = true`.
    targetClient = {
      ...prev,
      email: prev.email || rawEmail || null,
      email_norm: normalizeEmail(prev.email || rawEmail),
      phone: prev.phone || rawPhone || null,
      phone_norm: normalizePhone(prev.phone || rawPhone),
      has_unread_lead: true,
      last_lead_inquiry_at: nowIso,
      updated_at: nowIso,
    };
    clients[existingIdx] = targetClient;
  } else {
    const boundedSourceTag = String(sourceTag || 'Website Lead').slice(0, 64);
    targetClient = {
      id: generateUuid(),
      owner_id: null,
      full_name: name.slice(0, 120),
      email: rawEmail || null,
      email_norm: emailNorm,
      phone: rawPhone || null,
      phone_norm: phoneNorm,
      stage: clientRole === 'Seller' ? 'seller_lead' : 'lead',
      archive_reason: null,
      client_role: clientRole,
      preferred_contact: phoneNorm ? 'Text' : 'Email',
      source_page: sourcePage,
      source_listing_id: sourceListingId,
      source_label: boundedSourceTag,
      min_price: null,
      max_price: null,
      min_beds: null,
      min_baths: null,
      home_type: 'Single Family',
      areas: defaultArea() ? [defaultArea()] : [],
      must_haves: property ? [`Interested in ${property.slice(0, 120)}`] : [],
      tags: ['Website Lead', boundedSourceTag].slice(0, 5),
      check_in_interval_days: 7,
      snoozed_until: null,
      last_contacted_at: null,
      has_unread_lead: true,
      last_lead_inquiry_at: nowIso,
      is_demo: false,
      created_at: nowIso,
      updated_at: nowIso,
    };
    clients.unshift(targetClient);

    notes.unshift({
      id: generateUuid(),
      owner_id: targetClient.owner_id || null,
      client_id: targetClient.id,
      body: noteBody.slice(0, 2400),
      via_voice: false,
      is_demo: false,
      created_at: nowIso,
    });
  }

  contactLogs.unshift({
    id: generateUuid(),
    owner_id: targetClient.owner_id || null,
    client_id: targetClient.id,
    channel: 'inquiry',
    outcome: 'Website Inquiry Received',
    note: noteBody.slice(0, 2400),
    contacted_at: nowIso,
    is_demo: false,
    created_at: nowIso,
  });

  const nextState = {
    ...state,
    version: 1,
    clients,
    notes,
    contact_logs: contactLogs,
  };

  return { state: nextState, client: targetClient, deduplicated };
}
