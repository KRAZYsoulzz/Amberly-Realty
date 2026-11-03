/**
 * Themed dropdowns. Every native <select> in the CRM keeps working as the source of truth (value, change
 * event, forms, tests) but is hidden; a rounded button + popover menu replaces what people see, so nobody
 * gets the OS grey list. Phones get a small bottom sheet.
 *
 * Accessibility: trigger is a button (aria-haspopup=listbox, aria-expanded); the menu is role=listbox with
 * role=option rows, arrow keys / Home / End / type-ahead, Enter/Space picks, Esc closes, Tab stays inside,
 * click outside closes, focus returns to the button.
 */

const STAGE_COLORS = {
  lead: '#4f8fb0',
  touring: '#d49a2c',
  offer: '#c8683f',
  under_contract: '#8662b3',
  closed: '#3f9564',
  seller_lead: '#4f8fb0',
  listing_appt: '#7a8fc4',
  listing_prep: '#d49a2c',
  seller_active: '#2f8a8a',
  seller_under_contract: '#8662b3',
  seller_closed: '#3f9564',
  lost_archived: '#8d877b',
};

let openMenu = null; // { select, trigger, menu, cleanup }
let uid = 0;
let observer = null;

const sheetMode = () => window.matchMedia('(max-width: 640px)').matches;

function labelTextFor(select) {
  const el = select.id ? document.querySelector(`label[for="${CSS.escape(select.id)}"]`) : null;
  return (el?.textContent || select.getAttribute('aria-label') || '').trim();
}

function selectedText(select) {
  const opt = select.options[select.selectedIndex];
  return (opt?.textContent || '').trim();
}

function paint(select) {
  const trigger = select._msTrigger;
  if (!trigger) return;
  const text = selectedText(select);
  const label = labelTextFor(select);
  const textEl = trigger.querySelector('.crm-ms-value');
  if (textEl.textContent !== text) textEl.textContent = text || '\u00A0';
  const dot = trigger.querySelector('.crm-ms-dot');
  const color = STAGE_COLORS[select.value];
  if (dot) {
    dot.hidden = !color;
    if (color) dot.style.background = color;
  }
  trigger.setAttribute('aria-label', label ? `${label}: ${text}` : text);
  trigger.disabled = select.disabled;
}

function enhance(select) {
  if (select._msTrigger || select.multiple || select.closest('[data-no-menu-select]')) return;
  const wrap = document.createElement('span');
  wrap.className = 'crm-ms';
  if (select.classList.contains('crm-stage-pill')) wrap.classList.add('crm-ms-pill');
  select.parentNode.insertBefore(wrap, select);
  wrap.appendChild(select);
  select.setAttribute('aria-hidden', 'true');
  select.tabIndex = -1;
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = `${select.className} crm-ms-trigger`.trim();
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.innerHTML =
    '<span class="crm-ms-dot" hidden></span><span class="crm-ms-value"></span><span class="crm-ms-caret" aria-hidden="true"></span>';
  wrap.insertBefore(trigger, select);
  select._msTrigger = trigger;
  trigger._msSelect = select;
  paint(select);
}

/** Enhance anything new and repaint every trigger (call after code changes a select's value or options). */
export function refreshMenuSelects(root = document) {
  root.querySelectorAll('select').forEach((s) => {
    enhance(s);
    paint(s);
  });
  // drop wrappers whose select is gone
}

function closeMenu({ restoreFocus = true } = {}) {
  if (!openMenu) return;
  const { trigger, menu, cleanup, backdrop } = openMenu;
  openMenu = null;
  cleanup();
  trigger.setAttribute('aria-expanded', 'false');
  const done = () => {
    menu.remove();
    backdrop?.remove();
  };
  menu.classList.remove('is-open');
  backdrop?.classList.remove('is-open');
  done();
  if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true });
}
export { closeMenu as closeMenuSelect };

