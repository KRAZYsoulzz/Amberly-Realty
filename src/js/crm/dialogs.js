/**
 * Dialog builders (native <dialog>): confirm, archive, contact chooser, more sheet,
 * client form, showing form, key date form, liked house form, auth gate.
 */
import syncedListings from '../../data/listings.json';
import {
  ACTIVE_STAGES,
  escapeHtml,
  getFriendlyFirstName,
  getTodayDateString,
  HOME_TYPES,
  KEY_DATE_TYPES,
  PARKER_COUNTY_AREAS,
  STAGE_DEFAULT_INTERVALS,
} from './models.js';
import { icon } from './icons.js';
import { brandMark, t } from './ui.js';
import { ctx } from './ctx.js';

function show(dialogId, html) {
  const dialog = document.getElementById(dialogId);
  const container = document.getElementById(`${dialogId}-content`);
  if (!dialog || !container) return null;
  container.innerHTML = html;
  if (!dialog.open) dialog.showModal();
  return container;
}

function header(id, title, closeId, closeLabel = 'Close') {
  return `<div class="crm-dialog-header">
    <h2 id="${id}" class="crm-dialog-title">${title}</h2>
    <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="${closeId}" aria-label="${closeLabel}"><span>Close</span></button>
  </div>`;
}

/* ---------- confirm ---------- */

