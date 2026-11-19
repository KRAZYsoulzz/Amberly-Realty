/**
 * Homeward — Self-Hosted Over-The-Air (OTA) Updater for Capacitor Android.
 *
 * Uses `@capgo/capacitor-updater` in pure self-hosted mode (`autoUpdate: false`):
 *   - Immediately calls `notifyAppReady()` on boot (automatic rollback if a broken bundle ever ships).
 *   - Checks `${siteUrl}/ota/manifest.json` on launch & foreground resume (throttled to 15 min).
 *   - Downloads newer web bundles silently in the background and queues them with `next()`,
 *     or applies immediately when the user taps "Restart" / "Apply".
 *   - Completely safe no-op in regular browsers (`!isNativeApp()`).
 */
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { CapacitorUpdater } from '@capgo/capacitor-updater';

/* global __HOMEWARD_APP_VERSION__ */
const BUILT_IN_VERSION =
  typeof __HOMEWARD_APP_VERSION__ === 'string' && __HOMEWARD_APP_VERSION__
    ? __HOMEWARD_APP_VERSION__
    : '1.0.0';

// Expose marker so scripts/build-ota.mjs can read the exact baked-in version reliably
export const HOMEWARD_BUILT_IN_VERSION = BUILT_IN_VERSION;

const DEFAULT_OTA_SITE_URL = 'https://homewardcrm.netlify.app';
const CHECK_THROTTLE_MS = 15 * 60 * 1000;

let initialized = false;
let checking = false;
let lastCheckAt = 0;
let activeVersion = BUILT_IN_VERSION;
let nativeVersion = '1.0';
let pendingBundle = null; // { id, version }
let statusMessage = 'Up to date';
let readyCallback = null;

