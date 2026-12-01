/**
 * Homeward — Android Capacitor bridge for native push (FCM), scheduled local notifications,
 * Android notification channels, status bar styling, and hardware Back button handling.
 *
 * Completely safe no-op in regular browsers (`!isNativeApp()`), so web & Playwright tests never break.
 */
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import {
  buildLocalSchedulePlan,
  buildTestNotificationSample,
  FOLLOWUP_ACTION_TYPE_ID,
  NOTIFICATION_CHANNELS,
  normalizeNotificationPrefs,
} from './notifications.js';
import { applyCrmStyle, getCrmStyleMeta, loadCrmStyle } from './themes.js';

/* global __HOMEWARD_FCM_ENABLED__ */
const FCM_ENABLED = typeof __HOMEWARD_FCM_ENABLED__ === 'boolean' && __HOMEWARD_FCM_ENABLED__;

let initialized = false;
let channelsReady = false;
let fcmToken = null;
let fcmError = null;
let permissionState = 'unknown'; // 'granted' | 'denied' | 'prompt' | 'unknown'
let lastScheduledCount = 0;
let rescheduleTimer = null;
let lastPlanFingerprint = '';

export function isNativeApp() {
  try {
    return Boolean(Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export function getNativePlatform() {
  try {
    return Capacitor?.getPlatform?.() || 'web';
  } catch {
    return 'web';
  }
}

export function canOpenNativeNotificationSettings() {
  try {
    return typeof window !== 'undefined' && typeof window.HomewardNative?.openNotificationSettings === 'function';
  } catch {
    return false;
  }
}

export function openNativeNotificationSettings() {
  try {
    if (canOpenNativeNotificationSettings()) {
      return Boolean(window.HomewardNative.openNotificationSettings());
    }
  } catch {
    // Ignore bridge errors
  }
  return false;
}

export function getPushStatus() {
  return {
    native: isNativeApp(),
    platform: getNativePlatform(),
    permission: permissionState,
    canOpenSettings: canOpenNativeNotificationSettings(),
    fcmRegistered: Boolean(fcmToken),
    fcmToken,
    fcmError,
    scheduledCount: lastScheduledCount,
  };
}

async function ensureChannels() {
  if (!isNativeApp() || channelsReady) return;
  try {
    for (const ch of Object.values(NOTIFICATION_CHANNELS)) {
      await LocalNotifications.createChannel({
        id: ch.id,
        name: ch.name,
        description: ch.description,
        importance: ch.importance,
        visibility: 1, // PUBLIC on lock screen
        vibration: true,
      });
    }
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: FOLLOWUP_ACTION_TYPE_ID,
          actions: [
            { id: 'text', title: 'Text' },
            { id: 'call', title: 'Call' },
            { id: 'snooze_3d', title: 'Snooze 3d' },
          ],
        },
      ],
    });
    channelsReady = true;
  } catch {
    // Non-Android or channel creation unsupported
  }
}

/** Check current notification permission without prompting. */
export async function checkNotificationPermission() {
  if (!isNativeApp()) {
    if (typeof Notification !== 'undefined') {
      permissionState = Notification.permission === 'default' ? 'prompt' : Notification.permission;
    }
    return permissionState;
  }
  try {
    const res = await LocalNotifications.checkPermissions();
    permissionState = res?.display || 'prompt';
  } catch {
    permissionState = 'unknown';
  }
  return permissionState;
}

/** Request Android 13+ POST_NOTIFICATIONS runtime permission (and register FCM if available). */
export async function requestNotificationPermission({ onToken } = {}) {
  if (!isNativeApp()) {
    if (typeof Notification !== 'undefined' && Notification.requestPermission) {
      try {
        const res = await Notification.requestPermission();
        permissionState = res === 'default' ? 'prompt' : res;
      } catch {
        permissionState = 'denied';
      }
    }
    return permissionState;
  }

  await ensureChannels();

  try {
    const res = await LocalNotifications.requestPermissions();
    permissionState = res?.display || 'denied';
  } catch {
    permissionState = 'denied';
  }

  if (permissionState === 'granted') {
    await tryRegisterFcm({ onToken });
  }
  return permissionState;
}

