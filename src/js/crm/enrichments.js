/**
 * Homeward — Pure domain helpers for zero-cost CRM enrichments:
 *   1. Context-aware SMS templates & sms: href builder
 *   2. Client vCard (.vcf) export for phone Caller ID
 *   3. Flexible CSV parser for client import
 *   4. Buyer <-> Listing auto-matching + shareable listing text
 *   5. Google Maps Directions URL builder
 *   6. Calendar (.ics) export for Key Dates
 *   7. Android ACTION_SEND shared listing text/URL parser
 *   8. Safe light haptic feedback helper
 */
import {
  addCalendarDays,
  computeKeyDateStatus,
  formatCurrency,
  formatPriceRange,
  getFriendlyFirstName,
  getTodayDateString,
  roleKind,
} from './models.js';

/* ---------- 1. Context-aware SMS templates ---------- */

export function sanitizeDialPhone(phone) {
  const raw = String(phone || '').trim();
  return (raw.startsWith('+') ? '+' : '') + raw.replace(/\D/g, '');
}

/** Build a cross-platform `sms:PHONE?body=...` link (works on Android & modern iOS). */
export function buildSmsHref(phone, body = '') {
  const clean = sanitizeDialPhone(phone);
  if (!clean) return '';
  const text = String(body || '').trim();
  if (!text) return `sms:${clean}`;
  return `sms:${clean}?body=${encodeURIComponent(text)}`;
}

/**
 * Generate 3-4 short, context-aware SMS templates for a client using their recent tour,
 * upcoming key date, seller/buyer role, and target area.
 *
 * @param {object} client
 * @param {{ showings?: object[], key_dates?: object[] }} [state]
 * @param {string} [todayStr]
 * @returns {Array<{ id: string, label: string, body: string }>}
 */
export function buildSmsTemplates(client, state = {}, todayStr = getTodayDateString()) {
  if (!client) return [];
  const first = getFriendlyFirstName(client.full_name) || 'there';
  const templates = [];
  const push = (id, label, body) => {
    if (templates.length < 4 && !templates.some((t) => t.id === id)) {
      templates.push({ id, label, body });
    }
  };

  // 1. Recent tour follow-up if the client has a showing
  const clientShowings = (state.showings || [])
    .filter((s) => s && s.client_id === client.id && s.property_address)
    .sort((a, b) => String(b.showing_date || '').localeCompare(String(a.showing_date || '')));
  if (clientShowings.length > 0) {
    const addr = String(clientShowings[0].property_address).trim();
    const shortAddr = addr.length > 22 ? `${addr.slice(0, 21).trim()}\u2026` : addr;
    push(
      'tour',
      `About ${shortAddr}`,
      `Hi ${first}, wanted to follow up on ${addr} that we toured \u2014 any new thoughts?`,
    );
  }

  // 2. Upcoming key date within 14 days
  const upcomingKd = (state.key_dates || [])
    .filter((kd) => kd && kd.client_id === client.id && kd.event_date)
    .map((kd) => ({ kd, status: computeKeyDateStatus(kd, todayStr) }))
    .filter(({ status }) => status.daysUntil >= 0 && status.daysUntil <= 14)
    .sort((a, b) => a.status.daysUntil - b.status.daysUntil)[0];
  if (upcomingKd) {
    const lbl = String(upcomingKd.kd.label || 'big day').trim();
    const when = upcomingKd.status.daysUntil === 0 ? 'today' : 'coming up';
    push(
      'keydate',
      lbl.length > 22 ? `${lbl.slice(0, 21).trim()}\u2026` : lbl,
      upcomingKd.status.daysUntil === 0
        ? `Hi ${first}, wishing you a wonderful ${lbl.toLowerCase()} today!`
        : `Hi ${first}, thinking of you with your ${lbl.toLowerCase()} ${when}!`,
    );
  }

  // 3. Role/stage-specific message
  const rk = roleKind(client.client_role);
  const isSellerStage = String(client.stage || '').startsWith('seller_') || client.stage === 'listing_appt' || client.stage === 'listing_prep';
  if (rk === 'seller' || isSellerStage) {
    push(
      'listing',
      'Listing update',
      `Hi ${first}, wanted to check in on your listing and see if you have any questions this week.`,
    );
  } else if (client.stage === 'under_contract') {
    push(
      'contract',
      'Contract check-in',
      `Hi ${first}, just checking in on our contract milestones \u2014 let me know if you need anything on your end!`,
    );
  } else if (Array.isArray(client.areas) && client.areas[0]) {
    const area = String(client.areas[0]).trim();
    push(
      'area',
      `Homes in ${area}`,
      `Hi ${first}, keeping an eye on new homes in ${area} for you \u2014 let me know if you want to tour anything this week!`,
    );
  }

  // 4. Always include a friendly general check-in & schedule-a-call chip up to 4 total
  push(
    'checkin',
    'Quick check-in',
    `Hi ${first}, just checking in to see how everything is going! Let me know if you need anything.`,
  );
  push(
    'call',
    'Free for a call?',
    `Hi ${first}, do you have 5 minutes to catch up today or tomorrow?`,
  );

  return templates.slice(0, 4);
}

