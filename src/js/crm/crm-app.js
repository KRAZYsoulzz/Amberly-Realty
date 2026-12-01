/**
 * Homeward (agent CRM) — main controller (`src/js/crm/crm-app.js`).
 * Renders the shell state, picks the active view, and wires delegated events.
 * Views live in views.js, dialogs in dialogs.js, Today buckets in today.js.
 */

import '@fontsource-variable/fraunces/full.css';
import '@fontsource-variable/fraunces/full-italic.css';
import '@fontsource-variable/inter/index.css';
import '../../css/crm.css';
import '../../css/crm-themes.css';

import { findListing, findListingByRowId, getListings } from './listings.js';
import { areaLabel, defaultArea, getProfile, getServiceAreas, validateProfileInput } from './profile.js';
import {
  ACTIVE_STAGES,
  ACTIVE_STAGE_KEYS,
  computeKeyDateStatus,
  escapeHtml,
  extractShowingInstructions,
  getFriendlyFirstName,
  getTodayDateString,
  pipelineOf,
  roleKind,
  stageMenuLabel,
  stagesForPipeline,
  STAGE_DEFAULT_INTERVALS,
  STAGE_MAP,
} from './models.js';
import { readSellerListingInput, resolveSellerListing, NO_SELLER_LISTING } from './seller-listing.js';
import { mountSyncIndicator } from './sync-status.js';
import { createCrmStore } from './storage.js';
import { triggerClosingConfetti } from './confetti.js';
import { ctx } from './ctx.js';
import { icon } from './icons.js';
import { brandMark, plural } from './ui.js';
import { buildTodayBuckets } from './today.js';
import { loadSort, saveSort, isSortKey } from './sort.js';
import { initMenuSelects, refreshMenuSelects } from './menu-select.js';
import {
  getFilteredClients,
  renderArchivedList,
  renderArchivedView,
  renderClientsView,
  renderKeyDatesView,
  renderPipelineView,
  renderProfileHtml,
  renderQuickOutcomeHtml,
  renderTodayView,
  renderShowingsView,
} from './views.js';
import {
  contactHref,
  openArchiveConfirm,
  openAuthGateModal,
  openAvatarCropModal,
  openClientFormModal,
  openConfirmModal,
  openContactDialog,
  openKeyDateFormModal,
  openLikedFormModal,
  openListingMatchesModal,
  openMoreSheet,
  openPurchasedHomeModal,
  openQuickAddSheet,
  openSetPasswordModal,
  openSharedLinkModal,
  openSignupModal,
  openShowingFormModal,
  openUnderContractModal,
  readLikedForm,
  readPurchasedForm,
} from './dialogs.js';
import {
  buildClientVcard,
  buildKeyDateIcs,
  parseClientsCsv,
  parseSharedListingText,
  triggerHaptic,
} from './enrichments.js';
import {
  applyCrmStyle,
  computeTodayTouchProgress,
  getCrmStyleMeta,
  loadCrmStyle,
  saveCrmStyle,
} from './themes.js';
import { cleanHttpUrl, cleanImageUrl, normalizePurchasedHomeInput } from './liked.js';
import { fetchListingPreview } from './preview.js';
import {
  initNativeBridge,
  isNativeApp,
  openNativeNotificationSettings,
  requestNotificationPermission,
  scheduleSyncFromState,
  sendTestNotification,
  syncRegisteredTokenWithStore,
} from './native-push.js';
import { applyPendingOtaUpdate, checkForOtaUpdate, initOtaUpdater } from './ota-updater.js';

const store = createCrmStore();

const TABS = ['today', 'pipeline', 'clients', 'showings', 'keydates', 'archived'];
const VIEW_LABELS = {
  today: 'Today',
  pipeline: 'Pipeline',
  clients: 'Clients',
  showings: 'Showings',
  keydates: 'Key dates',
  archived: 'Lost / Archived',
};

const uiState = {
  activeTab: 'today',
  mobilePipelineStage: 'lead',
  pipelineTab: 'buyers',
  searchQuery: '',
  filterStage: 'all',
  filterArea: 'all',
  filterTag: 'all',
  filterPrice: 'all',
  filterOverdueOnly: false,
  mobileFiltersExpanded: false,
  archivedQuery: '',
  calMonth: null,
  calSelected: null,
  openDetails: new Set(),
  expandedCards: new Set(),
  sort: loadSort(),
  activeProfileClientId: null,
  activeProfileTab: 'overview',
  lastQuickLog: null,
  voiceRecording: false,
  pendingConfirmAction: null,
};

ctx.store = store;
ctx.ui = uiState;

/* ---------- toast ---------- */

function showCrmToast(message, options = {}) {
  const toastEl = document.getElementById('crm-toast');
  if (!toastEl) return;
  const { isError = false, actionLabel = '', onAction = null, duration = 3600 } = options;
  toastEl.classList.toggle('is-error', Boolean(isError));
  toastEl.innerHTML = `
    <span>${escapeHtml(message)}</span>
    ${
      actionLabel && typeof onAction === 'function'
        ? `<button type="button" id="crm-toast-action-btn" class="crm-toast-action-btn">${escapeHtml(actionLabel)}</button>`
        : ''
    }`;
  toastEl.hidden = false;
  if (actionLabel && typeof onAction === 'function') {
    toastEl.querySelector('#crm-toast-action-btn')?.addEventListener('click', () => {
      toastEl.hidden = true;
      onAction();
    });
  }
  if (toastEl._timer) clearTimeout(toastEl._timer);
  toastEl._timer = setTimeout(() => {
    toastEl.hidden = true;
  }, duration);
}

/* ---------- filter bar ---------- */

const FILTER_TABS = new Set(['today', 'pipeline', 'clients']);

function syncFilterSelectOptions(state) {
  const stageSelect = document.getElementById('crm-filter-stage');
  if (stageSelect) {
    if (stageSelect.options.length <= 1) {
      for (const s of ACTIVE_STAGES) {
        const opt = document.createElement('option');
        opt.value = s.key;
        opt.textContent = stageMenuLabel(s.key, true);
        stageSelect.appendChild(opt);
      }
    }
    stageSelect.value = uiState.filterStage;
  }

  const areaSelect = document.getElementById('crm-filter-area');
  if (areaSelect) {
    const allAreas = Array.from(
      new Set([...getServiceAreas(), ...state.clients.flatMap((c) => (Array.isArray(c.areas) ? c.areas : []))]),
    );
    areaSelect.innerHTML =
      '<option value="all">All areas</option>' +
      allAreas
        .map((a) => `<option value="${escapeHtml(a)}"${uiState.filterArea === a ? ' selected' : ''}>${escapeHtml(a)}</option>`)
        .join('');
  }

  const tagSelect = document.getElementById('crm-filter-tag');
  if (tagSelect) {
    const allTags = Array.from(new Set(state.clients.flatMap((c) => (Array.isArray(c.tags) ? c.tags : [])))).sort();
    tagSelect.innerHTML =
      '<option value="all">All tags</option>' +
      allTags
        .map((x) => `<option value="${escapeHtml(x)}"${uiState.filterTag === x ? ' selected' : ''}>#${escapeHtml(x)}</option>`)
        .join('');
  }

  const priceSelect = document.getElementById('crm-filter-price');
  if (priceSelect) priceSelect.value = uiState.filterPrice;

  const overdueBtn = document.getElementById('btn-filter-overdue-toggle');
  if (overdueBtn) {
    overdueBtn.setAttribute('aria-pressed', String(uiState.filterOverdueOnly));
    overdueBtn.classList.toggle('is-on', uiState.filterOverdueOnly);
  }

  const hasActiveFilter =
    Boolean(uiState.searchQuery.trim()) ||
    uiState.filterStage !== 'all' ||
    uiState.filterArea !== 'all' ||
    uiState.filterTag !== 'all' ||
    uiState.filterPrice !== 'all' ||
    uiState.filterOverdueOnly;
  const clearBtn = document.getElementById('btn-clear-filters');
  if (clearBtn) clearBtn.hidden = !hasActiveFilter;

  const filterControls = document.getElementById('crm-filter-controls');
  const mobFilterBtn = document.getElementById('btn-toggle-mobile-filters');
  const isOpen = Boolean(uiState.mobileFiltersExpanded || hasActiveFilter);
  if (filterControls) filterControls.classList.toggle('is-expanded', isOpen);
  document.getElementById('crm-filter-section')?.classList.toggle('is-expanded', isOpen);
  if (mobFilterBtn) mobFilterBtn.setAttribute('aria-expanded', String(isOpen));
  refreshMenuSelects();
}

/* ---------- icons in static markup ---------- */

function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    if (el.firstChild) return;
    el.innerHTML = icon(el.getAttribute('data-icon'), Number(el.getAttribute('data-size')) || 24);
    el.classList.add('crm-icon-slot');
  });
}

/* ---------- render ---------- */

function renderQuickOutcomeBar() {
  const bar = document.getElementById('crm-quick-outcome-bar');
  if (!bar) return;
  const info = uiState.lastQuickLog;
  if (!info) {
    bar.hidden = true;
    bar.innerHTML = '';
    return;
  }
  bar.hidden = false;
  bar.innerHTML = renderQuickOutcomeHtml(info);
}

function renderClientProfileModal(state, todayStr) {
  const dialog = document.getElementById('client-profile-dialog');
  const container = document.getElementById('client-profile-dialog-content');
  if (!dialog || !container) return;
  const client = state.clients.find((c) => c.id === uiState.activeProfileClientId);
  if (!client) {
    if (dialog.open) dialog.close();
    return;
  }
  const wasOpen = dialog.open;
  const sameView =
    wasOpen &&
    dialog.dataset.renderedClientId === client.id &&
    dialog.dataset.renderedTab === uiState.activeProfileTab;
  const openDetailsIds =
    sameView && uiState.activeProfileTab === 'overview'
      ? ['followup-panel', 'fu-repeat-panel', 'photo-panel'].filter((id) => {
          const el = container.querySelector(`#${id}`);
          return el?.tagName === 'DETAILS' && el.open;
        })
      : [];
  const prevDialogScroll = sameView ? dialog.scrollTop : 0;
  const prevBodyScroll = sameView ? container.querySelector('.crm-dialog-body')?.scrollTop || 0 : 0;

  container.innerHTML = renderProfileHtml(state, todayStr);
  dialog.dataset.renderedClientId = client.id;
  dialog.dataset.renderedTab = uiState.activeProfileTab;
  refreshMenuSelects(container);

  for (const id of openDetailsIds) {
    const el = container.querySelector(`#${id}`);
    if (el?.tagName === 'DETAILS') el.open = true;
  }

  if (!wasOpen) {
    dialog.showModal();
  } else if (sameView) {
    const restoreScroll = () => {
      if (!dialog.open) return;
      dialog.scrollTop = prevDialogScroll;
      const body = container.querySelector('.crm-dialog-body');
      if (body) body.scrollTop = prevBodyScroll;
    };
    restoreScroll();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(restoreScroll);
  } else {
    dialog.scrollTop = 0;
  }
}

