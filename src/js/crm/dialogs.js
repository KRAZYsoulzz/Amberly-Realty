/**
 * Dialog builders (native <dialog>): confirm, archive, contact chooser, more sheet,
 * client form, showing form, key date form, liked house form, auth gate.
 */
import { findListing, findListingByRowId, getListings, listingCredit } from './listings.js';
import { sellerListingPickHtml, stageOptionsHtmlForRole } from './seller-listing.js';
import { areaLabel, defaultArea, getProfile, getServiceAreas, listingPageUrl, slugify } from './profile.js';
import {
  addCalendarDays,
  escapeHtml,
  getFriendlyFirstName,
  getTodayDateString,
  HOME_TYPES,
  KEY_DATE_TYPES,
  roleKind,
  STAGE_DEFAULT_INTERVALS,
  stageForRole,
} from './models.js';
import { icon } from './icons.js';
import { listingHeroUrl } from './liked.js';
import { AVATAR_SIZE, canvasToWebp, loadImageFromFile, renderAvatarCanvas } from './avatars.js';
import { brandMark, t } from './ui.js';
import { ctx } from './ctx.js';
import { buildTestNotificationSample, normalizeNotificationPrefs } from './notifications.js';
import { getPushStatus } from './native-push.js';
import { getOtaStatus } from './ota-updater.js';
import {
  buildListingShareSmsBody,
  buildSmsHref,
  buildSmsTemplates,
  matchBuyersForListing,
} from './enrichments.js';
import { CRM_STYLES, getCrmStyleMeta, loadCrmStyle } from './themes.js';

function show(dialogId, html) {
  const dialog = document.getElementById(dialogId);
  const container = document.getElementById(`${dialogId}-content`);
  if (!dialog || !container) return null;
  const wasOpen = dialog.open;
  const prevDialogScroll = wasOpen ? dialog.scrollTop : 0;
  const prevContainerScroll = wasOpen ? container.scrollTop : 0;
  const prevBodyScroll = wasOpen ? container.querySelector('.crm-dialog-body')?.scrollTop || 0 : 0;
  container.innerHTML = html;
  if (!wasOpen) {
    dialog.showModal();
  } else {
    const restoreScroll = () => {
      if (!dialog.open) return;
      dialog.scrollTop = prevDialogScroll;
      container.scrollTop = prevContainerScroll;
      const body = container.querySelector('.crm-dialog-body');
      if (body) body.scrollTop = prevBodyScroll;
    };
    restoreScroll();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(restoreScroll);
  }
  return container;
}

function header(id, title, closeId, opts = {}) {
  const { kicker = '', subtitle = '', closeLabel = 'Close', sheet = false } =
    typeof opts === 'string' ? { closeLabel: opts } : opts;
  const cls = sheet ? 'crm-dialog-header crm-sheet-head' : 'crm-dialog-header crm-modal-head';
  return `<div class="${cls}">
    <div class="crm-dialog-head-text">
      ${kicker ? `<span class="crm-modal-kicker">${escapeHtml(kicker)}</span>` : ''}
      <h2 id="${id}" class="crm-dialog-title">${title}</h2>
      ${subtitle ? `<p class="crm-dialog-sub crm-muted crm-small">${subtitle}</p>` : ''}
    </div>
    <button type="button" class="crm-btn crm-btn-outline crm-dialog-close" data-close-dialog="${closeId}" aria-label="${escapeHtml(closeLabel)}"><span>Close</span></button>
  </div>`;
}

function authHeader(id, title, subtitle = '', { kicker = '', closeId = '', closeLabel = 'Close' } = {}) {
  return `<div class="crm-dialog-header crm-auth-hero">
    <div class="crm-dialog-id crm-auth-brand">
      ${brandMark(36)}
      <div class="crm-dialog-head-text">
        ${kicker ? `<span class="crm-modal-kicker">${escapeHtml(kicker)}</span>` : ''}
        <h2 id="${id}" class="crm-dialog-title">${title}</h2>
        ${subtitle ? `<div class="crm-dialog-sub crm-muted crm-small">${subtitle}</div>` : ''}
      </div>
    </div>
    ${closeId ? `<button type="button" class="crm-btn crm-btn-outline crm-dialog-close" data-close-dialog="${closeId}" aria-label="${escapeHtml(closeLabel)}"><span>Close</span></button>` : ''}
  </div>`;
}

/* ---------- confirm ---------- */

export function openConfirmModal({
  title = 'Are you sure?',
  kicker = 'Confirm',
  message = '',
  bodyHtml = '',
  confirmLabel = 'Confirm',
  confirmVariant = 'danger',
  onConfirm,
}) {
  ctx.ui.pendingConfirmAction = typeof onConfirm === 'function' ? onConfirm : null;
  show(
    'crm-confirm-dialog',
    `${header('crm-confirm-dialog-title', escapeHtml(title), 'crm-confirm-dialog', { kicker, sheet: true })}
    <div class="crm-dialog-body crm-confirm-body">
      ${message ? `<p class="crm-confirm-msg">${escapeHtml(message)}</p>` : ''}
      ${bodyHtml}
    </div>
    <div class="crm-dialog-footer">
      <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="crm-confirm-dialog"><span>Cancel</span></button>
      <button type="button" id="btn-confirm-dialog-accept" class="crm-btn crm-btn-${escapeHtml(confirmVariant)}"><span>${escapeHtml(confirmLabel)}</span></button>
    </div>`,
  );
}

export function openArchiveConfirm(client, onConfirm) {
  openConfirmModal({
    title: `Archive ${client.full_name}?`,
    kicker: 'Archive client',
    message: 'They leave Today, Pipeline and reminders. You can restore them anytime.',
    bodyHtml: `
      <div class="crm-sheet-section">
        <fieldset class="crm-fieldset">
          <legend class="crm-label">Type</legend>
          <div class="crm-seg" role="radiogroup">
            <label class="crm-seg-opt"><input type="radio" name="archive_kind" value="archived" checked><span>Archived</span></label>
            <label class="crm-seg-opt"><input type="radio" name="archive_kind" value="lost"><span>Lost</span></label>
          </div>
        </fieldset>
        <div>
          <label for="archive-reason-input" class="crm-label crm-gap-top">Reason (optional)</label>
          <input type="text" id="archive-reason-input" class="crm-input" maxlength="240" autocomplete="off">
        </div>
      </div>`,
    confirmLabel: 'Archive',
    confirmVariant: 'primary',
    onConfirm: () => {
      const kind = document.querySelector('#crm-confirm-dialog input[name="archive_kind"]:checked')?.value || 'archived';
      const note = document.getElementById('archive-reason-input')?.value || '';
      onConfirm({ reason: kind, note });
    },
  });
}

/* ---------- contact chooser ---------- */

export function contactHref(client, channel) {
  const raw = String(client?.phone || '').trim();
  const phone = (raw.startsWith('+') ? '+' : '') + raw.replace(/\D/g, '');
  if (channel === 'call') return phone ? `tel:${phone}` : '';
  if (channel === 'text') return phone ? `sms:${phone}` : '';
  if (channel === 'email') {
    const mail = String(client?.email || '').trim();
    return mail ? `mailto:${mail}` : '';
  }
  return '';
}

export function openContactDialog(clientId) {
  const state = ctx.store.getState();
  const client = state.clients.find((c) => c.id === clientId);
  if (!client) return;
  const row = (channel, label, value, missing) => {
    const href = contactHref(client, channel);
    const ico = `<span class="crm-sheet-ico" aria-hidden="true">${icon(channel, 32)}</span>`;
    if (!href) {
      return `<div class="crm-contact-row is-disabled" aria-disabled="true" data-contact-row="${channel}">${ico}<span class="crm-contact-text"><strong>${label}</strong><span>${missing}</span></span></div>`;
    }
    return `<a class="crm-contact-row" href="${escapeHtml(href)}" data-one-tap-contact="${channel}" data-client-id="${escapeHtml(client.id)}" data-contact-row="${channel}">${ico}<span class="crm-contact-text"><strong>${label}</strong><span>${escapeHtml(value)}</span></span></a>`;
  };
  const hasPhone = Boolean(contactHref(client, 'text'));
  const templates = hasPhone ? buildSmsTemplates(client, state, getTodayDateString()) : [];
  const templateHtml = templates.length
    ? `<div class="crm-sms-templates crm-sheet-section">
        <span class="crm-label crm-sheet-label">Quick text templates</span>
        <div class="crm-sms-chips">
          ${templates
            .map(
              (tpl) => `<a class="crm-sms-chip" href="${escapeHtml(buildSmsHref(client.phone, tpl.body))}" data-one-tap-contact="text" data-client-id="${escapeHtml(client.id)}" data-contact-note="${escapeHtml(`Quick text: ${tpl.label}`)}" title="${escapeHtml(tpl.body)}">
                <strong>${escapeHtml(tpl.label)}</strong>
                <span>${escapeHtml(tpl.body)}</span>
              </a>`,
            )
            .join('')}
        </div>
      </div>`
    : '';
  show(
    'crm-contact-dialog',
    `${header('crm-contact-dialog-title', `Contact ${t(getFriendlyFirstName(client.full_name))}`, 'crm-contact-dialog', {
      kicker: 'Reach out',
      subtitle: client.preferred_contact ? `Prefers ${escapeHtml(client.preferred_contact)}` : '',
      sheet: true,
    })}
    <div class="crm-contact-list">
      <div class="crm-sheet-section crm-contact-channels">
        ${row('call', 'Call', client.phone || '', 'No phone')}
        ${row('text', 'Text', client.phone || '', 'No phone')}
        ${row('email', 'Email', client.email || '', 'No email')}
      </div>
      ${templateHtml}
    </div>`,
  );
}

