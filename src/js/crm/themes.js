/**
 * Homeward — Pluggable visual style & layout registry.
 * Persists the user's chosen style in localStorage and syncs native Android status/nav bar colors.
 * Adding new styles (e.g. Blush & Sage, Bento, Porchlight) only requires registering an entry here
 * and adding a scoped `.crm-body[data-style="..."]` section in `src/css/crm-themes.css`.
 */
import { isoToChicagoDateString, getTodayDateString } from './models.js';

export const CRM_STYLE_STORAGE_KEY = 'homeward_ui_style_v1';
export const DEFAULT_CRM_STYLE = 'pocket';

export const CRM_STYLES = Object.freeze([
  {
    key: 'pocket',
    label: 'Pocket Planner',
    description: 'Deep sage arch, Up Next spotlight, petal buttons & raised + dock',
    topBarColor: '#2F5D50',
    lightTopIcons: false, // white status bar icons on deep sage
    bottomBarColor: '#FDF9F4',
    lightBottomIcons: true, // dark nav bar icons on warm porcelain
    themeColor: '#2F5D50',
  },
  {
    key: 'bento',
    label: 'Bento Box',
    description: 'Navy & butter bento tiles, peeking folder-tab cards & tactile 3D press buttons',
    topBarColor: '#FBF8F3',
    lightTopIcons: true, // dark status bar icons on warm paper
    bottomBarColor: '#FBF8F3',
    lightBottomIcons: true, // dark nav bar icons on warm paper
    themeColor: '#344D67',
  },
  {
    key: 'classic',
    label: 'Classic',
    description: 'Original warm greige cards & standard bottom bar',
    topBarColor: '#F6F3EE',
    lightTopIcons: true,
    bottomBarColor: '#F6F3EE',
    lightBottomIcons: true,
    themeColor: '#0F5E5C',
  },
]);

const STYLE_MAP = new Map(CRM_STYLES.map((s) => [s.key, s]));

export function isCrmStyleKey(key) {
  return STYLE_MAP.has(String(key || '').trim());
}

export function getCrmStyleMeta(key) {
  return STYLE_MAP.get(String(key || '').trim()) || STYLE_MAP.get(DEFAULT_CRM_STYLE);
}

export function loadCrmStyle() {
  try {
    const saved = typeof window !== 'undefined' ? window.localStorage?.getItem(CRM_STYLE_STORAGE_KEY) : '';
    if (isCrmStyleKey(saved)) return saved;
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_CRM_STYLE;
}

export function saveCrmStyle(key) {
  const clean = isCrmStyleKey(key) ? key : DEFAULT_CRM_STYLE;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage?.setItem(CRM_STYLE_STORAGE_KEY, clean);
    }
  } catch {
    // Ignore storage write errors
  }
  return clean;
}

/**
 * Apply the active style to `document.body`, `<meta name="theme-color">`,
 * and (when inside the Android APK) blend the native status & navigation bars cleanly.
 */
export function applyCrmStyle(key) {
  const meta = getCrmStyleMeta(key);
  if (typeof document !== 'undefined') {
    document.body?.setAttribute('data-style', meta.key);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', meta.themeColor);
  }
  if (typeof window !== 'undefined' && typeof window.HomewardNative?.setSystemBars === 'function') {
    try {
      window.HomewardNative.setSystemBars(
        meta.topBarColor,
        Boolean(meta.lightTopIcons),
        meta.bottomBarColor,
        Boolean(meta.lightBottomIcons),
      );
    } catch {
      // Ignore native bridge error
    }
  }
  return meta;
}

/**
 * Compute Today's 5-dot outreach progress indicator for Pocket Planner's arched header.
 * Counts unique clients contacted today against total remaining due + contacted today.
 */
export function computeTodayTouchProgress(state, todayStr = getTodayDateString(), remainingDue = 0) {
  const contactedToday = new Set();
  for (const log of state?.contact_logs || []) {
    if (!log?.client_id || !log?.contacted_at) continue;
    if (isoToChicagoDateString(log.contacted_at) === todayStr) {
      contactedToday.add(log.client_id);
    }
  }
  const done = contactedToday.size;
  const total = Math.max(done, done + Math.max(0, Number(remainingDue) || 0));
  const dotCount = 5;
  const filledDots =
    total === 0 ? dotCount : Math.min(dotCount, Math.round((done / Math.max(1, total)) * dotCount));
  return {
    done,
    total,
    dotCount,
    filledDots,
    allDone: remainingDue === 0,
  };
}