function isNative() {
  try {
    return Boolean(Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

/**
 * Compare two dotted numeric version strings (e.g. `1.0.202611190345` vs `1.0.202611190340`).
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
export function compareVersions(a, b) {
  const partsA = String(a || '0')
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  const partsB = String(b || '0')
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i += 1) {
    const x = partsA[i] || 0;
    const y = partsB[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

/** Resolve the HTTPS base URL where `/ota/manifest.json` is hosted. */
export function resolveOtaBaseUrl(overrideUrl = '') {
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_CRM_SITE_URL || '').trim()
      : '';
  const candidate = String(overrideUrl || envUrl || DEFAULT_OTA_SITE_URL)
    .trim()
    .replace(/\/+$/, '');
  return /^https:\/\/[a-z0-9.-]+/i.test(candidate) ? candidate : DEFAULT_OTA_SITE_URL;
}

/** Resolve the full HTTPS download URL for a manifest entry. */
export function resolveBundleUrl(manifest, baseUrl = resolveOtaBaseUrl()) {
  const rawUrl = String(manifest?.url || '').trim();
  if (/^https:\/\/[a-z0-9.-]+/i.test(rawUrl)) return rawUrl;
  const rel = String(manifest?.path || '').trim();
  if (rel.startsWith('/')) return `${baseUrl}${rel}`;
  return '';
}

/** Resolve the SHA-256 hex checksum required by `@capgo/capacitor-updater` v7+. */
export function resolveBundleChecksum(manifest) {
  const raw = String(manifest?.sha256 || manifest?.checksum || '').trim().toLowerCase();
  return /^[0-9a-f]{64}$/.test(raw) ? raw : '';
}

/**
 * Resolve the currently running web bundle version from `CapacitorUpdater.current()`.
 * Capgo returns `bundle.id === 'builtin'` with `bundle.version === nativeVersion` (e.g. "1.0")
 * when running the built-in APK assets, so fall back to `BUILT_IN_VERSION` in that case.
 */
export function resolveActiveBundleVersion(cur, builtInVersion = BUILT_IN_VERSION) {
  const id = String(cur?.bundle?.id || '').trim().toLowerCase();
  const ver = String(cur?.bundle?.version || '').trim();
  if (!id || id === 'builtin' || !ver || ver.toLowerCase() === 'builtin') {
    return builtInVersion;
  }
  return ver;
}

/**
 * Decide whether a remote OTA manifest should be downloaded on this device.
 * Refuses downgrades, non-HTTPS URLs, missing SHA-256 checksums, and bundles requiring a newer native APK.
 */
export function isUpdateEligible({ currentVersion, nativeVersion: devNative = '1.0', manifest }) {
  if (!manifest || typeof manifest !== 'object') return false;
  const targetVersion = String(manifest.version || '').trim();
  if (!targetVersion) return false;
  if (compareVersions(targetVersion, currentVersion) <= 0) return false;
  if (manifest.minNativeVersion && compareVersions(devNative, manifest.minNativeVersion) < 0) {
    return false;
  }
  const url = resolveBundleUrl(manifest);
  const checksum = resolveBundleChecksum(manifest);
  return Boolean(url && checksum);
}

export function getOtaStatus() {
  return {
    native: isNative(),
    version: activeVersion,
    nativeVersion,
    checking,
    pendingVersion: pendingBundle?.version || null,
    statusMessage,
  };
}

/**
 * Fetch `/ota/manifest.json`, download if newer, and queue with `CapacitorUpdater.next()`.
 * @param {{ force?: boolean, fetchImpl?: typeof fetch }} [opts]
 */
export async function checkForOtaUpdate({ force = false, fetchImpl = fetch } = {}) {
  if (!isNative()) {
    return { updated: false, version: activeVersion, message: 'Updates run automatically on the web.' };
  }
  if (checking) {
    return { updated: false, version: activeVersion, message: 'Already checking for updates…' };
  }
  const now = Date.now();
  if (!force && now - lastCheckAt < CHECK_THROTTLE_MS) {
    return { updated: false, version: activeVersion, message: statusMessage };
  }

  checking = true;
  statusMessage = 'Checking for updates…';
  try {
    lastCheckAt = now;
    const cur = await CapacitorUpdater.current().catch(() => null);
    activeVersion = resolveActiveBundleVersion(cur, BUILT_IN_VERSION);
    if (cur?.native) nativeVersion = String(cur.native);

    const baseUrl = resolveOtaBaseUrl();
    const res = await fetchImpl(`${baseUrl}/ota/manifest.json?t=${now}`, { cache: 'no-store' });
    if (!res.ok) {
      statusMessage = 'Up to date';
      return { updated: false, version: activeVersion, message: 'Up to date.' };
    }
    const manifest = await res.json();
    if (!isUpdateEligible({ currentVersion: activeVersion, nativeVersion, manifest })) {
      statusMessage = 'Up to date';
      return { updated: false, version: activeVersion, message: `Up to date (v${activeVersion}).` };
    }

    if (pendingBundle?.version === manifest.version) {
      statusMessage = `Update v${manifest.version} ready`;
      return { updated: true, version: manifest.version, message: `Update v${manifest.version} is ready.` };
    }

    const downloadUrl = resolveBundleUrl(manifest, baseUrl);
    const checksum = resolveBundleChecksum(manifest);
    statusMessage = `Downloading v${manifest.version}…`;
    const bundle = await CapacitorUpdater.download({
      url: downloadUrl,
      version: manifest.version,
      checksum,
    });
    await CapacitorUpdater.next({ id: bundle.id });
    pendingBundle = { id: bundle.id, version: bundle.version || manifest.version };
    statusMessage = `Update v${pendingBundle.version} ready`;

    if (typeof readyCallback === 'function') {
      readyCallback({
        version: pendingBundle.version,
        applyNow: () => applyPendingOtaUpdate(),
      });
    }
    return {
      updated: true,
      version: pendingBundle.version,
      message: `Update v${pendingBundle.version} downloaded — ready to apply.`,
    };
  } catch (err) {
    const reason = String(err?.message || '').trim();
    try {
      console.warn('[Homeward OTA] update check failed:', reason || err);
    } catch {
      // Ignore console errors
    }
    statusMessage = reason ? `Could not update: ${reason.slice(0, 72)}` : 'Could not check right now';
    return { updated: false, version: activeVersion, message: statusMessage };
  } finally {
    checking = false;
  }
}

/** Immediately reload the WebView into the downloaded OTA bundle. */
export async function applyPendingOtaUpdate() {
  if (!isNative() || !pendingBundle?.id) return false;
  try {
    await CapacitorUpdater.set({ id: pendingBundle.id });
    return true;
  } catch {
    return false;
  }
}

/**
 * Initialize OTA lifecycle once on boot.
 * ALWAYS calls `CapacitorUpdater.notifyAppReady()` immediately so Capgo confirms the bundle works.
 */
export async function initOtaUpdater({ onUpdateReady } = {}) {
  readyCallback = typeof onUpdateReady === 'function' ? onUpdateReady : null;
  if (initialized) return;
  initialized = true;
  if (!isNative()) return;

  try {
    await CapacitorUpdater.notifyAppReady();
    const cur = await CapacitorUpdater.current();
    activeVersion = resolveActiveBundleVersion(cur, BUILT_IN_VERSION);
    if (cur?.native) nativeVersion = String(cur.native);
  } catch {
    // Keep boot resilient
  }

  // Quiet startup check after initial render settles
  setTimeout(() => {
    checkForOtaUpdate({ force: false }).catch(() => {});
  }, 3500);

  // Check again whenever returning to foreground (throttled to 15 min)
  try {
    await CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        checkForOtaUpdate({ force: false }).catch(() => {});
      }
    });
  } catch {
    // Ignore
  }
}