/** Put the signed-in agent's name and area in the header, sidebar and tab title (nothing is hardcoded). */
function applyBrand() {
  const profile = getProfile();
  const sub = areaLabel() || profile.brokerage || '';
  document.querySelectorAll('.crm-brand-sub:not([id])').forEach((el) => {
    el.textContent = sub;
    el.hidden = !sub;
  });
  document.title = profile.display_name ? `Homeward | ${profile.display_name}` : 'Homeward';
}

function renderApp(state) {
  const todayStr = getTodayDateString();

  const sidebarMark = document.getElementById('sidebar-crest-slot');
  if (sidebarMark && !sidebarMark.innerHTML) sidebarMark.innerHTML = brandMark(40);
  const topbarMark = document.getElementById('topbar-crest-slot');
  if (topbarMark && !topbarMark.innerHTML) topbarMark.innerHTML = brandMark(32);

  applyBrand();

  const label = document.getElementById('crm-desktop-view-label');
  if (label) label.textContent = VIEW_LABELS[uiState.activeTab] || 'Homeward';

  const syncPill = document.getElementById('crm-sync-pill');
  if (syncPill) syncPill.textContent = `${state.syncStatus} · crm`;
  const syncPillMob = document.getElementById('crm-sync-pill-mobile');
  if (syncPillMob) syncPillMob.textContent = state.syncStatus;
  const retryBtn = document.getElementById('btn-header-retry-sync');
  if (retryBtn) retryBtn.hidden = !(state.dirtyOps?.length > 0 && state.lastSyncError);

  const demoBanner = document.getElementById('crm-demo-banner');
  const demoBannerText = document.getElementById('crm-demo-banner-text');
  const wipeDemoBtn = document.getElementById('btn-wipe-demo');
  const hasDemoRecords = state.clients.some((c) => c.is_demo);
  if (demoBanner) demoBanner.hidden = Boolean(state.demo_banner_dismissed);
  if (demoBannerText) {
    demoBannerText.innerHTML =
      state.demo_wiped || !hasDemoRecords
        ? '<span><strong>Demo wiped.</strong> Tap Reset demo to bring it back.</span>'
        : '<span><strong>Demo data</strong> is on.</span>';
  }
  if (wipeDemoBtn) wipeDemoBtn.disabled = Boolean(state.demo_wiped || !hasDemoRecords);

  // Badges use all active clients, not the filtered list.
  const activeClients = state.clients.filter((c) => c.stage !== 'lost_archived');
  const buckets = buildTodayBuckets(state, todayStr, activeClients);
  const urgentTotal = buckets.overdue.length + buckets.dueToday.length + buckets.newLeads.length;
  const archivedCount = state.clients.length - activeClients.length;
  const upcomingDates = state.key_dates.filter(
    (kd) => activeClients.some((c) => c.id === kd.client_id) && computeKeyDateStatus(kd, todayStr).isUpcoming,
  ).length;

  const setBadge = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };
  setBadge('sidebar-badge-today', urgentTotal);
  setBadge('sidebar-badge-pipeline', activeClients.length);
  setBadge('sidebar-badge-clients', activeClients.length);
  setBadge('sidebar-badge-showings', state.showings.length);
  setBadge('sidebar-badge-keydates', upcomingDates);
  setBadge('sidebar-badge-archived', archivedCount);
  const mobBadge = document.getElementById('mob-badge-today');
  if (mobBadge) {
    mobBadge.textContent = String(urgentTotal);
    mobBadge.hidden = urgentTotal === 0;
  }

  // Pocket Planner arched header date & 5-dot daily touch progress indicator
  const pocketDateEl = document.getElementById('crm-pocket-date');
  if (pocketDateEl) {
    const [y, m, d] = todayStr.split('-').map(Number);
    pocketDateEl.textContent = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  }
  const pocketDotsEl = document.getElementById('crm-pocket-dots');
  const pocketDotsLbl = document.getElementById('crm-pocket-dots-label');
  if (pocketDotsEl) {
    const prog = computeTodayTouchProgress(state, todayStr, urgentTotal);
    pocketDotsEl.innerHTML = Array.from(
      { length: prog.dotCount },
      (_, idx) => `<span class="crm-pocket-dot${idx < prog.filledDots ? ' is-filled' : ''}"></span>`,
    ).join('');
    if (pocketDotsLbl) {
      pocketDotsLbl.textContent = prog.allDone
        ? 'All caught up'
        : prog.done > 0
          ? `${prog.done} of ${prog.total} reached`
          : `${urgentTotal} to reach out to`;
    }
  }

  document.querySelectorAll('[data-nav-tab]').forEach((b) => {
    const on = b.getAttribute('data-nav-tab') === uiState.activeTab;
    b.classList.toggle('is-active', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });

  const filterSection = document.getElementById('crm-filter-section');
  const activeStyle = loadCrmStyle();
  const hideTodayFilters = uiState.activeTab === 'today' && (activeStyle === 'pocket' || activeStyle === 'bento');
  if (filterSection) filterSection.hidden = hideTodayFilters || !FILTER_TABS.has(uiState.activeTab);
  syncFilterSelectOptions(state);

  const viewRoot = document.getElementById('crm-view-root');
  if (viewRoot) {
    const views = {
      today: renderTodayView,
      pipeline: renderPipelineView,
      clients: renderClientsView,
      showings: renderShowingsView,
      keydates: renderKeyDatesView,
      archived: renderArchivedView,
    };
    viewRoot.innerHTML = (views[uiState.activeTab] || renderTodayView)(state, todayStr);
    viewRoot.setAttribute('data-view', uiState.activeTab);
    const bar = viewRoot.querySelector('.crm-stage-tabs');
    const active = bar?.querySelector('.is-active');
    if (bar && active && bar.scrollWidth > bar.clientWidth) {
      bar.scrollLeft = active.offsetLeft - (bar.clientWidth - active.offsetWidth) / 2;
    }
  }

  mountListingSyncIndicator(state);
  renderQuickOutcomeBar();
  if (uiState.activeProfileClientId) renderClientProfileModal(state, todayStr);
}

let syncRunsLast = null; // last result, so a re-render paints the indicator at once instead of flashing "Checking"
/** "Listings synced 3h ago" next to Your listings (signed-in agents only). */
function mountListingSyncIndicator(state) {
  const slot = document.querySelector('#crm-view-root [data-sync-slot]');
  if (!slot || state.mode !== 'supabase' || !state.authUser?.access_token) return;
  mountSyncIndicator(slot, {
    initial: syncRunsLast,
    refreshMs: 0,
    fetchRuns: async () => {
      const runs = await store.getSyncRuns();
      syncRunsLast = runs;
      return runs;
    },
  });
}

/* ---------- actions ---------- */

function setTab(tab) {
  uiState.activeTab = TABS.includes(tab) ? tab : 'today';
  renderApp(store.getState());
  window.scrollTo({ top: 0 });
}

/**
 * Invite, reset and magic links come back as /crm#access_token=...&type=...
 * Read it once, remove it from the address bar, then show the set-password screen (or sign in).
 */
function handleAuthLink() {
  const hash = window.location.hash || '';
  if (!/access_token=|error=|error_code=/.test(hash)) return;
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);

  if (params.get('error') || params.get('error_code')) {
    const expired = /expired|invalid/i.test(`${params.get('error_code')} ${params.get('error_description')}`);
    openSetPasswordModal({
      view: 'expired',
      error: expired ? 'That link has expired. Ask for a new one.' : "That link didn't work. Ask for a new one.",
    });
    return;
  }

  const type = params.get('type') || 'magiclink';
  store
    .beginLinkSession({
      access_token: params.get('access_token'),
      refresh_token: params.get('refresh_token'),
      expires_in: params.get('expires_in'),
      type,
    })
    .then(async (link) => {
      if (type === 'invite' || type === 'recovery') {
        openSetPasswordModal({ view: 'set', email: link.email, type });
        return;
      }
      try {
        await store.finishLinkSession();
        showCrmToast('Signed in.');
      } catch (err) {
        if (err.code === 'needs_profile') openSignupModal({ view: 'onboard', email: link.email });
        else openSetPasswordModal({ view: 'expired', error: err.message });
      }
    })
    .catch((err) => openSetPasswordModal({ view: 'expired', error: err.message }));
}

/** Create an account (password) or send a sign-up link (no password). Never reveals whether the email already exists. */
function submitSignup(email, password) {
  const errEl = document.getElementById('su-error');
  if (errEl) errEl.textContent = '';
  const btns = ['btn-signup', 'btn-signup-link'].map((id) => document.getElementById(id));
  btns.forEach((b) => b && (b.disabled = true));
  store
    .signUpWithSupabase({ email, password })
    .then((res) => {
      if (res?.checkEmail) openSignupModal({ view: 'check_email', email: res.email });
      else {
        document.getElementById('set-password-dialog')?.close();
        showCrmToast('Signed in.');
      }
    })
    .catch((err) => {
      if (err.code === 'needs_profile') {
        openSignupModal({ view: 'onboard', email });
        return;
      }
      btns.forEach((b) => b && (b.disabled = false));
      if (errEl) errEl.textContent = err.message;
    });
}

