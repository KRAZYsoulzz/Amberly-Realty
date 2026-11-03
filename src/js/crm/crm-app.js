/**
 * Amberly CRM ("Parker County Porchlight") — Main Application Controller (`src/js/crm/crm-app.js`)
 * Mobile-first (390px Android phone) and Desktop-great (1440px widescreen).
 */

import '@fontsource/fraunces/600.css';
import '@fontsource/fraunces/700.css';
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/jetbrains-mono/500.css';
import '../../css/crm.css';

import syncedListings from '../../data/listings.json';
import {
  computeFollowUpStatus,
  computeKeyDateStatus,
  CONTACT_OUTCOMES,
  escapeHtml,
  extractShowingInstructions,
  formatCurrency,
  formatPhoneDisplay,
  formatPriceRange,
  getFriendlyFirstName,
  getTodayDateString,
  HOME_TYPES,
  KEY_DATE_TYPES,
   normalizePhone,
  PARKER_COUNTY_AREAS,
  STAGE_DEFAULT_INTERVALS,
  STAGE_MAP,
  STAGES,
} from './models.js';
import { createCrmStore } from './storage.js';
import {
  brassKeysSvg,
  calendarRibbonSvg,
  porchLanternCrestSvg,
  porchRockerSvg,
  wildflowerDoorSvg,
} from './illustrations.js';
import { triggerClosingConfetti } from './confetti.js';

const store = createCrmStore();

const VIEW_LABELS = {
  today: '☀️ Today Porch',
  pipeline: '🗂️ Pipeline Board',
  clients: '🤝 All Clients Directory',
  showings: '🔑 Showing Tracker',
  keydates: '🎂 Key Dates & Reminders',
};

const uiState = {
  activeTab: 'today', // 'today' | 'pipeline' | 'clients' | 'showings' | 'keydates'
  mobilePipelineStage: 'lead',
  kanbanArchivedCollapsed: true,
  searchQuery: '',
  filterStage: 'all',
  filterArea: 'all',
  filterTag: 'all',
  filterPrice: 'all',
  filterOverdueOnly: false,
  mobileFiltersExpanded: false,
  activeProfileClientId: null,
  activeProfileTab: 'overview', // 'overview' | 'notes' | 'logs' | 'showings' | 'keydates'
  lastQuickLog: null, // { logId, clientId, clientName, channel, phone, email, outcome }
  voiceRecording: false,
  pendingConfirmAction: null,
};

/**
 * Display a bottom-aligned toast notification (never covering the sticky header),
 * with optional action button (e.g. "Retry Now" when a Supabase write fails).
 */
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
    }
  `;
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

/**
 * Open a friendly "Are you sure?" confirmation dialog (`#crm-confirm-dialog`).
 */
function openConfirmModal({
  title = 'Are you sure?',
  message = '',
  confirmLabel = 'Confirm',
  confirmVariant = 'crm-btn-coral',
  onConfirm,
}) {
  const dialog = document.getElementById('crm-confirm-dialog');
  const container = document.getElementById('crm-confirm-dialog-content');
  if (!dialog || !container) return;

  uiState.pendingConfirmAction = typeof onConfirm === 'function' ? onConfirm : null;

  container.innerHTML = `
    <div class="crm-dialog-header">
      <h2 id="crm-confirm-dialog-title" class="crm-dialog-title">${escapeHtml(title)}</h2>
      <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" data-close-dialog="crm-confirm-dialog" aria-label="Close confirmation dialog">✕</button>
    </div>
    <div class="crm-dialog-body">
      <p style="margin:0; font-size:0.92rem; color:var(--crm-ink); line-height:1.55;">
        ${escapeHtml(message)}
      </p>
    </div>
    <div class="crm-dialog-footer">
      <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="crm-confirm-dialog">Cancel</button>
      <button type="button" id="btn-confirm-dialog-accept" class="crm-btn ${escapeHtml(confirmVariant)}">${escapeHtml(confirmLabel)}</button>
    </div>
  `;

  if (!dialog.open) dialog.showModal();
}

/**
 * Build a real `tel:`, `sms:`, or `mailto:` `<a href="...">` link that also triggers
 * 1-tap contact auto-logging via `data-one-tap-contact`.
 */
function renderContactLink(client, channel, labelText, className = 'crm-action-btn') {
  const normPhone = normalizePhone(client?.phone);
  const rawDigits = String(client?.phone || '').replace(/\D/g, '');
  const phoneDial = normPhone || rawDigits;
  let href = `#crm-${channel}`;

  if (channel === 'call' && phoneDial) {
    href = `tel:${phoneDial}`;
  } else if (channel === 'text' && phoneDial) {
    href = `sms:${phoneDial}`;
  } else if (channel === 'email' && client?.email) {
    href = `mailto:${String(client.email).trim()}`;
  }

  return `<a
    href="${escapeHtml(href)}"
    class="${escapeHtml(className)}"
    data-one-tap-contact="${escapeHtml(channel)}"
    data-client-id="${escapeHtml(client.id)}"
  ><span>${escapeHtml(labelText)}</span></a>`;
}