function position(menu, trigger) {
  if (sheetMode()) return;
  const r = trigger.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  menu.style.minWidth = `${Math.max(180, Math.round(r.width))}px`;
  menu.style.maxWidth = `${Math.min(360, vw - 16)}px`;
  const mh = Math.min(menu.scrollHeight, 340);
  const below = vh - r.bottom - 8;
  const above = r.top - 8;
  const openUp = below < mh && above > below;
  menu.style.maxHeight = `${Math.max(120, Math.min(340, openUp ? above : below))}px`;
  const mw = menu.offsetWidth;
  let left = r.left;
  if (left + mw > vw - 8) left = Math.max(8, vw - 8 - mw);
  menu.style.left = `${Math.round(left)}px`;
  if (openUp) {
    menu.style.top = '';
    menu.style.bottom = `${Math.round(vh - r.top + 6)}px`;
    menu.classList.add('is-up');
  } else {
    menu.style.bottom = '';
    menu.style.top = `${Math.round(r.bottom + 6)}px`;
    menu.classList.remove('is-up');
  }
}

function openFor(trigger) {
  const select = trigger._msSelect;
  if (!select || select.disabled) return;
  if (openMenu) {
    const same = openMenu.trigger === trigger;
    closeMenu({ restoreFocus: false });
    if (same) return;
  }
  const host = trigger.closest('dialog[open]') || document.body;
  const id = `crm-ms-${(uid += 1)}`;
  const sheet = sheetMode();
  const menu = document.createElement('div');
  menu.className = `crm-ms-menu${sheet ? ' is-sheet' : ''}`;
  menu.setAttribute('role', 'listbox');
  menu.id = id;
  menu.tabIndex = -1;
  const label = labelTextFor(select);
  menu.setAttribute('aria-label', label || 'Options');
  const opts = [...select.options].filter((o) => !o.hidden);
  menu.innerHTML =
    (sheet && label ? `<div class="crm-ms-title" aria-hidden="true">${escapeText(label)}</div>` : '') +
    opts
      .map((o, i) => {
        const color = STAGE_COLORS[o.value];
        const selected = o.value === select.value;
        return `<div role="option" id="${id}-o${i}" class="crm-ms-opt${selected ? ' is-selected' : ''}${o.disabled ? ' is-disabled' : ''}" data-value="${escapeAttr(o.value)}" aria-selected="${selected}"${o.disabled ? ' aria-disabled="true"' : ''}>${color ? `<span class="crm-ms-dot" style="background:${color}"></span>` : ''}<span class="crm-ms-opt-text">${escapeText(o.textContent.trim())}</span><span class="crm-ms-check" aria-hidden="true">${selected ? '\u2713' : ''}</span></div>`;
      })
      .join('');
  let backdrop = null;
  if (sheet) {
    backdrop = document.createElement('div');
    backdrop.className = 'crm-ms-backdrop';
    host.appendChild(backdrop);
  }
  host.appendChild(menu);
  trigger.setAttribute('aria-expanded', 'true');
  trigger.setAttribute('aria-controls', id);

  const rows = [...menu.querySelectorAll('[role=option]')];
  let active = Math.max(0, rows.findIndex((r) => r.getAttribute('aria-selected') === 'true'));
  const setActive = (i) => {
    active = (i + rows.length) % rows.length;
    rows.forEach((r, n) => r.classList.toggle('is-active', n === active));
    menu.setAttribute('aria-activedescendant', rows[active].id);
    rows[active].scrollIntoView({ block: 'nearest' });
  };
  const choose = (i) => {
    const row = rows[i];
    if (!row || row.classList.contains('is-disabled')) return;
    const value = row.getAttribute('data-value');
    closeMenu();
    if (value !== select.value) {
      select.value = value;
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    paint(select);
  };
  let typed = '';
  let typedTimer = 0;
  const onKey = (e) => {
    const k = e.key;
    if (k === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMenu();
    } else if (k === 'ArrowDown') {
      e.preventDefault();
      setActive(active + 1);
    } else if (k === 'ArrowUp') {
      e.preventDefault();
      setActive(active - 1);
    } else if (k === 'Home') {
      e.preventDefault();
      setActive(0);
    } else if (k === 'End') {
      e.preventDefault();
      setActive(rows.length - 1);
    } else if (k === 'Enter' || k === ' ') {
      e.preventDefault();
      e.stopPropagation();
      choose(active);
    } else if (k === 'Tab') {
      e.preventDefault(); // focus stays in the menu until she picks or presses Esc
      setActive(active + (e.shiftKey ? -1 : 1));
    } else if (k.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      typed += k.toLowerCase();
      clearTimeout(typedTimer);
      typedTimer = setTimeout(() => {
        typed = '';
      }, 600);
      const hit = rows.findIndex((r) => r.textContent.trim().toLowerCase().startsWith(typed));
      if (hit >= 0) setActive(hit);
    }
  };
  menu.addEventListener('keydown', onKey);
  menu.addEventListener('click', (e) => {
    const row = e.target.closest('[role=option]');
    if (row) choose(rows.indexOf(row));
  });
  menu.addEventListener('pointermove', (e) => {
    const row = e.target.closest('[role=option]');
    if (row) {
      const i = rows.indexOf(row);
      if (i !== active) setActive(i);
    }
  });
  const onDown = (e) => {
    if (menu.contains(e.target) || trigger.contains(e.target)) return;
    closeMenu({ restoreFocus: false });
  };
  const onScroll = (e) => {
    if (menu.contains(e.target)) return;
    if (!sheet) closeMenu({ restoreFocus: false });
  };
  const onResize = () => closeMenu({ restoreFocus: false });
  const dialog = host instanceof HTMLDialogElement ? host : null;
  const onCancel = (e) => {
    if (openMenu && openMenu.menu === menu) e.preventDefault(); // back / close request closes the menu, not the dialog behind it
  };
  document.addEventListener('pointerdown', onDown, true);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onResize);
  dialog?.addEventListener('cancel', onCancel);
  const cleanup = () => {
    document.removeEventListener('pointerdown', onDown, true);
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', onResize);
    dialog?.removeEventListener('cancel', onCancel);
    clearTimeout(typedTimer);
  };
  openMenu = { select, trigger, menu, cleanup, backdrop };
  position(menu, trigger);
  requestAnimationFrame(() => {
    menu.classList.add('is-open');
    backdrop?.classList.add('is-open');
  });
  setActive(active);
  menu.focus({ preventScroll: true });
}

const escapeText = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const escapeAttr = (s) => escapeText(s).replace(/"/g, '&quot;');

export function initMenuSelects() {
  if (observer) return;
  refreshMenuSelects();
  let queued = false;
  observer = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      refreshMenuSelects();
      if (openMenu && !openMenu.trigger.isConnected) closeMenu({ restoreFocus: false });
    });
  });
  observer.observe(document.body, { childList: true, subtree: true });

  document.addEventListener('click', (e) => {
    const trigger = e.target.closest?.('.crm-ms-trigger');
    if (trigger) {
      e.preventDefault();
      openFor(trigger);
      return;
    }
    const label = e.target.closest?.('label[for]');
    if (label) {
      const sel = document.getElementById(label.getAttribute('for'));
      if (sel?._msTrigger) {
        e.preventDefault();
        sel._msTrigger.focus();
      }
    }
  });
  document.addEventListener('keydown', (e) => {
    const trigger = e.target.closest?.('.crm-ms-trigger');
    if (trigger && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      openFor(trigger);
    }
  });
  // A select changed by code (or by a test) should show its new value.
  document.addEventListener('change', (e) => {
    if (e.target instanceof HTMLSelectElement) paint(e.target);
  });
}