/**
 * Attempt FCM remote push registration.
 * Strictly gated by `FCM_ENABLED` (true ONLY when `android/app/google-services.json` is bundled).
 * Calling `PushNotifications.register()` without `google-services.json` throws an uncaught
 * native `IllegalStateException` inside Capacitor's Java bridge, so we never invoke it unless configured.
 */
async function tryRegisterFcm({ onToken } = {}) {
  if (!isNativeApp() || !FCM_ENABLED) {
    fcmError = FCM_ENABLED ? null : 'Firebase config not bundled yet';
    return false;
  }
  try {
    const perm = await PushNotifications.checkPermissions();
    let receive = perm?.receive;
    if (receive !== 'granted') {
      const req = await PushNotifications.requestPermissions();
      receive = req?.receive;
    }
    if (receive !== 'granted') return false;
    await PushNotifications.register();
    if (fcmToken && typeof onToken === 'function') onToken(fcmToken);
    fcmError = null;
    return true;
  } catch (err) {
    fcmError = err?.message || 'Firebase config not bundled yet';
    return false;
  }
}

/**
 * Cancel stale scheduled reminders and schedule the latest 14-day plan on Android.
 * Debounced so rapid edits don't churn AlarmManager.
 */
export function scheduleSyncFromState(state, { immediate = false } = {}) {
  if (!isNativeApp()) return;
  if (rescheduleTimer) clearTimeout(rescheduleTimer);
  const run = async () => {
    rescheduleTimer = null;
    try {
      const prefs = normalizeNotificationPrefs(state?.notification_prefs);
      const perm = await checkNotificationPermission();
      if (perm !== 'granted' || !prefs.push_enabled) {
        await cancelAllScheduled();
        lastScheduledCount = 0;
        lastPlanFingerprint = '';
        return;
      }

      const plan = buildLocalSchedulePlan(state, { now: new Date(), horizonDays: 14 });
      const fingerprint = JSON.stringify(
        plan.map((n) => [n.id, n.title, n.body, n.largeBody || '', n.summaryText || '', n.schedule.at.getTime(), n.channelId]),
      );
      if (fingerprint === lastPlanFingerprint) return;

      await ensureChannels();
      await cancelAllScheduled();
      if (plan.length > 0) {
        await LocalNotifications.schedule({
          notifications: plan.map((n) => ({
            id: n.id,
            title: n.title,
            body: n.body,
            ...(n.largeBody ? { largeBody: n.largeBody } : {}),
            ...(n.summaryText ? { summaryText: n.summaryText } : {}),
            ...(n.actionTypeId ? { actionTypeId: n.actionTypeId } : {}),
            channelId: n.channelId,
            smallIcon: 'ic_stat_homeward',
            iconColor: '#0F5E5C',
            schedule: n.schedule,
            extra: n.extra,
          })),
        });
      }
      lastScheduledCount = plan.length;
      lastPlanFingerprint = fingerprint;
    } catch {
      // Keep UI resilient if OS alarm scheduling fails
    }
  };

  if (immediate) {
    run();
  } else {
    rescheduleTimer = setTimeout(run, 650);
  }
}

async function cancelAllScheduled() {
  if (!isNativeApp()) return;
  try {
    const pending = await LocalNotifications.getPending();
    const list = pending?.notifications || [];
    if (list.length > 0) {
      await LocalNotifications.cancel({ notifications: list.map((n) => ({ id: n.id })) });
    }
  } catch {
    // Ignore cancel errors
  }
}

/**
 * Fire an immediate test reminder notification (2 seconds from now on Android, or Web Notification / preview).
 * @param {object} state
 * @returns {Promise<{ ok: boolean, sample: object, message: string }>}
 */