/* ---------- more sheet ---------- */

export function openMoreSheet(clientId) {
  const client = ctx.store.getState().clients.find((c) => c.id === clientId);
  if (!client) return;
  const item = (ico, label, attrs, extraClass = '') =>
    `<button type="button" class="crm-contact-row crm-more-row${extraClass ? ` ${extraClass}` : ''}" ${attrs}><span class="crm-sheet-ico" aria-hidden="true">${icon(ico, 32)}</span><span class="crm-contact-text"><strong>${label}</strong></span></button>`;
  const container = show(
    'crm-more-dialog',
    `${header('crm-more-dialog-title', t(client.full_name), 'crm-more-dialog', {
      kicker: 'Quick actions',
      subtitle: client.client_role ? escapeHtml(client.client_role) : '',
      sheet: true,
    })}
    <div class="crm-contact-list">
      <div class="crm-sheet-section">
        ${item('log', 'Log', `data-open-profile="${escapeHtml(client.id)}" data-profile-tab="logs" data-close-dialog="crm-more-dialog"`)}
        ${item('showings', 'Log tour', `data-open-new-showing="${escapeHtml(client.id)}" data-close-dialog="crm-more-dialog"`)}
        ${item('liked', 'Liked homes', `data-open-profile="${escapeHtml(client.id)}" data-profile-tab="liked" data-close-dialog="crm-more-dialog"`)}
        ${item('note', 'Follow-up', `data-open-profile="${escapeHtml(client.id)}" data-profile-tab="overview" data-scroll-followup="1" data-close-dialog="crm-more-dialog"`)}
      </div>
      <div class="crm-sheet-section">
        <div class="crm-contact-row crm-more-snooze">
          <span class="crm-sheet-ico" aria-hidden="true">${icon('snooze', 32)}</span>
          <div class="crm-more-snooze-body">
            <strong>Snooze</strong>
            <div class="crm-snooze-chips" role="group" aria-label="Snooze duration">
              <button type="button" class="crm-chip-btn" data-snooze-client="${escapeHtml(client.id)}" data-snooze-days="1" data-close-dialog="crm-more-dialog">Tomorrow</button>
              <button type="button" class="crm-chip-btn" data-snooze-client="${escapeHtml(client.id)}" data-snooze-days="3" data-close-dialog="crm-more-dialog">3 days</button>
              <button type="button" class="crm-chip-btn" data-snooze-client="${escapeHtml(client.id)}" data-snooze-days="7" data-close-dialog="crm-more-dialog">1 week</button>
            </div>
          </div>
        </div>
      </div>
      <div class="crm-sheet-section">
        ${item('archived', 'Archive', `data-archive-client="${escapeHtml(client.id)}" data-close-dialog="crm-more-dialog"`, 'crm-row-danger')}
      </div>
    </div>`,
  );
  container?.querySelector('.crm-more-snooze')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-snooze-client]')) {
      document.getElementById('crm-more-dialog')?.close();
    }
  });
}

/* ---------- client form ---------- */

