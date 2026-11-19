# Homeward Android APK & Push Notifications

Homeward packages cleanly as a native Android APK via Capacitor 7 (`android/`), keeping the public marketing website (`dist/index.html`) untouched while booting the APK directly into Homeward (`dist-app/index.html`).

---

## 1. Notification Toggles & Copy

Open **Mode / Settings** (`⚙`) inside Homeward to configure all notification toggles and the daily reminder time:

- **Push notifications** (master switch)
- **Follow-up reminders** *(on by default)* — alerts Amberly who is due or overdue and explicitly states how long it has been since she last reached out (for example: `Reach out to Sarah Jenkins` · `17 days since you last reached out · 3d overdue`). Tapping the notification opens straight to that client's profile.
- **New leads** *(on by default)* — website inquiries not yet contacted.
- **Key dates** *(on by default)* — birthdays, closing anniversaries, and custom dates on both the advance reminder day and day-of.
- **Listing alerts** *(on by default)* — status updates from synced listings.
- **Daily reminder time** — defaults to `08:00` local time.
- **Test** button — fires a real sample follow-up notification in 2 seconds on Android (or a browser preview on web).

---

## 2. Two-Layer Delivery Architecture

1. **On-Device Scheduled Notifications (`@capacitor/local-notifications`) — works immediately with zero Firebase setup**
   - Every time CRM data, follow-ups, contact logs, key dates, or toggles change, Homeward schedules the next 14 days of Android alarms natively across 4 notification channels (`homeward_followups`, `homeward_leads`, `homeward_key_dates`, `homeward_listings`).
   - Works offline and survives phone reboots (`RECEIVE_BOOT_COMPLETED`).
   - Archived and snoozed clients are automatically excluded.

2. **Remote Push Notifications via FCM (`@capacitor/push-notifications` + Netlify Functions)**
   - Delivers real-time pushes even when the app is completely closed (instant **New website leads**, **Listing status alerts**, and hourly server-checked **Daily follow-up digests** via `netlify/functions/push-reminders-cron.mjs` + `netlify/functions/push-webhook.mjs`).
   - `android/app/build.gradle` automatically enables the `com.google.gms.google-services` plugin only when `android/app/google-services.json` is present, so APK builds succeed immediately before Firebase is linked.

---

## 3. Building & Installing the APK

### Quick Build (Sideloadable Debug APK)
1. *(Optional, for cloud Supabase login inside the APK)* Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_CRM_OWNER_SLUG`, and `VITE_CRM_SITE_URL`.
2. Build the APK:
   ```bash
   npm run build:apk
   ```
   Output: `dist-apk/Homeward-debug.apk`
3. Install on an Android phone:
   - **USB (`adb`)**: `adb install -r dist-apk/Homeward-debug.apk`
   - **Direct**: transfer `Homeward-debug.apk` to the phone and tap to install (allow "Install unknown apps" once).

---

## 4. Enabling Remote FCM Push (Optional, When Ready)

1. **Apply the SQL migration (manual, never auto-run)**:
   - Review and run [`supabase/migrations/20261110000000_homeward_push_notifications.sql`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/supabase/migrations/20261110000000_homeward_push_notifications.sql) in Supabase SQL Editor (or use the regenerated fresh bundle `supabase/bundles/homeward_v2_fresh.sql`).
   - Adds `crm.push_tokens` (strict owner RLS, zero `anon` grants) and per-type push toggle columns on `crm.notification_prefs`. Never touches `public` or `private` Hearth tables.
2. **Add Firebase Android config**:
   - Create a Firebase project (or use an existing one), add an Android app with package name **`com.amberlyplyler.crm`**, download `google-services.json`, and place it at `android/app/google-services.json` (gitignored).
   - Rebuild the APK with `npm run build:apk`.
3. **Configure Netlify environment variables** (for remote cron & webhook delivery):
   - `SUPABASE_URL` (or `VITE_SUPABASE_URL`)
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `FIREBASE_SERVICE_ACCOUNT_JSON` (Firebase Project Settings -> Service accounts -> Generate new private key; paste JSON or base64-encoded JSON)
   - `PUSH_WEBHOOK_SECRET` (random shared secret for `/.netlify/functions/push-webhook`)
4. *(Optional, for instant new-lead pushes)* In Supabase Dashboard -> Database -> Webhooks, create a webhook on `crm.clients` (`INSERT`) pointing to `https://<your-site>/.netlify/functions/push-webhook` with header `x-push-webhook-secret: <PUSH_WEBHOOK_SECRET>`.

---

## 5. Self-Hosted Over-The-Air (OTA) Updates

Homeward uses **`@capgo/capacitor-updater`** in pure self-hosted mode (`autoUpdate: false`, zero Capgo cloud account required):

- **Every `npm run build` (including Netlify deploys)** automatically zips `dist-app/` into `dist/ota/homeward-<version>.zip` and writes `dist/ota/manifest.json` (served with `Cache-Control: no-cache` and CORS headers via `public/_headers`).
- **On launch & foreground resume**, the Android APK checks `https://homewardcrm.netlify.app/ota/manifest.json` (throttled to every 15 minutes, or on demand via **Mode -> Check updates**).
- **Safe delivery & automatic rollback**:
  - Newer bundles download silently in the background and queue via `CapacitorUpdater.next()` (applied on next restart, or immediately if Amberly taps **Restart** on the toast / settings button).
  - Homeward calls `CapacitorUpdater.notifyAppReady()` immediately on boot; if a broken bundle ever fails to start, Capgo automatically rolls back to the last working bundle.
  - Only **native Android plugin changes** (adding/upgrading Capacitor plugins or changing `AndroidManifest.xml`) require reinstalling a new APK; all UI, CRM logic, CSS, and icon updates ship automatically over the air on your next Netlify deploy!

