/**
 * Pure view builders for the CRM. Each returns an HTML string.
 * All free text from storage goes through t() (escape + strip legacy emoji).
 */
import { findListing, findListingByRowId, getListings, listingCredit, listingDisclaimer } from './listings.js';
import { areaLabel, listingPageUrl, profileFirstName } from './profile.js';
import {
  ACTIVE_STAGES,
  ACTIVE_STAGE_KEYS,
  computeFollowUpStatus,
  computeKeyDateStatus,
  CONTACT_OUTCOMES,
  escapeHtml,
  extractShowingInstructions,
  formatCurrency,
  formatPhoneDisplay,
  formatPriceRange,
  getFriendlyFirstName,
  KEY_DATE_TYPES,
  keyDateOccursOn,
  getCrmTimeZone,
  PIPELINES,
  pipelineOf,
  roleKind,
  stageMenuLabel,
  stagesForClient,
  stagesForPipeline,
  STAGE_MAP,
} from './models.js';
import { resolveSellerListing, statusTone } from './seller-listing.js';
import { art, icon } from './icons.js';
import { avatarSrc, hasAvatar } from './avatars.js';
import { SORT_OPTIONS, sortClients } from './sort.js';
import { getLikedHouseHref, getPurchasedHomeHref } from './liked.js';
import { buildTodayBuckets, todaySummary } from './today.js';
import { buildDirectionsUrl, matchBuyersForListing } from './enrichments.js';
import { loadCrmStyle } from './themes.js';
import { formatLastContactPhrase, normalizeNotificationPrefs } from './notifications.js';
import { getPushStatus } from './native-push.js';
import {
  avatar,
  formatDateReadable,
  formatDateTimeShort,
  formatIsoDate,
  plural,
  t,
} from './ui.js';
import { ctx } from './ctx.js';

/* ---------- small builders ---------- */

export function btn(label, attrs = '', { variant = 'soft', ico = '', cls = '' } = {}) {
  return `<button type="button" class="crm-btn crm-btn-${variant} ${cls}" ${attrs}>${ico ? icon(ico, 22) : ''}<span>${escapeHtml(label)}</span></button>`;
}

/** Tiny corner marker for demo records; positioned absolutely so it never affects layout. */
function demoMark() {
  return '<span class="crm-demo-mark" title="Demo data">Demo</span>';
}

function badge(text, tone = 'neutral') {
  return `<span class="crm-badge crm-badge-${tone}">${t(text)}</span>`;
}

const PLACEHOLDER_SRC = '/crm-house-placeholder.svg';

/** House photo with a cozy placeholder when there is no image or it fails to load. */
export function houseThumb(url, cls = 'crm-thumb') {
  const src = url || PLACEHOLDER_SRC;
  return `<img src="${escapeHtml(src)}" alt="" class="${cls}${url ? '' : ' is-placeholder'}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${PLACEHOLDER_SRC}';this.classList.add('is-placeholder')">`;
}

function addressLink(house, extraCls = '') {
  const link = getLikedHouseHref(house);
  const target = link.external ? ' target="_blank" rel="noopener noreferrer"' : '';
  return `<a class="crm-addr-link ${extraCls}" href="${escapeHtml(link.href)}"${target}>${t(house.address)}</a>`;
}

function purchasedLink(client, extraCls = '') {
  const link = getPurchasedHomeHref(client);
  const target = link.external ? ' target="_blank" rel="noopener noreferrer"' : '';
  return `<a class="crm-addr-link ${extraCls}" href="${escapeHtml(link.href)}"${target} data-purchased-link="${escapeHtml(link.kind)}">${t(client.purchased_address)}</a>`;
}