/* ---------- 2. Save to Phone Contacts (.vcf) ---------- */

function escapeVcardValue(val) {
  return String(val || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/** Build a vCard 3.0 string for one-tap import into Android/iOS Contacts (enables Caller ID). */
export function buildClientVcard(client, { agentLabel = 'Homeward CRM' } = {}) {
  const fullName = String(client?.full_name || 'Client').trim() || 'Client';
  const parts = fullName.split(/\s+/);
  const first = parts[0] || fullName;
  const last = parts.length > 1 ? parts.slice(1).join(' ') : '';

  const noteParts = [agentLabel];
  if (client?.client_role) noteParts.push(client.client_role);
  if (Array.isArray(client?.areas) && client.areas.length) noteParts.push(`Areas: ${client.areas.join(', ')}`);
  const budget = formatPriceRange(client?.min_price, client?.max_price);
  if (budget && budget !== 'Budget TBD') noteParts.push(`Budget: ${budget}`);

  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${escapeVcardValue(last)};${escapeVcardValue(first)};;;`,
    `FN:${escapeVcardValue(fullName)}`,
  ];
  const phone = sanitizeDialPhone(client?.phone);
  if (phone) lines.push(`TEL;TYPE=CELL:${phone}`);
  const email = String(client?.email || '').trim();
  if (email) lines.push(`EMAIL;TYPE=INTERNET:${escapeVcardValue(email)}`);
  lines.push(`NOTE:${escapeVcardValue(noteParts.join(' · '))}`);
  lines.push('END:VCARD');
  return `${lines.join('\r\n')}\r\n`;
}

/* ---------- 3. CSV Client Import ---------- */

/** Parse RFC 4180 CSV text into an array of string rows (supports quotes, commas, CRLF/LF). */
export function parseCsvMatrix(text) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field);
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  return rows;
}

function parseMoneyCell(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const kMatch = s.match(/^\$?\s*(\d+(?:\.\d+)?)\s*k$/i);
  if (kMatch) return Math.round(Number(kMatch[1]) * 1000);
  const digits = s.replace(/[^0-9.]/g, '');
  if (!digits) return null;
  const n = Number(digits);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

function normalizeCsvRole(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'Buyer';
  if ((s.includes('buy') && s.includes('sell')) || s.includes('both')) return 'Buyer & Seller';
  if (s.includes('sell')) return 'Seller';
  return 'Buyer';
}

const CSV_ALIASES = {
  full_name: ['name', 'full name', 'fullname', 'client', 'client name', 'contact'],
  first_name: ['first name', 'firstname', 'first'],
  last_name: ['last name', 'lastname', 'last'],
  phone: ['phone', 'phone number', 'mobile', 'cell', 'telephone', 'tel'],
  email: ['email', 'email address', 'e-mail'],
  client_role: ['role', 'type', 'client role', 'client type', 'buyer/seller'],
  areas: ['areas', 'area', 'city', 'cities', 'location', 'neighborhoods'],
  min_price: ['min price', 'min_price', 'min budget', 'budget min', 'price min'],
  max_price: ['max price', 'max_price', 'max budget', 'budget max', 'price max', 'budget'],
  tags: ['tags', 'tag', 'labels', 'groups'],
  notes: ['notes', 'note', 'comments', 'comment', 'memo'],
};

function mapCsvHeaders(headerRow) {
  const map = {};
  headerRow.forEach((cell, idx) => {
    const key = String(cell || '').trim().toLowerCase().replace(/\s+/g, ' ');
    for (const [field, aliases] of Object.entries(CSV_ALIASES)) {
      if (map[field] === undefined && aliases.includes(key)) {
        map[field] = idx;
      }
    }
  });
  return map;
}

/**
 * Parse a client CSV file into normalized `upsertClient` inputs + optional initial notes.
 * @param {string} csvText
 * @returns {{ rows: Array<{ clientInput: object, note: string }>, skipped: number }}
 */
export function parseClientsCsv(csvText) {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) return { rows: [], skipped: 0 };

  const cols = mapCsvHeaders(matrix[0]);
  const rows = [];
  let skipped = 0;

  for (let i = 1; i < matrix.length; i += 1) {
    const r = matrix[i];
    const get = (field) => (cols[field] !== undefined ? String(r[cols[field]] || '').trim() : '');

    let fullName = get('full_name');
    if (!fullName) {
      fullName = [get('first_name'), get('last_name')].filter(Boolean).join(' ').trim();
    }
    if (!fullName) {
      skipped += 1;
      continue;
    }

    const budgetRaw = get('max_price');
    let minPrice = parseMoneyCell(get('min_price'));
    let maxPrice = parseMoneyCell(budgetRaw);
    // Support single "Budget" column containing a range like "$300k - $450k"
    if (minPrice === null && /[-–to]/i.test(budgetRaw)) {
      const rangeParts = budgetRaw.split(/\s*(?:-|–|\bto\b)\s*/i);
      if (rangeParts.length === 2) {
        minPrice = parseMoneyCell(rangeParts[0]);
        maxPrice = parseMoneyCell(rangeParts[1]);
      }
    }

    const areas = get('areas')
      .split(/[;,]/)
      .map((a) => a.trim())
      .filter(Boolean);
    const tags = get('tags')
      .split(/[;,]/)
      .map((t) => t.trim())
      .filter(Boolean);

    rows.push({
      clientInput: {
        full_name: fullName,
        phone: get('phone'),
        email: get('email'),
        client_role: normalizeCsvRole(get('client_role')),
        areas,
        min_price: minPrice,
        max_price: maxPrice,
        tags,
        source_label: 'CSV import',
      },
      note: get('notes'),
    });
  }

  return { rows, skipped };
}

/* ---------- 4. Buyer <-> Listing Auto-Match ---------- */

const INACTIVE_BUYER_STAGES = new Set(['lost_archived', 'closed', 'seller_closed']);

/**
 * Match active buyers (and Buyer & Seller clients) against a listing by budget, area, beds & baths.
 * Allows a slight budget stretch (-10% below min / +5% above max) so near-matches aren't missed.
 *
 * @param {object} listing
 * @param {object[]} clients
 * @returns {Array<{ client: object, score: number, reasons: string[] }>}
 */
export function matchBuyersForListing(listing, clients = []) {
  if (!listing || !Array.isArray(clients)) return [];
  const price = Number(listing.price) || 0;
  const beds = Number(listing.beds) || 0;
  const baths = Number(listing.baths) || 0;
  const locHaystack = [listing.city, listing.address, listing.county, listing.zip]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const matches = [];
  for (const client of clients) {
    if (!client || INACTIVE_BUYER_STAGES.has(client.stage)) continue;
    if (roleKind(client.client_role) === 'seller') continue;

    const reasons = [];
    let score = 0;

    // Budget check
    const minP = Number(client.min_price) || 0;
    const maxP = Number(client.max_price) || 0;
    if (price > 0 && (minP > 0 || maxP > 0)) {
      if (minP > 0 && price < minP * 0.9) continue;
      if (maxP > 0 && price > maxP * 1.05) continue;
      const exact = (!minP || price >= minP) && (!maxP || price <= maxP);
      score += exact ? 3 : 1;
      reasons.push(exact ? 'In budget' : 'Near budget');
    }

    // Beds & baths minimums
    const minBeds = Number(client.min_beds) || 0;
    const minBaths = Number(client.min_baths) || 0;
    if (beds > 0 && minBeds > 0) {
      if (beds < minBeds) continue;
      score += 1;
      reasons.push(`${beds} bd`);
    }
    if (baths > 0 && minBaths > 0) {
      if (baths < minBaths) continue;
      score += 1;
    }

    // Area check (matches if any preferred area appears in listing city/address/county, or no areas set)
    const areas = Array.isArray(client.areas) ? client.areas.map((a) => String(a || '').trim()).filter(Boolean) : [];
    if (areas.length > 0 && locHaystack) {
      const hitArea = areas.find((a) => locHaystack.includes(a.toLowerCase()));
      if (!hitArea) continue;
      score += 3;
      reasons.push(hitArea);
    }

    // Require at least one concrete buyer preference (budget, area, or beds/baths) so blank leads don't match every house
    if (reasons.length === 0) continue;

    if (client.stage === 'touring' || client.stage === 'offer') score += 1;
    matches.push({ client, score, reasons });
  }

  matches.sort((a, b) => b.score - a.score || String(a.client.full_name || '').localeCompare(String(b.client.full_name || '')));
  return matches;
}

/** Build a pre-filled SMS body sharing a listing with a matched buyer. */
export function buildListingShareSmsBody(client, listing, listingUrl = '') {
  const first = getFriendlyFirstName(client?.full_name) || 'there';
  const addr = String(listing?.address || 'a home').trim();
  const price = listing?.priceFormatted || (listing?.price ? formatCurrency(listing.price) : '');
  const link = String(listingUrl || '').trim();
  const intro = price
    ? `Hi ${first}, I thought of you for ${addr} (${price}) — want to take a look?`
    : `Hi ${first}, I thought of you for ${addr} — want to take a look?`;
  return link ? `${intro} ${link}` : intro;
}

/* ---------- 5. Google Maps Directions URL ---------- */

export function buildDirectionsUrl(address, city = '') {
  const query = [address, city]
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .join(', ');
  if (!query) return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/* ---------- 6. Calendar (.ics) export for Key Dates ---------- */

function escapeIcsText(val) {
  return String(val || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/** Build an RFC 5545 all-day `.ics` calendar file for a Key Date (with optional annual repeat + alarm). */
export function buildKeyDateIcs(kd, client, todayStr = getTodayDateString()) {
  const status = computeKeyDateStatus(kd, todayStr);
  const startDate = String(status?.nextOccurrenceStr || kd?.event_date || todayStr).slice(0, 10);
  const endDate = addCalendarDays(startDate, 1);
  const ymd = (d) => d.replace(/-/g, '');
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const clientName = String(client?.full_name || 'Client').trim() || 'Client';
  const label = String(kd?.label || 'Key date').trim() || 'Key date';
  const uid = `${String(kd?.id || 'homeward-kd').replace(/[^a-zA-Z0-9_-]/g, '')}@homeward.local`;
  const remindDays = Math.max(0, Number(kd?.reminder_days_before ?? 0));

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Homeward CRM//Key Dates//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART;VALUE=DATE:${ymd(startDate)}`,
    `DTEND;VALUE=DATE:${ymd(endDate)}`,
    `SUMMARY:${escapeIcsText(`${clientName}: ${label}`)}`,
    `DESCRIPTION:${escapeIcsText(`Homeward CRM reminder for ${clientName}${client?.phone ? ` (${client.phone})` : ''}`)}`,
  ];
  if (kd?.recurring_annual) {
    lines.push('RRULE:FREQ=YEARLY');
  }
  if (remindDays > 0) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`${clientName}: ${label}`)}`,
      `TRIGGER:-P${remindDays}D`,
      'END:VALARM',
    );
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

/* ---------- 7. Android Share Target parser ---------- */

/**
 * Extract a listing URL and best-guess street address from Android ACTION_SEND text/subject
 * (e.g., Zillow, Realtor.com, Redfin, HAR, or MLS share text).
 */
export function parseSharedListingText(text = '', subject = '') {
  const rawText = String(text || '').trim();
  const rawSubject = String(subject || '').trim();
  const combined = `${rawSubject}\n${rawText}`.trim();
  const urlMatch = combined.match(/https?:\/\/[^\s<>()"']+/i);
  const url = urlMatch ? urlMatch[0].replace(/[.,;!]+$/, '') : '';

  // Try to infer a clean address from subject or surrounding text first
  let address = (rawSubject || rawText)
    .replace(/https?:\/\/[^\s]+/gi, '')
    .replace(/^(check out this (home|listing|property)( on [a-z.]+)?|shared from [a-z.]+)\s*[:\-–|]?\s*/i, '')
    .replace(/\s*\|\s*(zillow|realtor\.com|redfin|trulia|homes\.com).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Fallback: parse street address slug from Zillow / Realtor / Redfin URLs
  if (!address && url) {
    try {
      const u = new URL(url);
      const segs = u.pathname.split('/').filter(Boolean);
      const slugSeg = segs.find((s) => /^\d+[-_][A-Za-z]/.test(s)) || segs.find((s) => /[A-Za-z].*-\d{5}/.test(s));
      if (slugSeg) {
        address = decodeURIComponent(slugSeg)
          .replace(/_zpid.*$/i, '')
          .replace(/[-_]+/g, ' ')
          .trim();
      }
    } catch {
      // keep empty address
    }
  }

  return {
    url,
    address: address.slice(0, 240),
    rawText,
  };
}

/* ---------- 8. Subtle haptics ---------- */

export function triggerHaptic(pattern = 12) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore on unsupported browsers
  }
}
