/**
 * Small shared rendering helpers (pure string builders, no state).
 */
import { escapeHtml, getCrmTimeZone, plain } from './models.js';


/** Escape and strip legacy emoji from stored text. */
export function t(text) {
  return escapeHtml(plain(text));
}

const AVATAR_TONES = ['teal', 'terra', 'honey'];

/** Initials (max 2) from a client name. */
export function initials(fullName) {
  const parts = plain(fullName)
    .replace(/&/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Avatar circle with initials on a deterministic tone. */
export function avatar(fullName, src = '') {
  const name = String(fullName || '');
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  const tone = AVATAR_TONES[hash % AVATAR_TONES.length];
  const text = escapeHtml(initials(name));
  if (src) {
    // The photo sits on top of the initials, so a broken or expired image falls back to initials.
    return `<span class="crm-avatar crm-avatar-${tone} has-photo" aria-hidden="true">${text}<img class="crm-avatar-img" src="${escapeHtml(src)}" alt="" loading="lazy" decoding="async" onerror="this.remove()"></span>`;
  }
  return `<span class="crm-avatar crm-avatar-${tone}" aria-hidden="true">${text}</span>`;
}

/** Pluralize a count: `plural(2,'day')` -> "2 days". */
export function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

export function formatDateTimeShort(isoStr) {
  if (!isoStr) return '';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return String(isoStr);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: getCrmTimeZone(),
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(dt);
}

export function formatDateReadable(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return String(dateStr);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(dt);
}

/** Short date for an ISO timestamp, in the user's time zone. */
export function formatIsoDate(isoStr) {
  if (!isoStr) return '';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: getCrmTimeZone(),
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(dt);
}

/** Homeward cottage mark (3D cottage tile, public/crm-brand-mark.png). */
export function brandMark(size = 36) {
  return `<img class="crm-brand-mark" src="/crm-brand-mark.png" width="${size}" height="${size}" alt="" aria-hidden="true" decoding="async">`;
}