/** Onboarding (create the agent profile) or edit-profile submit. */
function submitProfile(formEl) {
  const editing = formEl.getAttribute('data-mode') === 'edit';
  const errEl = document.getElementById('pr-error');
  if (errEl) errEl.textContent = '';
  const fd = new FormData(formEl);
  const input = Object.fromEntries(fd.entries());
  if (editing) input.tagline = getProfile().brand?.tagline || '';
  const check = validateProfileInput(input, { requireSlug: !editing });
  formEl.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
  if (!check.ok) {
    const [field, msg] = Object.entries(check.errors)[0];
    formEl.querySelector(`[name="${field}"]`)?.classList.add('is-invalid');
    if (errEl) errEl.textContent = msg;
    return;
  }
  const btn = document.getElementById('btn-save-profile');
  if (btn) btn.disabled = true;
  const done = editing ? store.saveProfile(check.value) : store.registerSelf(check.value);
  done
    .then(() => {
      document.getElementById('set-password-dialog')?.close();
      showCrmToast(editing ? 'Profile saved.' : "You're in. Your workspace is ready.");
    })
    .catch((err) => {
      if (err.code === 'link_expired') {
        openSetPasswordModal({ view: 'expired', error: err.message });
        return;
      }
      if (btn) btn.disabled = false;
      if (errEl) errEl.textContent = err.message;
      if (/slug/.test(err.code || '')) formEl.querySelector('[name="slug"]')?.classList.add('is-invalid');
    });
}

/** Look up a link's preview photo in the background and save it on the record. */
async function attachLikedPreview(houseId, link) {
  const image = await fetchListingPreview(link);
  if (!image) return;
  const house = store.getState().liked_houses.find((h) => h.id === houseId);
  if (!house || house.thumbnail_url || house.listing_url !== link) return;
  store.updateLikedHouse(houseId, { thumbnail_url: image });
}

/** Look up a seller's listing link photo in the background and save it on the client. */
async function attachSellerListingPreview(clientId, link) {
  const image = await fetchListingPreview(link);
  if (!image) return;
  const client = store.getState().clients.find((c) => c.id === clientId);
  if (!client || client.seller_listing_thumbnail_url || client.seller_listing_url !== link) return;
  store.upsertClient({ ...client, seller_listing_thumbnail_url: image });
}

async function attachShowingPreview(showingId, link) {
  const image = await fetchListingPreview(link);
  if (image) store.setShowingThumbnail(showingId, image);
}

async function attachPurchasedPreview(clientId, link) {
  const image = await fetchListingPreview(link);
  if (!image) return;
  const client = store.getState().clients.find((c) => c.id === clientId);
  if (!client || client.purchased_thumbnail_url || client.purchased_listing_url !== link) return;
  store.setPurchasedHome(clientId, {
    purchased_address: client.purchased_address,
    purchased_city: client.purchased_city,
    purchased_listing_slug: client.purchased_listing_slug,
    purchased_listing_url: client.purchased_listing_url,
    purchased_price: client.purchased_price,
    purchased_closing_date: client.purchased_closing_date,
    purchased_thumbnail_url: image,
  });
}

function downloadTextFile(filename, content, mimeType) {
  if (isNativeApp() && typeof window !== 'undefined' && typeof window.HomewardNative?.openFile === 'function') {
    const ok = window.HomewardNative.openFile(filename, mimeType, content);
    if (ok) return;
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function handleStageChange(clientId, newStage) {
  if (!ACTIVE_STAGE_KEYS.includes(newStage)) return;
  const prevStage = store.getState().clients.find((c) => c.id === clientId)?.stage;
  const result = store.updateClientStage(clientId, newStage);
  if (!result) return;
  if (result.celebratoryClosed) {
    triggerHaptic([16, 40, 24]);
    triggerClosingConfetti();
    showCrmToast(`Closed! Anniversary reminder added for ${getFriendlyFirstName(result.client.full_name)}.`);
    if (newStage === 'closed' && !result.client.purchased_address) openPurchasedHomeModal(clientId, { prompt: true });
  } else {
    triggerHaptic(12);
    showCrmToast(`Moved ${getFriendlyFirstName(result.client.full_name)} to ${STAGE_MAP[newStage]?.label || newStage}`);
    if (
      prevStage !== newStage &&
      (newStage === 'under_contract' || newStage === 'seller_under_contract')
    ) {
      openUnderContractModal(clientId);
    }
  }
}

function setCardExpanded(card, open) {
  const id = card.getAttribute('data-client-card-id');
  card.classList.toggle('is-expanded', open);
  const more = card.querySelector('.crm-card-more');
  if (more) more.toggleAttribute('inert', !open);
  const btn = card.querySelector('[data-toggle-card]');
  if (btn) {
    btn.setAttribute('aria-expanded', String(open));
    const name = btn.getAttribute('aria-label').replace(/^(Show|Hide) details for /, '');
    btn.setAttribute('aria-label', `${open ? 'Hide' : 'Show'} details for ${name}`);
  }
  if (open) uiState.expandedCards.add(id);
  else uiState.expandedCards.delete(id);
}

/** Tap a Clients card to open or close its details. On phones only one stays open. */
function toggleClientCard(card) {
  const open = !card.classList.contains('is-expanded');
  if (open && window.matchMedia('(max-width: 1023.98px)').matches) {
    document.querySelectorAll('[data-collapsible].is-expanded').forEach((other) => {
      if (other !== card) setCardExpanded(other, false);
    });
  }
  setCardExpanded(card, open);
}

function openProfile(clientId, tab = 'overview') {
  uiState.activeProfileClientId = clientId;
  uiState.activeProfileTab = tab;
  if (clientId) store.markLeadRead(clientId);
  renderClientProfileModal(store.getState(), getTodayDateString());
}

function toggleVoiceDictation() {
  const noteInput = document.getElementById('profile-note-input');
  const statusEl = document.getElementById('voice-status-msg');
  if (!noteInput) return;
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    if (statusEl) statusEl.textContent = 'Mic not available here. Use your keyboard mic.';
    noteInput.focus();
    return;
  }
  if (uiState.voiceRecording && window._activeCrmRecognition) {
    window._activeCrmRecognition.stop();
    uiState.voiceRecording = false;
    return;
  }
  try {
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    window._activeCrmRecognition = recognition;
    uiState.voiceRecording = true;
    if (statusEl) statusEl.textContent = 'Listening…';
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        noteInput.value = noteInput.value ? `${noteInput.value} ${transcript}` : transcript;
        noteInput.dataset.viaVoice = 'true';
      }
    };
    recognition.onerror = () => {
      uiState.voiceRecording = false;
      if (statusEl) statusEl.textContent = 'Mic blocked. Use your keyboard mic.';
    };
    recognition.onend = () => {
      uiState.voiceRecording = false;
      if (statusEl && statusEl.textContent.startsWith('Listening')) statusEl.textContent = 'Captured.';
    };
    recognition.start();
  } catch {
    uiState.voiceRecording = false;
  }
}

function showFormError(id, message) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = message;
  el.hidden = !message;
}

/* ---------- events ---------- */

