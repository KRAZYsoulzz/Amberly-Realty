# Amberly CRM — Concepts Brief (`egm-brainstorm-2`)

* **Author:** Antigravity (Pair Programming with Gage Ewalt for Amberly Plyler)
* **Date:** 2026-11-03
* **Status:** Approved Concept Brief (Synthesized from 6-Lens Goldfish Brainstorm)
* **Target Design Specification:** [`docs/crm-design.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/docs/crm-design.md)

---

## 1. Overview

**Amberly CRM** is a mobile-first, installable Progressive Web Application (PWA) client relationship manager built for Texas Real Estate Salesperson Amberly Plyler (Century 21 Judge Fite Company, Weatherford / Parker County, TX). It lives alongside her existing static marketing website (`amberly-realty-2026`, built with Vite and vanilla JavaScript) at a private, login-protected entry point (`/crm` via [`crm.html`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/crm.html)).

Amberly works primarily from her Android phone between property showings in Weatherford, Aledo, Horseshoe Bend, Benbrook, and across Parker County, while also reviewing her pipeline on her desktop computer. Amberly CRM gives her a warm, cute, cozy, and tactile workspace—art-directed under the original theme **"Parker County Porchlight"**—that makes logging calls, tracking showings, remembering birthdays and closing anniversaries, and following up with leads effortless in one or two thumb taps, while remaining polished enough to open directly in front of a buyer or seller client.

---

## 2. Multi-Lens Goldfish Brainstorm Analysis

Six fresh-context Goldfish subagents (`egm-design`, `egm-codebase-details`, `egm-zoom-out`, `egm-comprehension`, `egm-implementation-readiness`, and `egm-structural`) stress-tested the concept across architecture, security, codebase integration, UX ergonomics, and maintainability. Their synthesized findings and resolutions are:

### 2.1 Shared Supabase Project Walled-Off `crm` Schema & Public Lead Deduplication Security (`egm-design`, `egm-zoom-out`, `User Architecture Mandate`)
* **Challenge**: Amberly CRM shares the existing Hearth Supabase project (`https://esptevwgjgfvwdxwesgs.supabase.co`), which must remain 100% walled off: every CRM table, view, function, and policy must reside in a dedicated `crm` schema (never `public`), CRM code and migrations must never read or modify any Hearth tables (`public.*` or `private.*`), CRM users must be unable to access any Hearth data, and Hearth users must be unable to access any CRM data. Additionally, public website visitors submitting inquiry forms on [`contact.html`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/contact.html) or listing detail pages (`/listings/<slug>/index.html`) use the anonymous Supabase client (`anon` key) and must never be able to read or overwrite existing client records.
* **Resolution**:
  1. **Dedicated `crm` Schema (`CREATE SCHEMA IF NOT EXISTS crm;`)**: Every table (`crm.owners`, `crm.clients`, `crm.notes`, `crm.contact_logs`, `crm.key_dates`, `crm.showings`, `crm.notification_prefs`, `crm.reminder_queue`), view (`crm.due_reminders_v`), function (`crm.normalize_us_phone`, `crm.is_crm_owner`, `crm.register_crm_owner`, `crm.set_updated_at`, `crm.sync_client_last_contacted`, `crm.capture_website_lead`), and RLS policy is created strictly inside the `crm` schema—never in `public`. All PostgREST requests from the browser send `Accept-Profile: crm` and `Content-Profile: crm`.
  2. **Two-Way Isolation Between CRM Users & Hearth Data**:
     * A dedicated PostgreSQL role `crm_authenticated` (`NOLOGIN NOINHERIT`) is granted `USAGE` **only** on schema `crm` and zero privileges on `public` or `private`. `crm.register_crm_owner(p_email)` registers Amberly in `crm.owners` and sets her `auth.users.role = 'crm_authenticated'`, making it impossible at the PostgreSQL permission layer for a CRM user's JWT to query or invoke any Hearth table or function in `public` or `private`—without ever reading or modifying any Hearth table.
     * Conversely, every RLS policy in `crm.*` enforces `crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL)`, preventing any Hearth user (`authenticated` role not in `crm.owners`) or `anon` user from reading or modifying any CRM data.
  3. **Append-Only `SECURITY DEFINER` RPC (`crm.capture_website_lead`)**: Public forms invoke `crm.capture_website_lead` via PostgREST (`Content-Profile: crm`), which normalizes the incoming email (`lower(trim(email))`) and phone number (`crm.normalize_us_phone`), searches `crm.clients` for an existing client matching `email_norm` OR `phone_norm`, and performs an **append-only merge**:
     * If matched: Preserves the client's existing `stage`, `full_name`, and preferences; backfills `email` or `phone` only if previously null; appends the source tag (e.g., `7101 Horseshoe Bend Trail` or `Contact Page`); records a timestamped inquiry note (`crm.notes`) and inbound contact log (`crm.contact_logs` with `channel = 'inquiry'`); sets `has_unread_lead = true` and `last_lead_inquiry_at = now()`; and returns a constant `{ "ok": true }` payload so no PII is ever leaked to the caller.
     * If not matched: Inserts a new client into `crm.clients` at stage `lead` with `has_unread_lead = true`, tagged with the source page/listing and timestamp.
  4. **Synchronous Local Store Bridge for Demo/Offline Testing**: Because `contact.html`, `/listings/<slug>/index.html`, and `crm.html` share the same origin, public form submissions also run the deterministic deduplication and lead-insertion logic against the local storage key (`amberly_crm_v1`) synchronously *before* triggering `window.location.href = mailtoUrl`, and broadcast via `BroadcastChannel('amberly_crm_channel')` and `storage` events so leads submitted on the site appear immediately inside `/crm` during local/demo testing.

### 2.2 Codebase Integration & Bundle Isolation (`egm-codebase-details`, `egm-structural`)
* **Challenge**: [`src/js/main.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/main.js) imports [`src/js/floorplan3d.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/floorplan3d.js) (which bundles `three` at ~500 KB) and [`src/css/pages.css`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/css/pages.css). Meanwhile, [`scripts/build-listings.mjs`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/scripts/build-listings.mjs) currently generates static `tel:` and `mailto:` links in `<aside class="showing-card">` on listing detail pages rather than an interactive inquiry form.
* **Resolution**:
  1. **Dedicated MPA Entry Point**: Register `crm: resolve(__dirname, 'crm.html')` in [`vite.config.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/vite.config.js). Bootstrap the CRM via an isolated module tree (`src/js/crm/crm-app.js` and `src/css/crm.css`) that shares only font packages (`@fontsource/fraunces`, `@fontsource/plus-jakarta-sans`, `@fontsource/jetbrains-mono`), base CSS reset, and `src/data/listings.json`. Zero Three.js bytes load on `/crm`, and zero CRM bytes load on public pages.
  2. **Listing Detail Inquiry Form Integration**: Update [`scripts/build-listings.mjs`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/scripts/build-listings.mjs) and [`src/js/contact.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/contact.js) so every generated `/listings/<slug>/index.html` page includes a compact inline "Ask Amberly / Request a Showing" inquiry form pre-bound to that listing's `id`, `slug`, and `address`, automatically creating/deduplicating a tagged lead in the CRM on submission.

### 2.3 Timezone-Safe Calendar Math in `America/Chicago` (`egm-design`, `egm-comprehension`, `egm-implementation-readiness`)
* **Challenge**: Parsing date-only strings (`YYYY-MM-DD`) via `new Date("2026-11-03")` evaluates as UTC midnight, which is 6:00 PM / 7:00 PM the previous day in Weatherford, TX (`America/Chicago`), shifting birthdays, closing anniversaries, and showing dates backward by one day. Furthermore, computing follow-up intervals using raw millisecond timestamps instead of local calendar days causes morning dashboard checks to miss leads contacted in the afternoon N days prior.
* **Resolution**:
  1. All calendar dates (`YYYY-MM-DD`) are parsed into local year/month/day components and compared using UTC-normalized calendar day counts anchored to `America/Chicago` (`Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' })`).
  2. Follow-up status compares local calendar days elapsed since `last_contacted_at` against `check_in_interval_days`:
     * Brand-new leads with `last_contacted_at === null` and `stage === 'Lead'` surface at the top of the Today Dashboard as **`New Lead — Say Hi 👋`** (Due Today).
     * `daysElapsed > check_in_interval_days` → **Overdue** (sorted most overdue first).
     * `daysElapsed === check_in_interval_days` → **Due Today**.
  3. Annual recurring key dates (`birthday`, `closing_anniversary`) use a leap-year-safe next-occurrence calculator (clamping `Feb 29` to `Feb 28` in non-leap years and wrapping `Dec` → `Jan` across year boundaries).

### 2.4 One-Tap Call/Text/Email Auto-Logging & Showing Tracker Resilience (`egm-comprehension`, `egm-design`, `egm-codebase-details`)
* **Challenge**: Tapping `tel:` or `sms:` on Android hands focus to the OS dialer/messaging app; the browser cannot know if the call connected or went to voicemail. Also, when listings sell and are pruned from `src/data/listings.json` by `scripts/sync-listings.mjs`, showings referencing only a `listing_id` would lose property details.
* **Resolution**:
  1. **Synchronous Optimistic Auto-Log + Quick Outcome Bar**: Tapping any one-tap **Call**, **Text**, or **Email** button synchronously logs the contact (updating `last_contacted_at` immediately before the OS protocol handoff) and displays a warm, non-blocking action bar: *"Logged call to Sarah 👋 — Outcome: [Connected] [Left Voicemail] [Scheduled Showing] [Undo]"* so Amberly can refine the outcome or undo an accidental tap in a single tap upon returning.
  2. **Listing Snapshot + Live Link**: When logging a showing for one of Amberly's listings from `src/data/listings.json`, the showing record stores `listing_id` AND a snapshot of `{ slug, mlsNumber, address, city, priceFormatted, thumbUrl, showingInstructions }`. If the listing is active in `listings.json`, it links directly to `/listings/<slug>/` and displays decoded showing instructions; if later sold/delisted, the snapshot remains intact. Any custom off-market or other-broker address can also be entered freely.

### 2.5 Distinct "Parker County Porchlight" Personality vs. Hearth (`User Design Mandate`)
* **Challenge**: The CRM must feel "cute", warm, cozy, and original—tied to Amberly's Parker County brand—while strictly avoiding any reuse of Hearth's color hex values (`#e07a4c`, `#3c2a22`, `#fff6ec`, `#ffcf70`, `#6eae78`, `#d7ecf8`), Nunito font, pixel/Pip avatars, or components.
* **Resolution**:
  * **Original Art Direction ("Parker County Porchlight")**:
    * **Palette**: Sunlit Buttermilk Linen (`#FAF6F0`), Warm Magnolia Card (`#FFFFFF`), Pecan Oat Secondary (`#F1EAE0`), Toasted Almond Border (`#DFD5C7`), Deep Mesquite Ink (`#1E1916`), Warm Cedar Bark Muted Ink (`#5C5046`), Brazos Sage-Pine Brand Primary (`#234233`), Wildflower Coral-Clay Accent (`#BF4E28`), Texas Honey Marigold (`#C98A1C`), Bluebonnet Slate (`#4A628A`), and Plum Wine (`#7D3C55`). Every text/background pairing meets WCAG 2.1 AA contrast.
    * **Typography**: Expressive soft-serif headings (`Fraunces`), clean readable UI body (`Plus Jakarta Sans`), and tabular monospace numbers/dates (`JetBrains Mono`).
    * **Original Illustrations & Micro-Animations**: Hand-crafted SVG line-and-wash illustrations (a sunlit front porch rocking chair, a brass house key with a Texas bluebonnet sprig, a cozy mailbox with a letter, and a celebratory woven wreath), gentle physics confetti when a client moves to `Closed` (respecting `prefers-reduced-motion`), and warm, conversational copy (*"Time to say hi to Sarah 👋"*, *"All caught up! Grab a sweet tea 🧋"*).
    * **Client-Safe Mode**: A one-tap **"Client View (Hide Private Notes)"** toggle in the header so Amberly can hand her phone to a client during a showing without exposing private notes or internal tags.

---

## 3. Goals vs. Non-Goals

### 3.1 In-Scope Goals
* **Auto-Add & Deduplicate Website Leads**: Capture inquiries from `contact.html` and `/listings/<slug>/index.html` with source page/listing tags and timestamps, deduplicated by normalized email or 10-digit phone.
* **Full 6-Stage Pipeline**: `Lead` → `Touring` → `Offer` → `Under Contract` → `Closed` + `Lost / Archived` (with desktop drag-and-drop Kanban, mobile tap/swipe stage selector, stage counts, and `Closed` confetti celebration).
* **Complete Client Profile**: Contact info, buyer/seller preferences (areas, min/max price, beds/baths, home type, must-haves), stage, tags, check-in interval, and `"Last contacted X days ago"` visible everywhere.
* **Timestamped Notes with Voice-to-Text**: Quick-add notes per client with browser Web Speech API (`SpeechRecognition`) microphone dictation and graceful fallback.
* **Call / Contact Log with One-Tap Auto-Logging**: Log every call, text, email, or meeting with date and outcome; one-tap `tel:`, `sms:`, and `mailto:` links auto-log immediately with quick-outcome refinement and undo.
* **Follow-Up Reminders**: Configurable per-client check-in interval (e.g., 7, 14, 30, 60, 90 days); overdue clients rise to the top in a dedicated "Due Today / Overdue" view; schema extensible for daily email/SMS digests and Web Push.
* **Key Dates & Advance Reminders**: Birthdays, closing anniversaries, contract option deadlines, and custom dates with configurable advance reminder windows.
* **Showing Tracker Linked to `src/data/listings.json`**: Log toured homes per client with date, star/heart rating, interest level, and feedback; link directly to Amberly's synced listings (`src/data/listings.json`) when applicable or accept any custom address.
* **Today Dashboard & Instant Search/Filter**: Unified morning command center (overdue follow-ups, due today, upcoming key dates, new website leads) plus instant search and multi-filter by stage, tag, area, price range, or overdue status.
* **Supabase Backend Migrations (`crm` Schema) + Seeded Demo Mode**: Complete SQL migration (`supabase/migrations/20261103000000_amberly_crm.sql`) in a dedicated `crm` schema (never `public`) with Auth, `crm_authenticated` role isolation, Postgres tables, RLS policies, and `crm.capture_website_lead` RPC (written as migration files, never executed against a live project), paired with an instant Local Demo Mode seeded with clearly marked `[DEMO]` records and one-click **"Wipe Demo Data"** / **"Reset Demo Data"** controls.
* **Installable PWA & Capacitor-Ready Structure**: Scoped web manifest (`public/crm-manifest.webmanifest`), custom app icons and splash screen, service worker (`public/crm-sw.js`), and `capacitor.config.json`.

### 3.2 Out-of-Scope Non-Goals
* **No Live Supabase Deployment Execution**: Migrations are authored as files for owner review; no live remote database mutations are executed by the build agent.
* **Never Read or Modify Hearth Tables**: All CRM tables, views, functions, and policies live exclusively in the `crm` schema (`CREATE SCHEMA IF NOT EXISTS crm;`). Zero Hearth tables (`public.*` or `private.*`) are ever read or modified, and CRM users are blocked from accessing Hearth data.
* **No Public Exposure of Client Data**: No CRM routes, client lists, or PII are ever exposed on the public marketing pages or indexed by search engines (`<meta name="robots" content="noindex, nofollow">`).
* **No Live Third-Party Email/SMS Gateway Sending in v1**: Reminders are in-app in v1, with database tables and service worker hooks structured so daily email/SMS digests and Web Push notifications can be wired later without schema changes.
* **No Reuse of Hearth Assets**: Zero colors, fonts, avatars, illustrations, or code components from Hearth may be reused.

---

## 4. Alternatives Weighed

### 4.1 Alternative A: React / Tailwind / Next.js Sub-Application for `/crm` (Rejected)
* **Pros**: Component state libraries and third-party Kanban packages available on npm.
* **Cons**: Introduces a second build toolchain and framework runtime (~150 KB+) into a repository purposefully standardized on fast, zero-framework Vite + vanilla JavaScript ES modules.
* **Reason for Rejection**: Violates the Simplicity First Principle and repo consistency. A clean 3-layer vanilla JS architecture (`storage.js` → modular DOM views) with native `<dialog>`, HTML5 Drag-and-Drop, and touch stage sheets delivers sub-25 KB gzipped performance and zero framework churn.

### 4.2 Alternative B: 7+ Separate Normalized Relational Tables Without Unified Client Store (Rejected)
* **Pros**: Strict 3NF relational separation for every tag and preference array.
* **Cons**: Multiplies network round-trips, RLS policy joins, and client-side reconciliation complexity for a solo-agent CRM (<1,000 clients).
* **Reason for Rejection**: Using relational tables in schema `crm` (`crm.clients` with `TEXT[]` tags/areas/must-haves, `crm.notes`, `crm.contact_logs`, `crm.key_dates`, `crm.showings`, `crm.notification_prefs`, `crm.reminder_queue`, and `crm.owners`) hydrated into a single in-memory client store provides both relational integrity in Supabase and `<1ms` filtering on mobile.

### 4.3 Alternative C: Direct Anonymous Table Inserts for Website Lead Capture (Rejected)
* **Pros**: Avoids writing a custom Postgres function.
* **Cons**: Cannot deduplicate by existing email or phone without granting `anon` `SELECT` permissions on `crm.clients`, which would expose all client PII publicly.
* **Resolution**: Rejected on security grounds in favor of a `SECURITY DEFINER` Postgres RPC (`crm.capture_website_lead`) that deduplicates server-side and returns a constant `{ "ok": true }`.

---

## 5. Key Decisions & Staging for `egm-draft` (`docs/crm-design.md`)

1. **Entry Point & Routing**: `crm.html` registered in [`vite.config.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/vite.config.js) with clean URL support (`/crm` and `/crm.html`), isolated scripts under `src/js/crm/`, and styles under `src/css/crm.css`.
2. **Auth & Demo Mode UX**: Private login gate supporting Supabase Email/Password & Magic Link authentication when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are configured, plus a prominent **"Explore Interactive Demo Mode"** button (and automatic Demo Mode fallback when env vars are absent) with a clear top bar offering **Wipe Demo Data** and **Reset Demo Data**.
3. **Proceed to `egm-draft`**: Draft the full specification at [`docs/crm-design.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/docs/crm-design.md) and subject it to a 6-reviewer `egm-review-loop` until zero blockers remain.