export function openClientFormModal(clientId = null) {
  const state = ctx.store.getState();
  const existing = clientId ? state.clients.find((c) => c.id === clientId) : null;
  const selectedAreas = new Set(existing?.areas || (defaultArea() ? [defaultArea()] : []));
  const knownAreas = Array.from(
    new Set([...getServiceAreas(), ...state.clients.flatMap((c) => (Array.isArray(c.areas) ? c.areas : [])), ...selectedAreas]),
  );
  const formRole = existing?.client_role || 'Buyer';
  const formStage = existing?.stage || stageForRole('lead', formRole);
  const stageDefaultInterval = STAGE_DEFAULT_INTERVALS[formStage] || 14;
  const defaultInterval = existing?.check_in_interval_days || stageDefaultInterval;
  const hasCustomInterval = Boolean(
    existing?.check_in_interval_days && Number(existing.check_in_interval_days) !== stageDefaultInterval,
  );
  const archived = existing?.stage === 'lost_archived';
  const sellerListings = getListings();

  const container = show(
    'client-form-dialog',
    `${header('client-form-dialog-title', existing ? `Edit ${t(existing.full_name)}` : 'Add client', 'client-form-dialog', {
      kicker: existing ? 'Edit client' : 'New client',
      subtitle: existing ? 'Update details, home criteria, or follow-up reminder.' : 'Add a buyer, seller, or lead to your workspace.',
    })}
    <form id="crm-client-modal-form" data-crm-form="client-modal" class="crm-dialog-form">
      <div class="crm-dialog-body crm-form-grid">
        <input type="hidden" id="cf-client-id" name="client_id" value="${escapeHtml(existing?.id || '')}">
        <div class="crm-form-error" id="cf-error" role="alert" hidden></div>
        <div class="crm-form-section">
          <span class="crm-form-section-title">Contact &amp; role</span>
          <div class="crm-form-grid-2">
            <div>
              <label class="crm-label" for="cf-full-name">Full name *</label>
              <input type="text" id="cf-full-name" name="full_name" class="crm-input" value="${escapeHtml(existing?.full_name || '')}" placeholder="Sarah Jenkins" required>
            </div>
            ${
              archived
                ? '<input type="hidden" name="stage" value="lost_archived">'
                : `<div>
              <label class="crm-label" for="cf-stage">Stage</label>
              <select id="cf-stage" name="stage" class="crm-select">
                ${stageOptionsHtmlForRole(formRole, formStage)}
              </select>
            </div>`
            }
          </div>
          <div class="crm-form-grid-2">
            <div>
              <label class="crm-label" for="cf-phone">Phone</label>
              <input type="tel" id="cf-phone" name="phone" class="crm-input" value="${escapeHtml(existing?.phone || '')}" placeholder="(682) 555-0142">
            </div>
            <div>
              <label class="crm-label" for="cf-email">Email</label>
              <input type="email" id="cf-email" name="email" class="crm-input" value="${escapeHtml(existing?.email || '')}" placeholder="sarah@example.com">
            </div>
          </div>
          <div class="crm-form-grid-2">
            <div>
              <label class="crm-label" for="cf-role">Role</label>
              <select id="cf-role" name="client_role" class="crm-select">
                ${['Buyer', 'Seller', 'Buyer & Seller'].map((r) => `<option value="${escapeHtml(r)}"${(existing?.client_role || 'Buyer') === r ? ' selected' : ''}>${escapeHtml(r)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="crm-label" for="cf-preferred-contact">Prefers</label>
              <select id="cf-preferred-contact" name="preferred_contact" class="crm-select">
                ${['Text', 'Call', 'Email'].map((ch) => `<option value="${ch}"${(existing?.preferred_contact || 'Text') === ch ? ' selected' : ''}>${ch}</option>`).join('')}
              </select>
            </div>
          </div>
          <fieldset class="crm-fieldset" id="cf-seller-listing"${roleKind(formRole) === 'buyer' ? ' hidden' : ''}>
            <legend class="crm-label">Their listing</legend>
            <label class="crm-label" for="cf-sl-pick">Pick one of your listings</label>
            <select id="cf-sl-pick" name="seller_listing_pick" class="crm-select">
              ${sellerListingPickHtml(existing, sellerListings, findListingByRowId)}
            </select>
            <div id="cf-sl-custom" hidden>
              <label class="crm-label" for="cf-sl-address">Address</label>
              <input type="text" id="cf-sl-address" name="seller_listing_address" class="crm-input" maxlength="240" value="${escapeHtml(existing?.seller_listing_address || '')}" placeholder="412 Maple Street" autocomplete="off">
              <label class="crm-label" for="cf-sl-url">Link</label>
              <input type="text" id="cf-sl-url" name="seller_listing_url" class="crm-input" inputmode="url" maxlength="500" value="${escapeHtml(existing?.seller_listing_url || '')}" placeholder="https://" autocomplete="off">
            </div>
          </fieldset>
        </div>
        <div class="crm-form-section">
          <span class="crm-form-section-title">Home search</span>
          <div>
            <label class="crm-label" for="cf-home-type">Home type</label>
            <select id="cf-home-type" name="home_type" class="crm-select">
              ${HOME_TYPES.map((ht) => `<option value="${escapeHtml(ht)}"${(existing?.home_type || 'Single Family') === ht ? ' selected' : ''}>${escapeHtml(ht)}</option>`).join('')}
            </select>
          </div>
          <div class="crm-form-grid-2">
            <div>
              <label class="crm-label" for="cf-min-price">Min price ($)</label>
              <input type="number" id="cf-min-price" name="min_price" class="crm-input" step="5000" value="${existing?.min_price ?? ''}" placeholder="280000">
            </div>
            <div>
              <label class="crm-label" for="cf-max-price">Max price ($)</label>
              <input type="number" id="cf-max-price" name="max_price" class="crm-input" step="5000" value="${existing?.max_price ?? ''}" placeholder="420000">
            </div>
          </div>
          <div class="crm-form-grid-2">
            <div>
              <label class="crm-label" for="cf-beds">Min beds</label>
              <input type="number" id="cf-beds" name="min_beds" class="crm-input" min="0" value="${existing?.min_beds ?? ''}" placeholder="3">
            </div>
            <div>
              <label class="crm-label" for="cf-baths">Min baths</label>
              <input type="number" id="cf-baths" name="min_baths" class="crm-input" min="0" step="0.5" value="${existing?.min_baths ?? ''}" placeholder="2">
            </div>
          </div>
          <fieldset class="crm-fieldset">
            <legend class="crm-label">Areas</legend>
            <div class="crm-area-chips" id="cf-area-chips">
              ${knownAreas.map((area) => `<button type="button" class="crm-area-toggle ${selectedAreas.has(area) ? 'is-selected' : ''}" aria-pressed="${selectedAreas.has(area)}" data-toggle-area="${escapeHtml(area)}">${escapeHtml(area)}</button>`).join('')}
            </div>
            <label class="crm-label" for="cf-area-add">Add areas (comma separated)</label>
            <input type="text" id="cf-area-add" name="area_add" class="crm-input" maxlength="120" placeholder="${escapeHtml(areaLabel() || 'Downtown, Lakeside')}" autocomplete="off">
          </fieldset>
          <div>
            <label class="crm-label" for="cf-must-haves">Must-haves (comma separated)</label>
            <input type="text" id="cf-must-haves" name="must_haves" class="crm-input" value="${escapeHtml((existing?.must_haves || []).join(', '))}" placeholder="Fenced yard, Workshop">
          </div>
        </div>
        <div class="crm-form-section">
          <span class="crm-form-section-title">Follow-up &amp; tags</span>
          <div class="crm-form-grid-2">
            <div>
              <label class="crm-label" for="cf-next-touch">Next touch about (optional)</label>
              <input type="text" id="cf-next-touch" name="next_followup_label" class="crm-input" maxlength="60" value="${escapeHtml(existing?.next_followup_label || '')}" placeholder="Check pre-approval, Send comps" autocomplete="off">
            </div>
            <div>
              <label class="crm-label" for="cf-next-date">Remind me on (optional)</label>
              <input type="date" id="cf-next-date" name="next_followup_on" class="crm-input" value="${escapeHtml(existing?.next_followup_on?.slice(0, 10) || '')}">
            </div>
          </div>
          <div class="crm-form-grid-2">
            <div>
              <label class="crm-label" for="cf-interval">Repeat every (days, optional)</label>
              <input type="number" id="cf-interval" name="check_in_interval_days" class="crm-input" min="1" max="365" value="${hasCustomInterval ? existing.check_in_interval_days : ''}" placeholder="Auto (${defaultInterval}d)">
            </div>
            <div>
              <label class="crm-label" for="cf-tags">Tags (comma separated)</label>
              <input type="text" id="cf-tags" name="tags" class="crm-input" value="${escapeHtml((existing?.tags || []).join(', '))}" placeholder="Pre-approved, Dog lover">
            </div>
          </div>
        </div>
      </div>
      <div class="crm-dialog-footer">
        <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="client-form-dialog"><span>Cancel</span></button>
        <button type="submit" id="btn-save-client-submit" class="crm-btn crm-btn-primary"><span>Save</span></button>
      </div>
    </form>`,
  );

  if (container) {
    const cfStage = container.querySelector('#cf-stage');
    const cfInterval = container.querySelector('#cf-interval');
    const cfRole = container.querySelector('#cf-role');
    const slWrap = container.querySelector('#cf-seller-listing');
    const slPick = container.querySelector('#cf-sl-pick');
    const slCustom = container.querySelector('#cf-sl-custom');
    const syncCustom = () => {
      if (slCustom && slPick) slCustom.hidden = slPick.value !== 'custom';
    };
    const syncIntervalPlaceholder = () => {
      if (!cfInterval || !cfStage) return;
      const nextDefault = STAGE_DEFAULT_INTERVALS[cfStage.value] || 14;
      cfInterval.placeholder = `Auto (${nextDefault}d)`;
    };
    syncCustom();
    slPick?.addEventListener('change', syncCustom);

    // Changing the role swaps the stage list (buyer, seller, or both) and shows or hides "Their listing".
    cfRole?.addEventListener('change', () => {
      if (slWrap) slWrap.hidden = roleKind(cfRole.value) === 'buyer';
      if (cfStage) {
        const next = stageForRole(cfStage.value, cfRole.value);
        cfStage.innerHTML = stageOptionsHtmlForRole(cfRole.value, next);
        cfStage.value = next;
        if (!existing) syncIntervalPlaceholder();
      }
    });

    if (!existing && cfStage && cfInterval) {
      cfStage.addEventListener('change', syncIntervalPlaceholder);
    }
  }
}

/* ---------- showing form ---------- */

export function openShowingFormModal(
  preselectedClientId = '',
  preselectedListingId = '',
  { showing = null, sharedUrl = '', sharedAddress = '' } = {},
) {
  const state = ctx.store.getState();
  const todayStr = getTodayDateString();
  const listings = getListings();
  const matchedExistingListing = showing
    ? listings.find(
        (l) =>
          (showing.listing_id && String(l.id) === String(showing.listing_id)) ||
          (showing.listing_slug && l.slug === showing.listing_slug),
      )
    : null;
  const useCustom = Boolean(sharedUrl || sharedAddress || (showing && !matchedExistingListing));
  const defaultListing = useCustom
    ? null
    : matchedExistingListing ||
      listings.find((l) => String(l.id) === String(preselectedListingId)) ||
      listings[0] ||
      null;
  const clients = state.clients.filter(
    (c) => c.stage !== 'lost_archived' || (showing && c.id === showing.client_id),
  );
  const pickedClientId = showing?.client_id || preselectedClientId;
  const ratingVal = Number(showing?.rating || 5);
  const interestVal = showing?.interest_level || 'Loved it';

  const container = show(
    'showing-form-dialog',
    `${header('showing-form-dialog-title', showing ? 'Edit tour' : 'Log tour', 'showing-form-dialog', {
      kicker: 'Tour log',
      subtitle: 'Record the home, rating, and buyer impressions.',
    })}
    <form id="crm-showing-modal-form" data-crm-form="showing-modal" class="crm-dialog-form">
      <div class="crm-dialog-body crm-form-grid">
        <input type="hidden" name="showing_id" value="${escapeHtml(showing?.id || '')}">
        <div class="crm-form-section">
          <span class="crm-form-section-title">Tour details</span>
          <div class="crm-form-grid-2">
            <div>
              <label class="crm-label" for="sf-client-id">Client *</label>
              <select id="sf-client-id" name="client_id" class="crm-select" required>
                ${clients.map((c) => `<option value="${escapeHtml(c.id)}"${c.id === pickedClientId ? ' selected' : ''}>${t(c.full_name)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="crm-label" for="sf-date">Date *</label>
              <input type="date" id="sf-date" name="showing_date" class="crm-input" value="${escapeHtml(String(showing?.showing_date || todayStr).slice(0, 10))}" required>
            </div>
          </div>
          <div>
            <label class="crm-label" for="sf-listing-source">Home</label>
            <select id="sf-listing-source" name="listing_source" class="crm-select">
              ${listings.map((l) => `<option value="${escapeHtml(String(l.id))}"${!useCustom && String(l.id) === String(defaultListing?.id) ? ' selected' : ''}>${t(l.address)} (${t(l.priceFormatted)})</option>`).join('')}
              <option value="custom"${useCustom || !defaultListing ? ' selected' : ''}>Other address</option>
            </select>
            <p class="crm-hint crm-credit" id="sf-listing-credit">${t(listingCredit(defaultListing))}</p>
          </div>
          <div id="sf-custom-address-fields" class="crm-form-grid-2"${!useCustom && defaultListing ? ' hidden' : ''}>
            <div>
              <label class="crm-label" for="sf-custom-addr">Street address *</label>
              <input type="text" id="sf-custom-addr" class="crm-input" value="${escapeHtml(showing?.property_address || sharedAddress || '')}" placeholder="412 Oak Ridge Rd">
            </div>
            <div>
              <label class="crm-label" for="sf-custom-city">City</label>
              <input type="text" id="sf-custom-city" class="crm-input" value="${escapeHtml(showing?.property_city || '')}" placeholder="City, ST">
            </div>
            <div>
              <label class="crm-label" for="sf-custom-price">Price ($)</label>
              <input type="number" id="sf-custom-price" class="crm-input" value="${showing?.property_price ?? ''}">
            </div>
            <div>
              <label class="crm-label" for="sf-custom-link">Listing link</label>
              <input type="text" id="sf-custom-link" class="crm-input" inputmode="url" value="${escapeHtml(showing?.property_listing_url || sharedUrl || '')}" placeholder="https://" autocomplete="off">
            </div>
            <div>
              <label class="crm-label" for="sf-custom-photo">Photo link (optional)</label>
              <input type="text" id="sf-custom-photo" class="crm-input" inputmode="url" value="${escapeHtml(showing?.property_thumb_url || '')}" placeholder="https://" autocomplete="off">
            </div>
          </div>
        </div>
        <div class="crm-form-section">
          <span class="crm-form-section-title">Impressions &amp; next step</span>
          <div class="crm-form-grid-2">
            <div>
              <label class="crm-label" for="sf-rating">Rating</label>
              <select id="sf-rating" name="rating" class="crm-select">
                <option value="5"${ratingVal === 5 ? ' selected' : ''}>5 of 5 · Loved it</option>
                <option value="4"${ratingVal === 4 ? ' selected' : ''}>4 of 5 · Strong</option>
                <option value="3"${ratingVal === 3 ? ' selected' : ''}>3 of 5 · Maybe</option>
                <option value="2"${ratingVal === 2 ? ' selected' : ''}>2 of 5 · Not quite</option>
                <option value="1"${ratingVal === 1 ? ' selected' : ''}>1 of 5 · Passed</option>
              </select>
            </div>
            <div>
              <label class="crm-label" for="sf-interest">Interest</label>
              <select id="sf-interest" name="interest_level" class="crm-select">
                ${[
                  ['Loved it', 'Loved it'],
                  ['Top Contender', 'Top contender'],
                  ['Maybe', 'Maybe'],
                  ['Passed', 'Passed'],
                ]
                  .map(([val, lbl]) => `<option value="${val}"${interestVal === val ? ' selected' : ''}>${lbl}</option>`)
                  .join('')}
              </select>
            </div>
          </div>
          <div>
            <label class="crm-label" for="sf-feedback">Feedback</label>
            <textarea id="sf-feedback" name="feedback" class="crm-textarea" rows="3">${escapeHtml(showing?.feedback || '')}</textarea>
          </div>
          <div>
            <label class="crm-label" for="sf-next-touch">Next touch about (optional)</label>
            <input type="text" id="sf-next-touch" name="next_followup_label" class="crm-input" maxlength="60" placeholder="Follow up on offer, Send disclosures" autocomplete="off">
          </div>
        </div>
      </div>
      <div class="crm-dialog-footer">
        <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="showing-form-dialog"><span>Cancel</span></button>
        <button type="submit" class="crm-btn crm-btn-primary"><span>Save</span></button>
      </div>
    </form>`,
  );
  const sourceSelect = container?.querySelector('#sf-listing-source');
  const customWrap = container?.querySelector('#sf-custom-address-fields');
  if (sourceSelect && customWrap) {
    const creditEl = container.querySelector('#sf-listing-credit');
    sourceSelect.addEventListener('change', () => {
      customWrap.hidden = sourceSelect.value !== 'custom';
      if (creditEl) creditEl.textContent = listingCredit(findListing(sourceSelect.value));
    });
  }
}

/* ---------- key date form ---------- */

export function openKeyDateFormModal(preselectedClientId = '', { kd = null, date = '' } = {}) {
  const state = ctx.store.getState();
  const todayStr = getTodayDateString();
  const clients = state.clients.filter((c) => c.stage !== 'lost_archived');
  const container = show(
    'keydate-form-dialog',
    `${header('keydate-form-dialog-title', kd ? 'Edit key date' : 'Add key date', 'keydate-form-dialog', {
      kicker: 'Key date',
      subtitle: 'Keep important milestones and reminders on your calendar.',
    })}
    <form id="crm-keydate-modal-form" data-crm-form="keydate-modal" class="crm-dialog-form">
      <div class="crm-dialog-body crm-form-grid">
        <input type="hidden" name="kd_id" value="${escapeHtml(kd?.id || '')}">
        <div class="crm-form-section">
          <span class="crm-form-section-title">Milestone &amp; reminder</span>
          <div class="crm-form-grid-2">
            <div>
              <label class="crm-label" for="kf-client-id">Client *</label>
              <select id="kf-client-id" name="client_id" class="crm-select" required>
                ${clients.map((c) => `<option value="${escapeHtml(c.id)}"${c.id === (kd?.client_id || preselectedClientId) ? ' selected' : ''}>${t(c.full_name)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="crm-label" for="kf-type">Type</label>
              <select id="kf-type" name="date_type" class="crm-select">
                ${KEY_DATE_TYPES.map((k) => `<option value="${escapeHtml(k.key)}"${k.key === kd?.date_type ? ' selected' : ''}>${escapeHtml(k.label)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="crm-form-grid-2">
            <div>
              <label class="crm-label" for="kf-label">Label *</label>
              <input type="text" id="kf-label" name="label" class="crm-input" value="${escapeHtml(kd?.label || 'Birthday')}" required>
            </div>
            <div>
              <label class="crm-label" for="kf-date">Date *</label>
              <input type="date" id="kf-date" name="event_date" class="crm-input" value="${escapeHtml(String(kd?.event_date || date || todayStr).slice(0, 10))}" required>
            </div>
          </div>
          <div class="crm-form-grid-2">
            <div>
              <label class="crm-label" for="kf-reminder">Remind (days before)</label>
              <input type="number" id="kf-reminder" name="reminder_days_before" class="crm-input" min="0" max="90" value="${kd ? Number(kd.reminder_days_before ?? 7) : 7}">
            </div>
            <label class="crm-check" for="kf-recurring">
              <input type="checkbox" id="kf-recurring" name="recurring_annual"${!kd || kd.recurring_annual ? ' checked' : ''}>
              <span>Repeats every year</span>
            </label>
          </div>
        </div>
      </div>
      <div class="crm-dialog-footer">
        <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="keydate-form-dialog"><span>Cancel</span></button>
        <button type="submit" class="crm-btn crm-btn-primary"><span>Save</span></button>
      </div>
    </form>`,
  );
  const kfType = container?.querySelector('#kf-type');
  const kfRecurring = container?.querySelector('#kf-recurring');
  const kfLabel = container?.querySelector('#kf-label');
  if (kfType && kfRecurring) {
    kfType.addEventListener('change', () => {
      const meta = KEY_DATE_TYPES.find((k) => k.key === kfType.value);
      if (meta) {
        kfRecurring.checked = Boolean(meta.defaultRecurring);
        if (kfLabel) kfLabel.value = meta.label;
      }
    });
  }
}

/* ---------- liked house form ---------- */

export function openLikedFormModal(clientId, houseId = null, { prefillAddress = '', prefillUrl = '' } = {}) {
  const state = ctx.store.getState();
  const existing = houseId ? state.liked_houses.find((h) => h.id === houseId) : null;
  const pickedId =
    existing && existing.listing_slug
      ? String(getListings().find((l) => l.slug === existing.listing_slug)?.id || 'other')
      : 'other';
  const container = show(
    'liked-form-dialog',
    `${header('liked-form-dialog-title', existing ? 'Edit liked home' : 'Add liked home', 'liked-form-dialog', {
      kicker: 'Liked homes',
      subtitle: 'Save a listing or address this client wants to revisit.',
    })}
    <form id="crm-liked-modal-form" data-crm-form="liked-modal" class="crm-dialog-form">
      <div class="crm-dialog-body crm-form-grid">
        <input type="hidden" name="client_id" value="${escapeHtml(clientId)}">
        <input type="hidden" name="house_id" value="${escapeHtml(existing?.id || '')}">
        <div class="crm-form-error" id="lf-error" role="alert" hidden></div>
        <div class="crm-form-section">
          <span class="crm-form-section-title">Property details</span>
          <div>
            <label class="crm-label" for="lf-listing">Pick a listing</label>
            <select id="lf-listing" name="listing" class="crm-select">
              <option value="other"${pickedId === 'other' ? ' selected' : ''}>Other address</option>
              ${getListings().map((l) => `<option value="${escapeHtml(String(l.id))}"${pickedId === String(l.id) ? ' selected' : ''}>${t(l.address)} (${t(l.priceFormatted)})</option>`).join('')}
            </select>
            <p class="crm-hint crm-credit" id="lf-listing-credit">${t(listingCredit(findListing(pickedId)))}</p>
          </div>
          <div>
            <label class="crm-label" for="lf-address">Address *</label>
            <input type="text" id="lf-address" name="address" class="crm-input" value="${escapeHtml(existing?.address || prefillAddress || '')}" maxlength="240" required autocomplete="off">
          </div>
          <div>
            <label class="crm-label" for="lf-link">Listing link (optional)</label>
            <input type="text" id="lf-link" name="listing_url" class="crm-input" inputmode="url" value="${escapeHtml(existing?.listing_url || prefillUrl || '')}" placeholder="https://" autocomplete="off">
          </div>
          <div>
            <label class="crm-label" for="lf-photo">Photo link (optional)</label>
            <input type="text" id="lf-photo" name="photo_url" class="crm-input" inputmode="url" value="${escapeHtml(existing?.thumbnail_url || '')}" placeholder="https://" autocomplete="off">
          </div>
          <div>
            <label class="crm-label" for="lf-note">Note</label>
            <textarea id="lf-note" name="note" class="crm-textarea" rows="3" maxlength="280">${escapeHtml(existing?.note || '')}</textarea>
          </div>
        </div>
      </div>
      <div class="crm-dialog-footer">
        <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="liked-form-dialog"><span>Cancel</span></button>
        <button type="submit" id="btn-save-liked" class="crm-btn crm-btn-primary"><span>Save</span></button>
      </div>
    </form>`,
  );
  const select = container?.querySelector('#lf-listing');
  const addr = container?.querySelector('#lf-address');
  const link = container?.querySelector('#lf-link');
  const photo = container?.querySelector('#lf-photo');
  // A new link means the old preview photo no longer applies.
  link?.addEventListener('change', () => {
    if (photo) photo.value = '';
  });
  if (select && addr) {
    const lfCredit = container.querySelector('#lf-listing-credit');
    select.addEventListener('change', () => {
      const listing = getListings().find((l) => String(l.id) === select.value);
      if (lfCredit) lfCredit.textContent = listingCredit(listing);
      if (listing) {
        addr.value = `${listing.address}, ${listing.city}, ${listing.state}`;
        if (link) link.value = '';
        if (photo) photo.value = listingHeroUrl(listing);
      }
    });
  }
}

/** Read the liked-house form into store input. */
export function readLikedForm(formEl) {
  const fd = new FormData(formEl);
  const pick = String(fd.get('listing') || 'other');
  const listing = pick !== 'other' ? getListings().find((l) => String(l.id) === pick) : null;
  const input = {
    address: fd.get('address'),
    listing_url: listing ? '' : fd.get('listing_url'),
    thumbnail_url: listing ? listingHeroUrl(listing) : fd.get('photo_url'),
    note: fd.get('note'),
  };
  if (listing) {
    Object.assign(input, {
      city: `${listing.city}, ${listing.state}`,
      price: listing.price,
      listing_id: String(listing.id),
      listing_slug: listing.slug,
    });
  } else {
    Object.assign(input, { city: null, price: null, listing_id: null, listing_slug: null });
  }
  return { houseId: fd.get('house_id') || null, clientId: fd.get('client_id'), input };
}

/* ---------- purchased home ---------- */

/**
 * "Purchased home" form. `prompt` is true right after a client moves to Closed (Cancel reads Skip).
 */
export function openPurchasedHomeModal(clientId, { prompt = false } = {}) {
  const state = ctx.store.getState();
  const client = state.clients.find((c) => c.id === clientId);
  if (!client) return;
  const liked = state.liked_houses.filter((h) => h.client_id === clientId);
  const has = Boolean(client.purchased_address);
  const todayStr = getTodayDateString();
  const container = show(
    'purchased-dialog',
    `${header('purchased-dialog-title', has ? 'Edit purchased home' : 'Purchased home', 'purchased-dialog', {
      kicker: prompt ? 'Congratulations' : 'Closed home',
      subtitle: prompt
        ? `Save closing details for ${t(getFriendlyFirstName(client.full_name))}.`
        : 'Keep closing details on file for anniversary reminders.',
    })}
    <form id="crm-purchased-form" data-crm-form="purchased" class="crm-dialog-form">
      <div class="crm-dialog-body crm-form-grid">
        <input type="hidden" name="client_id" value="${escapeHtml(clientId)}">
        <input type="hidden" name="listing_slug" value="${escapeHtml(client.purchased_listing_slug || '')}">
        <input type="hidden" name="city" value="${escapeHtml(client.purchased_city || '')}">
        <div class="crm-form-error" id="pf-error" role="alert" hidden></div>
        <div class="crm-form-section">
          <span class="crm-form-section-title">Closing details</span>
          <div>
            <label class="crm-label" for="pf-pick">Pick a home</label>
            <select id="pf-pick" class="crm-select">
              <option value="other">Other address</option>
              ${
                liked.length
                  ? `<optgroup label="Liked homes">${liked.map((h) => `<option value="liked:${escapeHtml(h.id)}">${t(h.address)}</option>`).join('')}</optgroup>`
                  : ''
              }
              <optgroup label="My listings">${getListings().map((l) => `<option value="listing:${escapeHtml(String(l.id))}">${t(l.address)}</option>`).join('')}</optgroup>
            </select>
          </div>
          <div>
            <label class="crm-label" for="pf-address">Address *</label>
            <input type="text" id="pf-address" name="address" class="crm-input" value="${escapeHtml(client.purchased_address || '')}" maxlength="240" required autocomplete="off">
          </div>
          <div class="crm-form-grid-2">
            <div>
              <label class="crm-label" for="pf-date">Closing date</label>
              <input type="date" id="pf-date" name="closing_date" class="crm-input" value="${escapeHtml(client.purchased_closing_date || (prompt ? todayStr : ''))}">
            </div>
            <div>
              <label class="crm-label" for="pf-price">Price</label>
              <input type="text" id="pf-price" name="price" class="crm-input" inputmode="numeric" value="${client.purchased_price ? escapeHtml(String(client.purchased_price)) : ''}" placeholder="$" autocomplete="off">
            </div>
          </div>
          <div>
            <label class="crm-label" for="pf-link">Listing link</label>
            <input type="text" id="pf-link" name="listing_url" class="crm-input" inputmode="url" value="${escapeHtml(client.purchased_listing_url || '')}" placeholder="https://" autocomplete="off">
          </div>
          <div>
            <label class="crm-label" for="pf-photo">Photo link (optional)</label>
            <input type="text" id="pf-photo" name="photo_url" class="crm-input" inputmode="url" value="${escapeHtml(client.purchased_thumbnail_url || '')}" placeholder="https://" autocomplete="off">
          </div>
        </div>
      </div>
      <div class="crm-dialog-footer">
        ${has ? `<button type="button" class="crm-btn crm-btn-outline" data-remove-purchased="${escapeHtml(clientId)}"><span>Remove</span></button>` : ''}
        <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="purchased-dialog"><span>${prompt ? 'Skip' : 'Cancel'}</span></button>
        <button type="submit" id="btn-save-purchased" class="crm-btn crm-btn-primary"><span>Save</span></button>
      </div>
    </form>`,
  );
  const pick = container?.querySelector('#pf-pick');
  const addr = container?.querySelector('#pf-address');
  const link = container?.querySelector('#pf-link');
  const price = container?.querySelector('#pf-price');
  const photo = container?.querySelector('#pf-photo');
  const slug = container?.querySelector('[name="listing_slug"]');
  const city = container?.querySelector('[name="city"]');
  if (!pick || !addr) return;
  const fillFrom = (h) => {
    addr.value = h.address;
    slug.value = h.slug || '';
    city.value = h.city || '';
    link.value = h.slug ? '' : h.url || '';
    photo.value = h.thumb || '';
    if (h.price) price.value = String(h.price);
  };
  link.addEventListener('change', () => {
    photo.value = '';
  });
  pick.addEventListener('change', () => {
    const [kind, id] = pick.value.split(':');
    if (kind === 'listing') {
      const l = getListings().find((x) => String(x.id) === id);
      if (l) fillFrom({ address: `${l.address}, ${l.city}, ${l.state}`, slug: l.slug, city: `${l.city}, ${l.state}`, price: l.price, thumb: listingHeroUrl(l) });
    } else if (kind === 'liked') {
      const h = liked.find((x) => x.id === id);
      if (h) fillFrom({ address: h.address, slug: h.listing_slug, city: h.city, url: h.listing_url, price: h.price, thumb: h.thumbnail_url });
    }
  });
  // Typing a different address makes it a plain address again.
  addr.addEventListener('input', () => {
    if (pick.value !== 'other') photo.value = '';
    pick.value = 'other';
    slug.value = '';
    city.value = '';
  });
}

/* ---------- auth gate ---------- */

export function openAuthGateModal() {
  const state = ctx.store.getState();
  const prefs = normalizeNotificationPrefs(state.notification_prefs);
  const push = getPushStatus();
  const ota = getOtaStatus();
  const activeStyle = getCrmStyleMeta(loadCrmStyle());
  const statusText = !push.native
    ? 'Reminders run natively in the Android app.'
    : push.permission === 'denied'
      ? 'Blocked in Android Settings'
      : push.permission !== 'granted'
        ? 'Permission needed to send reminders'
        : !prefs.push_enabled
          ? 'Reminders are paused.'
          : push.fcmRegistered
            ? `Push + device reminders on · ${push.scheduledCount} upcoming`
            : `Device reminders on · ${push.scheduledCount} upcoming`;
  const notifCalloutHtml =
    push.native && push.permission !== 'granted'
      ? push.permission === 'denied'
        ? `<div class="crm-notif-callout is-blocked" id="crm-notif-callout" role="alert">
            <div class="crm-notif-callout-copy">
              <strong>Notifications are blocked on this phone</strong>
              <p>Open your phone's <strong>Settings → Apps → Homeward → Notifications</strong> and switch <strong>Allow notifications</strong> on, then return here.</p>
            </div>
            <div class="crm-actions-row">
              ${
                push.canOpenSettings
                  ? `<button type="button" id="btn-notif-open-settings" class="crm-btn crm-btn-primary"><span>Open Android settings</span></button>`
                  : `<button type="button" id="btn-notif-enable" class="crm-btn crm-btn-primary"><span>Try again</span></button>`
              }
            </div>
          </div>`
        : `<div class="crm-notif-callout" id="crm-notif-callout">
            <div class="crm-notif-callout-copy">
              <strong>Turn on phone reminders</strong>
              <p>Tap below and choose <strong>Allow</strong> so Homeward can remind you about follow-ups and key dates.</p>
            </div>
            <button type="button" id="btn-notif-enable" class="crm-btn crm-btn-primary crm-btn-block"><span>Turn on notifications</span></button>
          </div>`
      : '';
  const detailSample = buildTestNotificationSample(state);
  const detailPreviewText = detailSample.largeBody || detailSample.body || '';
  const detailOpts = [
    { key: 'minimal', label: 'Minimal' },
    { key: 'standard', label: 'Standard' },
    { key: 'detailed', label: 'Detailed' },
  ];
  const row = (id, key, label, hint, checked, disabled = false) => `
    <label class="crm-notif-row${disabled ? ' is-muted' : ''}" for="${id}">
      <span class="crm-notif-text">
        <span class="crm-notif-label">${label}</span>
        ${hint ? `<span class="crm-notif-hint">${hint}</span>` : ''}
      </span>
      <input type="checkbox" id="${id}" class="crm-notif-toggle" data-notif-key="${key}"${checked ? ' checked' : ''}${disabled ? ' disabled' : ''}>
    </label>`;
  const subtitle =
    state.mode === 'supabase' && state.authUser
      ? `Signed in as ${escapeHtml(state.authUser.email)}`
      : 'Demo mode · saved on this device';
  show(
    'auth-gate-dialog',
    `${authHeader('auth-gate-dialog-title', 'Homeward', subtitle, {
      kicker: state.authUser ? 'Account & settings' : 'Sign in & settings',
      closeId: 'auth-gate-dialog',
    })}
    <div class="crm-dialog-body crm-form-grid crm-auth-body">
      ${
        state.authUser
          ? `<div class="crm-auth-panel crm-auth-account">
              <span class="crm-form-section-title">Your account</span>
              <div class="crm-actions-row">
                <button type="button" id="btn-auth-sync-now" class="crm-btn crm-btn-primary"><span>Sync</span></button>
                <button type="button" id="btn-edit-profile" class="crm-btn crm-btn-outline"><span>Edit profile</span></button>
                <button type="button" id="btn-auth-signout" class="crm-btn crm-btn-danger"><span>Sign out</span></button>
              </div>
            </div>`
          : `<form id="crm-supabase-login-form" data-crm-form="supabase-login" class="crm-panel crm-signin crm-auth-panel" novalidate>
              <div class="crm-auth-panel-head">
                <span class="crm-form-section-title">Cloud sync</span>
                <h3 class="crm-h3">Sign in</h3>
              </div>
              <div id="auth-login-error" class="crm-form-error" role="alert" aria-live="assertive"></div>
              <div id="auth-login-info" class="crm-form-info" role="status" aria-live="polite"></div>
              <div>
                <label class="crm-label" for="auth-email">Email</label>
                <input type="email" id="auth-email" class="crm-input" autocomplete="username" inputmode="email" placeholder="you@example.com" required>
              </div>
              <div>
                <label class="crm-label" for="auth-password">Password</label>
                <input type="password" id="auth-password" class="crm-input" autocomplete="current-password">
              </div>
              <button type="submit" class="crm-btn crm-btn-primary crm-btn-block"><span>Sign in</span></button>
              <div class="crm-signin-links crm-auth-actions">
                <button type="button" id="btn-auth-forgot" class="crm-btn crm-btn-ghost"><span>Forgot password?</span></button>
                <button type="button" class="crm-btn crm-btn-ghost" data-close-dialog="auth-gate-dialog"><span>Use demo mode</span></button>
              </div>
              <div class="crm-signin-links crm-auth-actions">
                <button type="button" id="btn-open-signup" class="crm-btn crm-btn-soft crm-btn-block" data-open-signup="1"><span>New here? Create an agent account</span></button>
              </div>
            </form>`
      }
      <div class="crm-panel crm-auth-panel" id="crm-appearance-panel">
        <div class="crm-auth-panel-head">
          <span class="crm-form-section-title">Personalize</span>
          <h3 class="crm-h3">Appearance</h3>
        </div>
        <div>
          <label class="crm-label" for="crm-style-select">App style</label>
          <select id="crm-style-select" class="crm-select" data-crm-style-select="1">
            ${CRM_STYLES.map((s) => `<option value="${escapeHtml(s.key)}"${s.key === activeStyle.key ? ' selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}
          </select>
          <p id="crm-style-desc" class="crm-hint">${escapeHtml(activeStyle.description)}</p>
        </div>
      </div>
      <div class="crm-panel crm-notif-panel crm-auth-panel" id="crm-notif-panel">
        <div class="crm-notif-head">
          <div class="crm-auth-panel-head">
            <span class="crm-form-section-title">Reminders</span>
            <h3 class="crm-h3">Notifications</h3>
          </div>
          <span id="notif-status-line" class="crm-muted crm-small">${escapeHtml(statusText)}</span>
        </div>
        ${notifCalloutHtml}
        <div class="crm-notif-list">
          ${row('notif-push-enabled', 'push_enabled', 'Push notifications', 'Turn all phone reminders on or off', prefs.push_enabled)}
          ${row('notif-push-followups', 'push_followups_enabled', 'Follow-up reminders', 'Who is due and how long since last contact', prefs.push_followups_enabled, !prefs.push_enabled)}
          ${row('notif-push-leads', 'push_leads_enabled', 'New leads', 'Website inquiries', prefs.push_leads_enabled, !prefs.push_enabled)}
          ${row('notif-push-keydates', 'push_key_dates_enabled', 'Key dates', 'Birthdays and anniversaries', prefs.push_key_dates_enabled, !prefs.push_enabled)}
          ${row('notif-push-listings', 'push_listings_enabled', 'Listing alerts', 'Status changes from listing sync', prefs.push_listings_enabled, !prefs.push_enabled)}
        </div>
        <div class="crm-notif-detail${!prefs.push_enabled ? ' is-muted' : ''}">
          <div class="crm-notif-text">
            <span class="crm-notif-label">Notification detail</span>
            <span class="crm-notif-hint">Choose how much client info appears on your lock screen</span>
          </div>
          <div class="crm-seg" role="radiogroup" aria-label="Notification detail level">
            ${detailOpts
              .map(
                (opt) => `<label class="crm-seg-opt">
                  <input type="radio" name="notif_detail_level" value="${opt.key}" data-notif-detail="${opt.key}"${prefs.push_detail_level === opt.key ? ' checked' : ''}${!prefs.push_enabled ? ' disabled' : ''}>
                  <span>${opt.label}</span>
                </label>`,
              )
              .join('')}
          </div>
          <div class="crm-notif-preview" id="notif-detail-preview">
            <div class="crm-notif-preview-title">${escapeHtml(detailSample.title)}</div>
            <div class="crm-notif-preview-body">${escapeHtml(detailPreviewText)}</div>
          </div>
        </div>
        <div class="crm-notif-foot">
          <div class="crm-notif-time-wrap">
            <label class="crm-label" for="notif-digest-time">Daily reminder time</label>
            <input type="time" id="notif-digest-time" class="crm-input" data-notif-time="1" value="${escapeHtml(prefs.digest_time_local)}"${!prefs.push_enabled ? ' disabled' : ''}>
          </div>
          <div class="crm-actions-row">
            <button type="button" id="btn-notif-test" class="crm-btn crm-btn-outline"><span>Test</span></button>
          </div>
        </div>
      </div>
      <div class="crm-panel crm-auth-panel" id="crm-data-panel">
        <div class="crm-auth-panel-head">
          <span class="crm-form-section-title">Backup &amp; tools</span>
          <h3 class="crm-h3">Data</h3>
        </div>
        <div class="crm-actions-row">
          <button type="button" id="btn-export-json" class="crm-btn crm-btn-outline">${icon('export', 22)}<span>Export</span></button>
          <button type="button" id="btn-import-csv" class="crm-btn crm-btn-outline">${icon('add', 22)}<span>Import CSV</span></button>
          <input type="file" id="crm-csv-import-input" accept=".csv,text/csv" hidden>
          <button type="button" class="crm-btn crm-btn-outline" data-trigger-wipe-demo=""><span>Wipe demo</span></button>
          <button type="button" class="crm-btn crm-btn-soft" data-trigger-reset-demo=""><span>Reset demo</span></button>
        </div>
        ${
          ota.native
            ? `<div class="crm-notif-foot crm-settings-version">
                <div class="crm-notif-text">
                  <span class="crm-notif-label">App version v${escapeHtml(ota.version)}</span>
                  <span id="ota-status-line" class="crm-notif-hint">${escapeHtml(ota.statusMessage)}</span>
                </div>
                <div class="crm-actions-row">
                  ${
                    ota.pendingVersion
                      ? `<button type="button" id="btn-ota-apply" class="crm-btn crm-btn-primary"><span>Restart to update</span></button>`
                      : `<button type="button" id="btn-ota-check" class="crm-btn crm-btn-outline"><span>Check updates</span></button>`
                  }
                </div>
              </div>`
            : `<p class="crm-hint crm-settings-version-text">Version v${escapeHtml(ota.version)}</p>`
        }
      </div>
    </div>`,
  );
}

/** Read the purchased-home form into raw input for normalizePurchasedHomeInput. */
export function readPurchasedForm(formEl) {
  const fd = new FormData(formEl);
  return {
    clientId: fd.get('client_id'),
    input: {
      address: fd.get('address'),
      city: fd.get('city'),
      listing_slug: fd.get('listing_slug'),
      listing_url: fd.get('listing_url'),
      closing_date: fd.get('closing_date'),
      price: fd.get('price'),
      thumbnail_url: fd.get('photo_url'),
    },
  };
}

/* ---------- invite / reset link: set a password ---------- */

/**
 * Screen shown when someone opens an invite or reset link.
 * state: 'set' (new password form) or 'expired'.
 */
export function openSetPasswordModal({ view = 'set', email = '', type = 'recovery', error = '' } = {}) {
  const invite = type === 'invite';
  const title = view === 'set' ? (invite ? 'Welcome to Homeward' : 'Reset password') : 'Link problem';
  const sub = view === 'set' ? (invite ? 'Pick a password to finish.' : 'Pick a new password.') : 'Homeward';
  const kicker = view === 'set' ? (invite ? 'Invitation' : 'Account recovery') : 'Link expired';
  let body;
  if (view === 'expired') {
    body = `<div class="crm-signin crm-auth-panel">
      <div class="crm-form-error is-block" role="alert">${escapeHtml(error || 'That link has expired. Ask for a new one.')}</div>
      <button type="button" class="crm-btn crm-btn-primary crm-btn-block" data-open-signin="1"><span>Back to sign in</span></button>
    </div>`;
  } else {
    body = `<form id="crm-set-password-form" data-crm-form="set-password" class="crm-signin crm-auth-panel" novalidate>
      <div id="sp-error" class="crm-form-error" role="alert" aria-live="assertive">${escapeHtml(error)}</div>
      ${email ? `<p class="crm-muted crm-small crm-auth-identity">For ${escapeHtml(email)}</p>` : ''}
      <div>
        <label class="crm-label" for="sp-password">New password</label>
        <input type="password" id="sp-password" class="crm-input" autocomplete="new-password" minlength="8" required>
        <p class="crm-hint">At least 8 characters.</p>
      </div>
      <div>
        <label class="crm-label" for="sp-confirm">Type it again</label>
        <input type="password" id="sp-confirm" class="crm-input" autocomplete="new-password" minlength="8" required>
      </div>
      <button type="submit" id="btn-save-password" class="crm-btn crm-btn-primary crm-btn-block"><span>Save and sign in</span></button>
      <div class="crm-signin-links crm-auth-actions">
        <button type="button" class="crm-btn crm-btn-ghost" data-close-dialog="set-password-dialog"><span>Not now</span></button>
      </div>
    </form>`;
  }
  show(
    'set-password-dialog',
    `${authHeader('set-password-dialog-title', title, sub, { kicker })}
    <div class="crm-dialog-body crm-auth-body">${body}</div>`,
  );
}

/* ---------- sign up / agent profile ---------- */

function profileField({ id, label, name, value = '', type = 'text', placeholder = '', hint = '', required = false, attrs = '' }) {
  return `<div>
    <label class="crm-label" for="${id}">${label}${required ? ' *' : ''}</label>
    <input type="${type}" id="${id}" name="${name}" class="crm-input" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" ${required ? 'required ' : ''}${attrs}>
    ${hint ? `<p class="crm-hint">${hint}</p>` : ''}
  </div>`;
}

/**
 * Sign-up, onboarding and profile editing share the set-password dialog.
 * view: 'start' (email + password or magic link), 'check_email', 'onboard' (create the agent profile), 'edit' (own profile).
 */
export function openSignupModal({ view = 'start', email = '', error = '', values = {} } = {}) {
  const p = view === 'edit' ? getProfile() : values;
  let body;
  let title = 'Create your account';
  let sub = 'Free to try. Set up in a minute.';
  let kicker = 'Get started';
  if (view === 'check_email') {
    title = 'Check your email';
    sub = email ? `Sent to ${escapeHtml(email)}` : 'Homeward';
    kicker = 'Email sent';
    body = `<div class="crm-signin crm-auth-panel">
      <p class="crm-muted">Open the link in that email to finish. It brings you back here.</p>
      <button type="button" class="crm-btn crm-btn-primary crm-btn-block" data-close-dialog="set-password-dialog"><span>OK</span></button>
    </div>`;
  } else if (view === 'onboard' || view === 'edit') {
    const editing = view === 'edit';
    title = editing ? 'Your profile' : 'Set up your profile';
    sub = editing ? 'Shown on your site and in this app.' : 'Last step. You can change most of this later.';
    kicker = editing ? 'Agent profile' : 'Workspace setup';
    const tz = (typeof Intl !== 'undefined' && Intl.DateTimeFormat().resolvedOptions().timeZone) || '';
    body = `<form id="crm-profile-form" data-crm-form="profile" data-mode="${editing ? 'edit' : 'onboard'}" class="crm-signin crm-auth-panel" novalidate>
      <div id="pr-error" class="crm-form-error" role="alert" aria-live="assertive">${escapeHtml(error)}</div>
      ${email && !editing ? `<p class="crm-muted crm-small crm-auth-identity">Signed in as ${escapeHtml(email)}</p>` : ''}
      <div class="crm-form-section">
        <span class="crm-form-section-title">About you</span>
        ${profileField({ id: 'pr-name', label: 'Your name', name: 'display_name', value: p.display_name || '', placeholder: 'Jordan Rivera', required: true, attrs: 'autocomplete="name" maxlength="120"' })}
        ${profileField({ id: 'pr-brokerage', label: 'Brokerage', name: 'brokerage', value: p.brokerage || '', placeholder: 'Maple Realty', attrs: 'maxlength="160"' })}
        ${profileField({ id: 'pr-phone', label: 'Phone', name: 'phone', value: p.phone || '', type: 'tel', placeholder: '(555) 555-0100', attrs: 'autocomplete="tel" maxlength="40"' })}
        ${profileField({ id: 'pr-email', label: 'Public email', name: 'public_email', value: p.public_email || '', type: 'email', placeholder: email || 'you@example.com', hint: 'Shown to clients. Defaults to your sign-in email.', attrs: 'autocomplete="email" maxlength="254"' })}
      </div>
      <div class="crm-form-section">
        <span class="crm-form-section-title">Website &amp; areas</span>
        ${profileField({ id: 'pr-site', label: 'Your website', name: 'website_url', value: p.website_url || '', placeholder: 'yoursite.com', attrs: 'inputmode="url" autocapitalize="off"' })}
        ${profileField({ id: 'pr-source', label: 'Where your listings live', name: 'listing_source_url', value: p.listing_source_url || '', placeholder: 'https://yoursite.com/listings', hint: 'We copy your active listings from this page. Optional.', attrs: 'inputmode="url" autocapitalize="off"' })}
        ${profileField({ id: 'pr-area-label', label: 'Main area', name: 'area_label', value: p.area_label || '', placeholder: 'Travis County', attrs: 'maxlength="80"' })}
        ${profileField({ id: 'pr-areas', label: 'Towns you serve (comma separated)', name: 'service_areas', value: (p.service_areas || []).join(', '), placeholder: 'Austin, Round Rock, Cedar Park' })}
        ${
          editing
            ? `<p class="crm-hint">Your web address: <strong>${escapeHtml(p.slug || '')}</strong></p>`
            : profileField({ id: 'pr-slug', label: 'Your web address name', name: 'slug', value: p.slug || '', placeholder: 'jordan-rivera', hint: 'Lowercase letters, numbers and dashes. Your website uses it to send you leads. You can\'t change it later.', required: true, attrs: 'autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="64"' })
        }
      </div>
      <input type="hidden" name="timezone" value="${escapeHtml((p.brand && p.brand.timezone) || tz)}">
      <button type="submit" id="btn-save-profile" class="crm-btn crm-btn-primary crm-btn-block"><span>${editing ? 'Save' : 'Create my workspace'}</span></button>
      <div class="crm-signin-links crm-auth-actions">
        <button type="button" class="crm-btn crm-btn-ghost" data-close-dialog="set-password-dialog"><span>${editing ? 'Close' : 'Not now'}</span></button>
      </div>
    </form>`;
  } else {
    body = `<form id="crm-signup-form" data-crm-form="signup" class="crm-signin crm-auth-panel" novalidate>
      <div id="su-error" class="crm-form-error" role="alert" aria-live="assertive">${escapeHtml(error)}</div>
      <div>
        <label class="crm-label" for="su-email">Email</label>
        <input type="email" id="su-email" class="crm-input" autocomplete="username" inputmode="email" placeholder="you@example.com" value="${escapeHtml(email)}" required>
      </div>
      <div>
        <label class="crm-label" for="su-password">Password</label>
        <input type="password" id="su-password" class="crm-input" autocomplete="new-password" minlength="8">
        <p class="crm-hint">At least 8 characters. Or skip it and use an email link.</p>
      </div>
      <button type="submit" id="btn-signup" class="crm-btn crm-btn-primary crm-btn-block"><span>Create account</span></button>
      <button type="button" id="btn-signup-link" class="crm-btn crm-btn-outline crm-btn-block"><span>Email me a link instead</span></button>
      <div class="crm-signin-links crm-auth-actions">
        <button type="button" class="crm-btn crm-btn-ghost" data-open-signin="1"><span>I already have an account</span></button>
      </div>
    </form>`;
  }
  const container = show(
    'set-password-dialog',
    `${authHeader('set-password-dialog-title', title, sub, { kicker })}
    <div class="crm-dialog-body crm-auth-body">${body}</div>`,
  );
  // Suggest a web address from the name until the agent types their own.
  const nameEl = container?.querySelector('#pr-name');
  const slugEl = container?.querySelector('#pr-slug');
  if (nameEl && slugEl) {
    slugEl.addEventListener('input', () => {
      slugEl.dataset.touched = '1';
    });
    nameEl.addEventListener('input', () => {
      if (!slugEl.dataset.touched) slugEl.value = slugify(nameEl.value);
    });
  }
  return container;
}

/* ---------- client photo: crop to a circle ---------- */

/**
 * Pick the part of a photo to keep (drag to move, slider to zoom) and save it as a 256px circle.
 * @param {{file: File, name?: string, onSave: (blob: Blob) => Promise<void>}} opts
 */
export async function openAvatarCropModal({ file, name = '', onSave }) {
  const { img, release } = await loadImageFromFile(file); // rejects with a short message for non-photos
  const crop = { zoom: 1, offsetX: 0, offsetY: 0 };
  const container = show(
    'avatar-crop-dialog',
    `${header('avatar-crop-dialog-title', name ? `Photo for ${t(name)}` : 'Photo', 'avatar-crop-dialog', {
      kicker: 'Client photo',
      subtitle: 'Drag to frame and zoom to fit.',
    })}
    <div class="crm-dialog-body crm-crop-body">
      <div id="avatar-error" class="crm-form-error" role="alert" aria-live="assertive"></div>
      <div class="crm-crop-stage">
        <canvas id="avatar-crop-canvas" class="crm-crop-canvas" width="${AVATAR_SIZE}" height="${AVATAR_SIZE}" aria-label="Photo preview. Drag to move."></canvas>
      </div>
      <label class="crm-label" for="avatar-zoom">Zoom</label>
      <input type="range" id="avatar-zoom" class="crm-range" min="1" max="3" step="0.01" value="1">
      <p class="crm-hint">Drag to move. It is saved as a small circle.</p>
    </div>
    <div class="crm-dialog-footer">
      <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="avatar-crop-dialog"><span>Cancel</span></button>
      <button type="button" id="btn-save-avatar" class="crm-btn crm-btn-primary"><span>Save photo</span></button>
    </div>`,
  );
  if (!container) return release();
  const canvas = container.querySelector('#avatar-crop-canvas');
  const zoomEl = container.querySelector('#avatar-zoom');
  const dialog = document.getElementById('avatar-crop-dialog');
  const view = canvas.getContext('2d');
  const draw = () => {
    const out = renderAvatarCanvas(img, crop);
    view.clearRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
    view.drawImage(out, 0, 0);
  };
  draw();
  zoomEl.addEventListener('input', () => {
    crop.zoom = Number(zoomEl.value) || 1;
    draw();
  });
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, ox: crop.offsetX, oy: crop.offsetY };
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const css = canvas.getBoundingClientRect().width || AVATAR_SIZE;
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const side = Math.min(w, h) / Math.max(1, crop.zoom);
    const perPx = side / css; // source pixels per screen pixel
    const maxX = (w - side) / 2;
    const maxY = (h - side) / 2;
    if (maxX > 0) crop.offsetX = Math.max(-1, Math.min(1, drag.ox - ((e.clientX - drag.x) * perPx) / maxX));
    if (maxY > 0) crop.offsetY = Math.max(-1, Math.min(1, drag.oy - ((e.clientY - drag.y) * perPx) / maxY));
    draw();
  });
  const stop = () => {
    drag = null;
  };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);
  dialog.addEventListener('close', release, { once: true });
  container.querySelector('#btn-save-avatar').addEventListener('click', async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      const blob = await canvasToWebp(renderAvatarCanvas(img, crop));
      await onSave(blob);
      dialog.close();
    } catch (err) {
      button.disabled = false;
      container.querySelector('#avatar-error').textContent = err?.message || "Couldn't save that photo.";
    }
  });
}

/* ---------- listing <-> buyer matches ---------- */

export function openListingMatchesModal(listingId) {
  const listing = findListing(listingId);
  if (!listing) return;
  const state = ctx.store.getState();
  const matches = matchBuyersForListing(listing, state.clients);
  const rawLink = listingPageUrl(listing.slug, listing);
  const siteBase =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_CRM_SITE_URL
      ? String(import.meta.env.VITE_CRM_SITE_URL).replace(/\/+$/, '')
      : typeof window !== 'undefined' && /^https?:/i.test(window.location.origin)
        ? window.location.origin
        : '';
  const shareUrl = /^https?:/i.test(rawLink) ? rawLink : siteBase ? `${siteBase}${rawLink}` : rawLink;

  show(
    'crm-more-dialog',
    `${header('crm-more-dialog-title', `Matching buyers · ${t(listing.address)}`, 'crm-more-dialog', {
      kicker: 'Buyer matches',
      sheet: true,
    })}
    <div class="crm-contact-list">
      <p class="crm-muted crm-small crm-match-summary">${t(listing.priceFormatted || '')}${listing.city ? ` · ${t(listing.city)}` : ''}${listing.beds ? ` · ${listing.beds} bd` : ''}${listing.baths ? ` / ${listing.baths} ba` : ''}</p>
      <div class="crm-sheet-section">
        ${
          matches.length
            ? matches
                .map(({ client, reasons }) => {
                  const smsBody = buildListingShareSmsBody(client, listing, shareUrl);
                  const smsHref = buildSmsHref(client.phone, smsBody);
                  return `<div class="crm-match-row">
                    <div class="crm-match-main">
                      <button type="button" class="crm-name-btn" data-open-profile="${escapeHtml(client.id)}" data-close-dialog="crm-more-dialog">${t(client.full_name)}</button>
                      <span class="crm-muted crm-small">${escapeHtml(reasons.join(' · '))}</span>
                    </div>
                    ${
                      smsHref
                        ? `<a class="crm-btn crm-btn-primary crm-btn-sm" href="${escapeHtml(smsHref)}" data-one-tap-contact="text" data-client-id="${escapeHtml(client.id)}" data-contact-note="${escapeHtml(`Sent listing: ${listing.address}`)}" data-close-dialog="crm-more-dialog">${icon('text', 20)}<span>Text</span></a>`
                        : `<button type="button" class="crm-btn crm-btn-outline crm-btn-sm" data-open-contact="${escapeHtml(client.id)}" data-close-dialog="crm-more-dialog"><span>Contact</span></button>`
                    }
                  </div>`;
                })
                .join('')
            : '<p class="crm-muted crm-sheet-empty">No matching active buyers right now.</p>'
        }
      </div>
    </div>`,
  );
}

/* ---------- under-contract deadlines prompt ---------- */

export function openUnderContractModal(clientId) {
  const client = ctx.store.getState().clients.find((c) => c.id === clientId);
  if (!client) return;
  const todayStr = getTodayDateString();
  const suggestedOption = addCalendarDays(todayStr, 7);
  const suggestedClosing = addCalendarDays(todayStr, 30);
  show(
    'keydate-form-dialog',
    `${header('keydate-form-dialog-title', `Contract dates · ${t(getFriendlyFirstName(client.full_name))}`, 'keydate-form-dialog', {
      kicker: 'Under contract',
      subtitle: 'Add contract deadlines straight to Key Dates and reminders.',
    })}
    <form id="crm-under-contract-form" data-crm-form="under-contract" class="crm-dialog-form">
      <div class="crm-dialog-body crm-form-grid">
        <input type="hidden" name="client_id" value="${escapeHtml(client.id)}">
        <div class="crm-form-section">
          <span class="crm-form-section-title">Key deadlines</span>
          <p class="crm-muted crm-small crm-form-lead">Optional — clear any date you want to skip.</p>
          <div>
            <label class="crm-label" for="uc-option-date">Option deadline</label>
            <input type="date" id="uc-option-date" name="option_deadline" class="crm-input" value="${suggestedOption}">
            <p class="crm-hint">Clear if there is no option period. Reminds 2 days before.</p>
          </div>
          <div>
            <label class="crm-label" for="uc-closing-date">Closing date</label>
            <input type="date" id="uc-closing-date" name="closing_date" class="crm-input" value="${suggestedClosing}">
            <p class="crm-hint">Clear to skip. Reminds 7 days before.</p>
          </div>
        </div>
      </div>
      <div class="crm-dialog-footer">
        <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="keydate-form-dialog"><span>Skip</span></button>
        <button type="submit" class="crm-btn crm-btn-primary"><span>Save dates</span></button>
      </div>
    </form>`,
  );
}

/* ---------- android shared listing sheet ---------- */

export function openSharedLinkModal({ url = '', address = '', rawText = '' } = {}) {
  const clients = ctx.store.getState().clients.filter((c) => c.stage !== 'lost_archived');
  const displayAddr = address || url || rawText;
  const container = show(
    'crm-more-dialog',
    `${header('crm-more-dialog-title', 'Save shared listing', 'crm-more-dialog', {
      kicker: 'Shared link',
      subtitle: 'Attach this home to a client or log a tour.',
      sheet: true,
    })}
    <div class="crm-contact-list">
      <div class="crm-panel crm-shared-preview">
        <div class="crm-notif-label">${escapeHtml(displayAddr.slice(0, 140))}</div>
        ${url && url !== displayAddr ? `<div class="crm-notif-hint crm-shared-url">${escapeHtml(url)}</div>` : ''}
      </div>
      <div class="crm-sheet-section">
        <div>
          <label class="crm-label" for="shared-client-select">Client</label>
          <select id="shared-client-select" class="crm-select">
            ${
              clients.length
                ? clients.map((c) => `<option value="${escapeHtml(c.id)}">${t(c.full_name)}</option>`).join('')
                : '<option value="">No active clients</option>'
            }
          </select>
        </div>
        <div class="crm-actions-row crm-actions-fill">
          <button type="button" id="btn-shared-save-liked" class="crm-btn crm-btn-primary"${clients.length ? '' : ' disabled'}>${icon('liked', 22)}<span>Save as Liked Home</span></button>
          <button type="button" id="btn-shared-log-tour" class="crm-btn crm-btn-soft"${clients.length ? '' : ' disabled'}>${icon('showings', 22)}<span>Log Tour</span></button>
        </div>
      </div>
    </div>`,
  );
  if (!container) return;
  const pickClient = () => container.querySelector('#shared-client-select')?.value || '';
  const closeSheet = () => document.getElementById('crm-more-dialog')?.close();
  container.querySelector('#btn-shared-save-liked')?.addEventListener('click', () => {
    const cid = pickClient();
    if (!cid) return;
    closeSheet();
    openLikedFormModal(cid, null, { prefillAddress: address, prefillUrl: url });
  });
  container.querySelector('#btn-shared-log-tour')?.addEventListener('click', () => {
    const cid = pickClient();
    if (!cid) return;
    closeSheet();
    openShowingFormModal(cid, '', { sharedAddress: address, sharedUrl: url });
  });
}

/* ---------- quick add sheet (Pocket Planner raised + dock button) ---------- */

export function openQuickAddSheet() {
  const item = (ico, label, sub, attrs) =>
    `<button type="button" class="crm-contact-row crm-more-row" ${attrs}><span class="crm-sheet-ico" aria-hidden="true">${icon(ico, 30)}</span><span class="crm-contact-text"><strong>${label}</strong><span>${sub}</span></span></button>`;
  show(
    'crm-more-dialog',
    `${header('crm-more-dialog-title', 'Quick add', 'crm-more-dialog', {
      kicker: 'Create',
      subtitle: 'Add something new from anywhere.',
      sheet: true,
    })}
    <div class="crm-contact-list">
      <div class="crm-sheet-section">
        ${item('add', 'Add client', 'New buyer, seller, or lead', 'data-open-client-modal="" data-close-dialog="crm-more-dialog"')}
        ${item('showings', 'Log tour', 'Record showing feedback & rating', 'data-open-new-showing="" data-close-dialog="crm-more-dialog"')}
        ${item('keydates', 'Add key date', 'Birthday, anniversary, or contract deadline', 'data-open-new-keydate="" data-close-dialog="crm-more-dialog"')}
      </div>
    </div>`,
  );
}