function bindEvents() {
  document.addEventListener('click', (e) => {
    // Rows in the "More" sheet close the sheet, then run their own action below.
    if (e.target.closest('#crm-more-dialog .crm-more-row')) {
      document.getElementById('crm-more-dialog')?.close();
    }

    const navBtn = e.target.closest('[data-nav-tab]');
    if (navBtn) {
      setTab(navBtn.getAttribute('data-nav-tab') || 'today');
      return;
    }

    // Key dates calendar
    const calNav = e.target.closest('[data-cal-nav]');
    if (calNav) {
      const todayStr = getTodayDateString();
      const month = uiState.calMonth || todayStr.slice(0, 7);
      const kind = calNav.getAttribute('data-cal-nav');
      if (kind === 'today') {
        uiState.calMonth = todayStr.slice(0, 7);
        uiState.calSelected = todayStr;
      } else {
        const [y, m] = month.split('-').map(Number);
        const next = new Date(Date.UTC(y, m - 1 + (kind === 'next' ? 1 : -1), 1));
        uiState.calMonth = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`;
        uiState.calSelected = null;
      }
      renderApp(store.getState());
      document.querySelector(`[data-cal-nav="${kind}"]`)?.focus({ preventScroll: true });
      return;
    }
    const calDay = !e.target.closest('[data-open-profile]') && e.target.closest('[data-cal-day]');
    if (calDay) {
      const day = calDay.getAttribute('data-cal-day');
      uiState.calMonth = day.slice(0, 7);
      uiState.calSelected = day;
      renderApp(store.getState());
      document.querySelector(`.crm-cal-cell[data-cal-day="${day}"] .crm-cal-day`)?.focus({ preventScroll: true });
      if (window.matchMedia('(max-width: 1023px)').matches) document.getElementById('crm-cal-agenda')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    const editKd = e.target.closest('[data-edit-keydate]');
    if (editKd) {
      const kd = store.getState().key_dates.find((k) => k.id === editKd.getAttribute('data-edit-keydate'));
      if (kd) openKeyDateFormModal(kd.client_id, { kd });
      return;
    }

    // Purchased home
    const openPurchased = e.target.closest('[data-open-purchased]');
    if (openPurchased) {
      openPurchasedHomeModal(openPurchased.getAttribute('data-open-purchased'));
      return;
    }
    const removePurchased = e.target.closest('[data-remove-purchased]');
    if (removePurchased) {
      const cid = removePurchased.getAttribute('data-remove-purchased');
      const client = store.getState().clients.find((c) => c.id === cid);
      if (client) {
        openConfirmModal({
          title: 'Remove this home?',
          message: client.purchased_address,
          confirmLabel: 'Remove',
          confirmVariant: 'danger',
          onConfirm: () => {
            store.setPurchasedHome(cid, null);
            document.getElementById('purchased-dialog')?.close();
            showCrmToast('Removed.');
          },
        });
      }
      return;
    }

    if (e.target.closest('#btn-confirm-dialog-accept')) {
      const fn = uiState.pendingConfirmAction;
      uiState.pendingConfirmAction = null;
      document.getElementById('crm-confirm-dialog')?.close();
      if (typeof fn === 'function') fn();
      return;
    }

    if (e.target.closest('#btn-dismiss-demo-banner')) {
      store.setDemoBannerDismissed(true);
      return;
    }

    if (e.target.closest('#btn-header-retry-sync') || e.target.closest('#btn-auth-sync-now')) {
      store.retryPendingWrites();
      showCrmToast('Syncing…');
      return;
    }

    const scrollBtn = e.target.closest('[data-scroll-to], [data-scroll-section]');
    if (scrollBtn) {
      const targetId = scrollBtn.getAttribute('data-scroll-to') || scrollBtn.getAttribute('data-scroll-section');
      if (targetId) {
        const cleanId = targetId.replace(/^#/, '');
        document.getElementById(cleanId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }

    const pipeTab = e.target.closest('[data-pipeline-tab]');
    if (pipeTab) {
      const next = pipeTab.getAttribute('data-pipeline-tab') === 'sellers' ? 'sellers' : 'buyers';
      uiState.pipelineTab = next;
      if (uiState.filterStage !== 'all' && pipelineOf(uiState.filterStage) !== next) uiState.filterStage = 'all';
      uiState.mobilePipelineStage = stagesForPipeline(next)[0].key;
      renderApp(store.getState());
      return;
    }

    // A synced listing status points at a seller stage: ask before moving.
    const suggestBtn = e.target.closest('[data-apply-stage-suggestion]');
    if (suggestBtn) {
      const suggestId = suggestBtn.getAttribute('data-apply-stage-suggestion');
      const suggestStage = suggestBtn.getAttribute('data-suggest-stage');
      const suggestClient = store.getState().clients.find((c) => c.id === suggestId);
      if (!suggestClient || !STAGE_MAP[suggestStage]) return;
      const linked = resolveSellerListing(suggestClient, findListingByRowId);
      openConfirmModal({
        title: `Move ${suggestClient.full_name} to ${STAGE_MAP[suggestStage].label}?`,
        message: linked?.status ? `The listing now shows ${linked.status}.` : '',
        confirmLabel: 'Move',
        confirmVariant: 'primary',
        onConfirm: () => handleStageChange(suggestId, suggestStage),
      });
      return;
    }

    const mobStageBtn = e.target.closest('[data-mobile-stage-tab]');
    if (mobStageBtn) {
      uiState.mobilePipelineStage = mobStageBtn.getAttribute('data-mobile-stage-tab') || 'lead';
      renderApp(store.getState());
      return;
    }

    // Contact chooser
    const openContactBtn = e.target.closest('[data-open-contact]');
    if (openContactBtn) {
      openContactDialog(openContactBtn.getAttribute('data-open-contact'));
      return;
    }

    const moreBtn = e.target.closest('[data-open-more]');
    if (moreBtn) {
      openMoreSheet(moreBtn.getAttribute('data-open-more'));
      return;
    }

    // One tap: tel: / sms: / mailto: opens the app AND logs the contact.
    const contactLink = e.target.closest('[data-one-tap-contact]');
    if (contactLink) {
      const href = contactLink.getAttribute('href') || '';
      if (href.startsWith('#') || window.__CRM_SUPPRESS_PROTOCOL_NAV__) e.preventDefault();
      const channel = contactLink.getAttribute('data-one-tap-contact') || 'call';
      const clientId = contactLink.getAttribute('data-client-id');
      const customNote = contactLink.getAttribute('data-contact-note') || '';
      if (clientId) {
        triggerHaptic(12);
        const res = store.logContact(clientId, {
          channel,
          outcome: 'Connected',
          note: customNote || `One-tap ${channel} initiated from CRM`,
        });
        uiState.lastQuickLog = {
          logId: res.logEntry.id,
          clientId,
          clientName: res.client.full_name,
          channel,
          phone: res.client.phone,
          email: res.client.email,
          outcome: res.logEntry.outcome,
        };
        document.getElementById('crm-contact-dialog')?.close();
        document.getElementById('crm-more-dialog')?.close();
        renderQuickOutcomeBar();
        showCrmToast(`Logged ${channel} with ${getFriendlyFirstName(res.client.full_name)}`);
      }
      return;
    }

    const outcomeChip = e.target.closest('[data-quick-log-outcome]');
    if (outcomeChip) {
      const logId = outcomeChip.getAttribute('data-quick-log-id');
      const outcome = outcomeChip.getAttribute('data-quick-log-outcome');
      if (logId && outcome) {
        store.updateContactOutcome(logId, outcome);
        if (uiState.lastQuickLog) uiState.lastQuickLog.outcome = outcome;
        renderQuickOutcomeBar();
        showCrmToast(`Outcome: ${outcome}`);
      }
      return;
    }

    const undoChip = e.target.closest('[data-quick-log-undo]');
    if (undoChip) {
      const logId = undoChip.getAttribute('data-quick-log-undo');
      if (logId) {
        store.undoContactLog(logId);
        uiState.lastQuickLog = null;
        renderQuickOutcomeBar();
        showCrmToast('Log undone.');
      }
      return;
    }

    if (e.target.closest('[data-quick-log-dismiss]')) {
      uiState.lastQuickLog = null;
      renderQuickOutcomeBar();
      return;
    }

    const openProfileBtn = e.target.closest('[data-open-profile]');
    if (openProfileBtn) {
      openProfile(openProfileBtn.getAttribute('data-open-profile'), openProfileBtn.getAttribute('data-profile-tab') || 'overview');
      if (openProfileBtn.hasAttribute('data-scroll-followup')) {
        const followupPanel = document.getElementById('followup-panel');
        if (followupPanel?.tagName === 'DETAILS') followupPanel.open = true;
        followupPanel?.scrollIntoView({ block: 'center' });
        document.getElementById('fu-next-label')?.focus({ preventScroll: true });
      }
      return;
    }

    const profTabBtn = e.target.closest('[data-profile-tab]');
    if (profTabBtn) {
      uiState.activeProfileTab = profTabBtn.getAttribute('data-profile-tab') || 'overview';
      renderClientProfileModal(store.getState(), getTodayDateString());
      return;
    }

    const saveIntervalBtn = e.target.closest('[data-save-interval]');
    if (saveIntervalBtn) {
      const clientId = saveIntervalBtn.getAttribute('data-save-interval');
      const input = document.getElementById('profile-interval-input');
      const client = store.getState().clients.find((c) => c.id === clientId);
      if (client) {
        const val = (id) => document.getElementById(id)?.value;
        const patch = {};
        if (input) {
          const rawInterval = String(input.value ?? '').trim();
          const parsedInterval = rawInterval !== '' ? Number(rawInterval) : NaN;
          if (Number.isFinite(parsedInterval) && parsedInterval >= 1) {
            patch.check_in_interval_days = Math.max(1, Math.min(365, Math.round(parsedInterval)));
          }
        }
        if (document.getElementById('fu-default-label')) patch.followup_label = val('fu-default-label') || '';
        if (document.getElementById('fu-next-date')) {
          patch.next_followup_on = val('fu-next-date') || '';
          patch.next_followup_label = val('fu-next-label') || '';
        } else if (document.getElementById('fu-next-label')) {
          patch.next_followup_label = val('fu-next-label') || '';
        }
        store.setClientFollowUp(clientId, patch);
        showCrmToast('Saved.');
      }
      return;
    }

    const toggleBtn = e.target.closest('[data-toggle-card]');
    const tapCard =
      !toggleBtn &&
      !e.target.closest('button, a, select, input, textarea, label, summary, details, [role="tab"]') &&
      e.target.closest('[data-collapsible]');
    if (toggleBtn || tapCard) {
      const card = (toggleBtn || tapCard).closest('[data-collapsible]');
      if (card) toggleClientCard(card);
      return;
    }

    const pickAvatarBtn = e.target.closest('[data-pick-avatar]');
    if (pickAvatarBtn) {
      document.getElementById('avatar-file-input')?.click();
      return;
    }

    const removeAvatarBtn = e.target.closest('[data-remove-avatar]');
    if (removeAvatarBtn) {
      const clientId = removeAvatarBtn.getAttribute('data-remove-avatar');
      store
        .setClientAvatar(clientId, null)
        .then(() => showCrmToast('Photo removed.'))
        .catch((err) => showCrmToast(err?.message || "Couldn't remove that photo."));
      return;
    }

    const snoozeBtn = e.target.closest('[data-snooze-client]');
    if (snoozeBtn) {
      const clientId = snoozeBtn.getAttribute('data-snooze-client');
      const days = Math.max(1, Number(snoozeBtn.getAttribute('data-snooze-days')) || 3);
      if (clientId) {
        store.snoozeClientFollowUp(clientId, days);
        triggerHaptic(12);
        const msg =
          days === 1 ? 'Snoozed until tomorrow.' : days === 7 ? 'Snoozed for 1 week.' : `Snoozed for ${days} days.`;
        showCrmToast(msg);
      }
      return;
    }

    const manualSyncBtn = e.target.closest('[data-manual-sync]');
    if (manualSyncBtn) {
      if (store.getState().mode === 'supabase' && store.getState().authUser?.access_token) {
        store.syncFromSupabase().then(() => showCrmToast('Synced.'));
      } else {
        openAuthGateModal();
      }
      return;
    }

    const vcardBtn = e.target.closest('[data-export-vcard]');
    if (vcardBtn) {
      const cid = vcardBtn.getAttribute('data-export-vcard');
      const client = store.getState().clients.find((c) => c.id === cid);
      if (client) {
        const safeName = String(client.full_name || 'client').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'client';
        const profile = getProfile();
        downloadTextFile(
          `${safeName}.vcf`,
          buildClientVcard(client, { agentLabel: profile.brokerage || profile.display_name || 'Homeward CRM' }),
          'text/vcard;charset=utf-8',
        );
        showCrmToast(`Saved ${getFriendlyFirstName(client.full_name)} contact card.`);
      }
      return;
    }

    const icsBtn = e.target.closest('[data-export-ics]');
    if (icsBtn) {
      const kdId = icsBtn.getAttribute('data-export-ics');
      const st = store.getState();
      const kd = st.key_dates.find((k) => k.id === kdId);
      const client = kd ? st.clients.find((c) => c.id === kd.client_id) : null;
      if (kd && client) {
        const slug = `${client.full_name}-${kd.label}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'key-date';
        downloadTextFile(`${slug}.ics`, buildKeyDateIcs(kd, client, getTodayDateString()), 'text/calendar;charset=utf-8');
        showCrmToast('Calendar event downloaded.');
      }
      return;
    }

    const matchesBtn = e.target.closest('[data-open-listing-matches]');
    if (matchesBtn) {
      openListingMatchesModal(matchesBtn.getAttribute('data-open-listing-matches'));
      return;
    }

    const quickCallBtn = e.target.closest('[data-quick-call]');
    if (quickCallBtn) {
      const cid = quickCallBtn.getAttribute('data-quick-call');
      const client = store.getState().clients.find((c) => c.id === cid);
      if (client) {
        const href = contactHref(client, 'call');
        if (href) {
          triggerHaptic(12);
          const res = store.logContact(cid, {
            channel: 'call',
            outcome: 'Connected',
            note: 'Quick call from Today card',
          });
          uiState.lastQuickLog = {
            logId: res.logEntry.id,
            clientId: cid,
            clientName: res.client.full_name,
            channel: 'call',
            phone: res.client.phone,
            email: res.client.email,
            outcome: res.logEntry.outcome,
          };
          renderQuickOutcomeBar();
          showCrmToast(`Logged call with ${getFriendlyFirstName(res.client.full_name)}`);
          if (!window.__CRM_SUPPRESS_PROTOCOL_NAV__) window.location.href = href;
        } else {
          openContactDialog(cid);
        }
      }
      return;
    }

    const advanceBtn = e.target.closest('[data-advance-stage]');
    if (advanceBtn) {
      const cid = advanceBtn.getAttribute('data-advance-stage');
      const targetStage = advanceBtn.getAttribute('data-target-stage');
      if (cid && targetStage) handleStageChange(cid, targetStage);
      return;
    }

    if (e.target.closest('#btn-dock-quick-add')) {
      triggerHaptic(12);
      openQuickAddSheet();
      return;
    }

    if (e.target.closest('#btn-import-csv')) {
      document.getElementById('crm-csv-import-input')?.click();
      return;
    }

    const editClientBtn = e.target.closest('[data-edit-client]');
    if (editClientBtn) {
      openClientFormModal(editClientBtn.getAttribute('data-edit-client'));
      return;
    }

    // Archive (with reason) and restore
    const archiveBtn = e.target.closest('[data-archive-client]');
    if (archiveBtn) {
      const cid = archiveBtn.getAttribute('data-archive-client');
      const target = store.getState().clients.find((c) => c.id === cid);
      if (target) {
        openArchiveConfirm(target, ({ reason, note }) => {
          store.archiveClient(cid, { reason, note });
          uiState.activeProfileClientId = null;
          document.getElementById('client-profile-dialog')?.close();
          showCrmToast(`Archived ${getFriendlyFirstName(target.full_name)}.`);
        });
      }
      return;
    }

    const restoreBtn = e.target.closest('[data-restore-client]');
    if (restoreBtn) {
      const cid = restoreBtn.getAttribute('data-restore-client');
      const result = store.restoreClient(cid);
      if (result) {
        showCrmToast(`Restored ${getFriendlyFirstName(result.client.full_name)} to ${STAGE_MAP[result.client.stage]?.label || 'Lead'}.`);
      }
      return;
    }

    const delClientBtn = e.target.closest('[data-delete-client]');
    if (delClientBtn) {
      const cid = delClientBtn.getAttribute('data-delete-client');
      const target = store.getState().clients.find((c) => c.id === cid);
      if (cid && target) {
        openConfirmModal({
          title: `Delete ${target.full_name}?`,
          message: 'This removes their notes, call log, showings, liked homes and key dates. It cannot be undone.',
          confirmLabel: 'Delete',
          confirmVariant: 'danger',
          onConfirm: () => {
            uiState.activeProfileClientId = null;
            document.getElementById('client-profile-dialog')?.close();
            store.deleteClient(cid);
            showCrmToast(`Deleted ${target.full_name}.`);
          },
        });
      }
      return;
    }

    const delNoteBtn = e.target.closest('[data-delete-note]');
    if (delNoteBtn) {
      store.deleteNote(delNoteBtn.getAttribute('data-delete-note'));
      return;
    }

    const editShowingBtn = e.target.closest('[data-edit-showing]');
    if (editShowingBtn) {
      const showing = store.getState().showings.find((s) => s.id === editShowingBtn.getAttribute('data-edit-showing'));
      if (showing) openShowingFormModal('', '', { showing });
      return;
    }

    const delShowingBtn = e.target.closest('[data-delete-showing]');
    if (delShowingBtn) {
      store.deleteShowing(delShowingBtn.getAttribute('data-delete-showing'));
      showCrmToast('Tour removed.');
      return;
    }

    const delKdBtn = e.target.closest('[data-delete-keydate]');
    if (delKdBtn) {
      store.deleteKeyDate(delKdBtn.getAttribute('data-delete-keydate'));
      showCrmToast('Date removed.');
      return;
    }

    // Liked houses
    const openLikedBtn = e.target.closest('[data-open-liked]');
    if (openLikedBtn) {
      openLikedFormModal(openLikedBtn.getAttribute('data-open-liked'));
      return;
    }
    const editLikedBtn = e.target.closest('[data-edit-liked]');
    if (editLikedBtn) {
      const house = store.getState().liked_houses.find((h) => h.id === editLikedBtn.getAttribute('data-edit-liked'));
      if (house) openLikedFormModal(house.client_id, house.id);
      return;
    }
    const delLikedBtn = e.target.closest('[data-delete-liked]');
    if (delLikedBtn) {
      const hid = delLikedBtn.getAttribute('data-delete-liked');
      const house = store.getState().liked_houses.find((h) => h.id === hid);
      if (house) {
        openConfirmModal({
          title: 'Remove this home?',
          message: house.address,
          confirmLabel: 'Remove',
          confirmVariant: 'danger',
          onConfirm: () => {
            store.deleteLikedHouse(hid);
            showCrmToast('Removed.');
          },
        });
      }
      return;
    }

    if (e.target.closest('#btn-voice-note')) {
      toggleVoiceDictation();
      return;
    }

    if (
      e.target.closest('#btn-header-add-client') ||
      e.target.closest('#btn-sidebar-new-client') ||
      e.target.closest('[data-open-client-modal]')
    ) {
      openClientFormModal(null);
      return;
    }

    const areaToggle = e.target.closest('[data-toggle-area]');
    if (areaToggle) {
      areaToggle.classList.toggle('is-selected');
      areaToggle.setAttribute('aria-pressed', String(areaToggle.classList.contains('is-selected')));
      return;
    }

    const openShowingBtn =
      e.target.closest('[data-open-new-showing]') ||
      e.target.closest('#btn-sidebar-new-showing') ||
      e.target.closest('#btn-quick-new-showing');
    if (openShowingBtn) {
      openShowingFormModal(
        openShowingBtn.getAttribute('data-open-new-showing') || '',
        openShowingBtn.getAttribute('data-preselect-listing') || '',
      );
      return;
    }

    const openKdBtn = e.target.closest('[data-open-new-keydate]');
    if (openKdBtn) {
      openKeyDateFormModal(openKdBtn.getAttribute('data-open-new-keydate') || '', { date: openKdBtn.getAttribute('data-keydate-date') || '' });
      return;
    }

    if (e.target.closest('#btn-open-auth-gate') || e.target.closest('#btn-sidebar-auth')) {
      openAuthGateModal();
      return;
    }

    if (e.target.closest('#btn-auth-signout')) {
      store.signOut();
      document.getElementById('auth-gate-dialog')?.close();
      showCrmToast('Signed out. Demo mode on.');
      return;
    }

    if (e.target.closest('#btn-auth-forgot')) {
      const emailEl = document.getElementById('auth-email');
      const errEl = document.getElementById('auth-login-error');
      const infoEl = document.getElementById('auth-login-info');
      if (errEl) errEl.textContent = '';
      if (infoEl) infoEl.textContent = '';
      store
        .sendPasswordReset(emailEl?.value || '')
        .then(() => {
          if (infoEl) infoEl.textContent = 'If that email has an account, a reset link is on its way.';
        })
        .catch((err) => {
          if (errEl) errEl.textContent = err.message;
        });
      return;
    }

    if (e.target.closest('[data-open-signup]')) {
      document.getElementById('auth-gate-dialog')?.close();
      openSignupModal({ view: 'start' });
      return;
    }

    if (e.target.closest('#btn-signup-link')) {
      submitSignup(document.getElementById('su-email')?.value || '', '');
      return;
    }

    if (e.target.closest('#btn-edit-profile')) {
      document.getElementById('auth-gate-dialog')?.close();
      openSignupModal({ view: 'edit' });
      return;
    }

    if (e.target.closest('[data-open-signin]')) {
      document.getElementById('set-password-dialog')?.close();
      openAuthGateModal();
      return;
    }

    if (e.target.closest('#btn-wipe-demo') || e.target.closest('[data-trigger-wipe-demo]')) {
      openConfirmModal({
        title: 'Wipe demo data?',
        message: 'Removes the sample clients, notes, tours and dates. Your real clients stay.',
        confirmLabel: 'Wipe',
        confirmVariant: 'danger',
        onConfirm: () => {
          store.wipeDemoData();
          document.getElementById('auth-gate-dialog')?.close();
          showCrmToast('Demo data wiped.');
        },
      });
      return;
    }

    if (e.target.closest('#btn-reset-demo') || e.target.closest('[data-trigger-reset-demo]')) {
      openConfirmModal({
        title: 'Restore demo data?',
        message: 'Adds the sample clients, tours and dates back next to your real ones.',
        confirmLabel: 'Restore',
        confirmVariant: 'primary',
        onConfirm: () => {
          store.resetDemoData();
          document.getElementById('auth-gate-dialog')?.close();
          showCrmToast('Demo data restored.');
        },
      });
      return;
    }

    if (e.target.closest('#btn-dismiss-notif-banner')) {
      uiState.notifBannerDismissed = true;
      renderApp(store.getState());
      return;
    }

    if (e.target.closest('#btn-notif-open-settings') || e.target.closest('#btn-today-notif-settings')) {
      if (openNativeNotificationSettings()) {
        showCrmToast('Switch Allow notifications on, then return to Homeward.');
      } else {
        openAuthGateModal();
        requestAnimationFrame(() => {
          document.getElementById('crm-notif-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
      return;
    }

    if (e.target.closest('#btn-notif-enable') || e.target.closest('#btn-today-notif-enable')) {
      const fromToday = Boolean(e.target.closest('#btn-today-notif-enable'));
      requestNotificationPermission({
        onToken: (tok) => store.registerPushToken(tok, 'android'),
      }).then((perm) => {
        scheduleSyncFromState(store.getState(), { immediate: true });
        renderApp(store.getState());
        if (document.getElementById('auth-gate-dialog')?.open) {
          openAuthGateModal();
          (document.getElementById('btn-notif-enable') || document.getElementById('btn-notif-test'))?.focus({ preventScroll: true });
        } else if (fromToday && perm !== 'granted') {
          openAuthGateModal();
          requestAnimationFrame(() => {
            document.getElementById('crm-notif-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        }
        showCrmToast(
          perm === 'granted'
            ? 'Notifications enabled — reminders are scheduled!'
            : 'Blocked by Android — follow the steps under Notifications.',
          { duration: 5000 },
        );
      });
      return;
    }

    if (e.target.closest('#btn-notif-test')) {
      sendTestNotification(store.getState()).then((res) => {
        if (document.getElementById('auth-gate-dialog')?.open) openAuthGateModal();
        renderApp(store.getState());
        showCrmToast(res.message, { isError: !res.ok, duration: 5000 });
      });
      return;
    }

    if (e.target.closest('#btn-ota-check')) {
      showCrmToast('Checking for updates…');
      checkForOtaUpdate({ force: true }).then((res) => {
        if (document.getElementById('auth-gate-dialog')?.open) {
          openAuthGateModal();
          (document.getElementById('btn-ota-apply') || document.getElementById('btn-ota-check'))?.focus({ preventScroll: true });
        }
        showCrmToast(res.message, {
          duration: 6000,
          actionLabel: res.updated ? 'Restart' : '',
          onAction: res.updated ? () => applyPendingOtaUpdate() : null,
        });
      });
      return;
    }

    if (e.target.closest('#btn-ota-apply')) {
      applyPendingOtaUpdate();
      return;
    }

    if (e.target.closest('#btn-export-json')) {
      downloadTextFile(
        `homeward-backup-${getTodayDateString()}.json`,
        store.exportBackupJson(),
        'application/json',
      );
      showCrmToast('Backup downloaded.');
      return;
    }

    const closeBtn = e.target.closest('[data-close-dialog]');
    if (closeBtn) {
      const dialogId = closeBtn.getAttribute('data-close-dialog');
      if (dialogId === 'client-profile-dialog') uiState.activeProfileClientId = null;
      if (dialogId === 'crm-confirm-dialog') uiState.pendingConfirmAction = null;
      document.getElementById(dialogId)?.close();
    }
  });

  // Clicking the dim backdrop closes bottom sheets (contact / more).
  for (const id of ['crm-contact-dialog', 'crm-more-dialog']) {
    document.getElementById(id)?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) e.currentTarget.close();
    });
  }

  // Keep "Looking for" / "Must-haves" open state across re-renders.
  document.addEventListener(
    'toggle',
    (e) => {
      const d = e.target;
      if (!d?.matches?.('details[data-details-key]')) return;
      const key = d.getAttribute('data-details-key');
      if (d.open) uiState.openDetails.add(key);
      else uiState.openDetails.delete(key);
    },
    true,
  );

  document.addEventListener('change', (e) => {
    const profSectionSelect = e.target.closest?.('[data-profile-section-select]');
    if (profSectionSelect && profSectionSelect.value) {
      uiState.activeProfileTab = profSectionSelect.value;
      renderClientProfileModal(store.getState(), getTodayDateString());
      return;
    }

    const notifToggle = e.target.closest?.('[data-notif-key]');
    if (notifToggle) {
      const key = notifToggle.getAttribute('data-notif-key');
      const checked = Boolean(notifToggle.checked);
      store.updateNotificationPrefs({ [key]: checked });
      const reopenAuth = () => {
        if (document.getElementById('auth-gate-dialog')?.open) {
          openAuthGateModal();
          document.querySelector(`#auth-gate-dialog [data-notif-key="${key}"]`)?.focus({ preventScroll: true });
        }
      };
      if (key === 'push_enabled' && checked && isNativeApp()) {
        requestNotificationPermission({
          onToken: (tok) => store.registerPushToken(tok, 'android'),
        }).then(() => {
          scheduleSyncFromState(store.getState(), { immediate: true });
          reopenAuth();
        });
      } else {
        scheduleSyncFromState(store.getState(), { immediate: true });
        if (key === 'push_enabled') reopenAuth();
      }
      showCrmToast('Notification settings saved.');
      return;
    }

    const styleSelect = e.target.closest?.('[data-crm-style-select]');
    if (styleSelect && styleSelect.value) {
      const savedKey = saveCrmStyle(styleSelect.value);
      const meta = applyCrmStyle(savedKey);
      const descEl = document.getElementById('crm-style-desc');
      if (descEl) descEl.textContent = meta.description;
      renderApp(store.getState());
      showCrmToast(`Style: ${meta.label}`);
      return;
    }

    const notifDetail = e.target.closest?.('[data-notif-detail]');
    if (notifDetail && notifDetail.value) {
      store.updateNotificationPrefs({ push_detail_level: notifDetail.value });
      scheduleSyncFromState(store.getState(), { immediate: true });
      if (document.getElementById('auth-gate-dialog')?.open) {
        openAuthGateModal();
        document.querySelector('#auth-gate-dialog input[name="notif_detail_level"]:checked')?.focus({ preventScroll: true });
      }
      showCrmToast(`Notification detail set to ${notifDetail.value}.`);
      return;
    }

    const notifTime = e.target.closest?.('[data-notif-time]');
    if (notifTime && notifTime.value) {
      store.updateNotificationPrefs({ digest_time_local: notifTime.value });
      scheduleSyncFromState(store.getState(), { immediate: true });
      showCrmToast(`Daily reminder time set to ${notifTime.value}.`);
      return;
    }

    const csvInput = e.target.closest?.('#crm-csv-import-input');
    if (csvInput) {
      const file = csvInput.files?.[0];
      csvInput.value = '';
      if (file) {
        file
          .text()
          .then((text) => {
            const { rows, skipped } = parseClientsCsv(text);
            if (!rows.length) {
              showCrmToast('No client rows found in that CSV.');
              return;
            }
            let added = 0;
            let merged = 0;
            for (const { clientInput, note } of rows) {
              try {
                const { client, deduplicated } = store.upsertClient(clientInput);
                if (deduplicated) merged += 1;
                else added += 1;
                if (note && client?.id) store.addNote(client.id, note);
              } catch {
                // skip malformed individual row
              }
            }
            document.getElementById('auth-gate-dialog')?.close();
            const parts = [];
            if (added) parts.push(`${added} added`);
            if (merged) parts.push(`${merged} updated`);
            if (skipped) parts.push(`${skipped} skipped`);
            showCrmToast(`CSV import: ${parts.join(', ') || 'done'}.`);
          })
          .catch(() => showCrmToast("Couldn't read that CSV file."));
      }
      return;
    }

    const avatarInput = e.target.closest?.('#avatar-file-input');
    if (avatarInput) {
      const file = avatarInput.files?.[0];
      const clientId = avatarInput.getAttribute('data-avatar-client');
      avatarInput.value = '';
      const client = store.getState().clients.find((c) => c.id === clientId);
      if (file && client) {
        openAvatarCropModal({
          file,
          name: client.full_name,
          onSave: async (blob) => {
            await store.setClientAvatar(clientId, blob);
            showCrmToast('Photo saved.');
          },
        }).catch((err) => showCrmToast(err?.message || "Couldn't open that photo."));
      }
      return;
    }
    const stageSelect = e.target.closest?.('[data-stage-select-client]');
    if (stageSelect) {
      const clientId = stageSelect.getAttribute('data-stage-select-client');
      if (!clientId || !stageSelect.value) return;
      if (stageSelect.hasAttribute('data-stage-confirm')) {
        // Clients page: ask first. The pill snaps back until she says Move.
        const client = store.getState().clients.find((c) => c.id === clientId);
        const targetStage = stageSelect.value;
        if (client) stageSelect.value = client.stage;
        refreshMenuSelects();
        if (!client || targetStage === client.stage) return;
        openConfirmModal({
          title: `Move ${client.full_name} to ${STAGE_MAP[targetStage]?.label || targetStage}?`,
          message: roleKind(client.client_role) === 'both' && STAGE_MAP[targetStage] ? `${STAGE_MAP[targetStage].pipeline === 'sellers' ? 'Seller' : 'Buyer'} stage.` : '',
          confirmLabel: 'Move',
          confirmVariant: 'primary',
          onConfirm: () => handleStageChange(clientId, targetStage),
        });
        return;
      }
      handleStageChange(clientId, stageSelect.value);
      return;
    }
    const id = e.target.getAttribute?.('id') || '';
    if (id === 'crm-filter-stage') {
      uiState.filterStage = e.target.value;
      if (ACTIVE_STAGE_KEYS.includes(uiState.filterStage)) uiState.mobilePipelineStage = uiState.filterStage;
    }
    else if (id === 'crm-filter-area') uiState.filterArea = e.target.value;
    else if (id === 'crm-filter-tag') uiState.filterTag = e.target.value;
    else if (id === 'crm-filter-price') uiState.filterPrice = e.target.value;
    else if (id === 'crm-sort') {
      if (!isSortKey(e.target.value)) return;
      uiState.sort = e.target.value;
      saveSort(uiState.sort);
    } else return;
    renderApp(store.getState());
  });

  document.addEventListener('input', (e) => {
    const id = e.target.getAttribute?.('id') || '';
    if (id === 'crm-search-input') {
      uiState.searchQuery = e.target.value;
      renderApp(store.getState());
    } else if (id === 'crm-archived-search') {
      uiState.archivedQuery = e.target.value;
      const list = document.getElementById('crm-archived-list');
      if (list) list.innerHTML = renderArchivedList(store.getState(), uiState.archivedQuery);
    }
  });

  document.getElementById('btn-filter-overdue-toggle')?.addEventListener('click', () => {
    uiState.filterOverdueOnly = !uiState.filterOverdueOnly;
    renderApp(store.getState());
  });

  document.getElementById('btn-toggle-mobile-filters')?.addEventListener('click', () => {
    uiState.mobileFiltersExpanded = !uiState.mobileFiltersExpanded;
    syncFilterSelectOptions(store.getState());
  });

  document.getElementById('client-profile-dialog')?.addEventListener('close', () => {
    uiState.activeProfileClientId = null;
  });

  document.getElementById('btn-clear-filters')?.addEventListener('click', () => {
    uiState.searchQuery = '';
    uiState.filterStage = 'all';
    uiState.filterArea = 'all';
    uiState.filterTag = 'all';
    uiState.filterPrice = 'all';
    uiState.filterOverdueOnly = false;
    uiState.mobileFiltersExpanded = false;
    const search = document.getElementById('crm-search-input');
    if (search) search.value = '';
    renderApp(store.getState());
  });

  document.addEventListener('submit', (e) => {
    const formEl = e.target;
    if (!formEl || typeof formEl.getAttribute !== 'function') return;
    const formId = formEl.getAttribute('id') || '';
    const formKind = formEl.getAttribute('data-crm-form') || '';

    if (formId === 'profile-note-form' || formKind === 'profile-note') {
      e.preventDefault();
      const clientId = formEl.getAttribute('data-note-client-id');
      const input = document.getElementById('profile-note-input');
      if (clientId && input && input.value.trim()) {
        store.addNote(clientId, input.value.trim(), input.dataset.viaVoice === 'true');
        input.value = '';
        delete input.dataset.viaVoice;
        showCrmToast('Note saved.');
      }
      return;
    }

    if (formKind === 'quick-next-touch') {
      e.preventDefault();
      const clientId = formEl.getAttribute('data-client-id');
      const label = String(new FormData(formEl).get('next_followup_label') || '').trim();
      if (clientId) {
        store.setClientFollowUp(clientId, { next_followup_label: label });
        if (uiState.lastQuickLog) uiState.lastQuickLog.nextTouch = label;
        triggerHaptic(12);
        renderQuickOutcomeBar();
        showCrmToast(label ? `Next touch saved: "${label}"` : 'Next touch cleared.');
      }
      return;
    }

    if (formId === 'profile-log-form' || formKind === 'profile-log') {
      e.preventDefault();
      const clientId = formEl.getAttribute('data-log-client-id');
      const channel = document.getElementById('log-channel-select')?.value || 'call';
      const outcome = document.getElementById('log-outcome-select')?.value || 'Connected';
      const note = document.getElementById('log-note-input')?.value || '';
      const nextTouch = String(document.getElementById('log-next-touch-input')?.value || '').trim();
      if (clientId) {
        store.logContact(clientId, { channel, outcome, note });
        if (nextTouch) {
          store.setClientFollowUp(clientId, { next_followup_label: nextTouch });
        }
        triggerHaptic(12);
        showCrmToast(nextTouch ? 'Logged & saved next touch.' : 'Logged.');
      }
      return;
    }

    if (formId === 'crm-client-modal-form' || formKind === 'client-modal') {
      e.preventDefault();
      const fd = new FormData(formEl);
      const selectedAreas = Array.from(
        new Set([
          ...Array.from(formEl.querySelectorAll('[data-toggle-area].is-selected')).map((b) => b.getAttribute('data-toggle-area')),
          ...String(fd.get('area_add') || '')
            .split(',')
            .map((a) => a.trim().slice(0, 60))
            .filter(Boolean),
        ]),
      );
      try {
        const isBuyerOnly = roleKind(fd.get('client_role')) === 'buyer';
        const listingFields = isBuyerOnly
          ? NO_SELLER_LISTING
          : readSellerListingInput(
              { pick: fd.get('seller_listing_pick'), address: fd.get('seller_listing_address'), url: fd.get('seller_listing_url') },
              getListings(),
            );
        const existingId = fd.get('client_id') || null;
        const existingClient = existingId ? store.getState().clients.find((c) => c.id === existingId) : null;
        const formStageVal = fd.get('stage');
        const rawInterval = String(fd.get('check_in_interval_days') ?? '').trim();
        const parsedInterval = rawInterval !== '' ? Number(rawInterval) : NaN;
        const resolvedInterval =
          Number.isFinite(parsedInterval) && parsedInterval >= 1
            ? Math.max(1, Math.min(365, Math.round(parsedInterval)))
            : existingClient?.check_in_interval_days || STAGE_DEFAULT_INTERVALS[formStageVal] || 14;
        const cfNextTouch = String(fd.get('next_followup_label') || '').trim();
        const cfNextDate = String(fd.get('next_followup_on') || '').trim();
        const { client, deduplicated } = store.upsertClient({
          ...listingFields,
          id: existingId,
          full_name: fd.get('full_name'),
          stage: formStageVal,
          phone: fd.get('phone'),
          email: fd.get('email'),
          client_role: fd.get('client_role'),
          preferred_contact: fd.get('preferred_contact') || 'Text',
          check_in_interval_days: resolvedInterval,
          next_followup_on: cfNextDate,
          next_followup_label: cfNextTouch,
          min_price: fd.get('min_price'),
          max_price: fd.get('max_price'),
          min_beds: fd.get('min_beds'),
          min_baths: fd.get('min_baths'),
          home_type: fd.get('home_type'),
          areas: selectedAreas.length > 0 ? selectedAreas : defaultArea() ? [defaultArea()] : [],
          must_haves: fd.get('must_haves'),
          tags: fd.get('tags'),
        });
        document.getElementById('client-form-dialog')?.close();
        showCrmToast(deduplicated ? `Merged with ${client.full_name}.` : `Saved ${client.full_name}.`);
        if (client.seller_listing_url && !client.seller_listing_thumbnail_url && !client.seller_listing_id) {
          attachSellerListingPreview(client.id, client.seller_listing_url);
        }
      } catch (err) {
        showFormError('cf-error', err?.message || "Couldn't save. Try again.");
      }
      return;
    }

    if (formId === 'crm-purchased-form' || formKind === 'purchased') {
      e.preventDefault();
      const { clientId, input } = readPurchasedForm(formEl);
      try {
        const saved = store.setPurchasedHome(clientId, normalizePurchasedHomeInput(input));
        document.getElementById('purchased-dialog')?.close();
        showCrmToast('Saved.');
        if (!saved.purchased_thumbnail_url && saved.purchased_listing_url) {
          attachPurchasedPreview(clientId, saved.purchased_listing_url);
        }
      } catch (err) {
        showFormError('pf-error', err?.message || "Couldn't save. Try again.");
      }
      return;
    }

    if (formId === 'crm-liked-modal-form' || formKind === 'liked-modal') {
      e.preventDefault();
      const { houseId, clientId, input } = readLikedForm(formEl);
      try {
        const saved = houseId ? store.updateLikedHouse(houseId, input) : store.addLikedHouse(clientId, input);
        document.getElementById('liked-form-dialog')?.close();
        showCrmToast('Saved.');
        if (saved && !saved.thumbnail_url && saved.listing_url) attachLikedPreview(saved.id, saved.listing_url);
      } catch (err) {
        showFormError('lf-error', err?.message || "Couldn't save. Try again.");
      }
      return;
    }

    if (formId === 'crm-showing-modal-form' || formKind === 'showing-modal') {
      e.preventDefault();
      const fd = new FormData(formEl);
      const source = fd.get('listing_source');
      let payload;
      if (source !== 'custom') {
        const synced = findListing(source);
        payload = {
          client_id: fd.get('client_id'),
          listing_id: String(synced?.id || source),
          listing_slug: synced?.slug || null,
          mls_number: synced?.mlsNumber || null,
          property_address: synced?.address || 'Listing',
          property_city: synced ? [synced.city, [synced.state, synced.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') : '',
          property_price: synced?.price || null,
          property_thumb_url:
            synced?.photos?.[synced.heroIndex || 0]?.galleryUrl || synced?.photos?.[0]?.galleryUrl || null,
          showing_instructions: extractShowingInstructions(synced),
          is_amberly_listing: true,
          showing_date: fd.get('showing_date'),
          rating: fd.get('rating'),
          interest_level: fd.get('interest_level'),
          feedback: fd.get('feedback'),
        };
      } else {
        payload = {
          client_id: fd.get('client_id'),
          listing_id: null,
          listing_slug: null,
          mls_number: null,
          property_address: document.getElementById('sf-custom-addr')?.value || 'Custom Tour Address',
          property_city: document.getElementById('sf-custom-city')?.value || '',
          property_price: document.getElementById('sf-custom-price')?.value || null,
          property_thumb_url: cleanImageUrl(document.getElementById('sf-custom-photo')?.value) || null,
          property_listing_url: cleanHttpUrl(document.getElementById('sf-custom-link')?.value) || null,
          showing_instructions: '',
          is_amberly_listing: false,
          showing_date: fd.get('showing_date'),
          rating: fd.get('rating'),
          interest_level: fd.get('interest_level'),
          feedback: fd.get('feedback'),
        };
      }
      const editingShowingId = fd.get('showing_id');
      const tourNextTouch = String(fd.get('next_followup_label') || '').trim();
      if (editingShowingId) {
        const updated = store.updateShowing(editingShowingId, payload);
        if (tourNextTouch) store.setClientFollowUp(updated.client_id, { next_followup_label: tourNextTouch });
        document.getElementById('showing-form-dialog')?.close();
        if (!updated.property_thumb_url && updated.property_listing_url) {
          attachShowingPreview(updated.id, updated.property_listing_url);
        }
        showCrmToast(`Updated tour at ${updated.property_address}.`);
      } else {
        const { showing, autoAdvancedStage } = store.addShowing(payload);
        if (tourNextTouch) store.setClientFollowUp(showing.client_id, { next_followup_label: tourNextTouch });
        document.getElementById('showing-form-dialog')?.close();
        if (!showing.property_thumb_url && showing.property_listing_url) {
          attachShowingPreview(showing.id, showing.property_listing_url);
        }
        showCrmToast(
          autoAdvancedStage ? `Logged tour at ${showing.property_address}. Moved to Touring.` : `Logged tour at ${showing.property_address}.`,
        );
      }
      return;
    }

    if (formId === 'crm-under-contract-form' || formKind === 'under-contract') {
      e.preventDefault();
      const fd = new FormData(formEl);
      const clientId = fd.get('client_id');
      const optionDate = String(fd.get('option_deadline') || '').trim();
      const closingDate = String(fd.get('closing_date') || '').trim();
      let savedCount = 0;
      if (clientId && optionDate) {
        store.addKeyDate({
          client_id: clientId,
          date_type: 'option_deadline',
          label: 'Option deadline',
          event_date: optionDate,
          reminder_days_before: 2,
          recurring_annual: false,
        });
        savedCount += 1;
      }
      if (clientId && closingDate) {
        store.addKeyDate({
          client_id: clientId,
          date_type: 'closing_date',
          label: 'Closing date',
          event_date: closingDate,
          reminder_days_before: 7,
          recurring_annual: false,
        });
        savedCount += 1;
      }
      document.getElementById('keydate-form-dialog')?.close();
      if (savedCount > 0) {
        triggerHaptic(12);
        showCrmToast(`Added ${plural(savedCount, 'contract date')} to Key Dates.`);
      }
      return;
    }

    if (formId === 'crm-keydate-modal-form' || formKind === 'keydate-modal') {
      e.preventDefault();
      const fd = new FormData(formEl);
      const input = {
        client_id: fd.get('client_id'),
        date_type: fd.get('date_type'),
        label: fd.get('label'),
        event_date: fd.get('event_date'),
        reminder_days_before: fd.get('reminder_days_before'),
        recurring_annual: document.getElementById('kf-recurring')?.checked ?? true,
      };
      const editingId = fd.get('kd_id');
      const kd = editingId ? store.updateKeyDate(editingId, input) : store.addKeyDate(input);
      document.getElementById('keydate-form-dialog')?.close();
      if (kd?.event_date) {
        uiState.calMonth = String(kd.event_date).slice(0, 7);
        uiState.calSelected = String(kd.event_date).slice(0, 10);
      }
      showCrmToast(editingId ? 'Saved.' : `Added ${kd.label}.`);
      return;
    }

    if (formId === 'crm-supabase-login-form' || formKind === 'supabase-login') {
      e.preventDefault();
      const email = document.getElementById('auth-email')?.value || '';
      const password = document.getElementById('auth-password')?.value || '';
      const errEl = document.getElementById('auth-login-error');
      const infoEl = document.getElementById('auth-login-info');
      if (errEl) errEl.textContent = '';
      if (infoEl) infoEl.textContent = '';
      store
        .signInWithSupabase({ email, password })
        .then(() => {
          document.getElementById('auth-gate-dialog')?.close();
          showCrmToast('Signed in.');
        })
        .catch((err) => {
          if (err.code === 'needs_profile') {
            document.getElementById('auth-gate-dialog')?.close();
            openSignupModal({ view: 'onboard', email });
            return;
          }
          if (errEl) errEl.textContent = err.message;
        });
      return;
    }

    if (formId === 'crm-signup-form' || formKind === 'signup') {
      e.preventDefault();
      submitSignup(document.getElementById('su-email')?.value || '', document.getElementById('su-password')?.value || '');
      return;
    }

    if (formId === 'crm-profile-form' || formKind === 'profile') {
      e.preventDefault();
      submitProfile(formEl);
      return;
    }

    if (formId === 'crm-set-password-form' || formKind === 'set-password') {
      e.preventDefault();
      const password = document.getElementById('sp-password')?.value || '';
      const confirm = document.getElementById('sp-confirm')?.value || '';
      const errEl = document.getElementById('sp-error');
      if (password.length < 8) {
        if (errEl) errEl.textContent = 'Use at least 8 characters.';
        return;
      }
      if (password !== confirm) {
        if (errEl) errEl.textContent = "The two passwords don't match.";
        return;
      }
      const saveBtn = document.getElementById('btn-save-password');
      if (saveBtn) saveBtn.disabled = true;
      store
        .finishLinkSession({ password })
        .then(() => {
          document.getElementById('set-password-dialog')?.close();
          showCrmToast('Password saved. You are signed in.');
        })
        .catch((err) => {
          if (err.code === 'needs_profile') {
            openSignupModal({ view: 'onboard', email: store.getPendingSignup()?.email || '' });
          } else if (err.code === 'link_expired') {
            openSetPasswordModal({ view: 'expired', error: err.message });
          } else {
            if (saveBtn) saveBtn.disabled = false;
            if (errEl) errEl.textContent = err.message;
          }
        });
    }
  });

  // Desktop drag and drop between pipeline columns
  let draggedClientId = null;
  document.addEventListener('dragstart', (e) => {
    const card = e.target.closest?.('[data-kanban-client-id]');
    if (!card) return;
    draggedClientId = card.getAttribute('data-kanban-client-id');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', draggedClientId);
    }
  });
  document.addEventListener('dragover', (e) => {
    const col = e.target.closest?.('[data-kanban-col]');
    if (!col) return;
    e.preventDefault();
    col.classList.add('is-drag-over');
  });
  document.addEventListener('dragleave', (e) => {
    const col = e.target.closest?.('[data-kanban-col]');
    if (col && !col.contains(e.relatedTarget)) col.classList.remove('is-drag-over');
  });
  document.addEventListener('drop', (e) => {
    const col = e.target.closest?.('[data-kanban-col]');
    if (!col) return;
    e.preventDefault();
    col.classList.remove('is-drag-over');
    const targetStage = col.getAttribute('data-kanban-col');
    const clientId = draggedClientId || (e.dataTransfer ? e.dataTransfer.getData('text/plain') : null);
    draggedClientId = null;
    if (clientId && targetStage) handleStageChange(clientId, targetStage);
  });

  // Mobile swipe on pipeline cards
  let touchStartX = null;
  let touchStartY = null;
  let touchedCardId = null;
  document.addEventListener(
    'touchstart',
    (e) => {
      if (uiState.activeTab !== 'pipeline') return;
      const card = e.target.closest?.('[data-client-card-id]');
      if (!card) return;
      touchedCardId = card.getAttribute('data-client-card-id');
      touchStartX = e.changedTouches?.[0]?.screenX ?? null;
      touchStartY = e.changedTouches?.[0]?.screenY ?? null;
    },
    { passive: true },
  );
  document.addEventListener(
    'touchend',
    (e) => {
      if (!touchedCardId || touchStartX === null || touchStartY === null) return;
      const dx = (e.changedTouches?.[0]?.screenX ?? touchStartX) - touchStartX;
      const dy = (e.changedTouches?.[0]?.screenY ?? touchStartY) - touchStartY;
      const cid = touchedCardId;
      touchedCardId = null;
      touchStartX = null;
      touchStartY = null;
      if (Math.abs(dx) > 72 && Math.abs(dx) > Math.abs(dy) * 1.8) {
        const client = store.getState().clients.find((c) => c.id === cid);
        if (!client) return;
        const lane = stagesForPipeline(pipelineOf(client.stage));
        const idx = lane.findIndex((s) => s.key === client.stage);
        if (idx < 0) return;
        if (dx < 0 && idx < lane.length - 1) {
          const next = lane[idx + 1].key;
          uiState.mobilePipelineStage = next;
          handleStageChange(cid, next);
        } else if (dx > 0 && idx > 0) {
          const prev = lane[idx - 1].key;
          uiState.mobilePipelineStage = prev;
          handleStageChange(cid, prev);
        }
      }
    },
    { passive: true },
  );
}

/* ---------- boot ---------- */

function bootstrapCrm() {
  let lastSyncedUid = null;
  store.subscribe((nextState) => {
    renderApp(nextState);
    scheduleSyncFromState(nextState);
    if (nextState.authUser?.id && nextState.authUser.id !== lastSyncedUid) {
      lastSyncedUid = nextState.authUser.id;
      syncRegisteredTokenWithStore(store);
    }
  });
  store.onWriteError(({ contextLabel, retry }) => {
    showCrmToast(`${contextLabel} didn't reach Supabase. Saved on this device.`, {
      isError: true,
      actionLabel: 'Retry Now',
      onAction: retry,
      duration: 8000,
    });
  });
  hydrateIcons();
  applyCrmStyle(loadCrmStyle());
  initMenuSelects();
  store.init();
  bindEvents();
  handleAuthLink();

  initOtaUpdater({
    onUpdateReady: ({ version, applyNow }) => {
      if (document.getElementById('auth-gate-dialog')?.open) openAuthGateModal();
      showCrmToast(`Update v${version} ready`, {
        actionLabel: 'Restart',
        onAction: applyNow,
        duration: 10000,
      });
    },
  });

  initNativeBridge({
    store,
    onPermissionChange: (nextPerm, prevPerm) => {
      renderApp(store.getState());
      if (document.getElementById('auth-gate-dialog')?.open) openAuthGateModal();
      if (nextPerm === 'granted' && prevPerm !== 'unknown' && prevPerm !== 'granted') {
        showCrmToast('Notifications enabled — reminders are scheduled!');
      }
    },
    onOpenTarget: ({ clientId, tab, actionId }) => {
      const targetClient = clientId ? store.getState().clients.find((c) => c.id === clientId) : null;
      if (actionId === 'snooze_3d' && targetClient) {
        store.snoozeClientFollowUp(targetClient.id, 3);
        triggerHaptic(12);
        showCrmToast(`Snoozed ${getFriendlyFirstName(targetClient.full_name)} for 3 days.`);
        return;
      }
      if ((actionId === 'text' || actionId === 'call') && targetClient) {
        const href = contactHref(targetClient, actionId);
        if (href) {
          triggerHaptic(12);
          const res = store.logContact(targetClient.id, {
            channel: actionId,
            outcome: 'Connected',
            note: `Notification quick ${actionId}`,
          });
          uiState.lastQuickLog = {
            logId: res.logEntry.id,
            clientId: targetClient.id,
            clientName: res.client.full_name,
            channel: actionId,
            phone: res.client.phone,
            email: res.client.email,
            outcome: res.logEntry.outcome,
          };
          renderQuickOutcomeBar();
          window.location.href = href;
          return;
        }
        openContactDialog(targetClient.id);
        return;
      }
      if (tab && TABS.includes(tab)) {
        uiState.activeTab = tab;
        renderApp(store.getState());
      }
      if (targetClient) {
        openProfile(targetClient.id);
      }
    },
    onSharedLink: ({ text, subject }) => {
      const parsed = parseSharedListingText(text, subject);
      if (parsed.url || parsed.address) {
        openSharedLinkModal(parsed);
      }
    },
    onForegroundMessage: ({ title, body, clientId, tab }) => {
      showCrmToast(body ? `${title} · ${body}` : title, {
        duration: 6500,
        actionLabel: clientId ? 'Open' : '',
        onAction: clientId
          ? () => {
              if (tab && TABS.includes(tab)) {
                uiState.activeTab = tab;
                renderApp(store.getState());
              }
              openProfile(clientId);
            }
          : null,
      });
    },
    onBackButton: () => {
      const openDialog = [...document.querySelectorAll('dialog[open]')].pop();
      if (openDialog) {
        if (openDialog.id === 'client-profile-dialog') uiState.activeProfileClientId = null;
        openDialog.close();
        return true;
      }
      if (uiState.activeTab !== 'today') {
        uiState.activeTab = 'today';
        renderApp(store.getState());
        return true;
      }
      return false;
    },
  });

  if (isNativeApp()) {
    const backLink = document.querySelector('.crm-sidebar-foot a[href="/"]');
    if (backLink) backLink.hidden = true;
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    if (tabParam && TABS.includes(tabParam)) {
      uiState.activeTab = tabParam;
      renderApp(store.getState());
    }
    if (params.get('action') === 'new-showing') openShowingFormModal();
    if (params.get('login') === '1') openAuthGateModal();
  } catch {
    // ignore URL parse errors
  }

  if ('serviceWorker' in navigator && !isNativeApp()) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/crm-sw.js').catch(() => {});
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrapCrm);
} else {
  bootstrapCrm();
}

export { getFilteredClients, icon, plural };