export async function sendTestNotification(state) {
  const sample = buildTestNotificationSample(state);
  if (!isNativeApp()) {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(sample.title, { body: sample.body, icon: '/crm-icon-192.png' });
        return { ok: true, sample, message: `Sent: "${sample.title}"` };
      } catch {
        // Fall through to toast preview
      }
    }
    return {
      ok: true,
      sample,
      message: `Preview — ${sample.title}: ${sample.body}`,
    };
  }

  let perm = await checkNotificationPermission();
  if (perm !== 'granted') {
    perm = await requestNotificationPermission();
  }
  if (perm !== 'granted') {
    return {
      ok: false,
      sample,
      message: 'Notifications are blocked. Open Phone Settings → Apps → Homeward → Notifications → Allow.',
    };
  }

  await ensureChannels();
  const fireAt = new Date(Date.now() + 2000);
  await LocalNotifications.schedule({
    notifications: [
      {
        id: 999901,
        title: sample.title,
        body: sample.body,
        ...(sample.largeBody ? { largeBody: sample.largeBody } : {}),
        ...(sample.summaryText ? { summaryText: sample.summaryText } : {}),
        ...(sample.actionTypeId ? { actionTypeId: sample.actionTypeId } : {}),
        channelId: sample.channelId,
        smallIcon: 'ic_stat_homeward',
        iconColor: '#0F5E5C',
        schedule: { at: fireAt, allowWhileIdle: true },
        extra: { clientId: sample.clientId, tab: sample.tab, kind: sample.kind },
      },
    ],
  });
  return {
    ok: true,
    sample,
    message: 'Test reminder sent — check your notification shade in 2 seconds.',
  };
}

/**
 * Initialize native Android listeners once during CRM boot.
 * @param {{
 *   store: object,
 *   onOpenTarget?: (target: { clientId?: string|null, tab?: string }) => void,
 *   onForegroundMessage?: (msg: { title: string, body: string, clientId?: string|null, tab?: string }) => void,
 *   onBackButton?: () => boolean,
 * }} opts
 */