export function openConfirmModal({
  title = 'Are you sure?',
  message = '',
  bodyHtml = '',
  confirmLabel = 'Confirm',
  confirmVariant = 'danger',
  onConfirm,
}) {
  ctx.ui.pendingConfirmAction = typeof onConfirm === 'function' ? onConfirm : null;
  show(
    'crm-confirm-dialog',
    `${header('crm-confirm-dialog-title', escapeHtml(title), 'crm-confirm-dialog')}
    <div class="crm-dialog-body">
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
    message: 'They leave Today, Pipeline and reminders. You can restore them anytime.',
    bodyHtml: `
      <fieldset class="crm-fieldset">
        <legend class="crm-label">Type</legend>
        <div class="crm-seg" role="radiogroup">
          <label class="crm-seg-opt"><input type="radio" name="archive_kind" value="archived" checked><span>Archived</span></label>
          <label class="crm-seg-opt"><input type="radio" name="archive_kind" value="lost"><span>Lost</span></label>
        </div>
      </fieldset>
      <label for="archive-reason-input" class="crm-label crm-gap-top">Reason (optional)</label>
      <input type="text" id="archive-reason-input" class="crm-input" maxlength="240" autocomplete="off">`,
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
  const client = ctx.store.getState().clients.find((c) => c.id === clientId);
  if (!client) return;
  const row = (channel, label, value, missing) => {
    const href = contactHref(client, channel);
    if (!href) {
      return `<div class="crm-contact-row is-disabled" aria-disabled="true" data-contact-row="${channel}">${icon(channel, 32)}<span class="crm-contact-text"><strong>${label}</strong><span>${missing}</span></span></div>`;
    }
    return `<a class="crm-contact-row" href="${escapeHtml(href)}" data-one-tap-contact="${channel}" data-client-id="${escapeHtml(client.id)}" data-contact-row="${channel}">${icon(channel, 32)}<span class="crm-contact-text"><strong>${label}</strong><span>${escapeHtml(value)}</span></span></a>`;
  };
  show(
    'crm-contact-dialog',
    `${header('crm-contact-dialog-title', `Contact ${t(getFriendlyFirstName(client.full_name))}`, 'crm-contact-dialog')}
    <div class="crm-contact-list">
      ${row('call', 'Call', client.phone || '', 'No phone')}
      ${row('text', 'Text', client.phone || '', 'No phone')}
      ${row('email', 'Email', client.email || '', 'No email')}
    </div>`,
  );
}

/* ---------- more sheet ---------- */

export function openMoreSheet(clientId) {
  const client = ctx.store.getState().clients.find((c) => c.id === clientId);
  if (!client) return;
  const item = (ico, label, attrs) =>
    `<button type="button" class="crm-contact-row crm-more-row" ${attrs}>${icon(ico, 32)}<span class="crm-contact-text"><strong>${label}</strong></span></button>`;
  show(
    'crm-more-dialog',
    `${header('crm-more-dialog-title', t(client.full_name), 'crm-more-dialog')}
    <div class="crm-contact-list">
      ${item('log', 'Log', `data-open-profile="${escapeHtml(client.id)}" data-profile-tab="logs" data-close-dialog="crm-more-dialog"`)}
      ${item('showings', 'Log tour', `data-open-new-showing="${escapeHtml(client.id)}" data-close-dialog="crm-more-dialog"`)}
      ${item('liked', 'Liked homes', `data-open-profile="${escapeHtml(client.id)}" data-profile-tab="liked" data-close-dialog="crm-more-dialog"`)}
      ${item('snooze', 'Snooze 3 days', `data-snooze-client="${escapeHtml(client.id)}" data-close-dialog="crm-more-dialog"`)}
      ${item('archived', 'Archive', `data-archive-client="${escapeHtml(client.id)}" data-close-dialog="crm-more-dialog"`)}
    </div>`,
  );
}

/* ---------- client form ---------- */

export function openClientFormModal(clientId = null) {
  const state = ctx.store.getState();
  const existing = clientId ? state.clients.find((c) => c.id === clientId) : null;
  const selectedAreas = new Set(existing?.areas || ['Weatherford']);
  const defaultInterval =
    existing?.check_in_interval_days || STAGE_DEFAULT_INTERVALS[existing?.stage || 'lead'] || 14;
  const archived = existing?.stage === 'lost_archived';

  const container = show(
    'client-form-dialog',
    `${header('client-form-dialog-title', existing ? `Edit ${t(existing.full_name)}` : 'Add client', 'client-form-dialog')}
    <form id="crm-client-modal-form" data-crm-form="client-modal" class="crm-dialog-form">
      <div class="crm-dialog-body crm-form-grid">
        <input type="hidden" id="cf-client-id" name="client_id" value="${escapeHtml(existing?.id || '')}">
        <div class="crm-form-error" id="cf-error" role="alert" hidden></div>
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
              ${ACTIVE_STAGES.map((s) => `<option value="${escapeHtml(s.key)}"${(existing?.stage || 'lead') === s.key ? ' selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}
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
        <div class="crm-form-grid-2">
          <div>
            <label class="crm-label" for="cf-interval">Check in every (days)</label>
            <input type="number" id="cf-interval" name="check_in_interval_days" class="crm-input" min="1" max="365" value="${defaultInterval}">
          </div>
          <div>
            <label class="crm-label" for="cf-home-type">Home type</label>
            <select id="cf-home-type" name="home_type" class="crm-select">
              ${HOME_TYPES.map((ht) => `<option value="${escapeHtml(ht)}"${(existing?.home_type || 'Single Family') === ht ? ' selected' : ''}>${escapeHtml(ht)}</option>`).join('')}
            </select>
          </div>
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
            ${PARKER_COUNTY_AREAS.map((area) => `<button type="button" class="crm-area-toggle ${selectedAreas.has(area) ? 'is-selected' : ''}" aria-pressed="${selectedAreas.has(area)}" data-toggle-area="${escapeHtml(area)}">${escapeHtml(area)}</button>`).join('')}
          </div>
        </fieldset>
        <div>
          <label class="crm-label" for="cf-must-haves">Must-haves (comma separated)</label>
          <input type="text" id="cf-must-haves" name="must_haves" class="crm-input" value="${escapeHtml((existing?.must_haves || []).join(', '))}" placeholder="Fenced yard, Workshop">
        </div>
        <div>
          <label class="crm-label" for="cf-tags">Tags (comma separated)</label>
          <input type="text" id="cf-tags" name="tags" class="crm-input" value="${escapeHtml((existing?.tags || []).join(', '))}" placeholder="Pre-approved, Dog lover">
        </div>
      </div>
      <div class="crm-dialog-footer">
        <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="client-form-dialog"><span>Cancel</span></button>
        <button type="submit" id="btn-save-client-submit" class="crm-btn crm-btn-primary"><span>Save</span></button>
      </div>
    </form>`,
  );

  if (container && !existing) {
    const cfStage = container.querySelector('#cf-stage');
    const cfInterval = container.querySelector('#cf-interval');
    if (cfStage && cfInterval) {
      cfStage.addEventListener('change', () => {
        cfInterval.value = String(STAGE_DEFAULT_INTERVALS[cfStage.value] || 14);
      });
    }
  }
}

/* ---------- showing form ---------- */

export function openShowingFormModal(preselectedClientId = '', preselectedListingId = '') {
  const state = ctx.store.getState();
  const todayStr = getTodayDateString();
  const defaultListing =
    syncedListings.find((l) => String(l.id) === String(preselectedListingId)) || syncedListings[0];
  const clients = state.clients.filter((c) => c.stage !== 'lost_archived');

  const container = show(
    'showing-form-dialog',
    `${header('showing-form-dialog-title', 'Log tour', 'showing-form-dialog')}
    <form id="crm-showing-modal-form" data-crm-form="showing-modal" class="crm-dialog-form">
      <div class="crm-dialog-body crm-form-grid">
        <div class="crm-form-grid-2">
          <div>
            <label class="crm-label" for="sf-client-id">Client *</label>
            <select id="sf-client-id" name="client_id" class="crm-select" required>
              ${clients.map((c) => `<option value="${escapeHtml(c.id)}"${c.id === preselectedClientId ? ' selected' : ''}>${t(c.full_name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="crm-label" for="sf-date">Date *</label>
            <input type="date" id="sf-date" name="showing_date" class="crm-input" value="${todayStr}" required>
          </div>
        </div>
        <div>
          <label class="crm-label" for="sf-listing-source">Home</label>
          <select id="sf-listing-source" name="listing_source" class="crm-select">
            ${syncedListings.map((l) => `<option value="${escapeHtml(String(l.id))}"${String(l.id) === String(defaultListing?.id) ? ' selected' : ''}>${t(l.address)} (${t(l.priceFormatted)})</option>`).join('')}
            <option value="custom">Other address</option>
          </select>
        </div>
        <div id="sf-custom-address-fields" class="crm-form-grid-2" hidden>
          <div>
            <label class="crm-label" for="sf-custom-addr">Street address *</label>
            <input type="text" id="sf-custom-addr" class="crm-input" placeholder="412 Oak Ridge Rd">
          </div>
          <div>
            <label class="crm-label" for="sf-custom-city">City</label>
            <input type="text" id="sf-custom-city" class="crm-input" value="Aledo, TX">
          </div>
          <div>
            <label class="crm-label" for="sf-custom-price">Price ($)</label>
            <input type="number" id="sf-custom-price" class="crm-input">
          </div>
        </div>
        <div class="crm-form-grid-2">
          <div>
            <label class="crm-label" for="sf-rating">Rating</label>
            <select id="sf-rating" name="rating" class="crm-select">
              <option value="5" selected>5 of 5 · Loved it</option>
              <option value="4">4 of 5 · Strong</option>
              <option value="3">3 of 5 · Maybe</option>
              <option value="2">2 of 5 · Not quite</option>
              <option value="1">1 of 5 · Passed</option>
            </select>
          </div>
          <div>
            <label class="crm-label" for="sf-interest">Interest</label>
            <select id="sf-interest" name="interest_level" class="crm-select">
              <option value="Loved it">Loved it</option><option value="Top Contender">Top contender</option><option value="Maybe">Maybe</option><option value="Passed">Passed</option>
            </select>
          </div>
        </div>
        <div>
          <label class="crm-label" for="sf-feedback">Feedback</label>
          <textarea id="sf-feedback" name="feedback" class="crm-textarea" rows="3"></textarea>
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
    sourceSelect.addEventListener('change', () => {
      customWrap.hidden = sourceSelect.value !== 'custom';
    });
  }
}

/* ---------- key date form ---------- */

export function openKeyDateFormModal(preselectedClientId = '') {
  const state = ctx.store.getState();
  const todayStr = getTodayDateString();
  const clients = state.clients.filter((c) => c.stage !== 'lost_archived');
  const container = show(
    'keydate-form-dialog',
    `${header('keydate-form-dialog-title', 'Add key date', 'keydate-form-dialog')}
    <form id="crm-keydate-modal-form" data-crm-form="keydate-modal" class="crm-dialog-form">
      <div class="crm-dialog-body crm-form-grid">
        <div class="crm-form-grid-2">
          <div>
            <label class="crm-label" for="kf-client-id">Client *</label>
            <select id="kf-client-id" name="client_id" class="crm-select" required>
              ${clients.map((c) => `<option value="${escapeHtml(c.id)}"${c.id === preselectedClientId ? ' selected' : ''}>${t(c.full_name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="crm-label" for="kf-type">Type</label>
            <select id="kf-type" name="date_type" class="crm-select">
              ${KEY_DATE_TYPES.map((k) => `<option value="${escapeHtml(k.key)}">${escapeHtml(k.label)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="crm-form-grid-2">
          <div>
            <label class="crm-label" for="kf-label">Label *</label>
            <input type="text" id="kf-label" name="label" class="crm-input" value="Birthday" required>
          </div>
          <div>
            <label class="crm-label" for="kf-date">Date *</label>
            <input type="date" id="kf-date" name="event_date" class="crm-input" value="${todayStr}" required>
          </div>
        </div>
        <div class="crm-form-grid-2">
          <div>
            <label class="crm-label" for="kf-reminder">Remind (days before)</label>
            <input type="number" id="kf-reminder" name="reminder_days_before" class="crm-input" min="0" max="90" value="7">
          </div>
          <label class="crm-check" for="kf-recurring">
            <input type="checkbox" id="kf-recurring" name="recurring_annual" checked>
            <span>Repeats every year</span>
          </label>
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

export function openLikedFormModal(clientId, houseId = null) {
  const state = ctx.store.getState();
  const existing = houseId ? state.liked_houses.find((h) => h.id === houseId) : null;
  const pickedId =
    existing && existing.listing_slug
      ? String(syncedListings.find((l) => l.slug === existing.listing_slug)?.id || 'other')
      : 'other';
  const container = show(
    'liked-form-dialog',
    `${header('liked-form-dialog-title', existing ? 'Edit liked home' : 'Add liked home', 'liked-form-dialog')}
    <form id="crm-liked-modal-form" data-crm-form="liked-modal" class="crm-dialog-form">
      <div class="crm-dialog-body crm-form-grid">
        <input type="hidden" name="client_id" value="${escapeHtml(clientId)}">
        <input type="hidden" name="house_id" value="${escapeHtml(existing?.id || '')}">
        <div class="crm-form-error" id="lf-error" role="alert" hidden></div>
        <div>
          <label class="crm-label" for="lf-listing">Pick a listing</label>
          <select id="lf-listing" name="listing" class="crm-select">
            <option value="other"${pickedId === 'other' ? ' selected' : ''}>Other address</option>
            ${syncedListings.map((l) => `<option value="${escapeHtml(String(l.id))}"${pickedId === String(l.id) ? ' selected' : ''}>${t(l.address)} (${t(l.priceFormatted)})</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="crm-label" for="lf-address">Address *</label>
          <input type="text" id="lf-address" name="address" class="crm-input" value="${escapeHtml(existing?.address || '')}" maxlength="240" required autocomplete="off">
        </div>
        <div>
          <label class="crm-label" for="lf-link">Listing link (optional)</label>
          <input type="text" id="lf-link" name="listing_url" class="crm-input" inputmode="url" value="${escapeHtml(existing?.listing_url || '')}" placeholder="https://" autocomplete="off">
        </div>
        <div>
          <label class="crm-label" for="lf-note">Note</label>
          <textarea id="lf-note" name="note" class="crm-textarea" rows="3" maxlength="280">${escapeHtml(existing?.note || '')}</textarea>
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
  if (select && addr) {
    select.addEventListener('change', () => {
      const listing = syncedListings.find((l) => String(l.id) === select.value);
      if (listing) {
        addr.value = `${listing.address}, ${listing.city}, ${listing.state}`;
        if (link) link.value = '';
      }
    });
  }
}

/** Read the liked-house form into store input. */
export function readLikedForm(formEl) {
  const fd = new FormData(formEl);
  const pick = String(fd.get('listing') || 'other');
  const listing = pick !== 'other' ? syncedListings.find((l) => String(l.id) === pick) : null;
  const input = {
    address: fd.get('address'),
    listing_url: listing ? '' : fd.get('listing_url'),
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

/* ---------- auth gate ---------- */

export function openAuthGateModal() {
  const state = ctx.store.getState();
  show(
    'auth-gate-dialog',
    `<div class="crm-dialog-header">
      <div class="crm-dialog-id">
        ${brandMark(36)}
        <div>
          <h2 id="auth-gate-dialog-title" class="crm-dialog-title">Amberly CRM</h2>
          <div class="crm-muted crm-small">${
            state.mode === 'supabase' && state.authUser
              ? `Signed in as ${escapeHtml(state.authUser.email)}`
              : 'Demo mode · saved on this device'
          }</div>
        </div>
      </div>
      <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="auth-gate-dialog" aria-label="Close"><span>Close</span></button>
    </div>
    <div class="crm-dialog-body crm-form-grid">
      ${
        state.authUser
          ? `<div class="crm-actions-row">
              <button type="button" id="btn-auth-sync-now" class="crm-btn crm-btn-primary"><span>Sync</span></button>
              <button type="button" id="btn-auth-signout" class="crm-btn crm-btn-danger"><span>Sign out</span></button>
            </div>`
          : `<form id="crm-supabase-login-form" data-crm-form="supabase-login" class="crm-panel">
              <h3 class="crm-h3">Sign in</h3>
              <div id="auth-login-error" class="crm-form-error" role="alert"></div>
              <div class="crm-form-grid-2">
                <div>
                  <label class="crm-label" for="auth-email">Email</label>
                  <input type="email" id="auth-email" class="crm-input" placeholder="amberlyplyler@judgefite.com" required>
                </div>
                <div>
                  <label class="crm-label" for="auth-password">Password</label>
                  <input type="password" id="auth-password" class="crm-input">
                </div>
              </div>
              <div class="crm-actions-row crm-gap-top">
                <button type="submit" class="crm-btn crm-btn-primary"><span>Sign in</span></button>
                <button type="button" id="btn-auth-magic-link" class="crm-btn crm-btn-soft"><span>Magic link</span></button>
                <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="auth-gate-dialog"><span>Demo mode</span></button>
              </div>
            </form>`
      }
      <div class="crm-panel">
        <h3 class="crm-h3">Data</h3>
        <div class="crm-actions-row">
          <button type="button" id="btn-auth-safe-view" class="crm-btn crm-btn-outline" data-toggle-safe-view="1" aria-pressed="${Boolean(state.client_safe_view)}">${icon('safe', 22)}<span>Safe view: ${state.client_safe_view ? 'On' : 'Off'}</span></button>
          <button type="button" id="btn-export-json" class="crm-btn crm-btn-outline">${icon('export', 22)}<span>Export</span></button>
          <button type="button" class="crm-btn crm-btn-outline" data-trigger-wipe-demo=""><span>Wipe demo</span></button>
          <button type="button" class="crm-btn crm-btn-soft" data-trigger-reset-demo=""><span>Reset demo</span></button>
        </div>
      </div>
    </div>`,
  );
}