function formatDateTimeShort(isoStr) {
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

function formatDateReadable(dateStr) {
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

/**
 * Filter clients according to the active search query and multi-facet filter controls.
 */
function getFilteredClients(state, todayStr, ignoreStageFilter = false) {
  const q = uiState.searchQuery.trim().toLowerCase();
  return state.clients.filter((client) => {
    if (!ignoreStageFilter && uiState.filterStage !== 'all' && client.stage !== uiState.filterStage) {
      return false;
    }
    if (uiState.filterArea !== 'all') {
      const areas = Array.isArray(client.areas) ? client.areas : [];
      if (!areas.some((a) => a.toLowerCase() === uiState.filterArea.toLowerCase())) {
        return false;
      }
    }
    if (!state.client_safe_view && uiState.filterTag !== 'all') {
      const tags = Array.isArray(client.tags) ? client.tags : [];
      if (!tags.some((t) => t.toLowerCase() === uiState.filterTag.toLowerCase())) {
        return false;
      }
    }
    if (uiState.filterPrice !== 'all') {
      const maxP = Number(client.max_price || client.min_price || 0);
      if (uiState.filterPrice === 'under300' && (!maxP || maxP > 300000)) return false;
      if (uiState.filterPrice === '300to450' && (maxP < 300000 || maxP > 450000)) return false;
      if (uiState.filterPrice === 'over450' && maxP < 450000) return false;
    }
    if (uiState.filterOverdueOnly) {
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

/**
 * Populate dynamic `<select>` options for Stage, Area, and Tag filters.
 */
function syncFilterSelectOptions(state) {
  const stageSelect = document.getElementById('crm-filter-stage');
  if (stageSelect && stageSelect.options.length <= 1) {
    for (const s of STAGES) {
      const opt = document.createElement('option');
      opt.value = s.key;
      opt.textContent = `${s.emoji} ${s.label}`;
      stageSelect.appendChild(opt);
    }
  }
  if (stageSelect) stageSelect.value = uiState.filterStage;

  const areaSelect = document.getElementById('crm-filter-area');
  if (areaSelect) {
    const allAreas = Array.from(
      new Set([
        ...PARKER_COUNTY_AREAS,
        ...state.clients.flatMap((c) => (Array.isArray(c.areas) ? c.areas : [])),
      ]),
    );
    areaSelect.innerHTML =
      `<option value="all">All Areas</option>` +
      allAreas
        .map(
          (a) =>
            `<option value="${escapeHtml(a)}"${uiState.filterArea === a ? ' selected' : ''}>${escapeHtml(a)}</option>`,
        )
        .join('');
  }

  const tagSelect = document.getElementById('crm-filter-tag');
  if (tagSelect) {
    const allTags = Array.from(
      new Set(state.clients.flatMap((c) => (Array.isArray(c.tags) ? c.tags : []))),
    ).sort();
    tagSelect.innerHTML =
      `<option value="all">All Tags</option>` +
      allTags
        .map(
          (t) =>
            `<option value="${escapeHtml(t)}"${uiState.filterTag === t ? ' selected' : ''}>#${escapeHtml(t)}</option>`,
        )
        .join('');
  }

  const priceSelect = document.getElementById('crm-filter-price');
  if (priceSelect) priceSelect.value = uiState.filterPrice;

  const overdueBtn = document.getElementById('btn-filter-overdue-toggle');
  if (overdueBtn) {
    overdueBtn.setAttribute('aria-pressed', String(uiState.filterOverdueOnly));
    overdueBtn.classList.toggle('crm-btn-coral', uiState.filterOverdueOnly);
    overdueBtn.classList.toggle('crm-btn-outline', !uiState.filterOverdueOnly);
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
  const isFilterOpen = Boolean(uiState.mobileFiltersExpanded || hasActiveFilter);
  if (filterControls) {
    filterControls.classList.toggle('is-expanded', isFilterOpen);
  }
  if (mobFilterBtn) {
    mobFilterBtn.setAttribute('aria-expanded', String(isFilterOpen));
  }
}

/**
 * Render a reusable Client Card with `"Last contacted X days ago"` badge and 1-tap `tel:`/`sms:`/`mailto:` action row.
 */
function renderClientCard(client, state, todayStr, options = {}) {
  const follow = computeFollowUpStatus(client, todayStr);
  const stageMeta = STAGE_MAP[client.stage] || STAGE_MAP.lead;
  const safeView = state.client_safe_view;
  const areasText =
    Array.isArray(client.areas) && client.areas.length > 0
      ? client.areas.join(', ')
      : 'Parker County';
  const priceText = formatPriceRange(client.min_price, client.max_price);
  const bedsBaths = [
    client.min_beds ? `${client.min_beds}+ bd` : null,
    client.min_baths ? `${client.min_baths}+ ba` : null,
  ]
    .filter(Boolean)
    .join(' / ');

  const statusBadgeClass =
    follow.status === 'overdue'
      ? 'crm-badge-overdue'
      : follow.status === 'due_today'
        ? 'crm-badge-due-today'
        : 'crm-badge-upcoming';

  const stageIdx = STAGES.findIndex((s) => s.key === client.stage);
  const prevStage = stageIdx > 0 ? STAGES[stageIdx - 1] : null;
  const nextStage = stageIdx >= 0 && stageIdx < STAGES.length - 1 ? STAGES[stageIdx + 1] : null;

  return `
    <article
      class="crm-client-card ${follow.status === 'overdue' ? 'is-overdue' : ''}"
      data-client-card-id="${escapeHtml(client.id)}"
    >
      <div class="crm-client-card-top">
        <div>
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <button
              type="button"
              class="crm-client-name-btn"
              data-open-profile="${escapeHtml(client.id)}"
            >
              ${escapeHtml(client.full_name)}
            </button>
            ${client.is_demo ? `<span class="crm-badge crm-badge-demo">[DEMO]</span>` : ''}
            ${client.has_unread_lead ? `<span class="crm-badge crm-badge-due-today">✨ New Website Lead</span>` : ''}
          </div>
          ${
            follow.status === 'overdue' || follow.status === 'due_today'
              ? `<div class="crm-friendly-prompt">${escapeHtml(follow.friendlyPrompt)}</div>`
              : ''
          }
        </div>

        <div class="crm-meta-row">
          <span class="crm-badge crm-badge-stage-${escapeHtml(client.stage)}">
            ${stageMeta.emoji} ${escapeHtml(stageMeta.label)}
          </span>
          <span class="crm-badge ${statusBadgeClass}">
            ${escapeHtml(follow.urgencyLabel)}
          </span>
        </div>
      </div>

      <div class="crm-meta-row">
        <span class="crm-badge crm-badge-last-contact" title="Check-in interval: every ${client.check_in_interval_days} days">
          🕒 ${escapeHtml(follow.lastContactedLabel)}
        </span>
        <span class="crm-badge crm-badge-demo">${escapeHtml(client.client_role || 'Buyer')}</span>
        ${
          client.phone
            ? `<span class="crm-badge crm-badge-demo">${escapeHtml(formatPhoneDisplay(client.phone))}</span>`
            : ''
        }
        ${
          client.source_label
            ? `<span class="crm-badge crm-badge-demo">📍 ${escapeHtml(client.source_label)}</span>`
            : ''
        }
      </div>

      <div class="crm-prefs-summary">
        <strong>Looking for:</strong> ${escapeHtml(areasText)} · ${escapeHtml(priceText)}
        ${bedsBaths ? ` · ${escapeHtml(bedsBaths)}` : ''} · ${escapeHtml(client.home_type || 'Single Family')}
        ${
          Array.isArray(client.must_haves) && client.must_haves.length > 0
            ? `<div style="margin-top:3px;"><strong>Must-haves:</strong> ${escapeHtml(client.must_haves.join(' · '))}</div>`
            : ''
        }
      </div>

      ${
        !safeView && Array.isArray(client.tags) && client.tags.length > 0
          ? `<div class="crm-tags-row">
              ${client.tags.map((t) => `<span class="crm-tag-chip">#${escapeHtml(t)}</span>`).join('')}
            </div>`
          : ''
      }

      ${
        options.showStageStepper
          ? `<div class="crm-stage-stepper">
              ${
                prevStage
                  ? `<button type="button" class="crm-btn crm-btn-outline crm-btn-sm" data-change-stage-client="${escapeHtml(client.id)}" data-target-stage="${escapeHtml(prevStage.key)}">← ${escapeHtml(prevStage.shortLabel)}</button>`
                  : ''
              }
              <label class="crm-sr-only" for="stage-select-mob-${escapeHtml(client.id)}">Stage for ${escapeHtml(client.full_name)}</label>
              <select
                id="stage-select-mob-${escapeHtml(client.id)}"
                class="crm-select"
                style="flex:1; min-width:130px;"
                data-stage-select-client="${escapeHtml(client.id)}"
              >
                ${STAGES.map(
                  (s) =>
                    `<option value="${escapeHtml(s.key)}"${s.key === client.stage ? ' selected' : ''}>${s.emoji} ${escapeHtml(s.label)}</option>`,
                ).join('')}
              </select>
              ${
                nextStage
                  ? `<button type="button" class="crm-btn crm-btn-primary crm-btn-sm" data-change-stage-client="${escapeHtml(client.id)}" data-target-stage="${escapeHtml(nextStage.key)}">${escapeHtml(nextStage.shortLabel)} →</button>`
                  : ''
              }
            </div>`
          : ''
      }

      <div class="crm-action-row">
        ${renderContactLink(client, 'call', '📞 Call', 'crm-action-btn crm-action-btn-primary')}
        ${renderContactLink(client, 'text', '💬 Text', 'crm-action-btn')}
        ${renderContactLink(client, 'email', '✉️ Email', 'crm-action-btn')}
        <button
          type="button"
          class="crm-action-btn"
          data-open-new-showing="${escapeHtml(client.id)}"
        >
          <span>+ Showing</span>
        </button>
        <button
          type="button"
          class="crm-action-btn"
          data-open-profile="${escapeHtml(client.id)}"
        >
          <span>Profile</span>
        </button>
      </div>
    </article>
  `;
}

/**
 * Render the Today Porch Dashboard (`activeTab === 'today'`).
 */
function renderTodayView(state, todayStr) {
  const filteredClients = getFilteredClients(state, todayStr);

  const dueAndOverdue = filteredClients
    .map((c) => ({ client: c, follow: computeFollowUpStatus(c, todayStr) }))
    .filter((item) => item.follow.status === 'overdue' || item.follow.status === 'due_today')
    .sort((a, b) => b.follow.sortWeight - a.follow.sortWeight);

  const newLeads = filteredClients.filter((c) => c.has_unread_lead || c.stage === 'lead');

  const upcomingKeyDates = state.key_dates
    .map((kd) => {
      const client = state.clients.find((c) => c.id === kd.client_id);
      return {
        kd,
        client,
        status: computeKeyDateStatus(kd, todayStr),
      };
    })
    .filter((item) => item.client && item.status.daysUntil >= -7 && item.status.daysUntil <= 30)
    .sort((a, b) => a.status.daysUntil - b.status.daysUntil);

  const recentShowings = [...state.showings]
    .sort((a, b) => String(b.showing_date).localeCompare(String(a.showing_date)))
    .slice(0, 4);

  return `
    <div class="crm-today-grid">
      <!-- Column 1: Due Today & Overdue Follow-Ups -->
      <section class="crm-panel" aria-labelledby="panel-due-heading">
        <div class="crm-panel-header">
          <h2 id="panel-due-heading" class="crm-panel-title">
            <span>👋 Due Today &amp; Overdue</span>
            <span class="crm-badge crm-badge-overdue">${dueAndOverdue.length}</span>
          </h2>
          <button type="button" class="crm-btn crm-btn-soft crm-btn-sm" data-switch-tab="clients">
            <span>View All Clients →</span>
          </button>
        </div>
        ${
          dueAndOverdue.length > 0
            ? `<div class="crm-card-list">
                ${dueAndOverdue.map(({ client }) => renderClientCard(client, state, todayStr)).join('')}
              </div>`
            : `<div class="crm-empty-state">
                ${porchRockerSvg()}
                <h3 class="crm-empty-title">All caught up! Time for an iced coffee ☕</h3>
                <p class="crm-empty-sub">Every client is within their check-in window today.</p>
              </div>`
        }
      </section>

      <!-- Column 2: Upcoming Key Dates, New Website Leads & Recent Showings -->
      <div style="display:flex; flex-direction:column; gap:14px;">
        <!-- New Website Leads -->
        <section class="crm-panel" aria-labelledby="panel-leads-heading">
          <div class="crm-panel-header">
            <h2 id="panel-leads-heading" class="crm-panel-title">
              <span>🌱 Website Leads &amp; Inquiries</span>
              <span class="crm-badge crm-badge-due-today">${newLeads.length}</span>
            </h2>
            <a href="/contact.html" class="crm-btn crm-btn-outline crm-btn-sm">Test Contact Form ↗</a>
          </div>
          ${
            newLeads.length > 0
              ? `<div class="crm-card-list">
                  ${newLeads.map((client) => renderClientCard(client, state, todayStr)).join('')}
                </div>`
              : `<div class="crm-empty-state">
                  <p class="crm-empty-sub">No new website inquiries waiting right now. Inquiries submitted on <code>/contact.html</code> or any listing detail page auto-appear here!</p>
                </div>`
          }
        </section>

        <!-- Upcoming Key Dates -->
        <section class="crm-panel" aria-labelledby="panel-keydates-heading">
          <div class="crm-panel-header">
            <h2 id="panel-keydates-heading" class="crm-panel-title">
              <span>🎂 Upcoming Key Dates</span>
              <span class="crm-badge crm-badge-upcoming">${upcomingKeyDates.length}</span>
            </h2>
            <button type="button" class="crm-btn crm-btn-soft crm-btn-sm" data-open-new-keydate="">
              <span>+ Key Date</span>
            </button>
          </div>
          ${
            upcomingKeyDates.length > 0
              ? `<div class="crm-card-list">
                  ${upcomingKeyDates
                    .map(({ kd, client, status }) => {
                      const follow = computeFollowUpStatus(client, todayStr);
                      return `
                        <div class="crm-showing-card">
                          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; flex-wrap:wrap;">
                            <div>
                              <div style="font-weight:700; font-size:0.96rem;">${escapeHtml(kd.label)}</div>
                              <button type="button" class="crm-client-name-btn" style="font-size:0.9rem;" data-open-profile="${escapeHtml(client.id)}">
                                ${escapeHtml(client.full_name)}
                              </button>
                              <div style="font-size:0.76rem; color:var(--crm-ink-muted); margin-top:2px;">
                                📅 ${escapeHtml(formatDateReadable(status.nextOccurrenceStr))} · ${escapeHtml(follow.lastContactedLabel)}
                              </div>
                            </div>
                            <span class="crm-badge ${status.daysUntil <= 3 ? 'crm-badge-overdue' : 'crm-badge-due-today'}">
                              ${escapeHtml(status.badgeLabel)}
                            </span>
                          </div>
                          <div class="crm-action-row">
                            ${renderContactLink(
                              client,
                              'text',
                              `💬 Send Warm Note to ${getFriendlyFirstName(client.full_name)}`,
                              'crm-action-btn crm-action-btn-primary',
                            )}
                            <button type="button" class="crm-action-btn" data-open-profile="${escapeHtml(client.id)}">
                              <span>Profile</span>
                            </button>
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
              : `<div class="crm-empty-state">
                  ${calendarRibbonSvg()}
                  <h3 class="crm-empty-title">No upcoming birthdays or anniversaries</h3>
                  <p class="crm-empty-sub">Add birthdays, closing anniversaries, or contract option deadlines to get advance reminders.</p>
                </div>`
          }
        </section>

        <!-- Recent Showings & Synced C21 Listings -->
        <section class="crm-panel" aria-labelledby="panel-showings-heading">
          <div class="crm-panel-header">
            <h2 id="panel-showings-heading" class="crm-panel-title">
              <span>🏡 Recent Property Showings</span>
            </h2>
            <button type="button" class="crm-btn crm-btn-soft crm-btn-sm" data-open-new-showing="">
              <span>+ Log Showing</span>
            </button>
          </div>
          ${
            recentShowings.length > 0
              ? `<div class="crm-card-list">
                  ${recentShowings.map((sh) => renderShowingCard(sh, state, todayStr)).join('')}
                </div>`
              : `<div class="crm-empty-state">
                  ${brassKeysSvg()}
                  <h3 class="crm-empty-title">No showings logged yet</h3>
                  <p class="crm-empty-sub">Track which homes each buyer toured, their rating, and feedback.</p>
                </div>`
          }
        </section>
      </div>
    </div>
  `;
}

/**
 * Render the 6-Stage Pipeline View (`activeTab === 'pipeline'`).
 * Includes Desktop Kanban with collapsible `Lost / Archived` rail + Mobile Stage Tabs & 1-Tap Stepper.
 */
function renderPipelineView(state, todayStr) {
  const filteredClients = getFilteredClients(state, todayStr, true);

  const stageCounts = Object.fromEntries(
    STAGES.map((s) => [s.key, filteredClients.filter((c) => c.stage === s.key).length]),
  );

  const mobileStageClients = filteredClients
    .filter((c) => c.stage === uiState.mobilePipelineStage)
    .sort(
      (a, b) =>
        computeFollowUpStatus(b, todayStr).sortWeight -
        computeFollowUpStatus(a, todayStr).sortWeight,
    );

  const archivedCount = stageCounts.lost_archived || 0;
  const archivedCollapsed = Boolean(uiState.kanbanArchivedCollapsed);

  return `
    <section aria-label="Client Pipeline">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
        <div>
          <h2 style="font-family:var(--crm-font-display); font-size:1.22rem; margin:0;">
            🗂️ Client Pipeline (Lead → Closed)
          </h2>
          <p style="font-size:0.82rem; color:var(--crm-ink-muted); margin:2px 0 0;">
            Drag cards between columns on desktop, or tap stage buttons / swipe on mobile. Moving to <strong>Closed</strong> celebrates with confetti 🎉!
          </p>
        </div>
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
          <button
            type="button"
            class="crm-btn crm-btn-outline crm-btn-sm"
            data-toggle-kanban-archived="1"
            aria-expanded="${String(!archivedCollapsed)}"
          >
            <span>📦 Lost / Archived (${archivedCount}) · ${archivedCollapsed ? 'Expand' : 'Collapse'}</span>
          </button>
          <button type="button" class="crm-btn crm-btn-primary crm-btn-sm" data-open-client-modal="">
            <span>+ Add Client</span>
          </button>
        </div>
      </div>

      <!-- Mobile Stage Switcher Tabs (< 1024px) -->
      <div class="crm-mobile-stage-tabs" role="tablist" aria-label="Pipeline Stage Tabs">
        ${STAGES.map(
          (s) => `
            <button
              type="button"
              role="tab"
              aria-selected="${uiState.mobilePipelineStage === s.key}"
              class="crm-stage-tab-btn ${uiState.mobilePipelineStage === s.key ? 'is-active' : ''}"
              data-mobile-stage-tab="${escapeHtml(s.key)}"
            >
              <span>${s.emoji} ${escapeHtml(s.shortLabel)}</span>
              <span class="crm-stage-count-pill">${stageCounts[s.key] || 0}</span>
            </button>
          `,
        ).join('')}
      </div>

      <!-- Mobile Stage Card Stack (< 1024px) -->
      <div class="crm-mobile-pipeline-list">
        ${
          mobileStageClients.length > 0
            ? mobileStageClients
                .map((client) =>
                  renderClientCard(client, state, todayStr, { showStageStepper: true }),
                )
                .join('')
            : `<div class="crm-empty-state">
                ${wildflowerDoorSvg()}
                <h3 class="crm-empty-title">No clients in ${escapeHtml(STAGE_MAP[uiState.mobilePipelineStage]?.label || 'this stage')}</h3>
                <p class="crm-empty-sub">Tap another stage tab above or add a new client.</p>
              </div>`
        }
      </div>

      <!-- Desktop Kanban Board (>= 1024px) -->
      <div
        class="crm-kanban-board ${archivedCollapsed ? '' : 'is-archived-expanded'}"
        role="region"
        aria-label="6-Stage Kanban Pipeline Board"
      >
        ${STAGES.map((stage) => {
          const colClients = filteredClients
            .filter((c) => c.stage === stage.key)
            .sort(
              (a, b) =>
                computeFollowUpStatus(b, todayStr).sortWeight -
                computeFollowUpStatus(a, todayStr).sortWeight,
            );

          if (stage.key === 'lost_archived' && archivedCollapsed) {
            return `
              <div
                class="crm-kanban-col is-collapsed"
                data-kanban-col="lost_archived"
                data-toggle-kanban-archived="1"
                title="Click to expand Lost / Archived (${colClients.length}) or drop a card here"
              >
                <button type="button" class="crm-kanban-collapsed-rail" data-toggle-kanban-archived="1" aria-label="Expand Lost / Archived column">
                  <span class="crm-stage-count-pill">${colClients.length}</span>
                  <span>📦</span>
                  <span class="crm-kanban-collapsed-label">Archived (${colClients.length})</span>
                </button>
              </div>
            `;
          }

          return `
            <div
              class="crm-kanban-col"
              data-kanban-col="${escapeHtml(stage.key)}"
            >
              <div class="crm-kanban-col-header">
                <span class="crm-kanban-col-title">${stage.emoji} ${escapeHtml(stage.label)}</span>
                <div style="display:flex; align-items:center; gap:4px;">
                  <span class="crm-stage-count-pill">${colClients.length}</span>
                  ${
                    stage.key === 'lost_archived'
                      ? `<button type="button" class="crm-btn crm-btn-outline crm-btn-xs" style="min-height:24px; padding:1px 6px;" data-toggle-kanban-archived="1" title="Collapse column">−</button>`
                      : ''
                  }
                </div>
              </div>

              ${
                colClients.length > 0
                  ? colClients
                      .map((client) => {
                        const follow = computeFollowUpStatus(client, todayStr);
                        const priceText = formatPriceRange(client.min_price, client.max_price);
                        return `
                          <article
                            class="crm-kanban-card"
                            draggable="true"
                            data-kanban-client-id="${escapeHtml(client.id)}"
                          >
                            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
                              <button
                                type="button"
                                class="crm-client-name-btn"
                                style="font-size:0.94rem;"
                                data-open-profile="${escapeHtml(client.id)}"
                              >
                                ${escapeHtml(client.full_name)}
                              </button>
                              ${client.is_demo ? `<span class="crm-badge crm-badge-demo">[DEMO]</span>` : ''}
                            </div>

                            <div class="crm-meta-row">
                              <span class="crm-badge ${follow.status === 'overdue' ? 'crm-badge-overdue' : follow.status === 'due_today' ? 'crm-badge-due-today' : 'crm-badge-upcoming'}">
                                ${escapeHtml(follow.urgencyLabel)}
                              </span>
                            </div>

                            <div style="font-family:var(--crm-font-mono); font-size:0.71rem; color:var(--crm-ink-muted);">
                              🕒 ${escapeHtml(follow.lastContactedLabel)}
                            </div>

                            <div style="font-size:0.76rem; color:var(--crm-ink-muted);">
                              ${escapeHtml((client.areas || []).slice(0, 2).join(', ') || 'Parker County')} · ${escapeHtml(priceText)}
                            </div>

                            <div>
                              <label class="crm-sr-only" for="kanban-stage-${escapeHtml(client.id)}">Move ${escapeHtml(client.full_name)} to stage</label>
                              <select
                                id="kanban-stage-${escapeHtml(client.id)}"
                                class="crm-select"
                                style="min-height:36px; padding:4px 8px; font-size:0.76rem;"
                                data-stage-select-client="${escapeHtml(client.id)}"
                              >
                                ${STAGES.map(
                                  (s) =>
                                    `<option value="${escapeHtml(s.key)}"${s.key === client.stage ? ' selected' : ''}>${s.emoji} ${escapeHtml(s.label)}</option>`,
                                ).join('')}
                              </select>
                            </div>

                            <div class="crm-kanban-card-actions">
                              ${renderContactLink(client, 'call', 'Call', 'crm-action-btn crm-action-btn-primary')}
                              ${renderContactLink(client, 'text', 'Text', 'crm-action-btn')}
                              <button type="button" class="crm-action-btn" data-open-profile="${escapeHtml(client.id)}">Open</button>
                            </div>
                          </article>
                        `;
                      })
                      .join('')
                  : `<div style="font-size:0.78rem; color:var(--crm-ink-muted); text-align:center; padding:18px 8px; border:1px dashed var(--crm-border-strong); border-radius:12px;">
                      Drop a client card here
                    </div>`
              }
            </div>
          `;
        }).join('')}
      </div>
    </section>
  `;
}

/**
 * Render All Clients Directory (`activeTab === 'clients'`).
 */
function renderClientsDirectoryView(state, todayStr) {
  const filtered = getFilteredClients(state, todayStr).sort(
    (a, b) =>
      computeFollowUpStatus(b, todayStr).sortWeight -
      computeFollowUpStatus(a, todayStr).sortWeight,
  );

  return `
    <section class="crm-panel" aria-labelledby="clients-dir-heading">
      <div class="crm-panel-header">
        <h2 id="clients-dir-heading" class="crm-panel-title">
          <span>🤝 All Clients Directory</span>
          <span class="crm-badge crm-badge-upcoming">${filtered.length} of ${state.clients.length}</span>
        </h2>
        <button type="button" class="crm-btn crm-btn-primary crm-btn-sm" data-open-client-modal="">
          <span>+ Add New Client</span>
        </button>
      </div>

      ${
        filtered.length > 0
          ? `<div class="crm-card-list">
              ${filtered
                .map((client) =>
                  renderClientCard(client, state, todayStr, { showStageStepper: true }),
                )
                .join('')}
            </div>`
          : `<div class="crm-empty-state">
              ${wildflowerDoorSvg()}
              <h3 class="crm-empty-title">Your porch is quiet!</h3>
              <p class="crm-empty-sub">No clients match your current filters—or demo data was wiped. Add a client or click <strong>Reset Demo</strong> anytime.</p>
              <div style="display:flex; gap:8px; flex-wrap:wrap; justify-content:center; margin-top:6px;">
                <button type="button" class="crm-btn crm-btn-primary crm-btn-sm" data-open-client-modal="">+ Add First Client</button>
                <button type="button" class="crm-btn crm-btn-soft crm-btn-sm" data-trigger-reset-demo="">Reset Demo Data</button>
              </div>
            </div>`
      }
    </section>
  `;
}

/**
 * Render a single Showing Card (linked to `src/data/listings.json` or custom address).
 */
function renderShowingCard(sh, state, todayStr) {
  const client = state.clients.find((c) => c.id === sh.client_id);
  const follow = client ? computeFollowUpStatus(client, todayStr) : null;
  const hearts = '❤️'.repeat(Math.max(1, Math.min(5, Number(sh.rating) || 4)));
  const priceStr = sh.property_price ? formatCurrency(sh.property_price) : '';

  return `
    <article class="crm-showing-card">
      <div class="crm-showing-media-row">
        ${
          sh.property_thumb_url
            ? `<img src="${escapeHtml(sh.property_thumb_url)}" alt="${escapeHtml(sh.property_address)}" class="crm-showing-thumb" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='/listing-fallback.svg'">`
            : ''
        }
        <div style="flex:1; min-width:0;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; flex-wrap:wrap;">
            <div>
              <div style="font-family:var(--crm-font-display); font-weight:700; font-size:1.02rem; color:var(--crm-ink);">
                ${escapeHtml(sh.property_address)}
                ${sh.is_amberly_listing ? `<span class="crm-badge crm-badge-upcoming">Amberly's C21 Listing</span>` : `<span class="crm-badge crm-badge-demo">Custom / MLS Tour</span>`}
              </div>
              <div style="font-size:0.8rem; color:var(--crm-ink-muted);">
                ${escapeHtml(sh.property_city || 'Parker County, TX')}
                ${priceStr ? ` · <strong>${escapeHtml(priceStr)}</strong>` : ''}
                ${sh.mls_number ? ` · MLS# ${escapeHtml(sh.mls_number)}` : ''}
              </div>
            </div>
            <div style="text-align:right;">
              <div class="crm-hearts" title="${sh.rating} out of 5 rating">${hearts}</div>
              <span class="crm-badge crm-badge-stage-touring">${escapeHtml(sh.interest_level || 'Loved it')}</span>
            </div>
          </div>

          ${
            client
              ? `<div style="margin-top:6px; font-size:0.82rem;">
                  <strong>Toured with:</strong>
                  <button type="button" class="crm-client-name-btn" style="font-size:0.86rem;" data-open-profile="${escapeHtml(client.id)}">
                    ${escapeHtml(client.full_name)}
                  </button>
                  <span style="color:var(--crm-ink-muted);"> · Toured ${escapeHtml(formatDateReadable(sh.showing_date))} · ${escapeHtml(follow.lastContactedLabel)}</span>
                </div>`
              : ''
          }

          ${
            sh.showing_instructions
              ? `<div style="margin-top:4px; font-size:0.76rem; color:var(--crm-honey); background:var(--crm-surface-honey); padding:4px 8px; border-radius:6px; display:inline-block;">
                  🔑 Showing Info: ${escapeHtml(sh.showing_instructions)}
                </div>`
              : ''
          }

          ${
            sh.feedback
              ? `<p style="margin:6px 0 0; font-size:0.84rem; color:var(--crm-ink); background:var(--crm-surface-oat); padding:8px 10px; border-radius:8px;">
                  “${escapeHtml(sh.feedback)}”
                </p>`
              : ''
          }

          <div class="crm-action-row" style="margin-top:8px;">
            ${
              sh.listing_slug
                ? `<a href="/listings/${escapeHtml(sh.listing_slug)}/" class="crm-action-btn crm-action-btn-primary">View Synced Listing Page ↗</a>`
                : ''
            }
            ${
              client
                ? renderContactLink(
                    client,
                    'text',
                    `💬 Text ${getFriendlyFirstName(client.full_name)}`,
                    'crm-action-btn',
                  )
                : ''
            }
            <button type="button" class="crm-action-btn" data-delete-showing="${escapeHtml(sh.id)}">Remove</button>
          </div>
        </div>
      </div>
    </article>
  `;
}

/**
 * Render Showing Tracker View (`activeTab === 'showings'`).
 */
function renderShowingsView(state, todayStr) {
  const sortedShowings = [...state.showings].sort((a, b) =>
    String(b.showing_date).localeCompare(String(a.showing_date)),
  );

  return `
    <div style="display:flex; flex-direction:column; gap:16px;">
      <!-- Synced Listings Quick Bar (from src/data/listings.json) -->
      <section class="crm-panel" aria-labelledby="synced-listings-heading">
        <div class="crm-panel-header">
          <div>
            <h2 id="synced-listings-heading" class="crm-panel-title">
              <span>🏡 Amberly's Synced Century 21 Listings (${syncedListings.length})</span>
            </h2>
            <p style="font-size:0.82rem; color:var(--crm-ink-muted); margin:2px 0 0;">
              Directly linked to <code>src/data/listings.json</code>. Log a client tour on one of your listings or any custom Parker County address.
            </p>
          </div>
          <button type="button" class="crm-btn crm-btn-primary crm-btn-sm" data-open-new-showing="">
            <span>+ Log a Showing</span>
          </button>
        </div>

        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(250px, 1fr)); gap:12px;">
          ${syncedListings
            .map((l) => {
              const instructions = extractShowingInstructions(l);
              const tourCount = state.showings.filter(
                (s) => String(s.listing_id) === String(l.id) || s.listing_slug === l.slug,
              ).length;
              const heroUrl =
                l.photos?.[l.heroIndex || 0]?.galleryUrl ||
                l.photos?.[0]?.galleryUrl ||
                '/listing-fallback.svg';
              return `
                <div class="crm-showing-card">
                  <div class="crm-showing-media-row">
                    <img src="${escapeHtml(heroUrl)}" alt="${escapeHtml(l.address)}" class="crm-showing-thumb" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='/listing-fallback.svg'">
                    <div>
                      <div style="font-family:var(--crm-font-display); font-weight:700; font-size:0.95rem;">${escapeHtml(l.address)}</div>
                      <div style="font-family:var(--crm-font-mono); font-size:0.84rem; font-weight:700; color:var(--crm-primary);">${escapeHtml(l.priceFormatted)}</div>
                      <div style="font-size:0.75rem; color:var(--crm-ink-muted);">${escapeHtml(l.city)}, TX · MLS# ${escapeHtml(l.mlsNumber)}</div>
                      ${instructions ? `<div style="font-size:0.72rem; color:var(--crm-honey); margin-top:2px;">🔑 ${escapeHtml(instructions)}</div>` : ''}
                    </div>
                  </div>
                  <div class="crm-action-row">
                    <button type="button" class="crm-action-btn crm-action-btn-primary" data-open-new-showing="" data-preselect-listing="${escapeHtml(String(l.id))}">
                      <span>+ Log Tour (${tourCount} logged)</span>
                    </button>
                    <a href="/listings/${escapeHtml(l.slug)}/" class="crm-action-btn">View Page ↗</a>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </section>

      <!-- All Logged Client Showings -->
      <section class="crm-panel" aria-labelledby="all-showings-heading">
        <div class="crm-panel-header">
          <h2 id="all-showings-heading" class="crm-panel-title">
            <span>🔑 Client Showing History &amp; Feedback</span>
            <span class="crm-badge crm-badge-upcoming">${sortedShowings.length}</span>
          </h2>
        </div>
        ${
          sortedShowings.length > 0
            ? `<div class="crm-card-list">
                ${sortedShowings.map((sh) => renderShowingCard(sh, state, todayStr)).join('')}
              </div>`
            : `<div class="crm-empty-state">
                ${brassKeysSvg()}
                <h3 class="crm-empty-title">No property showings logged yet</h3>
                <p class="crm-empty-sub">Tap <strong>+ Log a Showing</strong> above to record a tour on one of Amberly's listings or any custom address.</p>
              </div>`
        }
      </section>
    </div>
  `;
}

/**
 * Render Key Dates View (`activeTab === 'keydates'`).
 */
function renderKeyDatesView(state, todayStr) {
  const enriched = state.key_dates
    .map((kd) => ({
      kd,
      client: state.clients.find((c) => c.id === kd.client_id),
      status: computeKeyDateStatus(kd, todayStr),
    }))
    .filter((item) => item.client)
    .sort((a, b) => a.status.daysUntil - b.status.daysUntil);

  return `
    <section class="crm-panel" aria-labelledby="keydates-view-heading">
      <div class="crm-panel-header">
        <div>
          <h2 id="keydates-view-heading" class="crm-panel-title">
            <span>🎂 Key Dates, Birthdays &amp; Closing Anniversaries</span>
            <span class="crm-badge crm-badge-upcoming">${enriched.length}</span>
          </h2>
          <p style="font-size:0.82rem; color:var(--crm-ink-muted); margin:2px 0 0;">
            Never miss a birthday, home closing anniversary, or TREC contract option deadline.
          </p>
        </div>
        <button type="button" class="crm-btn crm-btn-primary crm-btn-sm" data-open-new-keydate="">
          <span>+ Add Key Date</span>
        </button>
      </div>

      ${
        enriched.length > 0
          ? `<div class="crm-card-list">
              ${enriched
                .map(({ kd, client, status }) => {
                  const follow = computeFollowUpStatus(client, todayStr);
                  return `
                    <article class="crm-showing-card">
                      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; flex-wrap:wrap;">
                        <div>
                          <div style="font-family:var(--crm-font-display); font-size:1.05rem; font-weight:700;">
                            ${escapeHtml(kd.label)}
                            ${status.yearsCount ? `<span class="crm-badge crm-badge-upcoming">${status.yearsCount} yr${status.yearsCount > 1 ? 's' : ''}</span>` : ''}
                          </div>
                          <button type="button" class="crm-client-name-btn" style="font-size:0.92rem;" data-open-profile="${escapeHtml(client.id)}">
                            ${escapeHtml(client.full_name)}
                          </button>
                          <div style="font-size:0.8rem; color:var(--crm-ink-muted); margin-top:3px;">
                            📅 Next date: <strong>${escapeHtml(formatDateReadable(status.nextOccurrenceStr))}</strong>
                            (Advance reminder: ${kd.reminder_days_before}d before) · 🕒 ${escapeHtml(follow.lastContactedLabel)}
                          </div>
                        </div>
                        <span class="crm-badge ${status.daysUntil <= 3 ? 'crm-badge-overdue' : status.isUpcoming ? 'crm-badge-due-today' : 'crm-badge-upcoming'}">
                          ${escapeHtml(status.badgeLabel)}
                        </span>
                      </div>
                      <div class="crm-action-row">
                        ${renderContactLink(
                          client,
                          'text',
                          `💬 Text ${getFriendlyFirstName(client.full_name)}`,
                          'crm-action-btn crm-action-btn-primary',
                        )}
                        ${renderContactLink(client, 'call', '📞 Call', 'crm-action-btn')}
                        <button type="button" class="crm-action-btn" data-delete-keydate="${escapeHtml(kd.id)}">
                          <span>Delete</span>
                        </button>
                      </div>
                    </article>
                  `;
                })
                .join('')}
            </div>`
          : `<div class="crm-empty-state">
              ${calendarRibbonSvg()}
              <h3 class="crm-empty-title">No key dates tracked yet</h3>
              <p class="crm-empty-sub">Add a birthday, closing anniversary, or contract deadline to see advance reminders.</p>
            </div>`
      }
    </section>
  `;
}

/**
 * Render the Compact Quick Outcome & Undo Sheet when a one-tap Call/Text/Email action is triggered.
 */
function renderQuickOutcomeBar() {
  const bar = document.getElementById('crm-quick-outcome-bar');
  if (!bar) return;

  const info = uiState.lastQuickLog;
  if (!info) {
    bar.hidden = true;
    bar.innerHTML = '';
    return;
  }

  const channelLabel =
    info.channel === 'call' ? 'Call' : info.channel === 'text' ? 'Text' : 'Email';

  bar.hidden = false;
  bar.innerHTML = `
    <div class="crm-quick-outcome-top">
      <div class="crm-quick-outcome-title">
        ✓ Logged ${escapeHtml(channelLabel)} with ${escapeHtml(info.clientName)} — Outcome:
      </div>
      <div class="crm-quick-outcome-actions">
        <button type="button" class="crm-outcome-chip" data-quick-log-undo="${escapeHtml(info.logId)}">Undo</button>
        <button type="button" class="crm-outcome-chip" data-quick-log-dismiss="1" aria-label="Dismiss outcome bar">✕</button>
      </div>
    </div>
    <div class="crm-quick-outcome-chips">
      ${CONTACT_OUTCOMES.map(
        (outcome) => `
          <button
            type="button"
            class="crm-outcome-chip ${info.outcome === outcome ? 'is-selected' : ''}"
            data-quick-log-outcome="${escapeHtml(outcome)}"
            data-quick-log-id="${escapeHtml(info.logId)}"
          >
            ${escapeHtml(outcome)}
          </button>
        `,
      ).join('')}
    </div>
  `;
}

/**
 * Render the Slide-Over Client Profile Drawer (`#client-profile-dialog`).
 */
function renderClientProfileModal(state, todayStr) {
  const dialog = document.getElementById('client-profile-dialog');
  const container = document.getElementById('client-profile-dialog-content');
  if (!dialog || !container) return;

  const clientId = uiState.activeProfileClientId;
  const client = state.clients.find((c) => c.id === clientId);
  if (!client) {
    if (dialog.open) dialog.close();
    return;
  }

  const follow = computeFollowUpStatus(client, todayStr);
  const clientNotes = state.notes.filter((n) => n.client_id === client.id);
  const clientLogs = state.contact_logs.filter((l) => l.client_id === client.id);
  const clientShowings = state.showings.filter((s) => s.client_id === client.id);
  const clientKeyDates = state.key_dates.filter((k) => k.client_id === client.id);
  const tab = uiState.activeProfileTab;

  let tabBodyHtml = '';
  if (tab === 'overview') {
    tabBodyHtml = `
      <div style="display:flex; flex-direction:column; gap:14px;">
        <div class="crm-prefs-summary">
          <div><strong>Role:</strong> ${escapeHtml(client.client_role)} · <strong>Preferred Channel:</strong> ${escapeHtml(client.preferred_contact)}</div>
          <div><strong>Phone:</strong> ${escapeHtml(formatPhoneDisplay(client.phone))} · <strong>Email:</strong> ${escapeHtml(client.email || 'Not set')}</div>
          <div><strong>Preferred Areas:</strong> ${escapeHtml((client.areas || []).join(', ') || 'Parker County')}</div>
          <div><strong>Budget Range:</strong> ${escapeHtml(formatPriceRange(client.min_price, client.max_price))}</div>
          <div><strong>Home Criteria:</strong> ${escapeHtml(client.home_type || 'Single Family')} · ${client.min_beds || 'Any'} Beds / ${client.min_baths || 'Any'} Baths</div>
          <div><strong>Must-Haves:</strong> ${escapeHtml((client.must_haves || []).join(' · ') || 'None specified yet')}</div>
          <div><strong>Lead Source:</strong> ${escapeHtml(client.source_label || 'Manual Add')} ${client.source_page ? `(${escapeHtml(client.source_page)})` : ''}</div>
        </div>

        <div class="crm-panel" style="padding:12px;">
          <label for="profile-interval-input" class="crm-form-label">
            Follow-Up Check-In Interval (Days)
          </label>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <input
              type="number"
              id="profile-interval-input"
              class="crm-input"
              style="max-width:110px;"
              min="1"
              max="365"
              value="${client.check_in_interval_days}"
            >
            <button type="button" class="crm-btn crm-btn-soft crm-btn-sm" data-save-interval="${escapeHtml(client.id)}">
              Save Interval
            </button>
            <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" data-snooze-client="${escapeHtml(client.id)}">
              Snooze 3 Days
            </button>
          </div>
        </div>

        <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
          <button type="button" class="crm-btn crm-btn-soft crm-btn-sm" data-edit-client="${escapeHtml(client.id)}">
            Edit Client Profile &amp; Criteria
          </button>
          <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" style="color:var(--crm-coral);" data-delete-client="${escapeHtml(client.id)}">
            Delete Client
          </button>
        </div>
      </div>
    `;
  } else if (tab === 'notes') {
    if (state.client_safe_view) {
      tabBodyHtml = `
        <div class="crm-empty-state">
          <h3 class="crm-empty-title">Client-Safe View Active</h3>
          <p class="crm-empty-sub">Private agent notes are hidden while showing your screen to a client.</p>
        </div>
      `;
    } else {
      tabBodyHtml = `
        <div style="display:flex; flex-direction:column; gap:14px;">
          <form id="profile-note-form" data-crm-form="profile-note" data-note-client-id="${escapeHtml(client.id)}">
            <label for="profile-note-input" class="crm-form-label">Add a Timestamped Note</label>
            <textarea
              id="profile-note-input"
              class="crm-textarea"
              rows="3"
              placeholder="Jot down tour impressions, family details, lender updates, or tap Voice-to-Text…"
              required
            ></textarea>
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;">
              <button type="submit" class="crm-btn crm-btn-primary crm-btn-sm">
                <span>Save Note</span>
              </button>
              <button type="button" id="btn-voice-note" class="crm-btn crm-btn-soft crm-btn-sm">
                <span>🎙️ ${uiState.voiceRecording ? 'Listening… (Tap to Stop)' : 'Dictate via Mic'}</span>
              </button>
            </div>
            <div id="voice-status-msg" style="font-size:0.76rem; color:var(--crm-ink-muted); margin-top:4px;" aria-live="polite"></div>
          </form>

          <div class="crm-card-list">
            ${
              clientNotes.length > 0
                ? clientNotes
                    .map(
                      (n) => `
                        <div class="crm-showing-card">
                          <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.75rem; color:var(--crm-ink-muted);">
                            <span>🕒 ${escapeHtml(formatDateTimeShort(n.created_at))} ${n.via_voice ? '· Voice Note' : ''}</span>
                            <button type="button" style="background:none; border:none; color:var(--crm-coral); cursor:pointer; font-size:0.75rem; min-height:36px; padding:4px 8px;" data-delete-note="${escapeHtml(n.id)}">Delete</button>
                          </div>
                          <div style="font-size:0.9rem; white-space:pre-wrap;">${escapeHtml(n.body)}</div>
                        </div>
                      `,
                    )
                    .join('')
                : `<p style="font-size:0.85rem; color:var(--crm-ink-muted);">No notes yet for ${escapeHtml(client.full_name)}.</p>`
            }
          </div>
        </div>
      `;
    }
  } else if (tab === 'logs') {
    tabBodyHtml = `
      <div style="display:flex; flex-direction:column; gap:14px;">
        <form id="profile-log-form" data-crm-form="profile-log" data-log-client-id="${escapeHtml(client.id)}" class="crm-panel" style="padding:12px;">
          <div style="font-weight:700; font-size:0.88rem; margin-bottom:8px;">Log a Call, Text, Email, or Meeting</div>
          <div class="crm-form-grid-2">
            <div>
              <label for="log-channel-select" class="crm-form-label">Channel</label>
              <select id="log-channel-select" class="crm-select">
                <option value="call">📞 Phone Call</option>
                <option value="text">💬 Text / SMS</option>
                <option value="email">✉️ Email</option>
                <option value="meeting">🤝 In-Person Meeting</option>
              </select>
            </div>
            <div>
              <label for="log-outcome-select" class="crm-form-label">Outcome</label>
              <select id="log-outcome-select" class="crm-select">
                ${CONTACT_OUTCOMES.map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div style="margin-top:8px;">
            <label for="log-note-input" class="crm-form-label">Summary Note (Optional)</label>
            <input type="text" id="log-note-input" class="crm-input" placeholder="e.g. Confirmed Saturday 10am showing at Horseshoe Bend">
          </div>
          <button type="submit" class="crm-btn crm-btn-primary crm-btn-sm" style="margin-top:8px;">
            <span>+ Log Contact</span>
          </button>
        </form>

        <div class="crm-card-list">
          ${
            clientLogs.length > 0
              ? clientLogs
                  .map(
                    (l) => `
                      <div class="crm-showing-card">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                          <span class="crm-badge crm-badge-upcoming">${escapeHtml(l.channel.toUpperCase())} · ${escapeHtml(l.outcome)}</span>
                          <span style="font-size:0.75rem; color:var(--crm-ink-muted);">🕒 ${escapeHtml(formatDateTimeShort(l.contacted_at))}</span>
                        </div>
                        ${l.note ? `<div style="font-size:0.86rem;">${escapeHtml(l.note)}</div>` : ''}
                      </div>
                    `,
                  )
                  .join('')
              : `<p style="font-size:0.85rem; color:var(--crm-ink-muted);">No contact logs recorded yet.</p>`
          }
        </div>
      </div>
    `;
  } else if (tab === 'showings') {
    tabBodyHtml = `
      <div style="display:flex; flex-direction:column; gap:12px;">
        <button type="button" class="crm-btn crm-btn-primary crm-btn-sm" data-open-new-showing="${escapeHtml(client.id)}">
          <span>+ Log a Showing for ${escapeHtml(getFriendlyFirstName(client.full_name))}</span>
        </button>
        ${
          clientShowings.length > 0
            ? `<div class="crm-card-list">
                ${clientShowings.map((sh) => renderShowingCard(sh, state, todayStr)).join('')}
              </div>`
            : `<p style="font-size:0.85rem; color:var(--crm-ink-muted);">No homes toured yet for ${escapeHtml(client.full_name)}.</p>`
        }
      </div>
    `;
  } else if (tab === 'keydates') {
    tabBodyHtml = `
      <div style="display:flex; flex-direction:column; gap:12px;">
        <button type="button" class="crm-btn crm-btn-primary crm-btn-sm" data-open-new-keydate="${escapeHtml(client.id)}">
          <span>+ Add Key Date for ${escapeHtml(getFriendlyFirstName(client.full_name))}</span>
        </button>
        ${
          clientKeyDates.length > 0
            ? `<div class="crm-card-list">
                ${clientKeyDates
                  .map((kd) => {
                    const st = computeKeyDateStatus(kd, todayStr);
                    return `
                      <div class="crm-showing-card">
                        <div style="display:flex; justify-content:space-between; align-items:center;">
                          <div>
                            <strong>${escapeHtml(kd.label)}</strong>
                            <div style="font-size:0.78rem; color:var(--crm-ink-muted);">📅 ${escapeHtml(formatDateReadable(st.nextOccurrenceStr))} (${escapeHtml(st.badgeLabel)})</div>
                          </div>
                          <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" data-delete-keydate="${escapeHtml(kd.id)}">Delete</button>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
            : `<p style="font-size:0.85rem; color:var(--crm-ink-muted);">No birthdays or closing anniversaries added yet.</p>`
        }
      </div>
    `;
  }

  container.innerHTML = `
    <div class="crm-dialog-header">
      <div>
        <h2 id="profile-dialog-title" class="crm-dialog-title">
          ${escapeHtml(client.full_name)}
          ${client.is_demo ? `<span class="crm-badge crm-badge-demo">[DEMO]</span>` : ''}
        </h2>
        <div style="font-size:0.78rem; color:var(--crm-ink-muted);">
          🕒 ${escapeHtml(follow.lastContactedLabel)} · ${escapeHtml(follow.urgencyLabel)}
        </div>
      </div>
      <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" data-close-dialog="client-profile-dialog" aria-label="Close client profile">
        ✕ Close
      </button>
    </div>

    <div style="flex-shrink:0; padding:8px 16px; background:var(--crm-surface); border-bottom:1px solid var(--crm-border); display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
      <div style="display:flex; align-items:center; gap:8px;">
        <label for="profile-stage-select" style="font-size:0.78rem; font-weight:700;">Stage:</label>
        <select id="profile-stage-select" class="crm-select" style="width:auto; min-height:38px;" data-stage-select-client="${escapeHtml(client.id)}">
          ${STAGES.map(
            (s) =>
              `<option value="${escapeHtml(s.key)}"${s.key === client.stage ? ' selected' : ''}>${s.emoji} ${escapeHtml(s.label)}</option>`,
          ).join('')}
        </select>
      </div>
      <div style="display:flex; gap:6px;">
        ${renderContactLink(client, 'call', '📞 Call', 'crm-btn crm-btn-primary crm-btn-sm')}
        ${renderContactLink(client, 'text', '💬 Text', 'crm-btn crm-btn-soft crm-btn-sm')}
        ${renderContactLink(client, 'email', '✉️ Email', 'crm-btn crm-btn-outline crm-btn-sm')}
      </div>
    </div>

    <div class="crm-profile-tabs" role="tablist" aria-label="Client Profile Sections">
      <button type="button" role="tab" aria-selected="${tab === 'overview'}" class="crm-stage-tab-btn ${tab === 'overview' ? 'is-active' : ''}" data-profile-tab="overview">Overview</button>
      <button type="button" role="tab" aria-selected="${tab === 'notes'}" class="crm-stage-tab-btn ${tab === 'notes' ? 'is-active' : ''}" data-profile-tab="notes">Notes (${clientNotes.length})</button>
      <button type="button" role="tab" aria-selected="${tab === 'logs'}" class="crm-stage-tab-btn ${tab === 'logs' ? 'is-active' : ''}" data-profile-tab="logs">Call Log (${clientLogs.length})</button>
      <button type="button" role="tab" aria-selected="${tab === 'showings'}" class="crm-stage-tab-btn ${tab === 'showings' ? 'is-active' : ''}" data-profile-tab="showings">Showings (${clientShowings.length})</button>
      <button type="button" role="tab" aria-selected="${tab === 'keydates'}" class="crm-stage-tab-btn ${tab === 'keydates' ? 'is-active' : ''}" data-profile-tab="keydates">Key Dates (${clientKeyDates.length})</button>
    </div>

    <div class="crm-dialog-body">
      ${tabBodyHtml}
    </div>
  `;

  if (!dialog.open) {
    dialog.showModal();
  }
}

/**
 * Open the Add / Edit Client Modal (`#client-form-dialog`).
 * Note: Uses `name="client_id"` (never `name="id"`) so `form.id` is never shadowed on the DOM node,
 * and places Cancel / Save Client inside a sticky `.crm-dialog-footer` so it is always visible at 900px height.
 */
function openClientFormModal(clientId = null) {
  const state = store.getState();
  const existing = clientId ? state.clients.find((c) => c.id === clientId) : null;
  const dialog = document.getElementById('client-form-dialog');
  const container = document.getElementById('client-form-dialog-content');
  if (!dialog || !container) return;

  const selectedAreas = new Set(existing?.areas || ['Weatherford']);
  const defaultInterval =
    existing?.check_in_interval_days || STAGE_DEFAULT_INTERVALS[existing?.stage || 'lead'] || 14;

  container.innerHTML = `
    <div class="crm-dialog-header">
      <h2 id="client-form-dialog-title" class="crm-dialog-title">
        ${existing ? `Edit ${escapeHtml(existing.full_name)}` : '+ Add New Client'}
      </h2>
      <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" data-close-dialog="client-form-dialog" aria-label="Close dialog">✕</button>
    </div>
    <form id="crm-client-modal-form" data-crm-form="client-modal" class="crm-dialog-form">
      <div class="crm-dialog-body crm-form-grid">
        <input type="hidden" id="cf-client-id" name="client_id" value="${escapeHtml(existing?.id || '')}">

        <div class="crm-form-grid-2">
          <div>
            <label class="crm-form-label" for="cf-full-name">Full Name *</label>
            <input type="text" id="cf-full-name" name="full_name" class="crm-input" value="${escapeHtml(existing?.full_name || '')}" placeholder="e.g. Sarah Jenkins" required>
          </div>
          <div>
            <label class="crm-form-label" for="cf-stage">Pipeline Stage</label>
            <select id="cf-stage" name="stage" class="crm-select">
              ${STAGES.map(
                (s) =>
                  `<option value="${escapeHtml(s.key)}"${(existing?.stage || 'lead') === s.key ? ' selected' : ''}>${s.emoji} ${escapeHtml(s.label)}</option>`,
              ).join('')}
            </select>
          </div>
        </div>

        <div class="crm-form-grid-2">
          <div>
            <label class="crm-form-label" for="cf-phone">Phone Number</label>
            <input type="tel" id="cf-phone" name="phone" class="crm-input" value="${escapeHtml(existing?.phone || '')}" placeholder="(682) 555-0142">
          </div>
          <div>
            <label class="crm-form-label" for="cf-email">Email Address</label>
            <input type="email" id="cf-email" name="email" class="crm-input" value="${escapeHtml(existing?.email || '')}" placeholder="sarah@example.com">
          </div>
        </div>

        <div class="crm-form-grid-2">
          <div>
            <label class="crm-form-label" for="cf-role">Client Role &amp; Preferred Contact</label>
            <div style="display:flex; gap:8px;">
              <select id="cf-role" name="client_role" class="crm-select">
                ${['Buyer', 'Seller', 'Buyer & Seller']
                  .map(
                    (r) =>
                      `<option value="${r}"${(existing?.client_role || 'Buyer') === r ? ' selected' : ''}>${r}</option>`,
                  )
                  .join('')}
              </select>
              <select id="cf-preferred-contact" name="preferred_contact" class="crm-select" aria-label="Preferred Contact Channel">
                ${['Text', 'Call', 'Email']
                  .map(
                    (ch) =>
                      `<option value="${ch}"${(existing?.preferred_contact || 'Text') === ch ? ' selected' : ''}>Prefers ${ch}</option>`,
                  )
                  .join('')}
              </select>
            </div>
          </div>
          <div>
            <label class="crm-form-label" for="cf-interval">Check-In Interval (Days)</label>
            <input type="number" id="cf-interval" name="check_in_interval_days" class="crm-input" min="1" max="365" value="${defaultInterval}">
          </div>
        </div>

        <div class="crm-form-grid-2">
          <div>
            <label class="crm-form-label" for="cf-min-price">Min Price ($)</label>
            <input type="number" id="cf-min-price" name="min_price" class="crm-input" step="5000" value="${existing?.min_price ?? ''}" placeholder="280000">
          </div>
          <div>
            <label class="crm-form-label" for="cf-max-price">Max Price ($)</label>
            <input type="number" id="cf-max-price" name="max_price" class="crm-input" step="5000" value="${existing?.max_price ?? ''}" placeholder="420000">
          </div>
        </div>

        <div class="crm-form-grid-2">
          <div>
            <label class="crm-form-label" for="cf-beds">Min Beds / Baths</label>
            <div style="display:flex; gap:8px;">
              <input type="number" id="cf-beds" name="min_beds" class="crm-input" placeholder="Beds (3)" value="${existing?.min_beds ?? ''}">
              <input type="number" id="cf-baths" name="min_baths" class="crm-input" step="0.5" placeholder="Baths (2)" value="${existing?.min_baths ?? ''}">
            </div>
          </div>
          <div>
            <label class="crm-form-label" for="cf-home-type">Home Type</label>
            <select id="cf-home-type" name="home_type" class="crm-select">
              ${HOME_TYPES.map(
                (ht) =>
                  `<option value="${escapeHtml(ht)}"${(existing?.home_type || 'Single Family') === ht ? ' selected' : ''}>${escapeHtml(ht)}</option>`,
              ).join('')}
            </select>
          </div>
        </div>

        <div>
          <span class="crm-form-label">Preferred Parker County Areas (Tap to Toggle)</span>
          <div class="crm-area-chips" id="cf-area-chips">
            ${PARKER_COUNTY_AREAS.map(
              (area) => `
                <button
                  type="button"
                  class="crm-area-toggle ${selectedAreas.has(area) ? 'is-selected' : ''}"
                  data-toggle-area="${escapeHtml(area)}"
                >
                  ${escapeHtml(area)}
                </button>
              `,
            ).join('')}
          </div>
        </div>

        <div>
          <label class="crm-form-label" for="cf-must-haves">Must-Haves (Comma separated)</label>
          <input type="text" id="cf-must-haves" name="must_haves" class="crm-input" value="${escapeHtml((existing?.must_haves || []).join(', '))}" placeholder="Fenced backyard, Workshop, Brazos River view">
        </div>

        <div>
          <label class="crm-form-label" for="cf-tags">Tags (Comma separated)</label>
          <input type="text" id="cf-tags" name="tags" class="crm-input" value="${escapeHtml((existing?.tags || []).join(', '))}" placeholder="Pre-Approved, Dog Lover, Relocating">
        </div>
      </div>

      <div class="crm-dialog-footer">
        <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="client-form-dialog">Cancel</button>
        <button type="submit" id="btn-save-client-submit" class="crm-btn crm-btn-primary">Save Client</button>
      </div>
    </form>
  `;

  if (!existing) {
    const cfStage = container.querySelector('#cf-stage');
    const cfInterval = container.querySelector('#cf-interval');
    if (cfStage && cfInterval) {
      cfStage.addEventListener('change', () => {
        cfInterval.value = String(STAGE_DEFAULT_INTERVALS[cfStage.value] || 14);
      });
    }
  }

  if (!dialog.open) dialog.showModal();
}

/**
 * Open the Log a Showing Modal (`#showing-form-dialog`).
 */
function openShowingFormModal(preselectedClientId = '', preselectedListingId = '') {
  const state = store.getState();
  const dialog = document.getElementById('showing-form-dialog');
  const container = document.getElementById('showing-form-dialog-content');
  if (!dialog || !container) return;

  const todayStr = getTodayDateString();
  const defaultListing =
    syncedListings.find((l) => String(l.id) === String(preselectedListingId)) ||
    syncedListings[0];

  container.innerHTML = `
    <div class="crm-dialog-header">
      <h2 id="showing-form-dialog-title" class="crm-dialog-title">Log a Property Showing</h2>
      <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" data-close-dialog="showing-form-dialog" aria-label="Close dialog">✕</button>
    </div>

    <form id="crm-showing-modal-form" data-crm-form="showing-modal" class="crm-dialog-form">
      <div class="crm-dialog-body crm-form-grid">
        <div class="crm-form-grid-2">
          <div>
            <label class="crm-form-label" for="sf-client-id">Client *</label>
            <select id="sf-client-id" name="client_id" class="crm-select" required>
              ${state.clients
                .map(
                  (c) =>
                    `<option value="${escapeHtml(c.id)}"${c.id === preselectedClientId ? ' selected' : ''}>${escapeHtml(c.full_name)}</option>`,
                )
                .join('')}
            </select>
          </div>
          <div>
            <label class="crm-form-label" for="sf-date">Showing Date *</label>
            <input type="date" id="sf-date" name="showing_date" class="crm-input" value="${todayStr}" required>
          </div>
        </div>

        <div>
          <label class="crm-form-label" for="sf-listing-source">Property Source</label>
          <select id="sf-listing-source" name="listing_source" class="crm-select">
            ${syncedListings
              .map(
                (l) =>
                  `<option value="${escapeHtml(String(l.id))}"${String(l.id) === String(defaultListing?.id) ? ' selected' : ''}>Amberly's C21 Listing: ${escapeHtml(l.address)} (${escapeHtml(l.priceFormatted)})</option>`,
              )
              .join('')}
            <option value="custom">Custom / Other Broker MLS Address</option>
          </select>
        </div>

        <div id="sf-custom-address-fields" class="crm-form-grid-2" hidden>
          <div>
            <label class="crm-form-label" for="sf-custom-addr">Street Address *</label>
            <input type="text" id="sf-custom-addr" class="crm-input" placeholder="e.g. 412 Oak Ridge Rd">
          </div>
          <div>
            <label class="crm-form-label" for="sf-custom-city">City &amp; Price</label>
            <div style="display:flex; gap:8px;">
              <input type="text" id="sf-custom-city" class="crm-input" value="Aledo, TX" placeholder="City, TX">
              <input type="number" id="sf-custom-price" class="crm-input" placeholder="Price ($)">
            </div>
          </div>
        </div>

        <div class="crm-form-grid-2">
          <div>
            <label class="crm-form-label" for="sf-rating">Client Rating (1–5 Hearts)</label>
            <select id="sf-rating" name="rating" class="crm-select">
              <option value="5" selected>❤️❤️❤️❤️❤️ (5/5 — Loved it!)</option>
              <option value="4">❤️❤️❤️❤️ (4/5 — Strong contender)</option>
              <option value="3">❤️❤️❤️ (3/5 — Maybe)</option>
              <option value="2">❤️❤️ (2/5 — Not quite right)</option>
              <option value="1">❤️ (1/5 — Passed)</option>
            </select>
          </div>
          <div>
            <label class="crm-form-label" for="sf-interest">Interest Level</label>
            <select id="sf-interest" name="interest_level" class="crm-select">
              <option value="Loved it">Loved it</option>
              <option value="Top Contender">Top Contender</option>
              <option value="Maybe">Maybe</option>
              <option value="Passed">Passed</option>
            </select>
          </div>
        </div>

        <div>
          <label class="crm-form-label" for="sf-feedback">Client Feedback &amp; Tour Notes</label>
          <textarea id="sf-feedback" name="feedback" class="crm-textarea" rows="3" placeholder="What did they love or hesitate about?"></textarea>
        </div>
      </div>

      <div class="crm-dialog-footer">
        <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="showing-form-dialog">Cancel</button>
        <button type="submit" class="crm-btn crm-btn-primary">Save Showing</button>
      </div>
    </form>
  `;

  const sourceSelect = container.querySelector('#sf-listing-source');
  const customWrap = container.querySelector('#sf-custom-address-fields');
  if (sourceSelect && customWrap) {
    sourceSelect.addEventListener('change', () => {
      customWrap.hidden = sourceSelect.value !== 'custom';
    });
  }

  if (!dialog.open) dialog.showModal();
}

/**
 * Open the Add Key Date Modal (`#keydate-form-dialog`).
 */
function openKeyDateFormModal(preselectedClientId = '') {
  const state = store.getState();
  const dialog = document.getElementById('keydate-form-dialog');
  const container = document.getElementById('keydate-form-dialog-content');
  if (!dialog || !container) return;

  const todayStr = getTodayDateString();

  container.innerHTML = `
    <div class="crm-dialog-header">
      <h2 id="keydate-form-dialog-title" class="crm-dialog-title">Add Client Key Date</h2>
      <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" data-close-dialog="keydate-form-dialog" aria-label="Close dialog">✕</button>
    </div>

    <form id="crm-keydate-modal-form" data-crm-form="keydate-modal" class="crm-dialog-form">
      <div class="crm-dialog-body crm-form-grid">
        <div class="crm-form-grid-2">
          <div>
            <label class="crm-form-label" for="kf-client-id">Client *</label>
            <select id="kf-client-id" name="client_id" class="crm-select" required>
              ${state.clients
                .map(
                  (c) =>
                    `<option value="${escapeHtml(c.id)}"${c.id === preselectedClientId ? ' selected' : ''}>${escapeHtml(c.full_name)}</option>`,
                )
                .join('')}
            </select>
          </div>
          <div>
            <label class="crm-form-label" for="kf-type">Milestone Type</label>
            <select id="kf-type" name="date_type" class="crm-select">
              ${KEY_DATE_TYPES.map(
                (t) => `<option value="${escapeHtml(t.key)}">${escapeHtml(t.label)}</option>`,
              ).join('')}
            </select>
          </div>
        </div>

        <div class="crm-form-grid-2">
          <div>
            <label class="crm-form-label" for="kf-label">Label *</label>
            <input type="text" id="kf-label" name="label" class="crm-input" value="Birthday 🎂" required>
          </div>
          <div>
            <label class="crm-form-label" for="kf-date">Date *</label>
            <input type="date" id="kf-date" name="event_date" class="crm-input" value="${todayStr}" required>
          </div>
        </div>

        <div class="crm-form-grid-2">
          <div>
            <label class="crm-form-label" for="kf-reminder">Advance Reminder (Days Before)</label>
            <input type="number" id="kf-reminder" name="reminder_days_before" class="crm-input" min="0" max="90" value="7">
          </div>
          <div style="display:flex; align-items:center; gap:8px; padding-top:22px; min-height:42px;">
            <input type="checkbox" id="kf-recurring" name="recurring_annual" checked style="width:20px; height:20px;">
            <label for="kf-recurring" style="font-size:0.86rem; font-weight:600; cursor:pointer;">Repeats every year</label>
          </div>
        </div>
      </div>

      <div class="crm-dialog-footer">
        <button type="button" class="crm-btn crm-btn-outline" data-close-dialog="keydate-form-dialog">Cancel</button>
        <button type="submit" class="crm-btn crm-btn-primary">Save Key Date</button>
      </div>
    </form>
  `;

  const kfType = container.querySelector('#kf-type');
  const kfRecurring = container.querySelector('#kf-recurring');
  const kfLabel = container.querySelector('#kf-label');
  if (kfType && kfRecurring) {
    kfType.addEventListener('change', () => {
      const meta = KEY_DATE_TYPES.find((t) => t.key === kfType.value);
      if (meta) {
        kfRecurring.checked = Boolean(meta.defaultRecurring);
        if (kfLabel) kfLabel.value = meta.label;
      }
    });
  }

  if (!dialog.open) dialog.showModal();
}

/**
 * Open the Porchlight Welcome, Walled-Off `crm` Schema Auth & Backup Settings Modal (`#auth-gate-dialog`).
 */
function openAuthGateModal() {
  const state = store.getState();
  const dialog = document.getElementById('auth-gate-dialog');
  const container = document.getElementById('auth-gate-dialog-content');
  if (!dialog || !container) return;

  container.innerHTML = `
    <div class="crm-dialog-header">
      <div style="display:flex; align-items:center; gap:10px;">
        ${porchLanternCrestSvg(34)}
        <div>
          <h2 id="auth-gate-dialog-title" class="crm-dialog-title">Amberly CRM · Porchlight Access</h2>
          <div style="font-size:0.75rem; color:var(--crm-ink-muted);">
            Walled-off <code>crm</code> schema · Zero access to Hearth tables
          </div>
        </div>
      </div>
      <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" data-close-dialog="auth-gate-dialog" aria-label="Close dialog">✕</button>
    </div>

    <div class="crm-dialog-body crm-form-grid">
      <div class="crm-prefs-summary">
        <strong>Current Mode:</strong> ${
          state.mode === 'supabase' && state.authUser
            ? `Signed in as <strong>${escapeHtml(state.authUser.email)}</strong> (Role: <code>${escapeHtml(state.authUser.role || 'authenticated')}</code>, Schema: <code>crm</code>)`
            : 'Interactive Demo Sandbox (<code>localStorage["amberly_crm_v1"]</code>)'
        }
      </div>

      ${
        state.authUser
          ? `<div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" id="btn-auth-sync-now" class="crm-btn crm-btn-primary crm-btn-sm">Sync Now with Supabase</button>
              <button type="button" id="btn-auth-signout" class="crm-btn crm-btn-coral crm-btn-sm">Sign Out of Supabase</button>
            </div>`
          : `
            <form id="crm-supabase-login-form" data-crm-form="supabase-login" class="crm-panel" style="padding:14px;">
              <h3 style="font-family:var(--crm-font-display); font-size:1.05rem; margin:0 0 6px;">
                Sign In to Private Amberly CRM (Supabase <code>crm</code> Schema)
              </h3>
              <p style="font-size:0.8rem; color:var(--crm-ink-muted); margin:0 0 12px;">
                Connects strictly to the isolated <code>crm</code> schema using <code>Accept-Profile: crm</code> and <code>crm.owners</code> RLS verification. Sessions persist in <code>localStorage</code> with automatic token refresh.
              </p>
              <div id="auth-login-error" style="color:var(--crm-coral); font-size:0.82rem; font-weight:600; margin-bottom:8px;"></div>
              <div class="crm-form-grid-2">
                <div>
                  <label class="crm-form-label" for="auth-email">Amberly's Email</label>
                  <input type="email" id="auth-email" class="crm-input" placeholder="amberlyplyler@judgefite.com" required>
                </div>
                <div>
                  <label class="crm-form-label" for="auth-password">Password</label>
                  <input type="password" id="auth-password" class="crm-input" placeholder="••••••••">
                </div>
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
                <button type="submit" class="crm-btn crm-btn-primary crm-btn-sm">Sign In with Password</button>
                <button type="button" id="btn-auth-magic-link" class="crm-btn crm-btn-soft crm-btn-sm">Send Magic Link</button>
                <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" data-close-dialog="auth-gate-dialog">Continue in Demo Mode</button>
              </div>
            </form>
          `
      }

      <div class="crm-panel" style="padding:14px;">
        <h3 style="font-family:var(--crm-font-display); font-size:1rem; margin:0 0 8px;">
          Demo Data &amp; JSON Backup Controls
        </h3>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" data-trigger-wipe-demo="">Wipe Demo Data</button>
          <button type="button" class="crm-btn crm-btn-soft crm-btn-sm" data-trigger-reset-demo="">Reset Demo Data</button>
          <button type="button" id="btn-export-json" class="crm-btn crm-btn-outline crm-btn-sm">Export Backup JSON</button>
        </div>
      </div>
    </div>
  `;

  if (!dialog.open) dialog.showModal();
}

/**
 * Start or stop browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) dictation for notes.
 */
function toggleVoiceDictation() {
  const noteInput = document.getElementById('profile-note-input');
  const statusEl = document.getElementById('voice-status-msg');
  if (!noteInput) return;

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    const sample =
      'Dictated between showings: Loved the back patio and natural light; wants to review seller disclosures tonight.';
    noteInput.value = noteInput.value ? `${noteInput.value} ${sample}` : sample;
    noteInput.focus();
    if (statusEl) {
      statusEl.textContent =
        'Browser SpeechRecognition unavailable in this environment — inserted quick voice template & focused note field for keyboard mic.';
    }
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
    if (statusEl) statusEl.textContent = 'Listening… speak your note now.';

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        noteInput.value = noteInput.value ? `${noteInput.value} ${transcript}` : transcript;
        noteInput.dataset.viaVoice = 'true';
      }
    };

    recognition.onerror = () => {
      uiState.voiceRecording = false;
      if (statusEl) {
        statusEl.textContent =
          'Mic permission declined or unavailable — use your Android keyboard mic to dictate.';
      }
    };

    recognition.onend = () => {
      uiState.voiceRecording = false;
      if (statusEl && statusEl.textContent.startsWith('Listening')) {
        statusEl.textContent = 'Voice dictation captured!';
      }
    };

    recognition.start();
  } catch {
    uiState.voiceRecording = false;
  }
}

/**
 * Main render loop: updates header badges, stat strip, active tab view, quick outcome bar, and open profile drawer.
 */
function renderApp(state) {
  const todayStr = getTodayDateString();

  // Brand crests
  const sidebarCrest = document.getElementById('sidebar-crest-slot');
  if (sidebarCrest && !sidebarCrest.innerHTML) sidebarCrest.innerHTML = porchLanternCrestSvg(36);
  const topbarCrest = document.getElementById('topbar-crest-slot');
  if (topbarCrest && !topbarCrest.innerHTML) topbarCrest.innerHTML = porchLanternCrestSvg(28);

  // Desktop context label + Sync pills
  const desktopViewLabel = document.getElementById('crm-desktop-view-label');
  if (desktopViewLabel) {
    desktopViewLabel.textContent = VIEW_LABELS[uiState.activeTab] || 'Amberly CRM';
  }

  const syncText = `${state.syncStatus} · schema: crm`;
  const syncPill = document.getElementById('crm-sync-pill');
  if (syncPill) syncPill.textContent = syncText;
  const syncPillMob = document.getElementById('crm-sync-pill-mobile');
  if (syncPillMob) syncPillMob.textContent = state.syncStatus;

  const retryBtn = document.getElementById('btn-header-retry-sync');
  if (retryBtn) {
    retryBtn.hidden = !(state.dirtyOps?.length > 0 && state.lastSyncError);
  }

  // Dismissible Demo Banner
  const demoBanner = document.getElementById('crm-demo-banner');
  const demoBannerText = document.getElementById('crm-demo-banner-text');
  const wipeDemoBtn = document.getElementById('btn-wipe-demo');
  const hasDemoRecords = state.clients.some((c) => c.is_demo);

  if (demoBanner) {
    demoBanner.hidden = Boolean(state.demo_banner_dismissed);
  }
  if (demoBannerText) {
    demoBannerText.innerHTML =
      state.demo_wiped || !hasDemoRecords
        ? '<span><strong>Demo Wiped</strong> — Tap <strong>Reset Demo</strong> anytime to restore sample records.</span>'
        : '<span><strong>Demo Sandbox</strong> — Fake <code>[DEMO]</code> clients active.</span>';
  }
  if (wipeDemoBtn) {
    wipeDemoBtn.disabled = Boolean(state.demo_wiped || !hasDemoRecords);
  }

  // Client-safe view buttons
  const headerSafeBtn = document.getElementById('btn-header-safe-view');
  const sidebarSafeBtn = document.getElementById('btn-sidebar-safe-view');
  if (headerSafeBtn) {
    headerSafeBtn.setAttribute('aria-pressed', String(Boolean(state.client_safe_view)));
    headerSafeBtn.classList.toggle('crm-btn-safe-active', state.client_safe_view);
    headerSafeBtn.innerHTML = state.client_safe_view
      ? '<span>Safe View: ON</span>'
      : '<span>Safe View: Off</span>';
  }
  if (sidebarSafeBtn) {
    sidebarSafeBtn.setAttribute('aria-pressed', String(Boolean(state.client_safe_view)));
    sidebarSafeBtn.classList.toggle('crm-btn-safe-active', state.client_safe_view);
    sidebarSafeBtn.innerHTML = state.client_safe_view
      ? '<span>Client-Safe View: ON</span>'
      : '<span>Client-Safe View: Off</span>';
  }

  // Compute daily metrics
  const followStatuses = state.clients.map((c) => computeFollowUpStatus(c, todayStr));
  const overdueCount = followStatuses.filter((f) => f.status === 'overdue').length;
  const dueTodayCount = followStatuses.filter((f) => f.status === 'due_today').length;
  const urgentTotal = overdueCount + dueTodayCount;
  const unreadLeadsCount = state.clients.filter((c) => c.has_unread_lead).length;
  const upcomingDatesCount = state.key_dates.filter(
    (kd) => computeKeyDateStatus(kd, todayStr).isUpcoming,
  ).length;

  // Update navigation badges
  const setBadge = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };
  setBadge('sidebar-badge-today', urgentTotal);
  setBadge('sidebar-badge-pipeline', state.clients.length);
  setBadge('sidebar-badge-clients', state.clients.length);
  setBadge('sidebar-badge-showings', state.showings.length);
  setBadge('sidebar-badge-keydates', upcomingDatesCount);

  const mobTodayBadge = document.getElementById('mob-badge-today');
  if (mobTodayBadge) {
    mobTodayBadge.textContent = String(urgentTotal);
    mobTodayBadge.hidden = urgentTotal === 0;
  }

  // Active nav buttons
  document.querySelectorAll('[data-nav-tab]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.getAttribute('data-nav-tab') === uiState.activeTab);
  });

  // Greeting & Stat Strip
  const greetingSub = document.getElementById('crm-greeting-subtitle');
  if (greetingSub) {
    const firstOverdue = state.clients.find(
      (c) => computeFollowUpStatus(c, todayStr).status === 'overdue',
    );
    greetingSub.textContent = firstOverdue
      ? `Time to say hi to ${getFriendlyFirstName(firstOverdue.full_name)} 👋 — ${urgentTotal} follow-up${urgentTotal === 1 ? '' : 's'} due or overdue today.`
      : 'All caught up on overdue check-ins! Have a wonderful day showing homes in Parker County.';
  }

  const statStrip = document.getElementById('crm-stat-strip');
  if (statStrip) {
    statStrip.innerHTML = `
      <button type="button" class="crm-stat-pill ${urgentTotal > 0 ? 'crm-stat-pill-urgent' : ''}" data-stat-action="overdue">
        <span class="crm-stat-pill-num">${urgentTotal}</span>
        <span class="crm-stat-pill-label">Due Today / Overdue</span>
      </button>
      <button type="button" class="crm-stat-pill" data-stat-action="leads">
        <span class="crm-stat-pill-num">${unreadLeadsCount}</span>
        <span class="crm-stat-pill-label">New Website Leads</span>
      </button>
      <button type="button" class="crm-stat-pill" data-stat-action="showings">
        <span class="crm-stat-pill-num">${state.showings.length}</span>
        <span class="crm-stat-pill-label">Logged Showings</span>
      </button>
      <button type="button" class="crm-stat-pill" data-stat-action="keydates">
        <span class="crm-stat-pill-num">${upcomingDatesCount}</span>
        <span class="crm-stat-pill-label">Upcoming Key Dates</span>
      </button>
    `;
  }

  // Show the Morning Greeting hero on the Today tab, and the Client Search/Filter bar on Today, Pipeline, and Clients tabs
  const greetingSection = document.getElementById('crm-greeting-section');
  if (greetingSection) {
    greetingSection.hidden = uiState.activeTab !== 'today';
  }
  const filterSection = document.getElementById('crm-filter-section');
  if (filterSection) {
    filterSection.hidden = uiState.activeTab === 'showings' || uiState.activeTab === 'keydates';
  }

  syncFilterSelectOptions(state);

  // Render active view
  const viewRoot = document.getElementById('crm-view-root');
  if (viewRoot) {
    if (uiState.activeTab === 'today') {
      viewRoot.innerHTML = renderTodayView(state, todayStr);
    } else if (uiState.activeTab === 'pipeline') {
      viewRoot.innerHTML = renderPipelineView(state, todayStr);
    } else if (uiState.activeTab === 'clients') {
      viewRoot.innerHTML = renderClientsDirectoryView(state, todayStr);
    } else if (uiState.activeTab === 'showings') {
      viewRoot.innerHTML = renderShowingsView(state, todayStr);
    } else if (uiState.activeTab === 'keydates') {
      viewRoot.innerHTML = renderKeyDatesView(state, todayStr);
    }
  }

  renderQuickOutcomeBar();

  if (uiState.activeProfileClientId) {
    renderClientProfileModal(state, todayStr);
  }
}

/**
 * Handle stage transition with celebratory confetti when reaching `Closed`.
 */
function handleStageChange(clientId, newStage) {
  const result = store.updateClientStage(clientId, newStage);
  if (!result) return;

  if (result.celebratoryClosed) {
    triggerClosingConfetti();
    showCrmToast(
      `Woohoo! Happy Closing Day for ${result.client.full_name}! 🏡🎉 1-Year Closing Anniversary added!`,
    );
  } else {
    const label = STAGE_MAP[newStage]?.label || newStage;
    showCrmToast(`Moved ${result.client.full_name} to ${label}`);
  }
}

/**
 * Wire delegated event listeners for the entire CRM application.
 */
function bindEvents() {
  document.addEventListener('click', (e) => {
    const navBtn = e.target.closest('[data-nav-tab]');
    if (navBtn) {
      uiState.activeTab = navBtn.getAttribute('data-nav-tab') || 'today';
      renderApp(store.getState());
      return;
    }

    const switchTabBtn = e.target.closest('[data-switch-tab]');
    if (switchTabBtn) {
      uiState.activeTab = switchTabBtn.getAttribute('data-switch-tab') || 'clients';
      renderApp(store.getState());
      return;
    }

    // Confirm modal accept button
    if (e.target.closest('#btn-confirm-dialog-accept')) {
      const fn = uiState.pendingConfirmAction;
      uiState.pendingConfirmAction = null;
      document.getElementById('crm-confirm-dialog')?.close();
      if (typeof fn === 'function') fn();
      return;
    }

    // Dismiss Demo Banner
    if (e.target.closest('#btn-dismiss-demo-banner')) {
      store.setDemoBannerDismissed(true);
      return;
    }

    // Retry Sync button
    if (e.target.closest('#btn-header-retry-sync') || e.target.closest('#btn-auth-sync-now')) {
      store.retryPendingWrites();
      showCrmToast('Syncing changes with Supabase…');
      return;
    }

    // Toggle desktop Kanban Lost/Archived column
    if (e.target.closest('[data-toggle-kanban-archived]')) {
      uiState.kanbanArchivedCollapsed = !uiState.kanbanArchivedCollapsed;
      renderApp(store.getState());
      return;
    }

    // Stat pill shortcuts
    const statBtn = e.target.closest('[data-stat-action]');
    if (statBtn) {
      const action = statBtn.getAttribute('data-stat-action');
      if (action === 'overdue') {
        uiState.activeTab = 'clients';
        uiState.filterOverdueOnly = true;
      } else if (action === 'leads') {
        uiState.activeTab = 'pipeline';
        uiState.mobilePipelineStage = 'lead';
      } else if (action === 'showings') {
        uiState.activeTab = 'showings';
      } else if (action === 'keydates') {
        uiState.activeTab = 'keydates';
      }
      renderApp(store.getState());
      return;
    }

    // Mobile pipeline stage tabs
    const mobStageBtn = e.target.closest('[data-mobile-stage-tab]');
    if (mobStageBtn) {
      uiState.mobilePipelineStage = mobStageBtn.getAttribute('data-mobile-stage-tab') || 'lead';
      renderApp(store.getState());
      return;
    }

    // Stage stepper prev/next button
    const stepStageBtn = e.target.closest('[data-change-stage-client]');
    if (stepStageBtn) {
      const clientId = stepStageBtn.getAttribute('data-change-stage-client');
      const targetStage = stepStageBtn.getAttribute('data-target-stage');
      if (clientId && targetStage) {
        uiState.mobilePipelineStage = targetStage;
        handleStageChange(clientId, targetStage);
      }
      return;
    }

    // One-tap Call / Text / Email auto-logging on real `tel:` / `sms:` / `mailto:` links
    const contactBtn = e.target.closest('[data-one-tap-contact]');
    if (contactBtn) {
      const href = contactBtn.getAttribute('href') || '';
      if (href.startsWith('#') || window.__CRM_SUPPRESS_PROTOCOL_NAV__) {
        e.preventDefault();
      }
      const channel = contactBtn.getAttribute('data-one-tap-contact') || 'call';
      const clientId = contactBtn.getAttribute('data-client-id');
      if (clientId) {
        const res = store.logContact(clientId, {
          channel,
          outcome: 'Connected',
          note: `One-tap ${channel} initiated from CRM`,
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
        renderQuickOutcomeBar();
        showCrmToast(
          `Logged ${channel} with ${getFriendlyFirstName(res.client.full_name)} 👋 (Last contacted today)`,
        );
      }
      return;
    }

    // Quick outcome bar buttons
    const outcomeChip = e.target.closest('[data-quick-log-outcome]');
    if (outcomeChip) {
      const logId = outcomeChip.getAttribute('data-quick-log-id');
      const outcome = outcomeChip.getAttribute('data-quick-log-outcome');
      if (logId && outcome) {
        store.updateContactOutcome(logId, outcome);
        if (uiState.lastQuickLog) uiState.lastQuickLog.outcome = outcome;
        renderQuickOutcomeBar();
        showCrmToast(`Updated contact outcome: ${outcome}`);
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
        showCrmToast('Auto-logged contact undone.');
      }
      return;
    }

    if (e.target.closest('[data-quick-log-dismiss]')) {
      uiState.lastQuickLog = null;
      renderQuickOutcomeBar();
      return;
    }

    // Open Client Profile Drawer
    const openProfileBtn = e.target.closest('[data-open-profile]');
    if (openProfileBtn) {
      const profileId = openProfileBtn.getAttribute('data-open-profile');
      uiState.activeProfileClientId = profileId;
      uiState.activeProfileTab = 'overview';
      if (profileId) {
        store.markLeadRead(profileId);
      }
      renderClientProfileModal(store.getState(), getTodayDateString());
      return;
    }

    // Switch tab inside Client Profile Drawer
    const profTabBtn = e.target.closest('[data-profile-tab]');
    if (profTabBtn) {
      uiState.activeProfileTab = profTabBtn.getAttribute('data-profile-tab') || 'overview';
      renderClientProfileModal(store.getState(), getTodayDateString());
      return;
    }

    // Save custom check-in interval inside Profile Drawer
    const saveIntervalBtn = e.target.closest('[data-save-interval]');
    if (saveIntervalBtn) {
      const clientId = saveIntervalBtn.getAttribute('data-save-interval');
      const input = document.getElementById('profile-interval-input');
      const client = store.getState().clients.find((c) => c.id === clientId);
      if (client && input) {
        store.upsertClient({
          ...client,
          check_in_interval_days: Number(input.value) || 14,
        });
        showCrmToast(`Updated check-in interval for ${client.full_name}`);
      }
      return;
    }

    // Snooze client 3 days
    const snoozeBtn = e.target.closest('[data-snooze-client]');
    if (snoozeBtn) {
      const clientId = snoozeBtn.getAttribute('data-snooze-client');
      if (clientId) {
        store.snoozeClientFollowUp(clientId, 3);
        showCrmToast('Snoozed follow-up reminder for 3 days 💤');
      }
      return;
    }

    // Edit client button
    const editClientBtn = e.target.closest('[data-edit-client]');
    if (editClientBtn) {
      openClientFormModal(editClientBtn.getAttribute('data-edit-client'));
      return;
    }

    // Delete client button (with friendly confirmation dialog)
    const delClientBtn = e.target.closest('[data-delete-client]');
    if (delClientBtn) {
      const cid = delClientBtn.getAttribute('data-delete-client');
      const targetClient = store.getState().clients.find((c) => c.id === cid);
      if (cid && targetClient) {
        openConfirmModal({
          title: `Remove ${targetClient.full_name}?`,
          message: `Are you sure you want to delete ${targetClient.full_name} and all of their notes, call logs, showings, and key dates? This action cannot be undone.`,
          confirmLabel: 'Yes, Delete Client',
          confirmVariant: 'crm-btn-coral',
          onConfirm: () => {
            uiState.activeProfileClientId = null;
            document.getElementById('client-profile-dialog')?.close();
            store.deleteClient(cid);
            showCrmToast(`Removed ${targetClient.full_name}.`);
          },
        });
      }
      return;
    }

    // Delete note
    const delNoteBtn = e.target.closest('[data-delete-note]');
    if (delNoteBtn) {
      store.deleteNote(delNoteBtn.getAttribute('data-delete-note'));
      return;
    }

    // Delete showing
    const delShowingBtn = e.target.closest('[data-delete-showing]');
    if (delShowingBtn) {
      store.deleteShowing(delShowingBtn.getAttribute('data-delete-showing'));
      showCrmToast('Showing removed.');
      return;
    }

    // Delete key date
    const delKdBtn = e.target.closest('[data-delete-keydate]');
    if (delKdBtn) {
      store.deleteKeyDate(delKdBtn.getAttribute('data-delete-keydate'));
      showCrmToast('Key date removed.');
      return;
    }

    // Voice dictation button
    if (e.target.closest('#btn-voice-note')) {
      toggleVoiceDictation();
      return;
    }

    // Open Add Client Modal
    if (
      e.target.closest('#btn-header-add-client') ||
      e.target.closest('#btn-sidebar-new-client') ||
      e.target.closest('[data-open-client-modal]')
    ) {
      openClientFormModal(null);
      return;
    }

    // Toggle area chip in Client Form Modal
    const areaToggle = e.target.closest('[data-toggle-area]');
    if (areaToggle) {
      areaToggle.classList.toggle('is-selected');
      return;
    }

    // Open Log Showing Modal
    const openShowingBtn =
      e.target.closest('[data-open-new-showing]') ||
      e.target.closest('#btn-sidebar-new-showing') ||
      e.target.closest('#btn-quick-new-showing');
    if (openShowingBtn) {
      const cid = openShowingBtn.getAttribute('data-open-new-showing') || '';
      const lid = openShowingBtn.getAttribute('data-preselect-listing') || '';
      openShowingFormModal(cid, lid);
      return;
    }

    // Open Key Date Modal
    const openKdBtn = e.target.closest('[data-open-new-keydate]');
    if (openKdBtn) {
      openKeyDateFormModal(openKdBtn.getAttribute('data-open-new-keydate') || '');
      return;
    }

    // Open Auth / Mode Gate
    if (e.target.closest('#btn-open-auth-gate') || e.target.closest('#btn-sidebar-auth')) {
      openAuthGateModal();
      return;
    }

    // Sign out
    if (e.target.closest('#btn-auth-signout')) {
      store.signOut();
      document.getElementById('auth-gate-dialog')?.close();
      showCrmToast('Signed out — switched to local Demo Mode.');
      return;
    }

    // Magic link
    if (e.target.closest('#btn-auth-magic-link')) {
      const emailEl = document.getElementById('auth-email');
      const errEl = document.getElementById('auth-login-error');
      store
        .signInWithSupabase({ email: emailEl?.value || '', magicLink: true })
        .then(() => {
          showCrmToast('Magic link sent! Check your inbox.');
        })
        .catch((err) => {
          if (errEl) errEl.textContent = err.message;
        });
      return;
    }

    // Client-Safe View Toggle
    if (e.target.closest('#btn-header-safe-view') || e.target.closest('#btn-sidebar-safe-view')) {
      const next = !store.getState().client_safe_view;
      store.setClientSafeView(next);
      showCrmToast(
        next
          ? 'Client-Safe View ON — private notes & internal tags hidden.'
          : 'Client-Safe View OFF — full agent notes visible.',
      );
      return;
    }

    // Wipe Demo Data (with friendly confirmation dialog)
    if (e.target.closest('#btn-wipe-demo') || e.target.closest('[data-trigger-wipe-demo]')) {
      openConfirmModal({
        title: 'Wipe Fake [DEMO] Data?',
        message:
          'Are you sure you want to remove all sample [DEMO] clients, notes, key dates, and showings? Any real clients you added will be kept safe.',
        confirmLabel: 'Yes, Wipe Demo Data',
        confirmVariant: 'crm-btn-coral',
        onConfirm: () => {
          store.wipeDemoData();
          document.getElementById('auth-gate-dialog')?.close();
          showCrmToast('All [DEMO] records wiped! Your porch is clean.');
        },
      });
      return;
    }

    // Reset Demo Data (with friendly confirmation dialog)
    if (e.target.closest('#btn-reset-demo') || e.target.closest('[data-trigger-reset-demo]')) {
      openConfirmModal({
        title: 'Restore Sample [DEMO] Data?',
        message:
          'Are you sure you want to restore the 8 sample [DEMO] clients, Parker County showings, and key dates alongside your existing records?',
        confirmLabel: 'Yes, Restore Demo Data',
        confirmVariant: 'crm-btn-primary',
        onConfirm: () => {
          store.resetDemoData();
          document.getElementById('auth-gate-dialog')?.close();
          showCrmToast('Demo dataset restored!');
        },
      });
      return;
    }

    // Export Backup JSON
    if (e.target.closest('#btn-export-json')) {
      const jsonStr = store.exportBackupJson();
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `amberly-crm-backup-${getTodayDateString()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showCrmToast('Backup JSON downloaded!');
      return;
    }

    // Close dialog button
    const closeBtn = e.target.closest('[data-close-dialog]');
    if (closeBtn) {
      const dialogId = closeBtn.getAttribute('data-close-dialog');
      if (dialogId === 'client-profile-dialog') uiState.activeProfileClientId = null;
      if (dialogId === 'crm-confirm-dialog') uiState.pendingConfirmAction = null;
      document.getElementById(dialogId)?.close();
    }
  });

  // Stage dropdown changes (Kanban card, Mobile card, or Profile Drawer)
  document.addEventListener('change', (e) => {
    const stageSelect = e.target.closest('[data-stage-select-client]');
    if (stageSelect) {
      const clientId = stageSelect.getAttribute('data-stage-select-client');
      const newStage = stageSelect.value;
      if (clientId && newStage) {
        handleStageChange(clientId, newStage);
      }
      return;
    }

    const targetId = e.target.getAttribute?.('id') || '';
    if (targetId === 'crm-filter-stage') {
      uiState.filterStage = e.target.value;
      renderApp(store.getState());
    } else if (targetId === 'crm-filter-area') {
      uiState.filterArea = e.target.value;
      renderApp(store.getState());
    } else if (targetId === 'crm-filter-tag') {
      uiState.filterTag = e.target.value;
      renderApp(store.getState());
    } else if (targetId === 'crm-filter-price') {
      uiState.filterPrice = e.target.value;
      renderApp(store.getState());
    }
  });

  // Search input & filter toggles
  const searchInput = document.getElementById('crm-search-input');
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      uiState.searchQuery = searchInput.value;
      renderApp(store.getState());
    });
  }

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
    if (searchInput) searchInput.value = '';
    renderApp(store.getState());
  });

  // Form submissions (checked via getAttribute('id') / data-crm-form so child inputs can never shadow form.id)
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
        showCrmToast('Note added!');
      }
      return;
    }

    if (formId === 'profile-log-form' || formKind === 'profile-log') {
      e.preventDefault();
      const clientId = formEl.getAttribute('data-log-client-id');
      const channel = document.getElementById('log-channel-select')?.value || 'call';
      const outcome = document.getElementById('log-outcome-select')?.value || 'Connected';
      const note = document.getElementById('log-note-input')?.value || '';
      if (clientId) {
        store.logContact(clientId, { channel, outcome, note });
        showCrmToast('Contact logged & check-in timer updated!');
      }
      return;
    }

    if (formId === 'crm-client-modal-form' || formKind === 'client-modal') {
      e.preventDefault();
      const fd = new FormData(formEl);
      const selectedAreas = Array.from(
        formEl.querySelectorAll('[data-toggle-area].is-selected'),
      ).map((btn) => btn.getAttribute('data-toggle-area'));

      const { client, deduplicated } = store.upsertClient({
        id: fd.get('client_id') || null,
        full_name: fd.get('full_name'),
        stage: fd.get('stage'),
        phone: fd.get('phone'),
        email: fd.get('email'),
        client_role: fd.get('client_role'),
        preferred_contact: fd.get('preferred_contact') || 'Text',
        check_in_interval_days: fd.get('check_in_interval_days'),
        min_price: fd.get('min_price'),
        max_price: fd.get('max_price'),
        min_beds: fd.get('min_beds'),
        min_baths: fd.get('min_baths'),
        home_type: fd.get('home_type'),
        areas: selectedAreas.length > 0 ? selectedAreas : ['Weatherford'],
        must_haves: fd.get('must_haves'),
        tags: fd.get('tags'),
      });

      document.getElementById('client-form-dialog')?.close();
      showCrmToast(
        deduplicated
          ? `Merged with existing profile for ${client.full_name}!`
          : `Saved ${client.full_name}!`,
      );
      return;
    }

    if (formId === 'crm-showing-modal-form' || formKind === 'showing-modal') {
      e.preventDefault();
      const fd = new FormData(formEl);
      const source = fd.get('listing_source');
      let payload;

      if (source !== 'custom') {
        const synced = syncedListings.find((l) => String(l.id) === String(source));
        payload = {
          client_id: fd.get('client_id'),
          listing_id: String(synced?.id || source),
          listing_slug: synced?.slug || null,
          mls_number: synced?.mlsNumber || null,
          property_address: synced?.address || 'Parker County Listing',
          property_city: synced ? `${synced.city}, ${synced.state} ${synced.zip}` : 'Weatherford, TX',
          property_price: synced?.price || null,
          property_thumb_url:
            synced?.photos?.[synced.heroIndex || 0]?.galleryUrl ||
            synced?.photos?.[0]?.galleryUrl ||
            null,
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
          property_city: document.getElementById('sf-custom-city')?.value || 'Weatherford, TX',
          property_price: document.getElementById('sf-custom-price')?.value || null,
          property_thumb_url: null,
          showing_instructions: '',
          is_amberly_listing: false,
          showing_date: fd.get('showing_date'),
          rating: fd.get('rating'),
          interest_level: fd.get('interest_level'),
          feedback: fd.get('feedback'),
        };
      }

      const { showing, autoAdvancedStage } = store.addShowing(payload);
      document.getElementById('showing-form-dialog')?.close();
      showCrmToast(
        autoAdvancedStage
          ? `Logged showing at ${showing.property_address} & advanced client to Touring!`
          : `Logged showing at ${showing.property_address}!`,
      );
      return;
    }

    if (formId === 'crm-keydate-modal-form' || formKind === 'keydate-modal') {
      e.preventDefault();
      const fd = new FormData(formEl);
      const kd = store.addKeyDate({
        client_id: fd.get('client_id'),
        date_type: fd.get('date_type'),
        label: fd.get('label'),
        event_date: fd.get('event_date'),
        reminder_days_before: fd.get('reminder_days_before'),
        recurring_annual: document.getElementById('kf-recurring')?.checked ?? true,
      });
      document.getElementById('keydate-form-dialog')?.close();
      showCrmToast(`Added key date: ${kd.label}`);
      return;
    }

    if (formId === 'crm-supabase-login-form' || formKind === 'supabase-login') {
      e.preventDefault();
      const email = document.getElementById('auth-email')?.value || '';
      const password = document.getElementById('auth-password')?.value || '';
      const errEl = document.getElementById('auth-login-error');
      store
        .signInWithSupabase({ email, password })
        .then(() => {
          document.getElementById('auth-gate-dialog')?.close();
          showCrmToast('Signed in to walled-off crm schema!');
        })
        .catch((err) => {
          if (errEl) errEl.textContent = err.message;
        });
    }
  });

  // Desktop HTML5 Drag-and-Drop Kanban events
  let draggedClientId = null;

  document.addEventListener('dragstart', (e) => {
    const card = e.target.closest('[data-kanban-client-id]');
    if (!card) return;
    draggedClientId = card.getAttribute('data-kanban-client-id');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', draggedClientId);
    }
  });

  document.addEventListener('dragover', (e) => {
    const col = e.target.closest('[data-kanban-col]');
    if (!col) return;
    e.preventDefault();
    col.classList.add('is-drag-over');
  });

  document.addEventListener('dragleave', (e) => {
    const col = e.target.closest('[data-kanban-col]');
    if (col && !col.contains(e.relatedTarget)) {
      col.classList.remove('is-drag-over');
    }
  });

  document.addEventListener('drop', (e) => {
    const col = e.target.closest('[data-kanban-col]');
    if (!col) return;
    e.preventDefault();
    col.classList.remove('is-drag-over');
    const targetStage = col.getAttribute('data-kanban-col');
    const clientId =
      draggedClientId || (e.dataTransfer ? e.dataTransfer.getData('text/plain') : null);
    draggedClientId = null;
    if (clientId && targetStage) {
      handleStageChange(clientId, targetStage);
    }
  });

  // Mobile horizontal swipe on Pipeline cards to advance/rewind stage
  let touchStartX = null;
  let touchStartY = null;
  let touchedCardId = null;

  document.addEventListener(
    'touchstart',
    (e) => {
      if (uiState.activeTab !== 'pipeline') return;
      const card = e.target.closest('[data-client-card-id]');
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
        const idx = STAGES.findIndex((s) => s.key === client.stage);
        if (dx < 0 && idx < STAGES.length - 1) {
          const nextStage = STAGES[idx + 1].key;
          uiState.mobilePipelineStage = nextStage;
          handleStageChange(cid, nextStage);
        } else if (dx > 0 && idx > 0) {
          const prevStage = STAGES[idx - 1].key;
          uiState.mobilePipelineStage = prevStage;
          handleStageChange(cid, prevStage);
        }
      }
    },
    { passive: true },
  );
}

/**
 * Initialize Amberly CRM on DOMContentLoaded.
 */
function bootstrapCrm() {
  store.subscribe(renderApp);
  store.onWriteError(({ contextLabel, retry }) => {
    showCrmToast(`${contextLabel} couldn't reach Supabase — saved on device.`, {
      isError: true,
      actionLabel: 'Retry Now',
      onAction: retry,
      duration: 8000,
    });
  });
  store.init();
  bindEvents();

  // Check URL query params (?tab=..., ?action=new-showing, ?login=1)
  try {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    if (tabParam && ['today', 'pipeline', 'clients', 'showings', 'keydates'].includes(tabParam)) {
      uiState.activeTab = tabParam;
      renderApp(store.getState());
    }
    if (params.get('action') === 'new-showing') {
      openShowingFormModal();
    }
    if (params.get('login') === '1') {
      openAuthGateModal();
    }
  } catch {
    // Ignore URL parse error
  }

  // Register PWA Service Worker (`/crm-sw.js`)
  if ('serviceWorker' in navigator) {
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