export async function initNativeBridge({ store, onOpenTarget, onForegroundMessage, onBackButton, onSharedLink, onPermissionChange } = {}) {
  if (initialized) return;
  initialized = true;

  await checkNotificationPermission();
  if (typeof onPermissionChange === 'function') {
    try {
      onPermissionChange(permissionState, 'unknown');
    } catch {
      // Keep boot resilient
    }
  }

  if (!isNativeApp()) return;

  // Sync native status & nav bars to the active CRM visual style (e.g. deep sage for Pocket Planner)
  try {
    const meta = getCrmStyleMeta(loadCrmStyle());
    applyCrmStyle(meta.key);
    await StatusBar.setStyle({ style: meta.lightTopIcons ? Style.Light : Style.Dark });
  } catch {
    // Ignore on unsupported webviews
  }

  await ensureChannels();

  // Tapping a scheduled local notification (or one of its Text / Call / Snooze 3d actions)
  try {
    await LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
      const extra = event?.notification?.extra || {};
      const actionId = event?.actionId || 'tap';
      if (typeof onOpenTarget === 'function') {
        onOpenTarget({ clientId: extra.clientId || null, tab: extra.tab || 'today', actionId });
      }
    });
  } catch {
    // Ignore listener error
  }

  // Android ACTION_SEND share target (cold launch + warm resume)
  if (typeof onSharedLink === 'function' && typeof window !== 'undefined') {
    const deliverShare = (raw) => {
      if (!raw) return;
      try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (parsed && (parsed.text || parsed.subject)) {
          onSharedLink({ text: String(parsed.text || ''), subject: String(parsed.subject || '') });
        }
      } catch {
        // Ignore malformed share payload
      }
    };
    window.addEventListener('homewardShare', (ev) => {
      try {
        const pending = window.HomewardShare?.consumePendingShare?.();
        deliverShare(pending || ev?.detail);
      } catch {
        deliverShare(ev?.detail);
      }
    });
    try {
      const initial = window.HomewardShare?.consumePendingShare?.();
      if (initial) setTimeout(() => deliverShare(initial), 350);
    } catch {
      // Ignore if native share bridge unavailable
    }
  }

  // FCM remote push listeners (only attached when google-services.json is bundled)
  if (FCM_ENABLED) {
    try {
      await PushNotifications.addListener('registration', (token) => {
        if (token?.value) {
          fcmToken = token.value;
          fcmError = null;
          store?.registerPushToken?.(token.value, getNativePlatform());
        }
      });

      await PushNotifications.addListener('registrationError', (err) => {
        fcmError = err?.error || 'Push registration unavailable';
      });

      await PushNotifications.addListener('pushNotificationReceived', (notification) => {
        const title = notification?.title || 'Homeward';
        const body = notification?.body || '';
        const data = notification?.data || {};
        if (typeof onForegroundMessage === 'function') {
          onForegroundMessage({
            title,
            body,
            clientId: data.clientId || null,
            tab: data.tab || 'today',
          });
        }
      });

      await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
        const data = action?.notification?.data || {};
        if (typeof onOpenTarget === 'function') {
          onOpenTarget({ clientId: data.clientId || null, tab: data.tab || 'today' });
        }
      });
    } catch {
      // Safe fallback
    }
  }

  // Hardware Android Back button: close dialogs / return to Today instead of quitting immediately
  try {
    await CapApp.addListener('backButton', () => {
      const handled = typeof onBackButton === 'function' ? onBackButton() : false;
      if (!handled) {
        CapApp.minimizeApp().catch(() => {});
      }
    });

    // Silently pull fresh cloud changes, re-check notification permission & refresh reminders on foreground resume
    await CapApp.addListener('appStateChange', async ({ isActive }) => {
      if (isActive && store) {
        store.syncFromSupabase?.({ silent: true, minIntervalMs: 10_000 });
        const prevPerm = permissionState;
        const nextPerm = await checkNotificationPermission();
        if (nextPerm === 'granted' && prevPerm !== 'granted' && FCM_ENABLED) {
          await tryRegisterFcm({
            onToken: (tok) => store?.registerPushToken?.(tok, getNativePlatform()),
          });
        }
        scheduleSyncFromState(store.getState(), { immediate: nextPerm !== prevPerm });
        if (nextPerm !== prevPerm && typeof onPermissionChange === 'function') {
          try {
            onPermissionChange(nextPerm, prevPerm);
          } catch {
            // Keep resume resilient
          }
        }
      }
    });
  } catch {
    // Ignore
  }

  // Wait briefly for initial UI render before requesting Android 13+ notification permission & scheduling
  const prefs = normalizeNotificationPrefs(store?.getState?.()?.notification_prefs);
  if (prefs.push_enabled) {
    setTimeout(async () => {
      try {
        const prevPerm = permissionState;
        if (permissionState === 'prompt') {
          await requestNotificationPermission({
            onToken: (tok) => store?.registerPushToken?.(tok, getNativePlatform()),
          });
        } else if (permissionState === 'granted' && FCM_ENABLED) {
          await tryRegisterFcm({
            onToken: (tok) => store?.registerPushToken?.(tok, getNativePlatform()),
          });
        }
        if (store) scheduleSyncFromState(store.getState(), { immediate: true });
        if (permissionState !== prevPerm && typeof onPermissionChange === 'function') {
          onPermissionChange(permissionState, prevPerm);
        }
      } catch {
        // Keep app launch resilient
      }
    }, 1200);
  }
}

/** Sync any already-captured FCM token after a user signs into Supabase. */
export function syncRegisteredTokenWithStore(store) {
  if (fcmToken && store?.registerPushToken) {
    store.registerPushToken(fcmToken, getNativePlatform());
  }
}
