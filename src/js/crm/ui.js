/**
 * Small shared rendering helpers (pure string builders, no state).
 */
import { escapeHtml, plain } from './models.js';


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
export function avatar(fullName) {
  const name = String(fullName || '');
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  const tone = AVATAR_TONES[hash % AVATAR_TONES.length];
  return `<span class="crm-avatar crm-avatar-${tone}" aria-hidden="true">${escapeHtml(initials(name))}</span>`;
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
    timeZone: 'America/Chicago',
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
    timeZone: 'America/Chicago',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(dt);
}

/** Small teal house mark used as the brand logo (inline SVG, no emoji). */
export function brandMark(size = 36) {
  return `<svg class="crm-brand-mark" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true">
    <rect width="48" height="48" rx="13" fill="#0F5E5C"/>
    <path d="M10 25 24 12l14 13" fill="none" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M15 24v12h18V24" fill="#FFFFFF"/>
    <rect x="21" y="28" width="6" height="8" rx="1.5" fill="#F0B13E"/>
    <circle cx="34" cy="14" r="2.6" fill="#F0B13E"/>
  </svg>`;
}