function purchasedMeta(client) {
  return [
    client.purchased_closing_date ? `Closed ${formatDateReadable(client.purchased_closing_date)}` : '',
    client.purchased_price ? formatCurrency(client.purchased_price) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function sectionHead(id, title, count, extra = '') {
  return `<div class="crm-section-head">
    <h2 id="${id}-h" class="crm-h2">${escapeHtml(title)}${count !== null && count !== undefined ? `<span class="crm-count">${count}</span>` : ''}</h2>
    ${extra}
  </div>`;
}

function emptyState(artName, title, action = '') {
  return `<div class="crm-empty">${art(artName, 110)}<h3 class="crm-empty-title">${escapeHtml(title)}</h3>${action}</div>`;
}

function hearts(rating) {
  const n = Math.max(1, Math.min(5, Number(rating) || 4));
  return `<span class="crm-hearts" role="img" aria-label="${n} out of 5">${Array.from({ length: n }, () => icon('heart', 18)).join('')}</span>`;
}

/* ---------- filters ---------- */

export function getFilteredClients(state, todayStr, ui = ctx.ui) {
  const q = ui.searchQuery.trim().toLowerCase();
  return state.clients.filter((client) => {
    if (client.stage === 'lost_archived') return false;
    if (ui.filterStage !== 'all' && client.stage !== ui.filterStage) return false;
    if (ui.filterArea !== 'all') {
      const areas = Array.isArray(client.areas) ? client.areas : [];
      if (!areas.some((a) => a.toLowerCase() === ui.filterArea.toLowerCase())) return false;
    }
    if (!state.client_safe_view && ui.filterTag !== 'all') {
      const tags = Array.isArray(client.tags) ? client.tags : [];
      if (!tags.some((x) => x.toLowerCase() === ui.filterTag.toLowerCase())) return false;
    }
    if (ui.filterPrice !== 'all') {
      const maxP = Number(client.max_price || client.min_price || 0);
      if (!maxP) return false;
      if (ui.filterPrice === 'under300' && maxP > 300000) return false;
      if (ui.filterPrice === '300to450' && (maxP <= 300000 || maxP > 450000)) return false;
      if (ui.filterPrice === 'over450' && maxP <= 450000) return false;
    }
    if (ui.filterOverdueOnly) {
      const follow = computeFollowUpStatus(client, todayStr);
      if (follow.status !== 'overdue' && follow.status !== 'due_today') return false;
    }
    if (q) {
      const clientNotes = state.client_safe_view
        ? ''
        : state.notes
            .filter((n) => n.client_id === client.id)
            .map((n) => n.body)
            .join(' ');
      const haystack = [
        client.full_name,
        client.email,
        client.phone,
        client.client_role,
        client.home_type,
        client.source_label,
        ...(client.areas || []),
        ...(state.client_safe_view ? [] : client.tags || []),
        ...(client.must_haves || []),
        clientNotes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

/* ---------- client card ---------- */

function detailsBlock(clientId, kind, title, bodyHtml) {
  const key = `${clientId}:${kind}`;
  const open = ctx.ui.openDetails.has(key);
  return `<details class="crm-details" data-details-key="${escapeHtml(key)}"${open ? ' open' : ''}>
    <summary class="crm-details-summary"><span>${escapeHtml(title)}</span></summary>
    <div class="crm-details-body">${bodyHtml}</div>
  </details>`;
}

function lookingForHtml(client) {
  const areas = Array.isArray(client.areas) && client.areas.length ? client.areas.join(', ') : areaLabel() || 'Any area';
  const bedsBaths = [
    client.min_beds ? `${client.min_beds}+ bd` : null,
    client.min_baths ? `${client.min_baths}+ ba` : null,
  ]
    .filter(Boolean)
    .join(' / ');
  return `<dl class="crm-dl">
    <div><dt>Areas</dt><dd>${t(areas)}</dd></div>
    <div><dt>Budget</dt><dd>${t(formatPriceRange(client.min_price, client.max_price))}</dd></div>
    <div><dt>Home</dt><dd>${t(client.home_type || 'Single Family')}${bedsBaths ? ` · ${t(bedsBaths)}` : ''}</dd></div>
    <div><dt>Role</dt><dd>${t(client.client_role || 'Buyer')}</dd></div>
  </dl>`;
}

/**
 * One client card. `bucket` is overdue | due | new | key | plain.
 */
export function renderClientCard(client, state, todayStr, options = {}) {
  const { bucket = 'plain', chip = null, reason = null, collapsible = false, spotlight = false, notebook = false } = options;
  const follow = computeFollowUpStatus(client, todayStr);
  const safe = state.client_safe_view;
  const everContacted = Boolean(client.last_contacted_at);
  const stageMeta = STAGE_MAP[client.stage] || STAGE_MAP.lead;
  const stageBadgeLabel = roleKind(client.client_role) === 'both' ? stageMenuLabel(client.stage, true) : stageMeta.label;

  const metaLine = everContacted
    ? follow.lastContactedLabel
    : client.source_label
      ? `New lead from ${plain1(client.source_label)}`
      : 'New lead';

  const chips = [];
  const bedBath = [client.min_beds ? `${client.min_beds}+ bd` : '', client.min_baths ? `${client.min_baths}+ ba` : '']
    .filter(Boolean)
    .join(' · ');
  if (bedBath) chips.push(bedBath);
  if (client.min_price || client.max_price) chips.push(formatPriceRange(client.min_price, client.max_price));
  if (client.areas?.[0]) chips.push(client.areas[0]);
  if (!safe) for (const tag of (client.tags || []).slice(0, 1)) chips.push(`#${tag}`);

  const tone = bucket === 'overdue' ? 'terra' : bucket === 'due' ? 'honey' : 'teal';
  const reasonChip = reason?.primary
    ? `<span class="crm-reason crm-reason-${tone}" data-reason-kind="${escapeHtml(reason.primary.kind)}" title="${escapeHtml(reason.all.map((r) => r.label).join(' | '))}">${icon(reason.primary.icon, 18)}<span class="crm-reason-text">${t(reason.primary.label)}</span>${reason.more > 0 ? `<span class="crm-reason-more" aria-label="${reason.more} more">+${reason.more}</span>` : ''}</span>`
    : '';
  const urgency = reasonChip
    ? reasonChip
    : follow.status === 'overdue'
      ? badge(follow.urgencyLabel, 'terra')
      : follow.status === 'due_today' && everContacted
        ? badge('Due today', 'honey')
        : '';

  const keyChip = chip?.label ? ` <span class="crm-keychip">${icon(chip.icon || 'keydates', 16)}${t(chip.label)}</span>` : '';
  const detailsHtml = `${detailsBlock(client.id, 'looking', 'Looking for', lookingForHtml(client))}
    ${
      client.must_haves?.length
        ? detailsBlock(
            client.id,
            'must',
            'Must-haves',
            `<ul class="crm-list">${client.must_haves.map((m) => `<li>${t(m)}</li>`).join('')}</ul>`,
          )
        : ''
    }`;

  if (collapsible) {
    // Clients page: photo, name, stage and actions up top; everything else opens inline on tap.
    const expanded = Boolean(ctx.ui?.expandedCards?.has(client.id));
    const moreId = `card-more-${client.id}`;
    const flags = `${client.has_unread_lead ? badge('New', 'teal-solid') : ''}${urgency}`;
    return `<article class="crm-card is-${bucket} is-collapsible${expanded ? ' is-expanded' : ''}" data-client-card-id="${escapeHtml(client.id)}" data-collapsible="1">
    <div class="crm-card-head">
      ${avatar(client.full_name, avatarSrc(client))}
      <div class="crm-card-id">
        <div class="crm-card-title-row">
          <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
          ${client.is_demo ? demoMark() : ''}
        </div>
        <div class="crm-badges">${stageSelect(client, `stage-select-${client.id}`, { pill: true })}</div>
      </div>
      <button type="button" class="crm-card-toggle" data-toggle-card="${escapeHtml(client.id)}" aria-expanded="${expanded}" aria-controls="${escapeHtml(moreId)}" aria-label="${expanded ? 'Hide' : 'Show'} details for ${escapeHtml(plainText(client.full_name))}"><span class="crm-card-chevron" aria-hidden="true"></span></button>
    </div>
    ${sellerListingStrip(client)}
    <div class="crm-actions">
      ${btn('Contact', `data-open-contact="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'contact' })}
      ${btn('Note', `data-open-profile="${escapeHtml(client.id)}" data-profile-tab="notes"`, { variant: 'soft', ico: 'note' })}
      ${btn('Log', `data-open-profile="${escapeHtml(client.id)}" data-profile-tab="logs"`, { variant: 'soft', ico: 'log' })}
      ${btn('More', `data-open-more="${escapeHtml(client.id)}"`, { variant: 'outline' })}
    </div>
    <div class="crm-card-more" id="${escapeHtml(moreId)}"${expanded ? '' : ' inert'}>
      <div class="crm-card-more-inner">
        ${flags ? `<div class="crm-badges">${flags}</div>` : ''}
        <p class="crm-card-line">${t(metaLine)}${keyChip}</p>
        ${chips.length ? `<div class="crm-chips">${chips.map((c) => `<span class="crm-chip">${t(c)}</span>`).join('')}</div>` : ''}
        ${detailsHtml}
        <div class="crm-actions-row">${btn('Open profile', `data-open-profile="${escapeHtml(client.id)}"`, { variant: 'outline' })}</div>
      </div>
    </div>
  </article>`;
  }

  const nextTouchLabel = plain1(client.next_followup_label || client.followup_label || '');
  const nextTouchHtml = nextTouchLabel
    ? `<p class="crm-next-touch-note" data-next-touch-note="1"><strong>Next touch:</strong> ${t(nextTouchLabel)}</p>`
    : '';
  const cardExtraClass = spotlight ? ' is-spotlight' : notebook ? ' is-notebook-item' : '';
  return `<article class="crm-card is-${bucket}${cardExtraClass}" data-client-card-id="${escapeHtml(client.id)}">
    ${spotlight ? '<div class="crm-spotlight-kicker">Up Next</div>' : ''}
    <div class="crm-card-head">
      ${avatar(client.full_name, avatarSrc(client))}
      <div class="crm-card-id">
        <div class="crm-card-title-row">
          <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
          ${client.is_demo ? demoMark() : ''}
        </div>
        <div class="crm-badges">
          ${badge(stageBadgeLabel, 'teal')}
          ${client.has_unread_lead ? badge('New', 'teal-solid') : ''}
          ${urgency}
        </div>
      </div>
    </div>
    ${nextTouchHtml}
    ${sellerListingStrip(client)}
    <p class="crm-card-line">${t(metaLine)}${keyChip}</p>
    ${chips.length ? `<div class="crm-chips">${chips.map((c) => `<span class="crm-chip">${t(c)}</span>`).join('')}</div>` : ''}
    ${detailsHtml}
    <div class="crm-actions">
      ${btn('Contact', `data-open-contact="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'contact' })}
      ${btn('Note', `data-open-profile="${escapeHtml(client.id)}" data-profile-tab="notes"`, { variant: 'soft', ico: 'note' })}
      ${btn('Open', `data-open-profile="${escapeHtml(client.id)}"`, { variant: 'outline' })}
      ${btn('More', `data-open-more="${escapeHtml(client.id)}"`, { variant: 'outline' })}
    </div>
  </article>`;
}

function plain1(text) {
  return plainText(text);
}
function plainText(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Stage dropdown. `pill` styles it as the stage pill and asks Move/Cancel before changing (Clients page).
 */
export function stageSelect(client, id, { pill = false } = {}) {
  return `<label class="crm-sr-only" for="${escapeHtml(id)}">Stage for ${t(client.full_name)}</label>
  <select id="${escapeHtml(id)}" class="crm-select${pill ? ' crm-stage-pill' : ''}"${pill ? ' data-stage-confirm="1"' : ''} data-stage-select-client="${escapeHtml(client.id)}">
    ${stageOptionsHtml(client)}
  </select>`;
}

/** <option>s for a client's stage dropdown: their role's stages, seller ones tagged "Seller:" when both are listed. */
export function stageOptionsHtml(client) {
  const stages = stagesForClient(client);
  const both = new Set(stages.map((s) => s.pipeline)).size > 1;
  return stages
    .map(
      (s) =>
        `<option value="${escapeHtml(s.key)}"${s.key === client.stage ? ' selected' : ''}>${escapeHtml(stageMenuLabel(s.key, both))}</option>`,
    )
    .join('');
}

/* ---------- seller's listing (thumbnail, status, suggested stage) ---------- */

function sellerListingHref(r) {
  return r.listing ? listingPageUrl(r.listing.slug, r.listing) : r.url;
}

function suggestionButton(client, r) {
  if (!r?.suggestion) return '';
  const label = STAGE_MAP[r.suggestion]?.label || r.suggestion;
  return `<button type="button" class="crm-suggest" data-apply-stage-suggestion="${escapeHtml(client.id)}" data-suggest-stage="${escapeHtml(r.suggestion)}">Move to ${escapeHtml(label)}?</button>`;
}

/** Compact listing row on a seller's card. Empty for buyers and for sellers with no listing yet. */
export function sellerListingStrip(client) {
  if (roleKind(client.client_role) === 'buyer' || client.stage === 'lost_archived') return '';
  const r = resolveSellerListing(client, findListingByRowId);
  if (!r) return '';
  const href = sellerListingHref(r);
  const addr = href
    ? `<a class="crm-addr-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${t(r.address)}</a>`
    : `<span>${t(r.address)}</span>`;
  const status = r.offSite ? badge('Off the site', 'neutral') : r.status ? badge(r.status, statusTone(r.status)) : '';
  return `<div class="crm-seller-listing" data-seller-listing="${r.kind}">
    ${houseThumb(r.thumb, 'crm-thumb crm-thumb-sm')}
    <div class="crm-seller-listing-main">
      <span class="crm-seller-listing-addr">${addr}</span>
      <span class="crm-badges">${status}${suggestionButton(client, r)}</span>
    </div>
  </div>`;
}

/** Their listing panel for the profile overview (sellers and Buyer & Seller clients). */
function sellerListingPanel(client) {
  if (roleKind(client.client_role) === 'buyer' || client.stage === 'lost_archived') return '';
  const r = resolveSellerListing(client, findListingByRowId);
  if (!r) {
    return `<div class="crm-panel crm-purchased is-empty" data-seller-listing-panel="empty"><div><strong>Their listing</strong><p class="crm-muted crm-small">Link the home they are selling.</p></div>${btn('Add listing', `data-edit-client="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'add' })}</div>`;
  }
  const href = sellerListingHref(r);
  const meta = [r.cityLine, r.price].filter(Boolean).join(' \u00B7 ');
  const status = r.offSite ? badge('Off the site', 'neutral') : r.status ? badge(r.status, statusTone(r.status)) : '';
  return `<div class="crm-panel crm-purchased crm-seller-panel" id="seller-listing-panel" data-seller-listing-panel="${r.kind}">
    ${houseThumb(r.thumb, 'crm-thumb')}
    <div class="crm-purchased-main">
      <strong class="crm-label-strong">Their listing</strong>
      ${href ? `<a class="crm-addr-strong crm-addr-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${t(r.address)}</a>` : `<span class="crm-addr-strong">${t(r.address)}</span>`}
      ${meta ? `<span class="crm-muted crm-small">${t(meta)}</span>` : ''}
      <span class="crm-badges">${status}${suggestionButton(client, r)}</span>
    </div>
    ${btn('Edit', `data-edit-client="${escapeHtml(client.id)}"`, { variant: 'soft' })}
  </div>`;
}

/* ---------- key date row (Today side column) ---------- */

function keyDateIcon(kd) {
  return KEY_DATE_TYPES.find((k) => k.key === kd.date_type)?.icon || 'keydates';
}

function renderKeyDateRow({ client, kd, status, more }) {
  const urgent = status.daysUntil <= 3;
  return `<li class="crm-kd-row" data-client-card-id="${escapeHtml(client.id)}">
    <span class="crm-kd-icon">${icon(keyDateIcon(kd), 28)}</span>
    <div class="crm-kd-main">
      <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
      <span class="crm-muted crm-small">${t(kd.label)}${status.yearsCount ? ` · ${escapeHtml(plural(status.yearsCount, 'yr'))}` : ''}${more > 0 ? ` · +${more} more` : ''}</span>
      <span class="crm-kd-badge">${badge(status.badgeLabel, urgent ? 'terra' : 'honey')}</span>
    </div>
    <button type="button" class="crm-btn crm-btn-primary crm-kd-contact" data-open-contact="${escapeHtml(client.id)}" aria-label="Contact ${escapeHtml(plainText(client.full_name))}" title="Contact">${icon('contact', 20)}</button>
  </li>`;
}

/* ---------- Today ---------- */

function greetingWord() {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: getCrmTimeZone(), hour: 'numeric', hour12: false }).format(
      new Date(),
    ),
  );
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

/* ---------- Pocket Planner helpers, Today, Clients & Pipeline cards ---------- */

function isPocket() {
  return loadCrmStyle() === 'pocket';
}

function isBento() {
  return loadCrmStyle() === 'bento';
}

function pocketAgeText(follow, bucket = '') {
  if (bucket === 'new') return 'New lead';
  if (follow.daysAgo === null || follow.daysAgo === undefined) return 'Not contacted';
  if (follow.daysAgo === 0) return 'Today';
  return `${follow.daysAgo}d ago`;
}

function pocketReasonTone(reason, bucket) {
  const kind = reason?.primary?.kind;
  if (kind === 'feedback') return 'is-feedback';
  if (kind === 'keydate') return 'is-keydate';
  if (kind === 'new' || bucket === 'new') return 'is-new';
  if (bucket === 'overdue' || (kind === 'followup' && (reason?.primary?.days || 0) > 0)) return 'is-overdue';
  return 'is-due';
}

function pocketReasonPill(reason, bucket) {
  if (!reason?.primary) return '';
  const tone = pocketReasonTone(reason, bucket);
  const title = reason.all.map((r) => r.label).join(' | ');
  const more =
    reason.more > 0
      ? `<span class="crm-reason-more" aria-label="${reason.more} more">+${reason.more}</span>`
      : '';
  return `<span class="crm-pk-reason-pill crm-reason ${tone}" data-reason-kind="${escapeHtml(reason.primary.kind)}" title="${escapeHtml(title)}"><span class="crm-reason-text">${t(reason.primary.label)}</span>${more}</span>`;
}

function pocketSearchSummary(client, { includeBeds = true } = {}) {
  const parts = [];
  if (client.areas?.[0]) parts.push(t(client.areas[0]));
  if (client.min_price || client.max_price) parts.push(t(formatPriceRange(client.min_price, client.max_price)));
  if (includeBeds) {
    const bedsBaths = [
      client.min_beds ? `${client.min_beds}+ bd` : '',
      client.min_baths ? `${client.min_baths}+ ba` : '',
    ]
      .filter(Boolean)
      .join(' / ');
    if (bedsBaths) parts.push(escapeHtml(bedsBaths));
  }
  return parts.join(' \u00B7 ');
}

function pocketNextTouchText(client) {
  return plain1(client.next_followup_label || client.followup_label || '');
}

function pocketUpNextEyebrow(bucket, follow) {
  if (bucket === 'new') return 'Up Next · New lead';
  if (follow.status === 'overdue') return `Up Next · ${follow.overdueDays}d overdue`;
  if (follow.status === 'due_today') return 'Up Next · Due today';
  return 'Up Next';
}

function pocketInsetSummary(client) {
  const parts = [];
  const nextTouch = pocketNextTouchText(client);
  if (nextTouch) parts.push(`<strong>Next:</strong> ${t(nextTouch)}`);
  const search = pocketSearchSummary(client, { includeBeds: false });
  if (search) parts.push(search);
  if (!parts.length && client.source_label && !client.last_contacted_at) {
    parts.push(t(`From ${plain1(client.source_label)}`));
  }
  return parts.join(' \u00B7 ');
}

function renderPocketSpotlightCard(client, state, todayStr, { bucket, reason, chip }) {
  const follow = computeFollowUpStatus(client, todayStr);
  const stageMeta = STAGE_MAP[client.stage] || STAGE_MAP.lead;
  const stageLabel = roleKind(client.client_role) === 'both' ? stageMenuLabel(client.stage, true) : stageMeta.label;
  const first = getFriendlyFirstName(client.full_name) || 'Client';
  const lastLine = client.last_contacted_at ? formatLastContactPhrase(follow) : 'Not contacted yet';
  const inset = pocketInsetSummary(client);
  const reasonPill = pocketReasonPill(reason, bucket);
  const keyChip = chip?.label ? `<span class="crm-keychip">${icon(chip.icon || 'keydates', 15)}${t(chip.label)}</span>` : '';
  return `<article class="crm-pk-spotlight is-${bucket}" data-client-card-id="${escapeHtml(client.id)}">
    <div class="crm-pk-spot-top">
      <span class="crm-pk-eyebrow">${escapeHtml(pocketUpNextEyebrow(bucket, follow))}</span>
      <span class="crm-pk-stage-pill">${escapeHtml(stageLabel)}</span>
    </div>
    <div class="crm-pk-spot-id">
      ${avatar(client.full_name, avatarSrc(client))}
      <div class="crm-pk-spot-id-text">
        <div class="crm-card-title-row">
          <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
          ${client.is_demo ? demoMark() : ''}
        </div>
        <div class="crm-pk-spot-sub">${escapeHtml(lastLine)}</div>
      </div>
    </div>
    ${reasonPill || keyChip ? `<div class="crm-pk-reason-row">${reasonPill}${keyChip}</div>` : ''}
    ${inset ? `<div class="crm-pk-inset" data-next-touch-note="1">${inset}</div>` : ''}
    ${sellerListingStrip(client)}
    <div class="crm-pk-spot-actions">
      <button type="button" class="crm-btn crm-btn-primary crm-pk-msg-btn" data-open-contact="${escapeHtml(client.id)}"><span>Message ${t(first)}</span></button>
      <button type="button" class="crm-pk-circle-btn is-sage" data-quick-call="${escapeHtml(client.id)}" aria-label="Call ${escapeHtml(plainText(client.full_name))}" title="Call">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
      </button>
      <button type="button" class="crm-pk-circle-btn" data-snooze-client="${escapeHtml(client.id)}" data-snooze-days="3" aria-label="Snooze 3 days" title="Snooze 3 days">3d</button>
      <button type="button" class="crm-pk-circle-btn" data-open-more="${escapeHtml(client.id)}" aria-label="More options for ${escapeHtml(plainText(client.full_name))}" title="More">···</button>
    </div>
  </article>`;
}

function renderPocketRowCard(client, state, todayStr, { bucket, reason, chip }) {
  const follow = computeFollowUpStatus(client, todayStr);
  const stageMeta = STAGE_MAP[client.stage] || STAGE_MAP.lead;
  const stageLabel = roleKind(client.client_role) === 'both' ? stageMenuLabel(client.stage, true) : stageMeta.label;
  const nextTouch = pocketNextTouchText(client);
  const ageText = pocketAgeText(follow, bucket);
  const search = pocketSearchSummary(client, { includeBeds: false });
  const subParts = [escapeHtml(ageText)];
  if (bucket !== 'new') subParts.push(escapeHtml(stageLabel));
  if (search) subParts.push(search);
  const reasonPill = pocketReasonPill(reason, bucket);
  const keyChip = chip?.label ? `<span class="crm-keychip">${icon(chip.icon || 'keydates', 15)}${t(chip.label)}</span>` : '';
  const ctaLabel = bucket === 'new' ? 'Say hi' : 'Text';
  const ctaClass = bucket === 'new' ? 'crm-pk-mini-btn is-blush' : 'crm-pk-mini-btn is-sage';

  return `<article class="crm-pk-card is-${bucket}" data-client-card-id="${escapeHtml(client.id)}">
    <div class="crm-pk-card-row">
      ${avatar(client.full_name, avatarSrc(client))}
      <div class="crm-pk-card-main">
        <div class="crm-card-title-row">
          <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
          ${client.is_demo ? demoMark() : ''}
        </div>
        <div class="crm-pk-card-sub">${subParts.join(' \u00B7 ')}</div>
      </div>
      <div class="crm-pk-card-actions">
        <button type="button" class="${ctaClass}" data-open-contact="${escapeHtml(client.id)}"><span>${ctaLabel}</span></button>
        <button type="button" class="crm-pk-dot-more" data-open-more="${escapeHtml(client.id)}" aria-label="More options for ${escapeHtml(plainText(client.full_name))}">···</button>
      </div>
    </div>
    ${reasonPill || keyChip ? `<div class="crm-pk-card-foot">${reasonPill}${keyChip}</div>` : ''}
    ${nextTouch ? `<div class="crm-pk-inset crm-pk-inset-compact" data-next-touch-note="1"><strong>Next:</strong> ${t(nextTouch)}</div>` : ''}
    ${sellerListingStrip(client)}
  </article>`;
}

function renderPocketClientCard(client, state, todayStr, { bucket = 'plain' } = {}) {
  const follow = computeFollowUpStatus(client, todayStr);
  const safe = state.client_safe_view;
  const everContacted = Boolean(client.last_contacted_at);
  const expanded = Boolean(ctx.ui?.expandedCards?.has(client.id));
  const moreId = `card-more-${client.id}`;
  const ageText = pocketAgeText(follow, !everContacted ? 'new' : '');
  const nextTouch = pocketNextTouchText(client);
  const searchSummary = roleKind(client.client_role) === 'seller' ? '' : pocketSearchSummary(client);
  const sellerStrip = sellerListingStrip(client);
  const metaLine = everContacted
    ? follow.lastContactedLabel
    : client.source_label
      ? `New lead from ${plain1(client.source_label)}`
      : 'New lead';
  const statusPill = client.has_unread_lead
    ? badge('New', 'teal-solid')
    : follow.status === 'overdue'
      ? badge(follow.urgencyLabel, 'terra')
      : follow.status === 'due_today' && everContacted
        ? badge('Due today', 'honey')
        : '';
  const tags = safe ? [] : (client.tags || []).slice(0, 3).map((tag) => `#${tag}`);
  const detailsHtml = `${detailsBlock(client.id, 'looking', 'Looking for', lookingForHtml(client))}
    ${
      client.must_haves?.length
        ? detailsBlock(
            client.id,
            'must',
            'Must-haves',
            `<ul class="crm-list">${client.must_haves.map((m) => `<li>${t(m)}</li>`).join('')}</ul>`,
          )
        : ''
    }`;

  return `<article class="crm-card crm-pk-client-card is-${bucket} is-collapsible${expanded ? ' is-expanded' : ''}" data-client-card-id="${escapeHtml(client.id)}" data-collapsible="1">
    <div class="crm-card-head crm-pk-client-head">
      ${avatar(client.full_name, avatarSrc(client))}
      <div class="crm-card-id crm-pk-client-id">
        <div class="crm-card-title-row">
          <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
          ${client.is_demo ? demoMark() : ''}
        </div>
        <div class="crm-pk-client-meta">
          <span class="crm-pk-role-pill">${t(client.client_role || 'Buyer')}</span>
          <span class="crm-pk-age${follow.status === 'overdue' ? ' is-late' : ''}">${escapeHtml(ageText)}</span>
          ${statusPill}
        </div>
        <div class="crm-badges crm-pk-stage-row">${stageSelect(client, `stage-select-${client.id}`, { pill: true })}</div>
      </div>
      <button type="button" class="crm-card-toggle" data-toggle-card="${escapeHtml(client.id)}" aria-expanded="${expanded}" aria-controls="${escapeHtml(moreId)}" aria-label="${expanded ? 'Hide' : 'Show'} details for ${escapeHtml(plainText(client.full_name))}"><span class="crm-card-chevron" aria-hidden="true"></span></button>
    </div>
    ${searchSummary ? `<div class="crm-pk-client-summary">${searchSummary}</div>` : ''}
    ${sellerStrip}
    ${nextTouch ? `<div class="crm-pk-inset crm-pk-inset-compact" data-next-touch-note="1"><strong>Next:</strong> ${t(nextTouch)}</div>` : ''}
    <div class="crm-actions crm-pk-client-actions">
      ${btn('Contact', `data-open-contact="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'contact' })}
      ${btn('Note', `data-open-profile="${escapeHtml(client.id)}" data-profile-tab="notes"`, { variant: 'soft', ico: 'note' })}
      ${btn('Log', `data-open-profile="${escapeHtml(client.id)}" data-profile-tab="logs"`, { variant: 'soft', ico: 'log' })}
      ${btn('More', `data-open-more="${escapeHtml(client.id)}"`, { variant: 'outline' })}
    </div>
    <div class="crm-card-more" id="${escapeHtml(moreId)}"${expanded ? '' : ' inert'}>
      <div class="crm-card-more-inner">
        <p class="crm-card-line">${t(metaLine)}</p>
        ${tags.length ? `<div class="crm-chips">${tags.map((c) => `<span class="crm-chip">${t(c)}</span>`).join('')}</div>` : ''}
        ${detailsHtml}
        <div class="crm-actions-row">${btn('Open profile', `data-open-profile="${escapeHtml(client.id)}"`, { variant: 'outline' })}</div>
      </div>
    </div>
  </article>`;
}

function renderPocketTodayView(state, todayStr, b, recent) {
  const spotlightClientId = b.overdue[0]?.client?.id || b.dueToday[0]?.client?.id || b.newLeads[0]?.client?.id || null;
  const section = (key, title, items) =>
    items.length
      ? `<section class="crm-section crm-pk-sec" id="crm-sec-${key}" aria-labelledby="crm-sec-${key}-h">
          <div class="crm-pk-sec-head">
            <h2 id="crm-sec-${key}-h" class="crm-pk-sec-title">${escapeHtml(title)}</h2>
            <span class="crm-pk-sec-count">${items.length}</span>
          </div>
          <div class="crm-pk-stack">
            ${items
              .map(({ client, reason }) => {
                const chip = b.chipsByClient.get(client.id) || '';
                return client.id === spotlightClientId
                  ? renderPocketSpotlightCard(client, state, todayStr, { bucket: key, reason, chip })
                  : renderPocketRowCard(client, state, todayStr, { bucket: key, reason, chip });
              })
              .join('')}
          </div>
        </section>`
      : '';

  return `
    <div class="crm-today-grid crm-pk-today">
      <div class="crm-today-main">
        ${section('overdue', 'Overdue', b.overdue)}
        ${section('due', 'Due today', b.dueToday)}
        ${section('new', 'New leads', b.newLeads)}
        ${b.total === 0 ? emptyState('empty-today', 'All caught up', btn('Add client', 'data-open-client-modal=""', { variant: 'primary', ico: 'add' })) : ''}
      </div>
      <aside class="crm-today-side" aria-label="Tours and key dates">
        <section class="crm-section crm-pk-sec" aria-labelledby="crm-sec-tours-h">
          <div class="crm-pk-sec-head">
            <h2 id="crm-sec-tours-h" class="crm-pk-sec-title">Recent tours</h2>
            <button type="button" class="crm-pk-link" data-open-new-showing="">Log tour</button>
          </div>
          ${
            recent.length
              ? `<ul class="crm-tour-list">${recent
                  .map((sh) => {
                    const c = state.clients.find((x) => x.id === sh.client_id);
                    return `<li class="crm-tour-row">
                      <div class="crm-tour-main">
                        ${sh.listing_slug ? `<a class="crm-addr-link" href="${escapeHtml(listingPageUrl(sh.listing_slug))}">${t(sh.property_address)}</a>` : `<span class="crm-addr-text">${t(sh.property_address)}</span>`}
                        <span class="crm-muted">${escapeHtml(formatDateReadable(sh.showing_date))}${c ? ` · ${t(getFriendlyFirstName(c.full_name))}` : ''}</span>
                      </div>
                      ${hearts(sh.rating)}
                    </li>`;
                  })
                  .join('')}</ul>`
              : `<div class="crm-pk-empty-mini">No tours logged yet</div>`
          }
        </section>
        ${
          b.keyDates.length
            ? `<section class="crm-section crm-pk-sec crm-side-keydates" id="crm-sec-keydates" aria-labelledby="crm-sec-keydates-h">
          <div class="crm-pk-sec-head">
            <h2 id="crm-sec-keydates-h" class="crm-pk-sec-title">Key dates · ${b.keyDates.length}</h2>
            <button type="button" class="crm-pk-link" data-nav-tab="keydates">Calendar</button>
          </div>
          <ul class="crm-kd-list">${b.keyDates
            .map(
              ({ client, kd, status, more }) => `<li class="crm-kd-row" data-client-card-id="${escapeHtml(client.id)}">
                <div class="crm-kd-main">
                  <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
                  <span class="crm-muted crm-small">${t(kd.label)} · ${escapeHtml(status.badgeLabel)}${more > 0 ? ` · +${more}` : ''}</span>
                </div>
                <button type="button" class="crm-pk-cal-pill" data-export-ics="${escapeHtml(kd.id)}">+ Cal</button>
              </li>`,
            )
            .join('')}</ul>
        </section>`
            : ''
        }
      </aside>
    </div>`;
}

function renderPocketPipelineCard(client, state, todayStr) {
  const follow = computeFollowUpStatus(client, todayStr);
  const stageMeta = STAGE_MAP[client.stage] || STAGE_MAP.lead;
  const stageLabel = roleKind(client.client_role) === 'both' ? stageMenuLabel(client.stage, true) : stageMeta.label;
  const lane = stagesForPipeline(pipelineOf(client.stage) || 'buyers');
  const idx = lane.findIndex((s) => s.key === client.stage);
  const nextStage = idx >= 0 && idx < lane.length - 1 ? lane[idx + 1] : null;
  const tourCount = state.showings.filter((s) => s.client_id === client.id).length;
  const search = pocketSearchSummary(client, { includeBeds: false });
  const nextTouch = pocketNextTouchText(client);
  const ageText = pocketAgeText(follow);

  return `<article class="crm-pk-pipe-card" data-client-card-id="${escapeHtml(client.id)}">
    <div class="crm-pk-spot-top">
      <span class="crm-pk-stage-pill">${escapeHtml(stageLabel)}</span>
      <span class="crm-pk-age${follow.status === 'overdue' ? ' is-late' : ''}">${escapeHtml(ageText)}</span>
    </div>
    <div class="crm-pk-pipe-id">
      ${avatar(client.full_name, avatarSrc(client))}
      <div class="crm-card-title-row">
        <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
        ${client.is_demo ? demoMark() : ''}
      </div>
    </div>
    ${
      search || tourCount || client.has_unread_lead
        ? `<div class="crm-pk-pipe-meta">
            ${search ? `<span class="crm-pk-card-sub">${search}</span>` : ''}
            ${tourCount ? `<span class="crm-pk-tour-pill">${escapeHtml(plural(tourCount, 'tour'))}</span>` : ''}
            ${client.has_unread_lead ? badge('New', 'teal-solid') : ''}
          </div>`
        : ''
    }
    ${nextTouch ? `<div class="crm-pk-inset crm-pk-inset-compact" data-next-touch-note="1"><strong>Next:</strong> ${t(nextTouch)}</div>` : ''}
    ${client.stage === 'closed' && client.purchased_address ? `<p class="crm-card-line crm-bought-line">${icon('today', 16)}${purchasedLink(client)}</p>` : ''}
    ${sellerListingStrip(client)}
    <div class="crm-pk-pipe-foot">
      <button type="button" class="crm-pk-mini-btn is-sage" data-open-contact="${escapeHtml(client.id)}"><span>Contact</span></button>
      <div class="crm-pk-pipe-right">
        ${nextStage ? `<button type="button" class="crm-pk-advance-btn" data-advance-stage="${escapeHtml(client.id)}" data-target-stage="${escapeHtml(nextStage.key)}">Advance to ${escapeHtml(nextStage.shortLabel)} →</button>` : ''}
        <button type="button" class="crm-pk-dot-more" data-open-more="${escapeHtml(client.id)}" aria-label="More options for ${escapeHtml(plainText(client.full_name))}">···</button>
      </div>
    </div>
  </article>`;
}

/* ---------- Bento Box helpers, Today, Clients & Pipeline cards ---------- */

function bentoStageTone(stageKey) {
  if (stageKey === 'touring' || stageKey === 'seller_active') return 'is-touring';
  if (stageKey === 'under_contract' || stageKey === 'seller_under_contract' || stageKey === 'closed' || stageKey === 'seller_closed') {
    return 'is-due';
  }
  if (stageKey === 'offer' || stageKey === 'listing_prep') return 'is-new';
  return 'is-neutral';
}

function bentoReasonTab(reason, bucket, stageLabel) {
  const tone = pocketReasonTone(reason, bucket);
  const reasonHtml = reason?.primary
    ? `<span class="crm-reason" data-reason-kind="${escapeHtml(reason.primary.kind)}" title="${escapeHtml(reason.all.map((r) => r.label).join(' | '))}"><span class="crm-reason-text">${t(reason.primary.label)}</span>${reason.more > 0 ? `<span class="crm-reason-more" aria-label="${reason.more} more">+${reason.more}</span>` : ''}</span>`
    : `<span>${escapeHtml(bucket === 'new' ? 'New lead' : bucket === 'overdue' ? 'Overdue' : 'Due today')}</span>`;
  return `<div class="crm-bn-tab ${tone}"><span class="crm-bn-dot" aria-hidden="true"></span>${reasonHtml}<span class="crm-bn-tab-sep" aria-hidden="true">·</span><span class="crm-bn-tab-stage">${escapeHtml(stageLabel)}</span></div>`;
}

function renderBentoFeaturedCard(client, state, todayStr, { bucket, reason, chip }) {
  const follow = computeFollowUpStatus(client, todayStr);
  const stageMeta = STAGE_MAP[client.stage] || STAGE_MAP.lead;
  const stageLabel = roleKind(client.client_role) === 'both' ? stageMenuLabel(client.stage, true) : stageMeta.label;
  const first = getFriendlyFirstName(client.full_name) || 'Client';
  const lastLine = client.last_contacted_at ? formatLastContactPhrase(follow) : 'Not contacted yet';
  const inset = pocketInsetSummary(client);
  const keyChip = chip?.label ? `<span class="crm-keychip">${icon(chip.icon || 'keydates', 15)}${t(chip.label)}</span>` : '';

  return `<article class="crm-bn-folder is-featured is-${bucket}" data-client-card-id="${escapeHtml(client.id)}">
    ${bentoReasonTab(reason, bucket, stageLabel)}
    <div class="crm-bn-body">
      <div class="crm-bn-feat-head">
        <div class="crm-bn-feat-id">
          <div class="crm-card-title-row">
            <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
            ${client.is_demo ? demoMark() : ''}
          </div>
          <div class="crm-bn-feat-sub${follow.status === 'overdue' ? ' is-late' : ''}">${escapeHtml(lastLine)}</div>
        </div>
        ${avatar(client.full_name, avatarSrc(client))}
      </div>
      ${keyChip ? `<div class="crm-bn-chip-row">${keyChip}</div>` : ''}
      ${inset ? `<div class="crm-bn-inset" data-next-touch-note="1">${inset}</div>` : ''}
      ${sellerListingStrip(client)}
      <div class="crm-bn-feat-actions">
        <button type="button" class="crm-bn-btn is-coral crm-bn-btn-grow" data-open-contact="${escapeHtml(client.id)}"><span>Text ${t(first)}</span></button>
        <button type="button" class="crm-bn-btn is-cream" data-quick-call="${escapeHtml(client.id)}" aria-label="Call ${escapeHtml(plainText(client.full_name))}" title="Call"><span>Call</span></button>
        <button type="button" class="crm-bn-btn is-cream crm-bn-btn-sq" data-snooze-client="${escapeHtml(client.id)}" data-snooze-days="3" aria-label="Snooze 3 days" title="Snooze 3 days"><span>3d</span></button>
        <button type="button" class="crm-bn-btn is-cream crm-bn-btn-sq" data-open-more="${escapeHtml(client.id)}" aria-label="More options for ${escapeHtml(plainText(client.full_name))}" title="More"><span>···</span></button>
      </div>
    </div>
  </article>`;
}

function renderBentoCompactCard(client, state, todayStr, { bucket, reason, chip }) {
  const follow = computeFollowUpStatus(client, todayStr);
  const stageMeta = STAGE_MAP[client.stage] || STAGE_MAP.lead;
  const stageLabel = roleKind(client.client_role) === 'both' ? stageMenuLabel(client.stage, true) : stageMeta.label;
  const nextTouch = pocketNextTouchText(client);
  const ageText = pocketAgeText(follow, bucket);
  const search = pocketSearchSummary(client, { includeBeds: false });
  const subParts = [escapeHtml(ageText)];
  if (search) subParts.push(search);
  const keyChip = chip?.label ? `<span class="crm-keychip">${icon(chip.icon || 'keydates', 15)}${t(chip.label)}</span>` : '';
  const ctaLabel = bucket === 'new' ? 'Say hi' : 'Text';
  const ctaClass = bucket === 'new' ? 'crm-bn-btn is-coral' : 'crm-bn-btn is-mint';

  return `<article class="crm-bn-folder is-compact is-${bucket}" data-client-card-id="${escapeHtml(client.id)}">
    ${bentoReasonTab(reason, bucket, stageLabel)}
    <div class="crm-bn-body">
      <div class="crm-bn-row">
        ${avatar(client.full_name, avatarSrc(client))}
        <div class="crm-bn-row-main">
          <div class="crm-card-title-row">
            <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
            ${client.is_demo ? demoMark() : ''}
          </div>
          <div class="crm-bn-row-sub">${subParts.join(' \u00B7 ')}</div>
        </div>
        <div class="crm-bn-row-actions">
          <button type="button" class="${ctaClass}" data-open-contact="${escapeHtml(client.id)}"><span>${ctaLabel}</span></button>
          <button type="button" class="crm-bn-btn is-cream crm-bn-btn-sq" data-open-more="${escapeHtml(client.id)}" aria-label="More options for ${escapeHtml(plainText(client.full_name))}"><span>···</span></button>
        </div>
      </div>
      ${keyChip ? `<div class="crm-bn-chip-row">${keyChip}</div>` : ''}
      ${nextTouch ? `<div class="crm-bn-inset crm-bn-inset-compact" data-next-touch-note="1"><strong>Next:</strong> ${t(nextTouch)}</div>` : ''}
      ${sellerListingStrip(client)}
    </div>
  </article>`;
}

function renderBentoTodayView(state, todayStr, b, recent) {
  const dueClientsCount = b.overdue.length + b.dueToday.length + b.newLeads.length;
  const featuredClientId = b.overdue[0]?.client?.id || b.dueToday[0]?.client?.id || b.newLeads[0]?.client?.id || null;
  const section = (key, title, items) =>
    items.length
      ? `<section class="crm-section crm-bn-sec" id="crm-sec-${key}" aria-labelledby="crm-sec-${key}-h">
          <div class="crm-bn-sec-head">
            <h2 id="crm-sec-${key}-h" class="crm-bn-sec-title">${escapeHtml(title)}</h2>
            <span class="crm-bn-sec-count">${items.length}</span>
          </div>
          <div class="crm-bn-stack">
            ${items
              .map(({ client, reason }) => {
                const chip = b.chipsByClient.get(client.id) || '';
                return client.id === featuredClientId
                  ? renderBentoFeaturedCard(client, state, todayStr, { bucket: key, reason, chip })
                  : renderBentoCompactCard(client, state, todayStr, { bucket: key, reason, chip });
              })
              .join('')}
          </div>
        </section>`
      : '';

  return `
    <div class="crm-bn-grid" role="region" aria-label="Today summary">
      <div class="crm-bn-tile-navy">
        <span class="crm-bn-tile-kicker">Reach out today</span>
        <div class="crm-bn-tile-metric">
          <strong class="crm-bn-tile-num">${dueClientsCount}</strong>
          <span class="crm-bn-tile-unit">${dueClientsCount === 1 ? 'client due' : 'clients due'}</span>
        </div>
      </div>
      <div class="crm-bn-tile-stack">
        <button type="button" class="crm-bn-tile crm-bn-tile-blush" data-scroll-section="crm-sec-new">
          <span>${escapeHtml(plural(b.newLeads.length, 'New Lead'))}</span>
        </button>
        <button type="button" class="crm-bn-tile crm-bn-tile-mint" data-nav-tab="keydates">
          <span>${escapeHtml(plural(b.keyDates.length, 'Key Date'))}</span>
        </button>
      </div>
    </div>
    <div class="crm-today-grid crm-bn-today">
      <div class="crm-today-main">
        ${section('overdue', 'Overdue', b.overdue)}
        ${section('due', 'Due today', b.dueToday)}
        ${section('new', 'New leads', b.newLeads)}
        ${b.total === 0 ? emptyState('empty-today', 'All caught up', btn('Add client', 'data-open-client-modal=""', { variant: 'primary', ico: 'add' })) : ''}
      </div>
      <aside class="crm-today-side" aria-label="Tours and key dates">
        <section class="crm-section crm-bn-sec" aria-labelledby="crm-sec-tours-h">
          <div class="crm-bn-folder crm-bn-side-folder">
            <div class="crm-bn-folder-top">
              <h2 id="crm-sec-tours-h" class="crm-bn-tab is-neutral">Recent tours</h2>
              <button type="button" class="crm-bn-link" data-open-new-showing="">Log tour</button>
            </div>
            <div class="crm-bn-body crm-bn-side-body">
              ${
                recent.length
                  ? `<ul class="crm-tour-list">${recent
                      .map((sh) => {
                        const c = state.clients.find((x) => x.id === sh.client_id);
                        return `<li class="crm-tour-row">
                          <div class="crm-tour-main">
                            ${sh.listing_slug ? `<a class="crm-addr-link" href="${escapeHtml(listingPageUrl(sh.listing_slug))}">${t(sh.property_address)}</a>` : `<span class="crm-addr-text">${t(sh.property_address)}</span>`}
                            <span class="crm-muted">${escapeHtml(formatDateReadable(sh.showing_date))}${c ? ` · ${t(getFriendlyFirstName(c.full_name))}` : ''}</span>
                          </div>
                          ${hearts(sh.rating)}
                        </li>`;
                      })
                      .join('')}</ul>`
                  : `<div class="crm-bn-empty-mini">No tours logged yet</div>`
              }
            </div>
          </div>
        </section>
        ${
          b.keyDates.length
            ? `<section class="crm-section crm-bn-sec crm-side-keydates" id="crm-sec-keydates" aria-labelledby="crm-sec-keydates-h">
          <div class="crm-bn-folder crm-bn-side-folder">
            <div class="crm-bn-folder-top">
              <h2 id="crm-sec-keydates-h" class="crm-bn-tab is-keydate">Key dates · ${b.keyDates.length}</h2>
              <button type="button" class="crm-bn-link" data-nav-tab="keydates">Calendar</button>
            </div>
            <div class="crm-bn-body crm-bn-side-body">
              <ul class="crm-kd-list">${b.keyDates
                .map(
                  ({ client, kd, status, more }) => `<li class="crm-kd-row" data-client-card-id="${escapeHtml(client.id)}">
                    <div class="crm-kd-main">
                      <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
                      <span class="crm-muted crm-small">${t(kd.label)} · ${escapeHtml(status.badgeLabel)}${more > 0 ? ` · +${more}` : ''}</span>
                    </div>
                    <button type="button" class="crm-bn-btn is-butter crm-bn-cal-btn" data-export-ics="${escapeHtml(kd.id)}"><span>+ Cal</span></button>
                  </li>`,
                )
                .join('')}</ul>
            </div>
          </div>
        </section>`
            : ''
        }
      </aside>
    </div>`;
}

function renderBentoClientCard(client, state, todayStr, { bucket = 'plain' } = {}) {
  const follow = computeFollowUpStatus(client, todayStr);
  const safe = state.client_safe_view;
  const everContacted = Boolean(client.last_contacted_at);
  const expanded = Boolean(ctx.ui?.expandedCards?.has(client.id));
  const moreId = `card-more-${client.id}`;
  const ageText = pocketAgeText(follow, !everContacted ? 'new' : '');
  const nextTouch = pocketNextTouchText(client);
  const searchSummary = roleKind(client.client_role) === 'seller' ? '' : pocketSearchSummary(client);
  const sellerStrip = sellerListingStrip(client);
  const metaLine = everContacted
    ? follow.lastContactedLabel
    : client.source_label
      ? `New lead from ${plain1(client.source_label)}`
      : 'New lead';
  const tabTone =
    follow.status === 'overdue'
      ? 'is-overdue'
      : client.has_unread_lead || !everContacted
        ? 'is-new'
        : follow.status === 'due_today'
          ? 'is-due'
          : 'is-neutral';
  const tabStatus = client.has_unread_lead
    ? 'New'
    : follow.status === 'overdue'
      ? follow.urgencyLabel
      : follow.status === 'due_today' && everContacted
        ? 'Due today'
        : ageText;
  const tags = safe ? [] : (client.tags || []).slice(0, 3).map((tag) => `#${tag}`);
  const detailsHtml = `${detailsBlock(client.id, 'looking', 'Looking for', lookingForHtml(client))}
    ${
      client.must_haves?.length
        ? detailsBlock(
            client.id,
            'must',
            'Must-haves',
            `<ul class="crm-list">${client.must_haves.map((m) => `<li>${t(m)}</li>`).join('')}</ul>`,
          )
        : ''
    }`;

  return `<article class="crm-card crm-bn-folder crm-bn-client-card is-${bucket} is-collapsible${expanded ? ' is-expanded' : ''}" data-client-card-id="${escapeHtml(client.id)}" data-collapsible="1">
    <div class="crm-bn-tab ${tabTone}">
      <span class="crm-bn-dot" aria-hidden="true"></span>
      <span>${t(client.client_role || 'Buyer')}</span>
      <span class="crm-bn-tab-sep" aria-hidden="true">·</span>
      <span>${escapeHtml(tabStatus)}</span>
    </div>
    <div class="crm-bn-body">
      <div class="crm-card-head crm-bn-client-head">
        ${avatar(client.full_name, avatarSrc(client))}
        <div class="crm-card-id crm-bn-client-id">
          <div class="crm-card-title-row">
            <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
            ${client.is_demo ? demoMark() : ''}
          </div>
          <div class="crm-bn-client-meta">
            <span class="crm-bn-age${follow.status === 'overdue' ? ' is-late' : ''}">${escapeHtml(ageText)}</span>
          </div>
          <div class="crm-badges crm-bn-stage-row">${stageSelect(client, `stage-select-${client.id}`, { pill: true })}</div>
        </div>
        <button type="button" class="crm-card-toggle" data-toggle-card="${escapeHtml(client.id)}" aria-expanded="${expanded}" aria-controls="${escapeHtml(moreId)}" aria-label="${expanded ? 'Hide' : 'Show'} details for ${escapeHtml(plainText(client.full_name))}"><span class="crm-card-chevron" aria-hidden="true"></span></button>
      </div>
      ${searchSummary ? `<div class="crm-bn-client-summary">${searchSummary}</div>` : ''}
      ${sellerStrip}
      ${nextTouch ? `<div class="crm-bn-inset crm-bn-inset-compact" data-next-touch-note="1"><strong>Next:</strong> ${t(nextTouch)}</div>` : ''}
      <div class="crm-actions crm-bn-client-actions">
        ${btn('Contact', `data-open-contact="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'contact' })}
        ${btn('Note', `data-open-profile="${escapeHtml(client.id)}" data-profile-tab="notes"`, { variant: 'soft', ico: 'note' })}
        ${btn('Log', `data-open-profile="${escapeHtml(client.id)}" data-profile-tab="logs"`, { variant: 'soft', ico: 'log' })}
        ${btn('More', `data-open-more="${escapeHtml(client.id)}"`, { variant: 'outline' })}
      </div>
      <div class="crm-card-more" id="${escapeHtml(moreId)}"${expanded ? '' : ' inert'}>
        <div class="crm-card-more-inner">
          <p class="crm-card-line">${t(metaLine)}</p>
          ${tags.length ? `<div class="crm-chips">${tags.map((c) => `<span class="crm-chip">${t(c)}</span>`).join('')}</div>` : ''}
          ${detailsHtml}
          <div class="crm-actions-row">${btn('Open profile', `data-open-profile="${escapeHtml(client.id)}"`, { variant: 'outline' })}</div>
        </div>
      </div>
    </div>
  </article>`;
}

function renderBentoPipelineCard(client, state, todayStr) {
  const follow = computeFollowUpStatus(client, todayStr);
  const stageMeta = STAGE_MAP[client.stage] || STAGE_MAP.lead;
  const stageLabel = roleKind(client.client_role) === 'both' ? stageMenuLabel(client.stage, true) : stageMeta.label;
  const lane = stagesForPipeline(pipelineOf(client.stage) || 'buyers');
  const idx = lane.findIndex((s) => s.key === client.stage);
  const nextStage = idx >= 0 && idx < lane.length - 1 ? lane[idx + 1] : null;
  const tourCount = state.showings.filter((s) => s.client_id === client.id).length;
  const search = pocketSearchSummary(client, { includeBeds: false });
  const nextTouch = pocketNextTouchText(client);
  const ageText = pocketAgeText(follow);
  const tabTone = follow.status === 'overdue' ? 'is-overdue' : bentoStageTone(client.stage);

  return `<article class="crm-bn-folder crm-bn-pipe-card" data-client-card-id="${escapeHtml(client.id)}">
    <div class="crm-bn-tab ${tabTone}">
      <span class="crm-bn-dot" aria-hidden="true"></span>
      <span>${escapeHtml(stageLabel)}</span>
      <span class="crm-bn-tab-sep" aria-hidden="true">·</span>
      <span>${escapeHtml(ageText)}</span>
    </div>
    <div class="crm-bn-body">
      <div class="crm-bn-pipe-top">
        ${avatar(client.full_name, avatarSrc(client))}
        <div class="crm-card-title-row">
          <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
          ${client.is_demo ? demoMark() : ''}
        </div>
      </div>
      ${
        search || tourCount || client.has_unread_lead
          ? `<div class="crm-bn-pipe-meta">
              ${search ? `<span class="crm-bn-row-sub">${search}</span>` : ''}
              ${tourCount ? `<span class="crm-bn-tour-pill">${escapeHtml(plural(tourCount, 'tour'))}</span>` : ''}
              ${client.has_unread_lead ? badge('New', 'teal-solid') : ''}
            </div>`
          : ''
      }
      ${nextTouch ? `<div class="crm-bn-inset crm-bn-inset-compact" data-next-touch-note="1"><strong>Next:</strong> ${t(nextTouch)}</div>` : ''}
      ${client.stage === 'closed' && client.purchased_address ? `<p class="crm-card-line crm-bought-line">${icon('today', 16)}${purchasedLink(client)}</p>` : ''}
      ${sellerListingStrip(client)}
      <div class="crm-bn-pipe-foot">
        <button type="button" class="crm-bn-btn is-coral" data-open-contact="${escapeHtml(client.id)}"><span>Contact</span></button>
        <div class="crm-bn-pipe-right">
          ${nextStage ? `<button type="button" class="crm-bn-btn is-cream crm-bn-advance-btn" data-advance-stage="${escapeHtml(client.id)}" data-target-stage="${escapeHtml(nextStage.key)}"><span>Move to ${escapeHtml(nextStage.shortLabel)} →</span></button>` : ''}
          <button type="button" class="crm-bn-btn is-cream crm-bn-btn-sq" data-open-more="${escapeHtml(client.id)}" aria-label="More options for ${escapeHtml(plainText(client.full_name))}"><span>···</span></button>
        </div>
      </div>
    </div>
  </article>`;
}

function renderNotifPromptBanner(state) {
  const push = getPushStatus();
  if (!push.native || push.permission === 'granted' || ctx.ui?.notifBannerDismissed) return '';
  const prefs = normalizeNotificationPrefs(state?.notification_prefs);
  if (!prefs.push_enabled) return '';
  const blocked = push.permission === 'denied';
  return `<div class="crm-notif-banner${blocked ? ' is-blocked' : ''}" id="crm-today-notif-banner" role="region" aria-label="Enable notifications">
    <div class="crm-notif-banner-copy">
      <strong>${blocked ? 'Notifications are blocked' : 'Turn on follow-up reminders?'}</strong>
      <span>${blocked ? 'Allow in Phone Settings → Apps → Homeward → Notifications.' : 'Get a gentle nudge when clients are due or key dates come up.'}</span>
    </div>
    <div class="crm-notif-banner-actions">
      ${
        blocked
          ? `<button type="button" id="btn-today-notif-settings" class="crm-btn crm-btn-primary crm-btn-sm"><span>${push.canOpenSettings ? 'Open settings' : 'How to enable'}</span></button>`
          : `<button type="button" id="btn-today-notif-enable" class="crm-btn crm-btn-primary crm-btn-sm"><span>Turn on</span></button>`
      }
      <button type="button" id="btn-dismiss-notif-banner" class="crm-notif-banner-dismiss" aria-label="Dismiss notification reminder">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>
      </button>
    </div>
  </div>`;
}

export function renderTodayView(state, todayStr) {
  const filtered = getFilteredClients(state, todayStr);
  const b = buildTodayBuckets(state, todayStr, filtered);
  const notifBanner = renderNotifPromptBanner(state);

  const recent = [...state.showings]
    .filter((s) => {
      const c = state.clients.find((x) => x.id === s.client_id);
      return c && c.stage !== 'lost_archived';
    })
    .sort((a, b2) => String(b2.showing_date).localeCompare(String(a.showing_date)))
    .slice(0, 4);

  if (isPocket()) {
    return `${notifBanner}${renderPocketTodayView(state, todayStr, b, recent)}`;
  }
  if (isBento()) {
    return `${notifBanner}${renderBentoTodayView(state, todayStr, b, recent)}`;
  }

  const tile = (key, label, n, tone) =>
    `<button type="button" class="crm-tile crm-tile-${tone}" data-scroll-to="crm-sec-${key}"><span class="crm-tile-num">${n}</span><span class="crm-tile-label">${escapeHtml(label)}</span></button>`;

  const section = (key, title, items, cardHtml, extra = '') =>
    items.length
      ? `<section class="crm-section" id="crm-sec-${key}" aria-labelledby="crm-sec-${key}-h">
          ${sectionHead(`crm-sec-${key}`, title, items.length, extra)}
          <div class="crm-card-list">${items.map(cardHtml).join('')}</div>
        </section>`
      : '';

  return `
    ${notifBanner}
    <section class="crm-hero" aria-label="Today">
      <div class="crm-hero-copy">
        <h1 class="crm-h1">Good <em>${greetingWord()}</em>${profileFirstName() ? `, ${escapeHtml(profileFirstName())}` : ''}</h1>
        <p class="crm-hero-sub">${escapeHtml(todaySummary(b))}</p>
      </div>
      <div class="crm-hero-art">${art('hero-house', 150)}</div>
    </section>
    <div class="crm-tiles" role="group" aria-label="Today at a glance">
      ${tile('overdue', 'Overdue', b.overdue.length, 'terra')}
      ${tile('due', 'Due today', b.dueToday.length, 'honey')}
      ${tile('new', 'New leads', b.newLeads.length, 'teal')}
      ${tile('keydates', 'Key dates', b.keyDates.length, 'gold')}
    </div>
    <div class="crm-today-grid">
      <div class="crm-today-main">
        ${section('overdue', 'Overdue', b.overdue, ({ client, reason }) => renderClientCard(client, state, todayStr, { bucket: 'overdue', reason, chip: b.chipsByClient.get(client.id) || '' }))}
        ${section('due', 'Due today', b.dueToday, ({ client, reason }) => renderClientCard(client, state, todayStr, { bucket: 'due', reason, chip: b.chipsByClient.get(client.id) || '' }))}
        ${section('new', 'New leads', b.newLeads, ({ client, reason }) => renderClientCard(client, state, todayStr, { bucket: 'new', reason, chip: b.chipsByClient.get(client.id) || '' }))}
        ${b.total === 0 ? emptyState('empty-today', 'All caught up', btn('Add client', 'data-open-client-modal=""', { variant: 'primary', ico: 'add' })) : ''}
      </div>
      <aside class="crm-today-side" aria-label="Tours and key dates">
        <section class="crm-section" aria-labelledby="crm-sec-tours-h">
          ${sectionHead('crm-sec-tours', 'Recent tours', null, btn('Log tour', 'data-open-new-showing=""', { variant: 'ghost', ico: 'showings' }))}
          ${
            recent.length
              ? `<ul class="crm-tour-list">${recent
                  .map((sh) => {
                    const c = state.clients.find((x) => x.id === sh.client_id);
                    return `<li class="crm-tour-row">
                      <div class="crm-tour-main">
                        ${sh.listing_slug ? `<a class="crm-addr-link" href="${escapeHtml(listingPageUrl(sh.listing_slug))}">${t(sh.property_address)}</a>` : `<span class="crm-addr-text">${t(sh.property_address)}</span>`}
                        <span class="crm-muted">${escapeHtml(formatDateReadable(sh.showing_date))}${c ? ` · ${t(getFriendlyFirstName(c.full_name))}` : ''}</span>
                      </div>
                      ${hearts(sh.rating)}
                    </li>`;
                  })
                  .join('')}</ul>`
              : emptyState('empty-today', 'No tours yet')
          }
        </section>
        ${
          b.keyDates.length
            ? `<section class="crm-section crm-side-keydates" id="crm-sec-keydates" aria-labelledby="crm-sec-keydates-h">
          ${sectionHead('crm-sec-keydates', 'Key dates', b.keyDates.length, btn('Calendar', 'data-nav-tab="keydates"', { variant: 'ghost' }))}
          <ul class="crm-kd-list">${b.keyDates.map((item) => renderKeyDateRow(item)).join('')}</ul>
        </section>`
            : ''
        }
      </aside>
    </div>`;
}

/* ---------- Pipeline ---------- */

function renderKanbanCard(client, todayStr, state) {
  const follow = computeFollowUpStatus(client, todayStr);
  const priceText = formatPriceRange(client.min_price, client.max_price);
  const everContacted = Boolean(client.last_contacted_at);
  const bucketTone =
    follow.status === 'overdue' ? 'overdue' : follow.status === 'due_today' ? 'due' : 'plain';

  if (isPocket()) {
    const lane = stagesForPipeline(pipelineOf(client.stage) || 'buyers');
    const idx = lane.findIndex((s) => s.key === client.stage);
    const nextStage = idx >= 0 && idx < lane.length - 1 ? lane[idx + 1] : null;
    const tourCount = state.showings.filter((s) => s.client_id === client.id).length;
    const search = pocketSearchSummary(client, { includeBeds: false }) || `${t(areaLabel() || 'Any area')} \u00B7 ${t(priceText)}`;
    const nextTouch = pocketNextTouchText(client);
    const ageText = pocketAgeText(follow);

    return `<article class="crm-card crm-kcard is-${bucketTone} is-pocket" draggable="true" data-kanban-client-id="${escapeHtml(client.id)}" data-client-card-id="${escapeHtml(client.id)}">
      <div class="crm-pk-kcard-top">
        <div class="crm-pk-pipe-id">
          ${avatar(client.full_name, avatarSrc(client))}
          <div class="crm-card-title-row">
            <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
            ${client.is_demo ? demoMark() : ''}
          </div>
        </div>
        <span class="crm-pk-age${follow.status === 'overdue' ? ' is-late' : ''}">${escapeHtml(ageText)}</span>
      </div>
      <div class="crm-pk-kcard-meta">
        <span class="crm-pk-card-sub">${search}</span>
        ${tourCount ? `<span class="crm-pk-tour-pill">${escapeHtml(plural(tourCount, 'tour'))}</span>` : ''}
        ${follow.status === 'overdue' ? badge(follow.urgencyLabel, 'terra') : follow.status === 'due_today' && everContacted ? badge('Due today', 'honey') : ''}
        ${client.has_unread_lead ? badge('New', 'teal-solid') : ''}
      </div>
      ${nextTouch ? `<div class="crm-pk-inset crm-pk-inset-compact" data-next-touch-note="1"><strong>Next:</strong> ${t(nextTouch)}</div>` : ''}
      ${client.stage === 'closed' && client.purchased_address ? `<p class="crm-card-line crm-bought-line">${icon('today', 16)}${purchasedLink(client)}</p>` : ''}
      ${sellerListingStrip(client)}
      ${stageSelect(client, `kanban-stage-${client.id}`)}
      <div class="crm-pk-kcard-foot">
        <button type="button" class="crm-pk-mini-btn is-sage" data-open-contact="${escapeHtml(client.id)}"><span>Contact</span></button>
        ${nextStage ? `<button type="button" class="crm-pk-advance-btn" data-advance-stage="${escapeHtml(client.id)}" data-target-stage="${escapeHtml(nextStage.key)}">Advance to ${escapeHtml(nextStage.shortLabel)} →</button>` : ''}
        <button type="button" class="crm-pk-dot-more" data-open-more="${escapeHtml(client.id)}" aria-label="More options for ${escapeHtml(plainText(client.full_name))}">···</button>
      </div>
    </article>`;
  }

  if (isBento()) {
    const lane = stagesForPipeline(pipelineOf(client.stage) || 'buyers');
    const idx = lane.findIndex((s) => s.key === client.stage);
    const nextStage = idx >= 0 && idx < lane.length - 1 ? lane[idx + 1] : null;
    const tourCount = state.showings.filter((s) => s.client_id === client.id).length;
    const search = pocketSearchSummary(client, { includeBeds: false }) || `${t(areaLabel() || 'Any area')} \u00B7 ${t(priceText)}`;
    const nextTouch = pocketNextTouchText(client);
    const ageText = pocketAgeText(follow);

    return `<article class="crm-card crm-kcard is-${bucketTone} is-bento" draggable="true" data-kanban-client-id="${escapeHtml(client.id)}" data-client-card-id="${escapeHtml(client.id)}">
      <div class="crm-bn-kcard-top">
        <div class="crm-bn-kcard-id">
          ${avatar(client.full_name, avatarSrc(client))}
          <div class="crm-card-title-row">
            <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
            ${client.is_demo ? demoMark() : ''}
          </div>
        </div>
        <div class="crm-bn-kcard-sub-row">
          <span class="crm-bn-age${follow.status === 'overdue' ? ' is-late' : ''}">${escapeHtml(ageText)}</span>
          ${tourCount ? `<span class="crm-bn-tour-pill">${escapeHtml(plural(tourCount, 'tour'))}</span>` : ''}
          ${follow.status === 'overdue' ? badge(follow.urgencyLabel, 'terra') : follow.status === 'due_today' && everContacted ? badge('Due today', 'honey') : ''}
          ${client.has_unread_lead ? badge('New', 'teal-solid') : ''}
        </div>
      </div>
      <div class="crm-bn-kcard-search">${search}</div>
      ${nextTouch ? `<div class="crm-bn-inset crm-bn-inset-compact" data-next-touch-note="1"><strong>Next:</strong> ${t(nextTouch)}</div>` : ''}
      ${client.stage === 'closed' && client.purchased_address ? `<p class="crm-card-line crm-bought-line">${icon('today', 16)}${purchasedLink(client)}</p>` : ''}
      ${sellerListingStrip(client)}
      ${stageSelect(client, `kanban-stage-${client.id}`)}
      <div class="crm-bn-kcard-foot">
        <button type="button" class="crm-bn-btn is-coral" data-open-contact="${escapeHtml(client.id)}"><span>Contact</span></button>
        ${nextStage ? `<button type="button" class="crm-bn-btn is-cream crm-bn-advance-btn" data-advance-stage="${escapeHtml(client.id)}" data-target-stage="${escapeHtml(nextStage.key)}"><span>Move to ${escapeHtml(nextStage.shortLabel)} →</span></button>` : ''}
        <button type="button" class="crm-bn-btn is-cream crm-bn-btn-sq" data-open-more="${escapeHtml(client.id)}" aria-label="More options for ${escapeHtml(plainText(client.full_name))}"><span>···</span></button>
      </div>
    </article>`;
  }

  return `<article class="crm-card crm-kcard is-${bucketTone}" draggable="true" data-kanban-client-id="${escapeHtml(client.id)}" data-client-card-id="${escapeHtml(client.id)}">
    <div class="crm-card-title-row">
      ${avatar(client.full_name, avatarSrc(client))}
      <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
      ${client.is_demo ? demoMark() : ''}
    </div>
    <div class="crm-badges">
      ${follow.status === 'overdue' ? badge(follow.urgencyLabel, 'terra') : follow.status === 'due_today' && everContacted ? badge('Due today', 'honey') : ''}
      ${client.has_unread_lead ? badge('New', 'teal-solid') : ''}
    </div>
    <p class="crm-card-line">${t(everContacted ? follow.lastContactedLabel : 'Not contacted yet')}</p>
    <p class="crm-card-line crm-muted">${t((client.areas || []).slice(0, 2).join(', ') || areaLabel() || 'Any area')} · ${t(priceText)}</p>
    ${client.stage === 'closed' && client.purchased_address ? `<p class="crm-card-line crm-bought-line">${icon('today', 16)}${purchasedLink(client)}</p>` : ''}
    ${sellerListingStrip(client)}
    ${stageSelect(client, `kanban-stage-${client.id}`)}
    <div class="crm-actions crm-actions-stack">
      ${btn('Contact', `data-open-contact="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'contact' })}
      <div class="crm-actions-pair">
        ${btn('Open', `data-open-profile="${escapeHtml(client.id)}"`, { variant: 'outline' })}
        ${btn('More', `data-open-more="${escapeHtml(client.id)}"`, { variant: 'outline' })}
      </div>
    </div>
  </article>`;
}

export function renderPipelineView(state, todayStr) {
  const ui = ctx.ui;
  const filtered = getFilteredClients(state, todayStr);
  const byStage = Object.fromEntries(ACTIVE_STAGE_KEYS.map((k) => [k, []]));
  for (const c of filtered) if (byStage[c.stage]) byStage[c.stage].push(c);
  for (const k of ACTIVE_STAGE_KEYS) {
    byStage[k].sort(
      (a, b) =>
        computeFollowUpStatus(b, todayStr).sortWeight - computeFollowUpStatus(a, todayStr).sortWeight,
    );
  }

  // Which pipeline: Buyers or Sellers. Filtering by one stage jumps to the pipeline it belongs to.
  if (ui.filterStage !== 'all' && pipelineOf(ui.filterStage)) ui.pipelineTab = pipelineOf(ui.filterStage);
  if (!PIPELINES.some((p) => p.key === ui.pipelineTab)) ui.pipelineTab = 'buyers';
  const stages = stagesForPipeline(ui.pipelineTab);
  const pipelineCount = (key) => stagesForPipeline(key).reduce((n, s) => n + byStage[s.key].length, 0);

  const visible =
    ui.filterStage !== 'all' && ACTIVE_STAGE_KEYS.includes(ui.filterStage)
      ? stages.filter((s) => s.key === ui.filterStage)
      : stages;
  if (!stages.some((s) => s.key === ui.mobilePipelineStage)) ui.mobilePipelineStage = stages[0].key;
  const mobileClients = byStage[ui.mobilePipelineStage] || [];

  return `
    <section aria-labelledby="pipe-h">
      <div class="crm-view-head">
        <h1 id="pipe-h" class="crm-h1">Pipeline</h1>
        ${btn('Add', 'data-open-client-modal=""', { variant: 'primary', ico: 'add' })}
      </div>

      <div class="crm-pipe-switch" role="tablist" aria-label="Pipeline">
        ${PIPELINES.map(
          (p) => `<button type="button" role="tab" aria-selected="${ui.pipelineTab === p.key}"
            class="crm-pipe-tab ${ui.pipelineTab === p.key ? 'is-active' : ''}" data-pipeline-tab="${escapeHtml(p.key)}">
            <span>${escapeHtml(p.label)}</span><span class="crm-count" data-pipeline-count="${escapeHtml(p.key)}">${pipelineCount(p.key)}</span>
          </button>`,
        ).join('')}
      </div>

      <div class="crm-stage-tabs" role="tablist" aria-label="Stages">
        ${stages
          .map(
            (s) => `<button type="button" role="tab" aria-selected="${ui.mobilePipelineStage === s.key}"
            class="crm-stage-tab ${ui.mobilePipelineStage === s.key ? 'is-active' : ''}" data-mobile-stage-tab="${escapeHtml(s.key)}">
            <span>${escapeHtml(s.shortLabel)}</span><span class="crm-count" data-stage-count="${escapeHtml(s.key)}">${byStage[s.key].length}</span>
          </button>`,
          )
          .join('')}
      </div>

      <div class="crm-mobile-pipeline-list">
        ${
          mobileClients.length
            ? mobileClients
                .map((c) =>
                  isPocket()
                    ? renderPocketPipelineCard(c, state, todayStr)
                    : isBento()
                      ? renderBentoPipelineCard(c, state, todayStr)
                      : renderClientCard(c, state, todayStr, { stepper: true, bucket: bucketOf(c, todayStr) }),
                )
                .join('')
            : emptyState('empty-pipeline', `No ${STAGE_MAP[ui.mobilePipelineStage]?.label || 'clients'}`)
        }
      </div>

      <div class="crm-kanban" role="region" aria-label="Pipeline board" style="--cols:${visible.length}">
        ${visible
          .map(
            (stage) => `<div class="crm-kcol" data-kanban-col="${escapeHtml(stage.key)}">
              <div class="crm-kcol-head">
                <span class="crm-kcol-title">${icon(stage.icon, 22)}<span>${escapeHtml(stage.label)}</span></span>
                <span class="crm-count" data-stage-count="${escapeHtml(stage.key)}">${byStage[stage.key].length}</span>
              </div>
              ${
                byStage[stage.key].length
                  ? byStage[stage.key].map((c) => renderKanbanCard(c, todayStr, state)).join('')
                  : '<div class="crm-kcol-empty">Drop here</div>'
              }
            </div>`,
          )
          .join('')}
      </div>
    </section>`;
}

function bucketOf(client, todayStr) {
  const f = computeFollowUpStatus(client, todayStr);
  if (f.status === 'overdue') return 'overdue';
  if (f.status === 'due_today') return client.last_contacted_at ? 'due' : 'new';
  return 'plain';
}

/* ---------- Clients ---------- */

export function renderClientsView(state, todayStr) {
  const sortKey = ctx.ui?.sort || 'followup';
  const filtered = sortClients(getFilteredClients(state, todayStr), sortKey, state, todayStr);
  const activeTotal = state.clients.filter((c) => c.stage !== 'lost_archived').length;
  const archivedTotal = state.clients.length - activeTotal;
  return `
    <section aria-labelledby="clients-h">
      <div class="crm-view-head">
        <h1 id="clients-h" class="crm-h1">Clients<span class="crm-count" id="clients-count">${filtered.length} of ${activeTotal}</span></h1>
        <div class="crm-inline">
          ${isPocket() || isBento() ? `<button type="button" class="crm-btn crm-btn-outline crm-btn-sm" data-nav-tab="archived"><span>Archived (${archivedTotal})</span></button>` : ''}
          ${btn('Add', 'data-open-client-modal=""', { variant: 'primary', ico: 'add' })}
        </div>
      </div>
      <div class="crm-sortbar">
        <label for="crm-sort" class="crm-label">Sort</label>
        <select id="crm-sort" class="crm-select" aria-label="Sort clients">
          ${SORT_OPTIONS.map((o) => `<option value="${o.key}"${o.key === sortKey ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
        </select>
      </div>
      ${
        filtered.length
          ? `<div class="crm-card-list crm-card-grid">${filtered
              .map((c) =>
                isPocket()
                  ? renderPocketClientCard(c, state, todayStr, { bucket: bucketOf(c, todayStr) })
                  : isBento()
                    ? renderBentoClientCard(c, state, todayStr, { bucket: bucketOf(c, todayStr) })
                    : renderClientCard(c, state, todayStr, { collapsible: true, bucket: bucketOf(c, todayStr) }),
              )
              .join('')}</div>`
          : emptyState(
              'empty-pipeline',
              'No clients',
              `<div class="crm-actions-row">${btn('Add', 'data-open-client-modal=""', { variant: 'primary', ico: 'add' })}${btn('Reset demo', 'data-trigger-reset-demo=""', { variant: 'outline' })}</div>`,
            )
      }
    </section>`;
}

/* ---------- Archived ---------- */

export function archivedClients(state, query = '') {
  const q = query.trim().toLowerCase();
  return state.clients
    .filter((c) => c.stage === 'lost_archived')
    .filter((c) => {
      if (!q) return true;
      return [c.full_name, c.email, c.phone, c.archive_reason, c.archive_note]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    })
    .sort((a, b) => String(b.archived_at || '').localeCompare(String(a.archived_at || '')));
}

export function renderArchivedList(state, query = '') {
  const rows = archivedClients(state, query);
  if (!rows.length) {
    return emptyState('empty-archive', query.trim() ? 'No matches' : 'Nothing archived');
  }
  if (isPocket()) {
    return `<ul class="crm-archive-list crm-pk-archive-list">${rows
      .map((c) => {
        const isLost = c.archive_reason === 'lost';
        const label = isLost ? 'Lost' : 'Archived';
        const when = c.archived_at ? `${label} ${formatIsoDate(c.archived_at)}` : 'Date unknown';
        return `<li class="crm-archive-row crm-pk-archive-card" data-archived-client-id="${escapeHtml(c.id)}">
          <div class="crm-pk-archive-top">
            ${avatar(c.full_name, avatarSrc(c))}
            <div class="crm-archive-main">
              <div class="crm-card-title-row">
                <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(c.id)}">${t(c.full_name)}</button>
                ${c.is_demo ? demoMark() : ''}
              </div>
              <div class="crm-pk-archive-meta">
                <span class="crm-pk-archive-pill ${isLost ? 'is-lost' : 'is-archived'}">${escapeHtml(label)}</span>
                <span class="crm-muted crm-archive-date">${escapeHtml(when)}</span>
              </div>
            </div>
          </div>
          ${c.archive_note ? `<div class="crm-pk-inset crm-pk-archive-note">${t(c.archive_note)}</div>` : ''}
          <div class="crm-archive-actions crm-pk-archive-actions">
            ${btn('Restore', `data-restore-client="${escapeHtml(c.id)}"`, { variant: 'primary', ico: 'restore' })}
            ${btn('Open', `data-open-profile="${escapeHtml(c.id)}"`, { variant: 'outline' })}
          </div>
        </li>`;
      })
      .join('')}</ul>`;
  }
  if (isBento()) {
    return `<ul class="crm-archive-list crm-bn-archive-list">${rows
      .map((c) => {
        const isLost = c.archive_reason === 'lost';
        const label = isLost ? 'Lost' : 'Archived';
        const when = c.archived_at ? `${label} ${formatIsoDate(c.archived_at)}` : 'Date unknown';
        return `<li class="crm-archive-row crm-bn-folder crm-bn-archive-card" data-archived-client-id="${escapeHtml(c.id)}">
          <div class="crm-bn-tab ${isLost ? 'is-overdue' : 'is-neutral'}">
            <span class="crm-bn-dot" aria-hidden="true"></span>
            <span>${escapeHtml(label)}</span>
          </div>
          <div class="crm-bn-body">
            <div class="crm-bn-archive-top">
              ${avatar(c.full_name, avatarSrc(c))}
              <div class="crm-archive-main">
                <div class="crm-card-title-row">
                  <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(c.id)}">${t(c.full_name)}</button>
                  ${c.is_demo ? demoMark() : ''}
                </div>
                <span class="crm-muted crm-archive-date">${escapeHtml(when)}</span>
              </div>
            </div>
            ${c.archive_note ? `<div class="crm-bn-inset crm-bn-archive-note">${t(c.archive_note)}</div>` : ''}
            <div class="crm-archive-actions crm-bn-archive-actions">
              ${btn('Restore', `data-restore-client="${escapeHtml(c.id)}"`, { variant: 'primary', ico: 'restore' })}
              ${btn('Open', `data-open-profile="${escapeHtml(c.id)}"`, { variant: 'outline' })}
            </div>
          </div>
        </li>`;
      })
      .join('')}</ul>`;
  }
  return `<ul class="crm-archive-list">${rows
    .map((c) => {
      const label = c.archive_reason === 'lost' ? 'Lost' : 'Archived';
      const reasonLine = c.archive_note ? `${label}: ${c.archive_note}` : label;
      const when = c.archived_at ? `${label} ${formatIsoDate(c.archived_at)}` : 'Date unknown';
      return `<li class="crm-archive-row" data-archived-client-id="${escapeHtml(c.id)}">
        ${avatar(c.full_name, avatarSrc(c))}
        <div class="crm-archive-main">
          <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(c.id)}">${t(c.full_name)}</button>
          <span class="crm-archive-reason">${t(reasonLine)}</span>
          <span class="crm-muted crm-archive-date">${escapeHtml(when)}</span>
        </div>
        <div class="crm-archive-actions">
          ${btn('Restore', `data-restore-client="${escapeHtml(c.id)}"`, { variant: 'primary', ico: 'restore' })}
          ${btn('Open', `data-open-profile="${escapeHtml(c.id)}"`, { variant: 'outline' })}
        </div>
      </li>`;
    })
    .join('')}</ul>`;
}

export function renderArchivedView(state) {
  const total = state.clients.filter((c) => c.stage === 'lost_archived').length;
  return `
    <section aria-labelledby="arch-h">
      <div class="crm-view-head">
        <h1 id="arch-h" class="crm-h1">Lost / Archived<span class="crm-count" id="archived-count">${total}</span></h1>
      </div>
      <div class="crm-search-wrap crm-archive-search">
        <label for="crm-archived-search" class="crm-sr-only">Search archived clients</label>
        ${icon('search', 22)}
        <input type="search" id="crm-archived-search" class="crm-input" placeholder="Search archived" autocomplete="off" value="${escapeHtml(ctx.ui.archivedQuery)}">
      </div>
      <div id="crm-archived-list">${renderArchivedList(state, ctx.ui.archivedQuery)}</div>
    </section>`;
}

/* ---------- Showings ---------- */

export function renderShowingCard(sh, state, todayStr) {
  const client = state.clients.find((c) => c.id === sh.client_id);
  const priceStr = sh.property_price ? formatCurrency(sh.property_price) : '';
  const instructions = sh.showing_instructions;
  const credit = listingCredit(findListing(sh.listing_id) || findListing(sh.listing_slug));
  const addrHtml = sh.listing_slug
    ? `<a class="crm-addr-link crm-addr-strong" href="${escapeHtml(listingPageUrl(sh.listing_slug))}">${t(sh.property_address)}</a>`
    : sh.property_listing_url
      ? `<a class="crm-addr-link crm-addr-strong" href="${escapeHtml(sh.property_listing_url)}" target="_blank" rel="noopener noreferrer">${t(sh.property_address)}</a>`
      : `<strong class="crm-addr-text">${t(sh.property_address)}</strong>`;
  const dirUrl = buildDirectionsUrl(sh.property_address, sh.property_city);

  if (isPocket()) {
    return `<article class="crm-card crm-showing crm-pk-showing-card">
      <div class="crm-pk-media-wrap">
        ${houseThumb(sh.property_thumb_url, 'crm-showing-thumb')}
        <span class="crm-pk-media-pill${sh.is_amberly_listing ? ' is-mine' : ''}">${sh.is_amberly_listing ? 'My listing' : 'Other listing'}</span>
      </div>
      <div class="crm-showing-body crm-pk-showing-body">
        <div class="crm-pk-showing-top">
          ${addrHtml}
          ${hearts(sh.rating)}
        </div>
        <div class="crm-pk-showing-meta">
          <span class="crm-pk-interest-pill">${t(sh.interest_level || 'Loved it')}</span>
          <span class="crm-muted">${t(sh.property_city || areaLabel() || '')}${priceStr ? ` · ${escapeHtml(priceStr)}` : ''}${sh.mls_number ? ` · MLS# ${t(sh.mls_number)}` : ''}</span>
        </div>
        ${
          client
            ? `<p class="crm-card-line crm-pk-showing-client">With <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button> <span class="crm-muted">· ${escapeHtml(formatDateReadable(sh.showing_date))}</span></p>`
            : `<p class="crm-card-line crm-muted">${escapeHtml(formatDateReadable(sh.showing_date))}</p>`
        }
        ${credit ? `<p class="crm-hint crm-credit">${t(credit)}</p>` : ''}
        ${instructions ? `<div class="crm-pk-inset crm-pk-instructions-inset"><strong>Showing notes:</strong> ${t(instructions)}</div>` : ''}
        ${sh.feedback ? `<blockquote class="crm-pk-inset crm-pk-feedback-inset">${t(sh.feedback)}</blockquote>` : ''}
        <div class="crm-actions-row crm-actions-fill crm-pk-card-bar">
          ${client ? btn('Contact', `data-open-contact="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'contact' }) : ''}
          ${btn('Edit', `data-edit-showing="${escapeHtml(sh.id)}"`, { variant: 'soft' })}
          ${dirUrl ? `<a class="crm-btn crm-btn-outline" href="${escapeHtml(dirUrl)}" target="_blank" rel="noopener noreferrer">${icon('pin', 20)}<span>Directions</span></a>` : ''}
          ${btn('Remove', `data-delete-showing="${escapeHtml(sh.id)}"`, { variant: 'outline', ico: 'trash' })}
        </div>
      </div>
    </article>`;
  }

  if (isBento()) {
    const tabTone = sh.is_amberly_listing ? 'is-due' : 'is-neutral';
    return `<article class="crm-card crm-showing crm-bn-folder crm-bn-showing-card">
      <div class="crm-bn-tab ${tabTone}">
        <span class="crm-bn-dot" aria-hidden="true"></span>
        <span>${sh.is_amberly_listing ? 'My listing' : 'Other listing'}</span>
        <span class="crm-bn-tab-sep" aria-hidden="true">·</span>
        <span>${t(sh.interest_level || 'Loved it')}</span>
      </div>
      <div class="crm-bn-body">
        <div class="crm-bn-media-wrap">
          ${houseThumb(sh.property_thumb_url, 'crm-showing-thumb')}
        </div>
        <div class="crm-showing-body crm-bn-showing-body">
          <div class="crm-bn-showing-top">
            ${addrHtml}
            ${hearts(sh.rating)}
          </div>
          <p class="crm-card-line crm-muted">${t(sh.property_city || areaLabel() || '')}${priceStr ? ` · ${escapeHtml(priceStr)}` : ''}${sh.mls_number ? ` · MLS# ${t(sh.mls_number)}` : ''}</p>
          ${
            client
              ? `<p class="crm-card-line crm-bn-showing-client">With <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button> <span class="crm-muted">· ${escapeHtml(formatDateReadable(sh.showing_date))}</span></p>`
              : `<p class="crm-card-line crm-muted">${escapeHtml(formatDateReadable(sh.showing_date))}</p>`
          }
          ${credit ? `<p class="crm-hint crm-credit">${t(credit)}</p>` : ''}
          ${instructions ? `<div class="crm-bn-inset crm-bn-instructions-inset"><strong>Showing notes:</strong> ${t(instructions)}</div>` : ''}
          ${sh.feedback ? `<blockquote class="crm-bn-inset crm-bn-feedback-inset">${t(sh.feedback)}</blockquote>` : ''}
          <div class="crm-actions-row crm-actions-fill crm-bn-card-bar">
            ${client ? btn('Contact', `data-open-contact="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'contact' }) : ''}
            ${btn('Edit', `data-edit-showing="${escapeHtml(sh.id)}"`, { variant: 'soft' })}
            ${dirUrl ? `<a class="crm-btn crm-btn-outline" href="${escapeHtml(dirUrl)}" target="_blank" rel="noopener noreferrer">${icon('pin', 20)}<span>Directions</span></a>` : ''}
            ${btn('Remove', `data-delete-showing="${escapeHtml(sh.id)}"`, { variant: 'outline', ico: 'trash' })}
          </div>
        </div>
      </div>
    </article>`;
  }

  return `<article class="crm-card crm-showing">
    ${houseThumb(sh.property_thumb_url, 'crm-showing-thumb')}
    <div class="crm-showing-body">
      <div class="crm-card-title-row">
        ${addrHtml}
        ${hearts(sh.rating)}
      </div>
      <div class="crm-badges">
        ${sh.is_amberly_listing ? badge('My listing', 'teal') : badge('Other listing', 'neutral')}
        ${badge(sh.interest_level || 'Loved it', 'honey')}
      </div>
      <p class="crm-card-line crm-muted">${t(sh.property_city || areaLabel() || '')}${priceStr ? ` · ${escapeHtml(priceStr)}` : ''}${sh.mls_number ? ` · MLS# ${t(sh.mls_number)}` : ''}</p>
      ${
        client
          ? `<p class="crm-card-line">With <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button> <span class="crm-muted">· ${escapeHtml(formatDateReadable(sh.showing_date))}</span></p>`
          : ''
      }
      ${credit ? `<p class="crm-hint crm-credit">${t(credit)}</p>` : ''}
      ${instructions ? `<p class="crm-callout">${icon('pin', 18)}<span>${t(instructions)}</span></p>` : ''}
      ${sh.feedback ? `<p class="crm-quote">${t(sh.feedback)}</p>` : ''}
      <div class="crm-actions-row crm-actions-fill">
        ${client ? btn('Contact', `data-open-contact="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'contact' }) : ''}
        ${btn('Edit', `data-edit-showing="${escapeHtml(sh.id)}"`, { variant: 'soft' })}
        ${dirUrl ? `<a class="crm-btn crm-btn-outline" href="${escapeHtml(dirUrl)}" target="_blank" rel="noopener noreferrer">${icon('pin', 20)}<span>Directions</span></a>` : ''}
        ${btn('Remove', `data-delete-showing="${escapeHtml(sh.id)}"`, { variant: 'outline', ico: 'trash' })}
      </div>
    </div>
  </article>`;
}

function renderAgentListingCard(l, state) {
  const instructions = extractShowingInstructions(l);
  const tourCount = state.showings.filter(
    (s) => String(s.listing_id) === String(l.id) || s.listing_slug === l.slug,
  ).length;
  const matches = matchBuyersForListing(l, state.clients);
  const heroUrl =
    l.photos?.[l.heroIndex || 0]?.galleryUrl || l.photos?.[0]?.galleryUrl || '/listing-fallback.svg';
  const dirUrl = buildDirectionsUrl(l.address, [l.city, l.state].filter(Boolean).join(', '));
  const matchLabel = `${matches.length} matching ${matches.length === 1 ? 'buyer' : 'buyers'}`;

  if (isPocket()) {
    return `<article class="crm-card crm-showing crm-pk-listing-card">
      <div class="crm-pk-media-wrap">
        ${houseThumb(heroUrl, 'crm-showing-thumb')}
        ${l.priceFormatted ? `<span class="crm-pk-media-pill is-price">${t(l.priceFormatted)}</span>` : ''}
      </div>
      <div class="crm-showing-body crm-pk-listing-body">
        <a class="crm-addr-link crm-addr-strong" href="${escapeHtml(listingPageUrl(l.slug, l))}">${t(l.address)}</a>
        <p class="crm-card-line crm-pk-listing-meta"><strong class="crm-price">${t(l.priceFormatted)}</strong> <span class="crm-muted">· ${t(l.city)}${l.state ? `, ${escapeHtml(l.state)}` : ''} · MLS# ${t(l.mlsNumber)}</span></p>
        ${listingCredit(l) ? `<p class="crm-hint crm-credit">${t(listingCredit(l))}</p>` : ''}
        ${instructions ? `<div class="crm-pk-inset crm-pk-instructions-inset"><strong>Showing notes:</strong> ${t(instructions)}</div>` : ''}
        ${matches.length ? `<button type="button" class="crm-pk-match-pill" data-open-listing-matches="${escapeHtml(String(l.id))}"><span>${escapeHtml(matchLabel)}</span></button>` : ''}
        <div class="crm-actions-row crm-actions-fill crm-pk-card-bar">
          ${btn(`Log tour (${tourCount})`, `data-open-new-showing="" data-preselect-listing="${escapeHtml(String(l.id))}"`, { variant: 'soft', ico: 'showings' })}
          ${dirUrl ? `<a class="crm-btn crm-btn-outline" href="${escapeHtml(dirUrl)}" target="_blank" rel="noopener noreferrer">${icon('pin', 20)}<span>Directions</span></a>` : ''}
        </div>
      </div>
    </article>`;
  }

  if (isBento()) {
    return `<article class="crm-card crm-showing crm-bn-folder crm-bn-listing-card">
      <div class="crm-bn-tab is-touring">
        <span class="crm-bn-dot" aria-hidden="true"></span>
        <span>Your listing</span>${l.priceFormatted ? `<span class="crm-bn-tab-sep" aria-hidden="true">·</span><span>${t(l.priceFormatted)}</span>` : ''}
      </div>
      <div class="crm-bn-body">
        <div class="crm-bn-media-wrap">
          ${houseThumb(heroUrl, 'crm-showing-thumb')}
        </div>
        <div class="crm-showing-body crm-bn-listing-body">
          <a class="crm-addr-link crm-addr-strong" href="${escapeHtml(listingPageUrl(l.slug, l))}">${t(l.address)}</a>
          <p class="crm-card-line crm-bn-listing-meta"><strong class="crm-price">${t(l.priceFormatted)}</strong> <span class="crm-muted">· ${t(l.city)}${l.state ? `, ${escapeHtml(l.state)}` : ''} · MLS# ${t(l.mlsNumber)}</span></p>
          ${listingCredit(l) ? `<p class="crm-hint crm-credit">${t(listingCredit(l))}</p>` : ''}
          ${instructions ? `<div class="crm-bn-inset crm-bn-instructions-inset"><strong>Showing notes:</strong> ${t(instructions)}</div>` : ''}
          ${matches.length ? `<button type="button" class="crm-bn-btn is-butter crm-bn-match-btn" data-open-listing-matches="${escapeHtml(String(l.id))}"><span>${escapeHtml(matchLabel)}</span></button>` : ''}
          <div class="crm-actions-row crm-actions-fill crm-bn-card-bar">
            ${btn(`Log tour (${tourCount})`, `data-open-new-showing="" data-preselect-listing="${escapeHtml(String(l.id))}"`, { variant: 'soft', ico: 'showings' })}
            ${dirUrl ? `<a class="crm-btn crm-btn-outline" href="${escapeHtml(dirUrl)}" target="_blank" rel="noopener noreferrer">${icon('pin', 20)}<span>Directions</span></a>` : ''}
          </div>
        </div>
      </div>
    </article>`;
  }

  return `<article class="crm-card crm-showing">
    ${houseThumb(heroUrl, 'crm-showing-thumb')}
    <div class="crm-showing-body">
      <a class="crm-addr-link crm-addr-strong" href="${escapeHtml(listingPageUrl(l.slug, l))}">${t(l.address)}</a>
      <p class="crm-card-line"><strong class="crm-price">${t(l.priceFormatted)}</strong> <span class="crm-muted">· ${t(l.city)}${l.state ? `, ${escapeHtml(l.state)}` : ''} · MLS# ${t(l.mlsNumber)}</span></p>
      ${listingCredit(l) ? `<p class="crm-hint crm-credit">${t(listingCredit(l))}</p>` : ''}
      ${instructions ? `<p class="crm-callout">${icon('pin', 18)}<span>${t(instructions)}</span></p>` : ''}
      <div class="crm-actions-row crm-actions-fill">
        ${matches.length ? btn(matchLabel, `data-open-listing-matches="${escapeHtml(String(l.id))}"`, { variant: 'primary', ico: 'clients' }) : ''}
        ${btn(`Log tour (${tourCount})`, `data-open-new-showing="" data-preselect-listing="${escapeHtml(String(l.id))}"`, { variant: 'soft', ico: 'showings' })}
        ${dirUrl ? `<a class="crm-btn crm-btn-outline" href="${escapeHtml(dirUrl)}" target="_blank" rel="noopener noreferrer">${icon('pin', 20)}<span>Directions</span></a>` : ''}
      </div>
    </div>
  </article>`;
}

export function renderShowingsView(state, todayStr) {
  const sorted = [...state.showings].sort((a, b) =>
    String(b.showing_date).localeCompare(String(a.showing_date)),
  );
  return `
    <div class="crm-stack">
      <section aria-labelledby="show-h">
        <div class="crm-view-head">
          <h1 id="show-h" class="crm-h1">Showings<span class="crm-count">${sorted.length}</span></h1>
          ${btn('Log tour', 'data-open-new-showing=""', { variant: 'primary', ico: 'add' })}
        </div>
        ${
          sorted.length
            ? `<div class="crm-card-list crm-card-grid">${sorted.map((sh) => renderShowingCard(sh, state, todayStr)).join('')}</div>`
            : emptyState('empty-pipeline', 'No tours yet')
        }
      </section>
      <section aria-labelledby="listings-h">
        ${sectionHead('listings', 'Your listings', getListings().length, '<span class="crm-sync-slot" data-sync-slot></span>')}
        <div class="crm-card-grid">
          ${getListings().map((l) => renderAgentListingCard(l, state)).join('')}
        </div>
        ${listingDisclaimerBlock(getListings())}
      </section>
    </div>`;
}

/** MLS disclaimer(s) for the listings on screen (each distinct text once). */
function listingDisclaimerBlock(list) {
  const texts = Array.from(new Set(list.map((l) => listingDisclaimer(l)).filter(Boolean)));
  if (!texts.length) return '';
  return `<div class="crm-disclaimer crm-hint" data-listing-disclaimer="">${texts.map((x) => `<p>${t(x)}</p>`).join('')}</div>`;
}

/* ---------- Key dates ---------- */

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function monthLabel(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function dayLabel(dateStr, opts = { weekday: 'long', month: 'long', day: 'numeric' }) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
}

const CHEVRON = (dir) =>
  `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="${dir === 'prev' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/** Key date events for every active client, with their client attached. */
function calendarEvents(state) {
  return state.key_dates
    .map((kd) => ({ kd, client: state.clients.find((c) => c.id === kd.client_id) }))
    .filter((ev) => ev.client && ev.client.stage !== 'lost_archived');
}

function renderAgendaRow({ kd, client }, dateStr, todayStr) {
  const status = computeKeyDateStatus(kd, todayStr);
  const years = kd.recurring_annual ? Number(dateStr.slice(0, 4)) - Number(String(kd.event_date).slice(0, 4)) : 0;
  const follow = computeFollowUpStatus(client, todayStr);
  const meta = `${years > 0 ? `${escapeHtml(plural(years, 'yr'))} · ` : ''}${kd.recurring_annual ? 'Every year · ' : ''}Remind ${kd.reminder_days_before}d before · ${escapeHtml(follow.lastContactedLabel)}`;
  const countdown =
    dateStr === todayStr || status.daysUntil >= 0
      ? badge(dateStr === todayStr ? 'Today' : status.badgeLabel, status.daysUntil <= 3 ? 'terra' : 'honey')
      : '';

  if (isPocket()) {
    return `<li class="crm-agenda-row crm-pk-agenda-card" data-agenda-kd="${escapeHtml(kd.id)}">
      <div class="crm-agenda-head crm-pk-agenda-head">
        <span class="crm-pk-kd-badge k-${KD_KIND(kd)}" aria-hidden="true">${calDot(kd)}</span>
        <div class="crm-kd-main">
          <strong class="crm-key-label">${t(kd.label)}</strong>
          <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
          <span class="crm-muted crm-small">${meta}</span>
        </div>
        ${countdown}
      </div>
      <div class="crm-actions-row crm-pk-agenda-actions">
        ${btn('Contact', `data-open-contact="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'contact' })}
        <button type="button" class="crm-pk-cal-pill" data-export-ics="${escapeHtml(kd.id)}">+ Cal</button>
        ${btn('Edit', `data-edit-keydate="${escapeHtml(kd.id)}"`, { variant: 'soft' })}
        ${btn('Remove', `data-delete-keydate="${escapeHtml(kd.id)}"`, { variant: 'outline', ico: 'trash' })}
      </div>
    </li>`;
  }

  if (isBento()) {
    const kdKind = KD_KIND(kd);
    const kindTone = kdKind === 'birthday' ? 'is-overdue' : kdKind === 'anniv' ? 'is-due' : 'is-touring';
    const kindLabel = kdKind === 'birthday' ? 'Birthday' : kdKind === 'anniv' ? 'Anniversary' : 'Key date';
    const whenText = dateStr === todayStr ? 'Today' : status.daysUntil >= 0 ? status.badgeLabel : '';
    return `<li class="crm-agenda-row crm-bn-folder crm-bn-agenda-card" data-agenda-kd="${escapeHtml(kd.id)}">
      <div class="crm-bn-tab ${kindTone}">
        <span class="crm-bn-dot" aria-hidden="true"></span>
        <span>${escapeHtml(kindLabel)}</span>${whenText ? `<span class="crm-bn-tab-sep" aria-hidden="true">·</span><span>${escapeHtml(whenText)}</span>` : ''}
      </div>
      <div class="crm-bn-body">
        <div class="crm-agenda-head crm-bn-agenda-head">
          <div class="crm-kd-main">
            <strong class="crm-key-label">${t(kd.label)}</strong>
            <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
            <span class="crm-muted crm-small">${meta}</span>
          </div>
          ${countdown}
        </div>
        <div class="crm-actions-row crm-bn-agenda-actions">
          ${btn('Contact', `data-open-contact="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'contact' })}
          <button type="button" class="crm-bn-btn is-butter crm-bn-cal-btn" data-export-ics="${escapeHtml(kd.id)}"><span>+ Cal</span></button>
          ${btn('Edit', `data-edit-keydate="${escapeHtml(kd.id)}"`, { variant: 'soft' })}
          ${btn('Remove', `data-delete-keydate="${escapeHtml(kd.id)}"`, { variant: 'outline', ico: 'trash' })}
        </div>
      </div>
    </li>`;
  }

  return `<li class="crm-agenda-row" data-agenda-kd="${escapeHtml(kd.id)}">
    <div class="crm-agenda-head">
      <span class="crm-kd-icon">${icon(keyDateIcon(kd), 32)}</span>
      <div class="crm-kd-main">
        <strong class="crm-key-label">${t(kd.label)}</strong>
        <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}">${t(client.full_name)}</button>
        <span class="crm-muted crm-small">${meta}</span>
      </div>
      ${countdown}
    </div>
    <div class="crm-actions-row crm-actions-fill">
      ${btn('Contact', `data-open-contact="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'contact' })}
      ${btn('Add to calendar', `data-export-ics="${escapeHtml(kd.id)}"`, { variant: 'outline', ico: 'keydates' })}
      ${btn('Edit', `data-edit-keydate="${escapeHtml(kd.id)}"`, { variant: 'soft' })}
      ${btn('Remove', `data-delete-keydate="${escapeHtml(kd.id)}"`, { variant: 'outline', ico: 'trash' })}
    </div>
  </li>`;
}

const KD_KIND = (kd) =>
  kd.date_type === 'birthday' ? 'birthday' : kd.date_type === 'closing_anniversary' || kd.date_type === 'anniversary' ? 'anniv' : 'other';

const calDot = (kd) => `<i class="crm-cal-dot k-${KD_KIND(kd)}" aria-hidden="true"></i>`;

export function renderKeyDatesView(state, todayStr) {
  const ui = ctx.ui;
  const month = ui.calMonth && /^\d{4}-\d{2}$/.test(ui.calMonth) ? ui.calMonth : todayStr.slice(0, 7);
  let selected = ui.calSelected && ui.calSelected.startsWith(month) ? ui.calSelected : '';
  if (!selected) selected = todayStr.startsWith(month) ? todayStr : `${month}-01`;

  const [y, m] = month.split('-').map(Number);
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const dayCount = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const events = calendarEvents(state);
  const byDay = new Map();
  for (let d = 1; d <= dayCount; d += 1) {
    const dateStr = `${month}-${pad2(d)}`;
    const list = events.filter((ev) => keyDateOccursOn(ev.kd, dateStr));
    if (list.length) byDay.set(dateStr, list);
  }

  const cells = [];
  for (let i = 0; i < lead; i += 1) cells.push('<div class="crm-cal-cell is-blank" aria-hidden="true"></div>');
  for (let d = 1; d <= dayCount; d += 1) {
    const dateStr = `${month}-${pad2(d)}`;
    const list = byDay.get(dateStr) || [];
    const shown = list.slice(0, 2);
    const label = `${dayLabel(dateStr, { month: 'long', day: 'numeric' })}${list.length ? `, ${plural(list.length, 'key date')}` : ''}`;
    cells.push(`<div class="crm-cal-cell${dateStr === todayStr ? ' is-today' : ''}${dateStr === selected ? ' is-selected' : ''}${list.length ? ' has-events' : ''}" role="gridcell" data-cal-day="${dateStr}">
      <button type="button" class="crm-cal-day" aria-label="${escapeHtml(label)}" aria-pressed="${dateStr === selected}"><span class="crm-cal-num">${d}</span></button>
      ${
        list.length
          ? `<div class="crm-cal-items"><span class="crm-cal-dots" aria-hidden="true">${list
              .slice(0, 3)
              .map(({ kd }) => calDot(kd))
              .join('')}${list.length > 3 ? '<b class="crm-cal-dots-more">+</b>' : ''}</span><div class="crm-cal-chips">${shown
              .map(
                ({ kd, client }) =>
                  `<span class="crm-cal-chip is-${escapeHtml(kd.date_type)}" data-open-profile="${escapeHtml(client.id)}" data-cal-chip="${escapeHtml(kd.id)}" data-tip="${escapeHtml(`${kd.label} \u00B7 ${client.full_name}`)}" aria-label="${escapeHtml(`${kd.label}, ${client.full_name}`)}">${calDot(kd)}<span class="crm-cal-chip-text">${t(getFriendlyFirstName(client.full_name))}</span></span>`,
              )
              .join('')}${list.length > shown.length ? `<span class="crm-cal-more">+${list.length - shown.length} more</span>` : ''}</div></div>`
          : ''
      }
    </div>`);
  }
  while (cells.length % 7 !== 0) cells.push('<div class="crm-cal-cell is-blank" aria-hidden="true"></div>');

  const agenda = byDay.get(selected) || [];
  const upcoming = events
    .map((ev) => ({ ...ev, status: computeKeyDateStatus(ev.kd, todayStr) }))
    .filter((ev) => ev.status.daysUntil >= 0)
    .sort((a, b) => a.status.daysUntil - b.status.daysUntil)
    .slice(0, 5);
  const monthRows = [...byDay.entries()].flatMap(([dateStr, list]) => list.map((ev) => ({ ...ev, dateStr })));

  return `
    <section aria-labelledby="kd-h" class="crm-cal${isPocket() ? ' crm-pk-cal' : isBento() ? ' crm-bn-cal' : ''}">
      <div class="crm-view-head">
        <h1 id="kd-h" class="crm-h1">Key dates</h1>
        ${btn('Add', `data-open-new-keydate="" data-keydate-date="${selected}"`, { variant: 'primary', ico: 'add' })}
      </div>
      <div class="crm-cal-layout">
        <div class="crm-cal-main">
          <div class="crm-cal-nav" role="group" aria-label="Month">
            <button type="button" class="crm-btn crm-btn-outline crm-cal-arrow" data-cal-nav="prev" aria-label="Previous month">${CHEVRON('prev')}</button>
            <h2 class="crm-cal-title" id="crm-cal-title" aria-live="polite">${escapeHtml(monthLabel(month))}</h2>
            <button type="button" class="crm-btn crm-btn-outline crm-cal-arrow" data-cal-nav="next" aria-label="Next month">${CHEVRON('next')}</button>
            ${btn('Today', 'data-cal-nav="today"', { variant: 'soft' })}
          </div>
          <div class="crm-cal-legend" aria-hidden="true"><span><i class="crm-cal-dot k-birthday"></i>Birthday</span><span><i class="crm-cal-dot k-anniv"></i>Anniversary</span><span><i class="crm-cal-dot k-other"></i>Other</span></div>
          <div class="crm-cal-grid" role="grid" aria-labelledby="crm-cal-title">
            <div class="crm-cal-weekdays" role="row">${WEEKDAYS.map((w) => `<span role="columnheader">${w}</span>`).join('')}</div>
            <div class="crm-cal-days">${cells.join('')}</div>
          </div>
        </div>
        <aside class="crm-cal-side" aria-label="Agenda">
          <section class="crm-section" id="crm-cal-agenda" aria-labelledby="crm-cal-agenda-h">
            ${sectionHead('crm-cal-agenda', dayLabel(selected), null, agenda.length ? badge(String(agenda.length), 'teal') : '')}
            ${
              agenda.length
                ? `<ul class="crm-agenda">${agenda.map((ev) => renderAgendaRow(ev, selected, todayStr)).join('')}</ul>`
                : `<div class="crm-empty crm-empty-compact"><h3 class="crm-empty-title">Nothing this day</h3>${btn('Add', `data-open-new-keydate="" data-keydate-date="${selected}"`, { variant: 'soft', ico: 'add' })}</div>`
            }
          </section>
          <section class="crm-section crm-cal-monthsec" id="crm-cal-month" aria-labelledby="crm-cal-month-h">
            ${sectionHead('crm-cal-month', 'This month', null)}
            ${
              monthRows.length
                ? `<ul class="crm-month-list">${monthRows
                    .map(
                      ({ kd, client, dateStr }) => `<li><button type="button" class="crm-month-row${dateStr === selected ? ' is-selected' : ''}" data-cal-day="${dateStr}">
                <span class="crm-month-date"><small>${escapeHtml(dayLabel(dateStr, { weekday: 'short' }))}</small><strong>${Number(dateStr.slice(8))}</strong></span>
                <span class="crm-month-main"><strong>${t(client.full_name)}</strong><span class="crm-muted crm-small">${t(kd.label)}</span></span>${calDot(kd)}</button></li>`,
                    )
                    .join('')}</ul>`
                : '<div class="crm-empty crm-empty-compact"><h3 class="crm-empty-title">Nothing this month</h3></div>'
            }
          </section>
          ${
            upcoming.length
              ? `<section class="crm-section crm-cal-nextsec" aria-labelledby="crm-cal-next-h">
            ${sectionHead('crm-cal-next', 'Next up', null)}
            <ul class="crm-kd-list">${upcoming
              .map(
                ({ kd, client, status }) => `<li class="crm-kd-row"><span class="crm-kd-icon">${icon(keyDateIcon(kd), 28)}</span>
                <div class="crm-kd-main"><button type="button" class="crm-name-btn" data-cal-day="${status.nextOccurrenceStr}">${t(client.full_name)}</button><span class="crm-muted crm-small">${t(kd.label)} \u00B7 ${escapeHtml(formatDateReadable(status.nextOccurrenceStr))}</span></div>
                ${badge(status.badgeLabel, status.daysUntil <= 3 ? 'terra' : 'honey')}</li>`,
              )
              .join('')}</ul>
          </section>`
              : ''
          }
        </aside>
      </div>
    </section>`;
}

/* ---------- Quick outcome bar ---------- */

export function renderQuickOutcomeHtml(info) {
  const channelLabel = info.channel === 'call' ? 'Call' : info.channel === 'text' ? 'Text' : 'Email';
  return `
    <div class="crm-quick-top">
      <div class="crm-quick-title">Logged ${escapeHtml(channelLabel)} with ${t(info.clientName)}</div>
      <div class="crm-quick-actions">
        <button type="button" class="crm-chip-btn" data-quick-log-undo="${escapeHtml(info.logId)}">Undo</button>
        <button type="button" class="crm-chip-btn" data-quick-log-dismiss="1" aria-label="Dismiss">Done</button>
      </div>
    </div>
    <div class="crm-quick-chips" role="group" aria-label="Outcome">
      ${CONTACT_OUTCOMES.map(
        (o) => `<button type="button" class="crm-chip-btn ${info.outcome === o ? 'is-selected' : ''}" data-quick-log-outcome="${escapeHtml(o)}" data-quick-log-id="${escapeHtml(info.logId)}" aria-pressed="${info.outcome === o}">${escapeHtml(o)}</button>`,
      ).join('')}
    </div>
    <form class="crm-quick-next-form" data-crm-form="quick-next-touch" data-client-id="${escapeHtml(info.clientId)}">
      <label class="crm-sr-only" for="quick-next-touch-input">What should the next touch be about?</label>
      <input type="text" id="quick-next-touch-input" name="next_followup_label" class="crm-input" maxlength="60" value="${escapeHtml(info.nextTouch || '')}" placeholder="Next touch about… (e.g. Send comps, Check lender)" autocomplete="off">
      <button type="submit" class="crm-btn crm-btn-primary crm-btn-sm"><span>Save</span></button>
    </form>`;
}

/* ---------- Profile ---------- */

const PROFILE_CLOSE_SVG =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
const DISCLOSURE_CHEV_SVG =
  '<svg class="crm-disclosure-chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';
const CONTACT_PHONE_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
const CONTACT_MAIL_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><polyline points="22,6 12,13 2,6"/></svg>';

function shortMonthDay(dateStr) {
  const [y, m, d] = String(dateStr || '').slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return formatDateReadable(dateStr);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(dt);
}

function profileCompactStatus(client, follow) {
  const age = pocketAgeText(follow, !client.last_contacted_at ? 'new' : '');
  if (client.stage === 'lost_archived') return age;
  const parts = [age];
  if (follow.urgencyLabel && follow.urgencyLabel.toLowerCase() !== age.toLowerCase()) {
    parts.push(follow.urgencyLabel);
  }
  return parts.join(' \u00B7 ');
}

function profileFollowUpSummary(client, follow) {
  const interval = Math.max(1, Number(client.check_in_interval_days) || 14);
  const every = `Every ${interval}d`;
  const nextLabel = plain1(client.next_followup_label || '');
  const defaultLabel = plain1(client.followup_label || '');
  if (client.stage === 'lost_archived') return `Archived \u00B7 ${every}`;
  const customDue = String(client.next_followup_on || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(customDue)) {
    const dateLabel = shortMonthDay(customDue);
    if (follow.status === 'overdue') {
      return nextLabel
        ? `${dateLabel} \u00B7 ${nextLabel} (${follow.urgencyLabel})`
        : `${follow.urgencyLabel} \u00B7 ${dateLabel}`;
    }
    if (follow.status === 'due_today') {
      return nextLabel ? `Today \u00B7 ${nextLabel}` : `Due today (${dateLabel})`;
    }
    if (client.snoozed_until && follow.urgencyLabel?.startsWith('Snoozed')) {
      return nextLabel ? `${follow.urgencyLabel} \u00B7 ${nextLabel}` : `${follow.urgencyLabel} \u00B7 ${dateLabel}`;
    }
    return nextLabel ? `${dateLabel} \u00B7 ${nextLabel}` : `Due ${dateLabel}`;
  }
  if (follow.status === 'overdue' || follow.status === 'due_today') {
    return `${follow.urgencyLabel} \u00B7 ${nextLabel || defaultLabel || every}`;
  }
  if (client.snoozed_until && follow.urgencyLabel) {
    return `${follow.urgencyLabel} \u00B7 ${nextLabel || every}`;
  }
  const extra = nextLabel || defaultLabel || follow.urgencyLabel || '';
  return extra ? `${every} \u00B7 ${extra}` : every;
}

function profileSummaryCardHtml(client, state, cardCls) {
  const rawPhone = String(client.phone || '').trim();
  const telHref = rawPhone ? `tel:${rawPhone.replace(/[^\d+]/g, '')}` : '';
  const rawEmail = String(client.email || '').trim();
  const pref = plain1(client.preferred_contact || '');
  const prefLower = pref.toLowerCase();
  const prefPill = pref ? `<span class="crm-profile-pref-pill">Prefers ${t(pref)}</span>` : '';
  const prefOnPhone = prefLower === 'call' || prefLower === 'text';
  const prefOnEmail = prefLower === 'email';

  const phoneRow = rawPhone
    ? `<div class="crm-profile-contact-row"><a class="crm-profile-contact-link" href="${escapeHtml(telHref)}"><span class="crm-profile-contact-ico" aria-hidden="true">${CONTACT_PHONE_SVG}</span><span class="crm-profile-contact-val">${t(formatPhoneDisplay(rawPhone))}</span></a>${prefOnPhone ? prefPill : ''}</div>`
    : `<div class="crm-profile-contact-row is-empty"><span class="crm-profile-contact-ico" aria-hidden="true">${CONTACT_PHONE_SVG}</span><span class="crm-profile-contact-val crm-muted">No phone set</span>${prefOnPhone ? prefPill : ''}</div>`;

  const emailRow = rawEmail
    ? `<div class="crm-profile-contact-row"><a class="crm-profile-contact-link" href="mailto:${escapeHtml(rawEmail)}"><span class="crm-profile-contact-ico" aria-hidden="true">${CONTACT_MAIL_SVG}</span><span class="crm-profile-contact-val">${t(rawEmail)}</span></a>${prefOnEmail ? prefPill : ''}</div>`
    : `<div class="crm-profile-contact-row is-empty"><span class="crm-profile-contact-ico" aria-hidden="true">${CONTACT_MAIL_SVG}</span><span class="crm-profile-contact-val crm-muted">No email set</span>${prefOnEmail ? prefPill : ''}</div>`;

  const extraPrefRow = pref && !prefOnPhone && !prefOnEmail ? `<div class="crm-profile-contact-row">${prefPill}</div>` : '';

  const searchChips = [];
  if (client.min_price || client.max_price) {
    searchChips.push(t(formatPriceRange(client.min_price, client.max_price)));
  }
  const bedsBaths = [
    client.min_beds ? `${client.min_beds}+ bd` : '',
    client.min_baths ? `${client.min_baths}+ ba` : '',
  ]
    .filter(Boolean)
    .join(' / ');
  const homeType = plain1(client.home_type || '');
  const showHomeType =
    homeType && (roleKind(client.client_role) !== 'seller' || bedsBaths || client.min_price || client.max_price || client.areas?.length);
  const homeParts = [bedsBaths ? escapeHtml(bedsBaths) : '', showHomeType ? t(homeType) : ''].filter(Boolean);
  if (homeParts.length) searchChips.push(homeParts.join(' \u00B7 '));
  const areas = (Array.isArray(client.areas) ? client.areas : []).map((a) => plain1(a)).filter(Boolean);
  for (const a of areas) searchChips.push(t(a));

  const metaRows = [];
  const mustHaves = (Array.isArray(client.must_haves) ? client.must_haves : []).map((m) => plain1(m)).filter(Boolean);
  if (mustHaves.length) {
    metaRows.push(
      `<div class="crm-profile-meta-item"><span class="crm-profile-meta-k">Must-haves</span><span class="crm-profile-meta-v">${t(mustHaves.join(' \u00B7 '))}</span></div>`,
    );
  }
  const sourceLabel = plain1(client.source_label || '');
  const sourcePage = plain1(client.source_page || '');
  if (sourceLabel || sourcePage) {
    const sourceText = `${sourceLabel ? t(sourceLabel) : ''}${sourcePage ? `${sourceLabel ? ' ' : ''}(${t(sourcePage)})` : ''}`;
    metaRows.push(
      `<div class="crm-profile-meta-item"><span class="crm-profile-meta-k">Source</span><span class="crm-profile-meta-v">${sourceText}</span></div>`,
    );
  }
  const tags = !state.client_safe_view && Array.isArray(client.tags) ? client.tags.map((x) => plain1(x)).filter(Boolean) : [];
  if (tags.length) {
    metaRows.push(
      `<div class="crm-profile-meta-item"><span class="crm-profile-meta-k">Tags</span><span class="crm-profile-meta-v crm-profile-tags">${tags.map((x) => `<span class="crm-chip">#${t(x)}</span>`).join('')}</span></div>`,
    );
  }
  if (client.stage === 'lost_archived') {
    const archText = `${t((client.archive_reason === 'lost' ? 'Lost' : 'Archived') + (client.archive_note ? `: ${client.archive_note}` : ''))} \u00B7 ${client.archived_at ? escapeHtml(formatIsoDate(client.archived_at)) : 'Date unknown'}`;
    metaRows.push(
      `<div class="crm-profile-meta-item"><span class="crm-profile-meta-k">Archived</span><span class="crm-profile-meta-v">${archText}</span></div>`,
    );
  }

  return `<div class="crm-panel crm-profile-summary-card${cardCls}">
    <div class="crm-profile-contact-rows">
      ${phoneRow}
      ${emailRow}
      ${extraPrefRow}
    </div>
    ${searchChips.length ? `<div class="crm-profile-search-row"><div class="crm-profile-search-chips">${searchChips.map((c) => `<span class="crm-profile-summary-chip">${c}</span>`).join('')}</div></div>` : ''}
    ${metaRows.length ? `<div class="crm-profile-meta-list">${metaRows.join('')}</div>` : ''}
  </div>`;
}

function profileFollowUpDisclosureHtml(client, follow, cardCls) {
  const canEditLabels = ctx.store.canEditFollowUpLabels?.() !== false;
  const archived = client.stage === 'lost_archived';
  const interval = Math.max(1, Number(client.check_in_interval_days) || 14);
  const repeatOpen = archived || !canEditLabels;
  return `<details class="crm-panel crm-disclosure crm-followup-panel${cardCls}" id="followup-panel">
    <summary class="crm-disclosure-summary">
      <div class="crm-disclosure-summary-main">
        <span class="crm-disclosure-title">Next follow-up</span>
        <span class="crm-disclosure-sub${follow.status === 'overdue' ? ' is-late' : ''}">${t(profileFollowUpSummary(client, follow))}</span>
      </div>
      ${DISCLOSURE_CHEV_SVG}
    </summary>
    <div class="crm-disclosure-body">
      ${
        archived
          ? ''
          : `<div class="crm-fu-group">
        <div class="crm-fu-group-head">Next check-in</div>
        ${
          canEditLabels
            ? `<div class="crm-fu-field">
          <label for="fu-next-label" class="crm-label">What's the next check-in about?</label>
          <input type="text" id="fu-next-label" class="crm-input" maxlength="60" placeholder="e.g. Send comps, Check lender, Closing gift" value="${escapeHtml(client.next_followup_label || '')}">
        </div>
        <div class="crm-fu-field">
          <label for="fu-next-date" class="crm-label">Remind me on</label>
          <input type="date" id="fu-next-date" class="crm-input" value="${escapeHtml(String(client.next_followup_on || '').slice(0, 10))}">
        </div>`
            : ''
        }
        <div class="crm-fu-snooze-row">
          <span class="crm-fu-snooze-label">Push back:</span>
          <div class="crm-snooze-chips" role="group" aria-label="Snooze follow-up">
            <button type="button" class="crm-chip-btn" data-snooze-client="${escapeHtml(client.id)}" data-snooze-days="1">Tomorrow</button>
            <button type="button" class="crm-chip-btn" data-snooze-client="${escapeHtml(client.id)}" data-snooze-days="3">3 days</button>
            <button type="button" class="crm-chip-btn" data-snooze-client="${escapeHtml(client.id)}" data-snooze-days="7">1 week</button>
          </div>
        </div>
        ${
          canEditLabels
            ? `<div class="crm-fu-save-row">
          ${btn('Save follow-up', `data-save-interval="${escapeHtml(client.id)}"`, { variant: 'primary', cls: 'crm-fu-save-btn' })}
        </div>`
            : ''
        }
      </div>`
      }
      <details class="crm-fu-repeat" id="fu-repeat-panel"${repeatOpen ? ' open' : ''}>
        <summary class="crm-fu-repeat-summary">
          <span class="crm-fu-repeat-summary-text">Repeating schedule (optional) \u00B7 Every ${interval}d</span>
          ${DISCLOSURE_CHEV_SVG}
        </summary>
        <div class="crm-fu-repeat-body">
          <div class="crm-fu-field">
            <label for="profile-interval-input" class="crm-label">Check in every</label>
            <div class="crm-fu-interval-row">
              <input type="number" id="profile-interval-input" class="crm-input" min="1" max="365" placeholder="14" value="${interval}">
              <span class="crm-fu-unit">days</span>
            </div>
          </div>
          ${
            canEditLabels
              ? `<div class="crm-fu-field">
            <label for="fu-default-label" class="crm-label">Default reminder note (optional)</label>
            <input type="text" id="fu-default-label" class="crm-input" maxlength="60" placeholder="e.g. Monthly check-in" value="${escapeHtml(client.followup_label || '')}">
          </div>`
              : ''
          }
          <div class="crm-fu-save-row">
            ${btn('Save schedule', `data-save-interval="${escapeHtml(client.id)}"`, { variant: repeatOpen ? 'primary' : 'soft', cls: 'crm-fu-save-btn' })}
          </div>
        </div>
      </details>
    </div>
  </details>`;
}

function profilePhotoDisclosureHtml(client, cardCls) {
  if (!ctx.store.canUploadAvatar?.()) return '';
  const hasPhoto = hasAvatar(client);
  return `<details class="crm-panel crm-disclosure crm-photo-panel${cardCls}" id="photo-panel">
    <summary class="crm-disclosure-summary">
      <div class="crm-disclosure-summary-left">
        <span class="crm-photo-summary-avatar">${avatar(client.full_name, avatarSrc(client))}</span>
        <div class="crm-disclosure-summary-main">
          <span class="crm-disclosure-title">Client photo</span>
          <span class="crm-disclosure-sub">${hasPhoto ? 'Change photo' : 'Add a photo'}</span>
        </div>
      </div>
      ${DISCLOSURE_CHEV_SVG}
    </summary>
    <div class="crm-disclosure-body crm-photo-disclosure-body">
      <div class="crm-inline">
        ${avatar(client.full_name, avatarSrc(client))}
        ${btn(hasPhoto ? 'Change photo' : 'Add photo', `data-pick-avatar="${escapeHtml(client.id)}"`, { variant: 'soft' })}
        ${hasPhoto ? btn('Remove photo', `data-remove-avatar="${escapeHtml(client.id)}"`, { variant: 'outline' }) : ''}
        <input type="file" id="avatar-file-input" accept="image/*" hidden data-avatar-client="${escapeHtml(client.id)}">
      </div>
    </div>
  </details>`;
}

function profileOverview(client, state, follow) {
  const pocket = isPocket();
  const bento = isBento();
  const cardCls = pocket ? ' crm-pk-profile-card' : bento ? ' crm-bn-profile-card' : '';

  if (pocket || bento) {
    const nextTouch = pocketNextTouchText(client);
    return `
    <div class="crm-stack">
      ${nextTouch ? `<div class="${bento ? 'crm-bn-inset' : 'crm-pk-inset'}" data-next-touch-note="1"><strong>Next touch:</strong> ${t(nextTouch)}</div>` : ''}
      ${sellerListingPanel(client)}
      ${purchasedPanel(client)}
      ${profileSummaryCardHtml(client, state, cardCls)}
      ${profileFollowUpDisclosureHtml(client, follow, cardCls)}
      ${profilePhotoDisclosureHtml(client, cardCls)}
      <div class="crm-actions-row">
        ${btn('Save to phone', `data-export-vcard="${escapeHtml(client.id)}"`, { variant: 'outline', ico: 'contact' })}
        ${
          client.stage === 'lost_archived'
            ? btn('Restore', `data-restore-client="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'restore' })
            : btn('Archive', `data-archive-client="${escapeHtml(client.id)}"`, { variant: 'outline', ico: 'archived' })
        }
        ${btn('Delete', `data-delete-client="${escapeHtml(client.id)}"`, { variant: 'danger', ico: 'trash' })}
      </div>
    </div>`;
  }

  const dlHtml = `<dl class="crm-dl crm-dl-wide">
        <div><dt>Phone</dt><dd>${t(formatPhoneDisplay(client.phone))}</dd></div>
        <div><dt>Email</dt><dd>${t(client.email || 'Not set')}</dd></div>
        <div><dt>Role</dt><dd>${t(client.client_role)} · prefers ${t(client.preferred_contact)}</dd></div>
        <div><dt>Areas</dt><dd>${t((client.areas || []).join(', ') || areaLabel() || 'Any area')}</dd></div>
        <div><dt>Budget</dt><dd>${t(formatPriceRange(client.min_price, client.max_price))}</dd></div>
        <div><dt>Home</dt><dd>${t(client.home_type || 'Single Family')} · ${client.min_beds || 'Any'} bd / ${client.min_baths || 'Any'} ba</dd></div>
        <div><dt>Must-haves</dt><dd>${t((client.must_haves || []).join(' · ') || 'None yet')}</dd></div>
        <div><dt>Source</dt><dd>${t(client.source_label || 'Manual Add')}${client.source_page ? ` (${t(client.source_page)})` : ''}</dd></div>
        ${!state.client_safe_view && client.tags?.length ? `<div><dt>Tags</dt><dd>${client.tags.map((x) => `<span class="crm-chip">#${t(x)}</span>`).join(' ')}</dd></div>` : ''}
        ${client.stage === 'lost_archived' ? `<div><dt>Archived</dt><dd>${t((client.archive_reason === 'lost' ? 'Lost' : 'Archived') + (client.archive_note ? `: ${client.archive_note}` : ''))} · ${client.archived_at ? escapeHtml(formatIsoDate(client.archived_at)) : 'Date unknown'}</dd></div>` : ''}
      </dl>`;

  return `
    <div class="crm-stack">
      ${sellerListingPanel(client)}
      ${purchasedPanel(client)}
      ${dlHtml}

      <div class="crm-panel crm-followup-panel" id="followup-panel">
        <h3 class="crm-h3">Follow-up</h3>
        ${
          client.stage === 'lost_archived' || ctx.store.canEditFollowUpLabels?.() === false
            ? ''
            : `<div class="crm-form-grid-2">
          <div>
            <label for="fu-next-label" class="crm-label">This reminder</label>
            <input type="text" id="fu-next-label" class="crm-input" maxlength="60" placeholder="Send closing gift" value="${escapeHtml(client.next_followup_label || '')}">
          </div>
          <div>
            <label for="fu-next-date" class="crm-label">Due</label>
            <input type="date" id="fu-next-date" class="crm-input" value="${escapeHtml(String(client.next_followup_on || '').slice(0, 10))}">
          </div>
        </div>`
        }
        <div class="crm-form-grid-2">
          ${
            ctx.store.canEditFollowUpLabels?.() === false
              ? ''
              : `<div>
            <label for="fu-default-label" class="crm-label">Always for this client</label>
            <input type="text" id="fu-default-label" class="crm-input" maxlength="60" placeholder="Monthly check-in" value="${escapeHtml(client.followup_label || '')}">
          </div>`
          }
          <div>
            <label for="profile-interval-input" class="crm-label">Every (days)</label>
            <input type="number" id="profile-interval-input" class="crm-input" min="1" max="365" value="${client.check_in_interval_days}">
          </div>
        </div>
        <div class="crm-inline">
          ${btn('Save', `data-save-interval="${escapeHtml(client.id)}"`, { variant: 'primary' })}
          ${
            client.stage !== 'lost_archived'
              ? `<div class="crm-snooze-chips" role="group" aria-label="Snooze follow-up">
                  <button type="button" class="crm-chip-btn" data-snooze-client="${escapeHtml(client.id)}" data-snooze-days="1">Tomorrow</button>
                  <button type="button" class="crm-chip-btn" data-snooze-client="${escapeHtml(client.id)}" data-snooze-days="3">3 days</button>
                  <button type="button" class="crm-chip-btn" data-snooze-client="${escapeHtml(client.id)}" data-snooze-days="7">1 week</button>
                </div>`
              : ''
          }
        </div>
      </div>

      ${
        ctx.store.canUploadAvatar?.()
          ? `<div class="crm-panel crm-photo-panel" id="photo-panel">
        <h3 class="crm-h3">Photo</h3>
        <div class="crm-inline">
          ${avatar(client.full_name, avatarSrc(client))}
          ${btn(hasAvatar(client) ? 'Change photo' : 'Add photo', `data-pick-avatar="${escapeHtml(client.id)}"`, { variant: 'soft' })}
          ${hasAvatar(client) ? btn('Remove photo', `data-remove-avatar="${escapeHtml(client.id)}"`, { variant: 'outline' }) : ''}
          <input type="file" id="avatar-file-input" accept="image/*" hidden data-avatar-client="${escapeHtml(client.id)}">
        </div>
      </div>`
          : ''
      }

      <div class="crm-actions-row">
        ${btn('Edit', `data-edit-client="${escapeHtml(client.id)}"`, { variant: 'soft' })}
        ${btn('Save to phone', `data-export-vcard="${escapeHtml(client.id)}"`, { variant: 'outline', ico: 'contact' })}
        ${
          client.stage === 'lost_archived'
            ? btn('Restore', `data-restore-client="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'restore' })
            : btn('Archive', `data-archive-client="${escapeHtml(client.id)}"`, { variant: 'outline', ico: 'archived' })
        }
        ${btn('Delete', `data-delete-client="${escapeHtml(client.id)}"`, { variant: 'danger', ico: 'trash' })}
      </div>
    </div>`;
}

function profileNotes(client, notes, state, ui) {
  if (state.client_safe_view) {
    return emptyState('empty-archive', 'Safe view is on');
  }
  const pocket = isPocket();
  const bento = isBento();
  const formCls = pocket ? ' class="crm-panel crm-pk-form-card"' : bento ? ' class="crm-panel crm-bn-form-card"' : '';
  const noteCls = pocket ? ' crm-pk-note-card' : bento ? ' crm-bn-note-card' : '';
  return `
    <div class="crm-stack">
      <form id="profile-note-form" data-crm-form="profile-note" data-note-client-id="${escapeHtml(client.id)}"${formCls}>
        <label for="profile-note-input" class="crm-label">New note</label>
        <textarea id="profile-note-input" class="crm-textarea" rows="3" required></textarea>
        <div class="crm-inline crm-gap-top">
          <button type="submit" class="crm-btn crm-btn-primary"><span>Save</span></button>
          <button type="button" id="btn-voice-note" class="crm-btn crm-btn-soft"><span>${ui.voiceRecording ? 'Stop' : 'Dictate'}</span></button>
        </div>
        <div id="voice-status-msg" class="crm-muted crm-small" aria-live="polite"></div>
      </form>
      <div class="crm-card-list">
        ${
          notes.length
            ? notes
                .map(
                  (n) => `<div class="crm-card crm-card-flat${noteCls}">
                    <div class="crm-split crm-muted crm-small"><span>${escapeHtml(formatDateTimeShort(n.created_at))}${n.via_voice ? ' · Voice' : ''}</span>
                    <button type="button" class="crm-link-btn" data-delete-note="${escapeHtml(n.id)}">Delete</button></div>
                    <div class="crm-pre">${t(n.body)}</div>
                  </div>`,
                )
                .join('')
            : '<p class="crm-muted">No notes yet.</p>'
        }
      </div>
    </div>`;
}

function profileLogs(client, logs) {
  const pocket = isPocket();
  const bento = isBento();
  const formCls = pocket ? ' crm-pk-form-card' : bento ? ' crm-bn-form-card' : '';
  const logCls = pocket ? ' crm-pk-log-card' : bento ? ' crm-bn-log-card' : '';
  return `
    <div class="crm-stack">
      <form id="profile-log-form" data-crm-form="profile-log" data-log-client-id="${escapeHtml(client.id)}" class="crm-panel${formCls}">
        <div class="crm-form-grid-2">
          <div>
            <label for="log-channel-select" class="crm-label">Channel</label>
            <select id="log-channel-select" class="crm-select">
              <option value="call">Call</option><option value="text">Text</option><option value="email">Email</option><option value="meeting">Meeting</option>
            </select>
          </div>
          <div>
            <label for="log-outcome-select" class="crm-label">Outcome</label>
            <select id="log-outcome-select" class="crm-select">${CONTACT_OUTCOMES.map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join('')}</select>
          </div>
        </div>
        <label for="log-note-input" class="crm-label crm-gap-top">Note (optional)</label>
        <input type="text" id="log-note-input" class="crm-input">
        <label for="log-next-touch-input" class="crm-label crm-gap-top">Next touch about (optional)</label>
        <input type="text" id="log-next-touch-input" class="crm-input" maxlength="60" placeholder="e.g. Follow up on inspection, Check pre-approval" autocomplete="off">
        <button type="submit" class="crm-btn crm-btn-primary crm-gap-top"><span>Log</span></button>
      </form>
      <div class="crm-card-list" id="profile-log-list">
        ${
          logs.length
            ? logs
                .map(
                  (l) => `<div class="crm-card crm-card-flat${logCls}" data-log-channel="${escapeHtml(l.channel)}">
                    <div class="crm-split">${badge(`${l.channel} · ${l.outcome}`, 'teal')}<span class="crm-muted crm-small">${escapeHtml(formatDateTimeShort(l.contacted_at))}</span></div>
                    ${l.note ? (pocket ? `<div class="crm-pk-inset crm-pk-inset-compact">${t(l.note)}</div>` : bento ? `<div class="crm-bn-inset crm-bn-inset-compact">${t(l.note)}</div>` : `<div>${t(l.note)}</div>`) : ''}
                  </div>`,
                )
                .join('')
            : '<p class="crm-muted">No contacts logged yet.</p>'
        }
      </div>
    </div>`;
}

export function renderLikedCard(h) {
  const pocket = isPocket();
  const bento = isBento();
  const link = getLikedHouseHref(h);
  const likedCredit = h.listing_slug ? listingCredit(findListing(h.listing_id) || findListing(h.listing_slug)) : '';
  const kindLabel = link.kind === 'amberly' ? 'My listing' : link.kind === 'saved' ? 'Saved link' : 'Map';
  const extraCls = pocket ? ' crm-pk-liked-card' : bento ? ' crm-bn-liked-card' : '';
  const noteCls = pocket ? ' crm-pk-inset' : bento ? ' crm-bn-inset' : '';
  return `<article class="crm-card crm-card-flat crm-liked${extraCls}" data-liked-id="${escapeHtml(h.id)}">
    <div class="crm-liked-row">
      ${houseThumb(h.thumbnail_url, 'crm-thumb')}
      <div class="crm-liked-main">
        <div class="crm-split">
          ${addressLink(h, 'crm-addr-strong').replace('<a ', `<a data-liked-link="${escapeHtml(link.kind)}" `)}
          ${badge(kindLabel, link.kind === 'amberly' ? 'teal' : 'neutral')}
        </div>
        <p class="crm-card-line crm-muted">${h.city ? t(h.city) : ''}${h.city && h.price ? ' · ' : ''}${h.price ? escapeHtml(formatCurrency(h.price)) : ''}</p>
        ${likedCredit ? `<p class="crm-hint crm-credit">${t(likedCredit)}</p>` : ''}
        ${h.note ? `<p class="crm-quote${noteCls}">${t(h.note)}</p>` : ''}
      </div>
    </div>
    <div class="crm-actions-row crm-actions-fill">
      ${buildDirectionsUrl(h.address, h.city) ? `<a class="crm-btn crm-btn-outline" href="${escapeHtml(buildDirectionsUrl(h.address, h.city))}" target="_blank" rel="noopener noreferrer">${icon('pin', 20)}<span>Directions</span></a>` : ''}
      ${btn('Edit', `data-edit-liked="${escapeHtml(h.id)}"`, { variant: 'soft' })}
      ${btn('Remove', `data-delete-liked="${escapeHtml(h.id)}"`, { variant: 'outline', ico: 'trash' })}
    </div>
  </article>`;
}

/** Purchased home panel for the profile overview. */
function purchasedPanel(client) {
  if (client.stage === 'lost_archived') return '';
  if (!client.purchased_address) {
    return client.stage === 'closed'
      ? `<div class="crm-panel crm-purchased is-empty"><div><strong>Purchased home</strong><p class="crm-muted crm-small">Add the house they bought.</p></div>${btn('Add home', `data-open-purchased="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'add' })}</div>`
      : '';
  }
  return `<div class="crm-panel crm-purchased" id="purchased-panel">
    ${houseThumb(client.purchased_thumbnail_url, 'crm-thumb')}
    <div class="crm-purchased-main">
      <strong class="crm-label-strong">Purchased home</strong>
      ${purchasedLink(client, 'crm-addr-strong')}
      ${purchasedMeta(client) ? `<span class="crm-muted crm-small">${t(purchasedMeta(client))}</span>` : ''}
    </div>
    ${btn('Edit', `data-open-purchased="${escapeHtml(client.id)}"`, { variant: 'soft' })}
  </div>`;
}

function profileLiked(client, houses) {
  return `
    <div class="crm-stack">
      ${btn('Add', `data-open-liked="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'add' })}
      ${houses.length ? `<div class="crm-card-list" id="liked-list">${houses.map(renderLikedCard).join('')}</div>` : emptyState('empty-liked', 'No liked homes')}
    </div>`;
}

export function renderProfileHtml(state, todayStr) {
  const ui = ctx.ui;
  const pocket = isPocket();
  const bento = isBento();
  const client = state.clients.find((c) => c.id === ui.activeProfileClientId);
  if (!client) return '';
  const follow = computeFollowUpStatus(client, todayStr);
  const notes = state.notes.filter((n) => n.client_id === client.id);
  const logs = state.contact_logs.filter((l) => l.client_id === client.id);
  const shows = state.showings.filter((s) => s.client_id === client.id);
  const dates = state.key_dates.filter((k) => k.client_id === client.id);
  const liked = state.liked_houses.filter((h) => h.client_id === client.id);
  const tab = ui.activeProfileTab;

  let body = '';
  if (tab === 'overview') body = profileOverview(client, state, follow);
  else if (tab === 'notes') body = profileNotes(client, notes, state, ui);
  else if (tab === 'logs') body = profileLogs(client, logs);
  else if (tab === 'liked') body = profileLiked(client, liked);
  else if (tab === 'showings')
    body = `<div class="crm-stack">${btn('Log tour', `data-open-new-showing="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'add' })}
      ${shows.length ? `<div class="crm-card-list">${shows.map((sh) => renderShowingCard(sh, state, todayStr)).join('')}</div>` : '<p class="crm-muted">No tours yet.</p>'}</div>`;
  else if (tab === 'keydates')
    body = `<div class="crm-stack">${btn('Add', `data-open-new-keydate="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'add' })}
      ${
        dates.length
          ? `<div class="crm-card-list">${dates
              .map((kd) => {
                const st = computeKeyDateStatus(kd, todayStr);
                return pocket
                  ? `<div class="crm-card crm-card-flat crm-pk-kd-card"><div class="crm-split"><div><strong>${t(kd.label)}</strong>
                  <div class="crm-muted crm-small">${escapeHtml(formatDateReadable(st.nextOccurrenceStr))} · ${escapeHtml(st.badgeLabel)}</div></div>
                  <div class="crm-inline"><button type="button" class="crm-pk-cal-pill" data-export-ics="${escapeHtml(kd.id)}">+ Cal</button>${btn('Edit', `data-edit-keydate="${escapeHtml(kd.id)}"`, { variant: 'soft' })}${btn('Remove', `data-delete-keydate="${escapeHtml(kd.id)}"`, { variant: 'outline' })}</div></div></div>`
                  : bento
                    ? `<div class="crm-card crm-card-flat crm-bn-kd-card"><div class="crm-split"><div><strong>${t(kd.label)}</strong>
                  <div class="crm-muted crm-small">${escapeHtml(formatDateReadable(st.nextOccurrenceStr))} · ${escapeHtml(st.badgeLabel)}</div></div>
                  <div class="crm-inline"><button type="button" class="crm-bn-btn is-butter crm-bn-cal-btn" data-export-ics="${escapeHtml(kd.id)}"><span>+ Cal</span></button>${btn('Edit', `data-edit-keydate="${escapeHtml(kd.id)}"`, { variant: 'soft' })}${btn('Remove', `data-delete-keydate="${escapeHtml(kd.id)}"`, { variant: 'outline' })}</div></div></div>`
                    : `<div class="crm-card crm-card-flat"><div class="crm-split"><div><strong>${t(kd.label)}</strong>
                  <div class="crm-muted crm-small">${escapeHtml(formatDateReadable(st.nextOccurrenceStr))} · ${escapeHtml(st.badgeLabel)}</div></div>
                  <div class="crm-inline">${btn('Calendar', `data-export-ics="${escapeHtml(kd.id)}"`, { variant: 'outline' })}${btn('Edit', `data-edit-keydate="${escapeHtml(kd.id)}"`, { variant: 'soft' })}${btn('Remove', `data-delete-keydate="${escapeHtml(kd.id)}"`, { variant: 'outline' })}</div></div></div>`;
              })
              .join('')}</div>`
          : '<p class="crm-muted">No dates yet.</p>'
      }</div>`;

  if (pocket || bento) {
    const p = pocket ? 'crm-pk' : 'crm-bn';
    const compactStatus = profileCompactStatus(client, follow);
    const stageControl =
      client.stage === 'lost_archived'
        ? `${badge(client.archive_reason === 'lost' ? 'Lost' : 'Archived', 'neutral')}${btn('Restore', `data-restore-client="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'restore', cls: 'crm-profile-restore-btn' })}`
        : `<span class="crm-profile-stage-wrap">${stageSelect(client, 'profile-stage-select')}</span>`;
    const moreBtn = pocket
      ? `<button type="button" class="crm-pk-circle-btn crm-profile-more-btn" data-open-more="${escapeHtml(client.id)}" aria-label="More options for ${escapeHtml(plainText(client.full_name))}" title="More">···</button>`
      : `<button type="button" class="crm-bn-btn is-cream crm-bn-btn-sq crm-profile-more-btn" data-open-more="${escapeHtml(client.id)}" aria-label="More options for ${escapeHtml(plainText(client.full_name))}" title="More"><span>···</span></button>`;

    return `
      <div class="crm-dialog-header ${p}-profile-head">
        <div class="crm-dialog-id">
          ${avatar(client.full_name, avatarSrc(client))}
          <div class="${p}-profile-id-text">
            <h2 id="profile-dialog-title" class="crm-dialog-title">${t(client.full_name)} ${client.is_demo ? demoMark() : ''}</h2>
            <div class="crm-profile-meta-row">
              <span class="${p}-role-pill">${t(client.client_role || 'Buyer')}</span>
              ${stageControl}
              <span class="crm-profile-status-line${follow.status === 'overdue' ? ' is-late' : ''}">${escapeHtml(compactStatus)}</span>
            </div>
            ${client.purchased_address && client.stage !== 'lost_archived' ? `<div class="crm-small crm-bought-line">Bought ${purchasedLink(client)}</div>` : ''}
          </div>
        </div>
        <button type="button" class="crm-profile-close-x" data-close-dialog="client-profile-dialog" aria-label="Close profile">${PROFILE_CLOSE_SVG}</button>
      </div>
      <div class="crm-profile-bar ${p}-profile-bar">
        ${btn('Contact', `data-open-contact="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'contact', cls: 'crm-profile-contact-btn' })}
        <div class="crm-profile-section-wrap">
          <label class="crm-sr-only" for="profile-section-select">Profile section</label>
          <select id="profile-section-select" class="crm-select crm-profile-section-select" data-profile-section-select="1" aria-label="Profile section">
            <option value="overview"${tab === 'overview' ? ' selected' : ''}>Overview</option>
            <option value="notes"${tab === 'notes' ? ' selected' : ''}>Notes (${notes.length})</option>
            <option value="logs"${tab === 'logs' ? ' selected' : ''}>Log (${logs.length})</option>
            <option value="showings"${tab === 'showings' ? ' selected' : ''}>Showings (${shows.length})</option>
            <option value="liked"${tab === 'liked' ? ' selected' : ''}>Liked (${liked.length})</option>
            <option value="keydates"${tab === 'keydates' ? ' selected' : ''}>Dates (${dates.length})</option>
          </select>
        </div>
        ${btn('Edit', `data-edit-client="${escapeHtml(client.id)}"`, { variant: 'soft', cls: 'crm-profile-edit-btn' })}
        ${moreBtn}
      </div>
      <div class="crm-dialog-body ${p}-profile-body">${body}</div>`;
  }

  const tabBtn = (key, label, count) =>
    `<button type="button" role="tab" aria-selected="${tab === key}" class="crm-tab ${tab === key ? 'is-active' : ''}" data-profile-tab="${key}">${label}${count !== undefined ? `<span class="crm-count">${count}</span>` : ''}</button>`;

  return `
    <div class="crm-dialog-header">
      <div class="crm-dialog-id">
        ${avatar(client.full_name, avatarSrc(client))}
        <div>
          <h2 id="profile-dialog-title" class="crm-dialog-title">${t(client.full_name)} ${client.is_demo ? demoMark() : ''}</h2>
          <div class="crm-muted crm-small">${escapeHtml(follow.lastContactedLabel)}${client.stage === 'lost_archived' ? '' : ` · ${escapeHtml(follow.urgencyLabel)}`}</div>
          ${client.purchased_address && client.stage !== 'lost_archived' ? `<div class="crm-small crm-bought-line">Bought ${purchasedLink(client)}</div>` : ''}
        </div>
      </div>
      <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="client-profile-dialog" aria-label="Close profile"><span>Close</span></button>
    </div>
    <div class="crm-profile-bar">
      ${
        client.stage === 'lost_archived'
          ? `${badge(client.archive_reason === 'lost' ? 'Lost' : 'Archived', 'neutral')}${btn('Restore', `data-restore-client="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'restore' })}`
          : stageSelect(client, 'profile-stage-select')
      }
      ${btn('Contact', `data-open-contact="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'contact' })}
    </div>
    <div class="crm-tabs" role="tablist" aria-label="Client sections">
      ${tabBtn('overview', 'Overview')}
      ${tabBtn('notes', 'Notes', notes.length)}
      ${tabBtn('logs', 'Log', logs.length)}
      ${tabBtn('showings', 'Showings', shows.length)}
      ${tabBtn('liked', 'Liked', liked.length)}
      ${tabBtn('keydates', 'Dates', dates.length)}
    </div>
    <div class="crm-dialog-body">${body}</div>`;
}

