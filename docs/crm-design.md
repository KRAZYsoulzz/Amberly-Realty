# Technical Design Document: Amberly CRM ("Parker County Porchlight")

* **Document:** [`docs/crm-design.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/docs/crm-design.md)
* **Upstream Concept Brief:** [`docs/crm-concepts-brief.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/docs/crm-concepts-brief.md)
* **Parent Site Specification:** [`docs/design.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/docs/design.md) & [`docs/sync-design.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/docs/sync-design.md)
* **Review & Resolution Log:** [`docs/crm-design-review.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/docs/crm-design-review.md) & [`docs/crm-design-review-resolution.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/docs/crm-design-review-resolution.md)
* **Author:** Antigravity (Pair Programming with Gage Ewalt for Amberly Plyler)
* **Date:** 2026-11-03
* **Status:** Approved & Remediated Post-Swarm Review

---

## 1. Overview & Problem Statement

### 1.1 Overview

**Amberly CRM** is a custom, mobile-first Client Relationship Management (CRM) Progressive Web Application (PWA) designed for Amberly Plyler, a licensed Texas Real Estate Salesperson (Texas Real Estate Commission [TREC] License `0844490`) with Century 21 (C21) Judge Fite Company in Weatherford, Parker County, Texas. Built directly alongside her existing static Multi-Page Application (MPA) marketing website (`amberly-realty-2026`, powered by Vite and vanilla JavaScript ECMAScript [ES] modules), Amberly CRM resides at a private, login-protected entry route (`/crm` / [`crm.html`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/crm.html)).

Amberly conducts most of her client follow-ups, showing notes, and pipeline updates from her Android smartphone while parked in driveways between property tours across Weatherford, Aledo, Horseshoe Bend, Brock, Springtown, Benbrook, and Mineral Wells, supplemented by planning sessions on her desktop computer. Amberly CRM delivers an original, warm, cute, and cozy visual design—**"Parker County Porchlight"**—that pairs rounded tactile cards, friendly conversational copy (*"Time to say hi to Sarah 👋"*), custom Scalable Vector Graphics (SVG) empty-state illustrations, and gentle celebratory micro-animations (such as a warm confetti burst when a client reaches `Closed`) with pipeline tracking, showing logs, and a client-safe display mode suitable for viewing alongside a buyer or seller client.

### 1.2 The Problem

Independent real estate agents encounter User Experience (UX) and operational friction with traditional enterprise real estate CRMs and spreadsheet trackers:
1. **Multi-Step Mobile Navigation Between Showings**: Franchise CRMs are desktop-first portals requiring multi-menu navigation to log a phone call, dictate a quick note after a tour, or check when a buyer was last contacted.
2. **Disconnected Website Inquiries**: When a prospective buyer or seller submits an inquiry on [`contact.html`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/contact.html) or requests a showing on a listing detail page (`/listings/<slug>/index.html`), the inquiry only generates an email—requiring manual data entry into a contact list and risking duplicate records if the client has inquired previously.
3. **Missed Check-Ins & Key Dates**: Without per-client check-in intervals (for example, every 7–14 days for active buyers or 60–90 days for past clients) and automated surfacing of overdue follow-ups, birthdays, and closing anniversaries, client relationships can go uncontacted.
4. **Fragmented Showing Feedback**: Agents tour multiple Multiple Listing Service (MLS) properties with a buyer—both the agent's own active listings in [`src/data/listings.json`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/data/listings.json) and third-party listings across North Texas Real Estate Information Systems (NTREIS)—with no unified log to record which homes a client toured, the date, their rating, and their feedback.
5. **Generic Enterprise Interfaces**: Standard CRM interfaces use cold corporate styling rather than a warm, personal workspace aligned with Amberly's caregiver-rooted brand identity.

### 1.3 Goals & Non-Goals

#### 1.3.1 In-Scope Goals
1. **Original "Parker County Porchlight" Art Direction**: Deliver a warm, cute, cozy, and client-safe visual identity with verified Web Content Accessibility Guidelines (WCAG) 2.1 AA contrast, rounded friendly cards, custom SVG empty-state illustrations, gentle `Closed`-stage confetti, and friendly copy—without reusing any colors, fonts, avatars, illustrations, or components from Hearth (an external household-organizer reference project in the developer's scratch workspace).
2. **Automated Website Lead Capture & Deduplication**: Automatically create or merge CRM leads when visitors submit inquiries on [`contact.html`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/contact.html) or listing detail pages (`/listings/<slug>/index.html`), tagging each lead with the source page/listing and International Organization for Standardization (ISO) timestamp and deduplicating deterministically by normalized email or 10-digit US phone number.
3. **Full 6-Stage Real Estate Pipeline**: Support `Lead` → `Touring` → `Offer` → `Under Contract` → `Closed`, plus `Lost / Archived`, with stage counts, desktop drag-and-drop Kanban columns, and mobile-first 1-tap/swipe stage transitions.
4. **Complete Client Profiles & Buyer/Seller Preferences**: Track contact details, preferred areas, min/max price range, bedrooms/bathrooms, home type, must-haves, stage, custom tags, check-in interval, and a `"Last contacted X days ago"` indicator on every client card, pipeline card, Today card, and profile header.
5. **Timestamped Notes with Voice-to-Text**: Provide note creation per client with browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) microphone dictation and fallback handling.
6. **One-Tap Call/Text/Email Auto-Logging**: Log every call, text, email, or meeting with date and outcome; wire `tel:`, `sms:`, and `mailto:` links to automatically log the contact, reset the check-in timer, and display a non-blocking quick-outcome / undo bar.
7. **Follow-Up Reminders & Key Dates**: Compute per-client check-in intervals (`check_in_interval_days`) in Texas local calendar time (`America/Chicago`), surface overdue and due-today clients at the top, and track birthdays, closing anniversaries, and custom dates with advance reminders.
8. **Showing Tracker Linked to Synced Listings**: Track toured homes per client with date, rating (1–5), interest level, and feedback—linking directly to Amberly's synced properties in [`src/data/listings.json`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/data/listings.json) when applicable or accepting any custom street/MLS address.
9. **Today Dashboard & Multi-Facet Search/Filter**: Provide a morning Today view (who to contact, overdue follow-ups, upcoming key dates, new website leads) and instant search/filtering by stage, tag, area, price range, or overdue status.
10. **Walled-Off `crm` Schema in the Shared Hearth Supabase Project + Seeded Local Demo Mode**: Supply Postgres Data Definition Language (DDL) migrations with Row-Level Security (RLS) under [`supabase/migrations/20261103000000_amberly_crm.sql`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/supabase/migrations/20261103000000_amberly_crm.sql) (never executed against a live remote project during build) that place every CRM table, view, function, and policy inside a separate `crm` schema (never `public`), never read or modify any Hearth tables (`public.*` or `private.*`), and prevent CRM users (`crm_authenticated` role) from accessing any Hearth data while preventing Hearth users from accessing any CRM data. Pair this with an interactive Demo Mode seeded with clearly marked `[DEMO]` records and one-tap **Wipe Demo Data** and **Reset Demo Data** controls.
11. **Installable Android PWA & Capacitor Readiness**: Ship with a scoped web manifest ([`public/crm-manifest.webmanifest`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/crm-manifest.webmanifest)), custom app icons, splash screen, offline-capable Service Worker ([`public/crm-sw.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/crm-sw.js)), and [`capacitor.config.json`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/capacitor.config.json) for Android Package Kit (APK) wrapping.

#### 1.3.2 Out-of-Scope Non-Goals
1. **No Live Remote Database Execution**: SQL migrations are written as local files in `supabase/migrations/` for owner inspection; the build never runs migrations against a live Supabase project.
2. **Zero Access to or Modification of Hearth Tables (`public.*` / `private.*`)**: Every CRM object lives strictly in the `crm` schema; zero Hearth tables are ever read or modified, and CRM users are walled off from Hearth schemas at the PostgreSQL role and PostgREST profile level.
3. **No Public Exposure of Client Personally Identifiable Information (PII)**: Client records are never rendered on public marketing routes or indexed by search engines.
4. **No Live External Email/SMS Cron Sending in v1**: Reminders operate in-app for v1, while database schemas and Service Worker listeners are structured so daily email/SMS digests and Web Push notifications can be enabled later without schema changes.
5. **No Reuse of Hearth Design Elements**: Zero hex colors, fonts, avatars, illustrations, or User Interface (UI) components from the external Hearth reference project are used.

---

## 2. Critical User Journeys (CUJs)

### 2.1 CUJ-1: Between-Showings Mobile Triage & One-Tap Call Auto-Logging (390px Android)
* **Given**: Amberly opens her installed **Amberly CRM** PWA on her Android phone (`390px` viewport) in the parking lot after a showing. She is authenticated (or in seeded Demo Mode) and lands on the **Today** tab.
* **When**: She sees *"Time to say hi to Sarah Jenkins 👋 — Overdue by 3 days (Last contacted 17 days ago)"* at the top of her **Due Today & Overdue** list and taps the **Call `(682) 555-0142`** button on Sarah's card.
* **Then**:
  1. Before handing off to the Android `tel:` dialer, the CRM synchronously logs an outbound `call` entry in Sarah's contact log with timestamp `now()`, updates Sarah's `last_contacted_at` to `now()`, and updates her badge to `"Last contacted today"`.
  2. A non-blocking bottom quick-outcome bar appears when Amberly returns to the app: *"Logged call with Sarah Jenkins 👋 — Outcome: [Connected] [Left Voicemail] [Scheduled Showing] [Undo]"*.
  3. Tapping **Connected** records the outcome and opens a 1-line quick note input with a microphone voice-to-text button. Tapping **Undo** removes the auto-logged entry and restores Sarah's previous `last_contacted_at` timestamp.

### 2.2 CUJ-2: Website Inquiry Auto-Add & Email/Phone Deduplication
* **Given**: A prospective buyer visits [`contact.html`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/contact.html) or the listing detail page for [`/listings/7101-horseshoe-bend-trail/`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/listings/7101-horseshoe-bend-trail/index.html) and submits an inquiry with name `"Marcus Vance"`, phone `"(817) 555-0199"`, email `"marcus.vance@example.com"`, and message *"We'd love to tour the riverfront cabin this Saturday!"*.
* **When**: The visitor clicks **Send Inquiry to Amberly** (or **Send via Email Client** / **Copy Inquiry**).
* **Then**:
  1. The lead capture bridge ([`src/js/crm/lead-bridge.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/lead-bridge.js)) normalizes the email (`marcus.vance@example.com`) and phone (`8175550199`) and checks for an existing client matching either normalized key (via the Postgres Remote Procedure Call [RPC] `crm.capture_website_lead` with `Content-Profile: crm` in Supabase mode and synchronously via the shared `amberly_crm_v1` `localStorage` store in local/Demo mode).
  2. **If no match exists**: A new client record is created in stage `lead` with `source_page = '/listings/7101-horseshoe-bend-trail/'`, `source_listing_id = '219105104'`, tag `'7101 Horseshoe Bend Trail'`, `has_unread_lead = true`, `last_contacted_at = null` (so the lead displays `"Never contacted (New!)"` and surfaces as Due Today), and the inquiry text saved as the initial timestamped note and inbound contact log (`channel = 'inquiry'`, which does not advance `last_contacted_at`).
  3. **If a match already exists**: No duplicate client is created. Instead, the existing client's stage and preferences are preserved, any missing email/phone field is backfilled, the listing tag is appended, a new timestamped inquiry note and inbound contact log (`channel = 'inquiry'`) are added without overwriting `last_contacted_at`, and `has_unread_lead = true` is set so the client surfaces in the **New Website Leads** section on Amberly's Today Dashboard.

### 2.3 CUJ-3: Logging a Showing Linked to `src/data/listings.json` vs. Custom Address
* **Given**: Amberly opens a buyer client's profile drawer (`"Mason & Chloe Sterling"`) and switches to the **Showings** tab.
* **When**: She clicks **+ Log a Showing**, selects `"7101 Horseshoe Bend Trail ($399,900 · Weatherford)"` from the **Amberly's Active Listings** selector (populated from [`src/data/listings.json`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/data/listings.json)), picks today's date, selects `5 / 5 Hearts (Loved it 😍)`, and dictates via the mic button: *"Loved the river view and updated septic, want to bring contractor Tuesday."* She then logs a second showing using **Custom / Other MLS Address** for `"412 Oak Ridge Rd, Aledo, TX 76008"`.
* **Then**:
  1. The first showing card displays the hero thumbnail, price (`$399,900`), MLS# (`21102922`), decoded showing instructions (`"1 Hour Notice - Contact Homeowner"` with XML entity `&#X0d;` stripped), and a clickable link directly to `/listings/7101-horseshoe-bend-trail/`.
  2. The second showing card renders with the custom Aledo address, date, rating, and feedback note.
  3. If the client's stage was `'lead'`, logging a showing deterministically updates their `stage` to `'touring'` and sets `check_in_interval_days = 7` (if still at the stage default).

### 2.4 CUJ-4: Pipeline Transition to `Closed`, Confetti Celebration & Key Date Creation
* **Given**: Amberly is viewing the **Pipeline** board (drag-and-drop Kanban on `1440px` desktop or tap-pill stage switcher on `390px` mobile).
* **When**: She moves client `"Garrett & Hannah Boone"` into the **`Closed`** stage.
* **Then**:
  1. The stage badge updates to `Closed 🎉`, stage counts recalculate immediately, and a warm confetti burst animates across the screen (automatically bypassed if `prefers-reduced-motion: reduce` is active).
  2. The CRM deterministically creates an annual `closing_anniversary` key date set to today's `America/Chicago` calendar date (`label: "Closing Anniversary 🏡"`) if the client does not already have one, updates `check_in_interval_days` to `60` (if still at the previous stage default), and displays a celebratory toast: *"Woohoo! Happy Closing Day for Garrett & Hannah Boone! 🏡🎉 Closing Anniversary reminder added!"*.

### 2.5 CUJ-5: Demo Data Inspection, Wipe, and Reset
* **Given**: A reviewer or Amberly opens `/crm` in Demo Mode, which boots into the Today Dashboard with `[DEMO]`-badged clients covering every pipeline stage, overdue follow-ups, upcoming key dates, showings, notes, and new website leads, plus a **"Sign In / Mode"** button in the header that opens the **Porchlight Welcome & Login Gate `<dialog>`** (also directly accessible via `/crm.html?login=1`).
* **When**: She clicks **Wipe Demo Data** in the top Demo Mode bar (or Settings modal) and confirms.
* **Then**:
  1. All records with `is_demo: true` are removed, `demo_wiped: true` is persisted so page reloads stay empty, and the CRM displays its custom SVG empty states (*"Your porch is quiet! Add your first client or reset demo data anytime."*).
  2. Clicking **Reset Demo Data** restores the canonical `[DEMO]` dataset in one click.

---

## 3. Visual Art Direction & UX Specification ("Parker County Porchlight")

### 3.1 Aesthetic Philosophy & Strict Non-Overlap with Hearth

Amberly CRM introduces an original art direction named **"Parker County Porchlight"**—inspired by a sunlit Texas front porch, warm honeyed limestone, pressed wildflowers, brass house keys, and handwritten welcome notes.

> [!IMPORTANT]
> **Strict Aesthetic Isolation from Hearth**: Amberly CRM uses **zero** colors (`#e07a4c`, `#3c2a22`, `#fff6ec`, `#ffcf70`, `#6eae78`, `#d7ecf8`), **zero** fonts (`Nunito`), **zero** pixel/character avatars, and **zero** UI components from Hearth (an external household organizer app in the developer's scratch folder). Instead, it extends Amberly Plyler's own Parker County brand family (`Fraunces`, `Plus Jakarta Sans`, `JetBrains Mono`) into a softer, warmer, rounder, tactile workspace.

### 3.2 Color Palette & Verified WCAG 2.1 AA Contrast Matrix

All Cascading Style Sheets (CSS) custom property tokens are scoped under `.crm-body` in [`src/css/crm.css`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/css/crm.css):

| Token Name | Hex Value | Visual Role | Contrast vs. `#FFFFFF` / `#FAF6F0` | WCAG AA Status |
| :--- | :--- | :--- | :---: | :--- |
| `--crm-canvas` | `#FAF6F0` | Sunlit Buttermilk Linen background canvas | — | Base Canvas |
| `--crm-surface` | `#FFFFFF` | Warm Magnolia card surface | — | Card Surface |
| `--crm-surface-oat` | `#F2ECE1` | Pecan Oat secondary well / Kanban column track | — | Secondary Surface |
| `--crm-surface-warm` | `#F9EFEA` | Soft Peach-Rose tint for overdue / urgent callouts | — | Tint Surface |
| `--crm-surface-sage` | `#EBF3EE` | Soft Meadow Sage tint for completed / active callouts | — | Tint Surface |
| `--crm-border` | `#E2D9C8` | Toasted Almond card border (`1.5px solid`) | — | Structural Border |
| `--crm-ink` | `#1E1916` | Deep Mesquite Espresso primary text | `16.8 : 1` | AAA Pass |
| `--crm-ink-muted` | `#5A4E44` | Warm Cedar Bark secondary text & metadata | `7.4 : 1` | AAA Pass |
| `--crm-primary` | `#234233` | Brazos Sage-Pine primary brand action (`#FFFFFF` text) | `10.9 : 1` | AAA Pass |
| `--crm-primary-hover` | `#182F23` | Deep Canopy Pine hover state (`#FFFFFF` text) | `13.8 : 1` | AAA Pass |
| `--crm-coral` | `#B84320` | Wildflower Terracotta-Coral accent & Overdue badge (`#FFFFFF` text) | `5.6 : 1` | AA Pass |
| `--crm-honey` | `#8A5A00` | Texas Honey-Amber badge text on `#FEF5E1` pill | `6.1 : 1` | AA Pass |
| `--crm-bluebonnet` | `#2E4A7D` | Bluebonnet Slate (`Touring` stage & Key Date accents) | `8.5 : 1` | AAA Pass |
| `--crm-plum` | `#6E2B4B` | Wild Plum (`Offer` / `Under Contract` stage accents) | `9.2 : 1` | AAA Pass |

### 3.3 Typography, Card Geometry & Micro-Animations

1. **Typography**:
   * **Display & Friendly Greetings (`--font-display`)**: `'Fraunces', Georgia, serif` (weights `500`, `600`, `700`) with soft optical sizing for warm headers (*"Good morning, Amberly ☀️"*, client names, and empty-state titles).
   * **UI & Notes Body (`--font-body`)**: `'Plus Jakarta Sans', sans-serif` (weights `400`, `500`, `600`, `700`) for clear scannability on a 390px phone screen.
   * **Tabular Data (`--font-mono`)**: `'JetBrains Mono', monospace` with `font-variant-numeric: tabular-nums` for budgets, phone numbers, dates, and stage counts.
2. **Rounded Tactile Card Geometry**:
   * Primary cards use `border-radius: 20px`, `border: 1.5px solid var(--crm-border)`, and a warm layered elevation shadow `0 6px 20px rgba(30, 25, 22, 0.05), 0 2px 4px rgba(30, 25, 22, 0.03)`.
   * Interactive pills and chips use `border-radius: 9999px` with a minimum touch target height of `44px` (`--touch-target-min`).
3. **Custom Original SVG Illustrations ([`src/js/crm/illustrations.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/illustrations.js))**:
   * **App Icon / Emblem ([`public/crm-icon.svg`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/crm-icon.svg))**: A scalloped brass house-key crest intertwined with a Texas wildflower sprig on a Brazos Sage-Pine (`#234233`) and Sunlit Cream (`#FAF6F0`) badge.
   * **Empty State 1 (All Caught Up / Today)**: A sunlit porch rocking chair beside a steaming mug and a potted fern (*"All caught up! Time for an iced coffee ☕"*).
   * **Empty State 2 (No Clients / Pipeline Empty)**: A welcoming front door with a woven wildflower wreath and a welcome mat.
   * **Empty State 3 (No Showings Yet)**: A pair of brass house keys with a heart-shaped keychain tag.
   * **Empty State 4 (No Key Dates Yet)**: A ribbon-tied calendar page with a celebratory star.
4. **Gentle Micro-Animations ([`src/js/crm/confetti.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/confetti.js))**:
   * **Closing Confetti**: A lightweight `<canvas>` burst of warm terracotta, honey gold, sage leaf, and cream petals lasting `2.2s` when a client enters the `Closed` stage. Immediately skipped if `window.matchMedia('(prefers-reduced-motion: reduce)').matches` is true.
   * **Card Lift & Spring**: `transition: transform 220ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 220ms ease`.

---

## 4. System Architecture & Component Design

### 4.1 High-Level Architecture & Bundle Isolation

```mermaid
flowchart LR
  subgraph PublicSite["Public Marketing Site (Static MPA)"]
    Home["index.html / about.html / calculator.html"]
    Catalog["listings.html & /listings/{slug}/index.html"]
    Contact["contact.html (src/js/contact.js)"]
    ListingsJSON["src/data/listings.json (Synced C21 Data)"]
  end

  subgraph LeadBridge["Lead Capture & Dedupe Bridge"]
    Models["src/js/crm/models.js (Pure Normalization & Date Helpers)"]
    LocalBridge["src/js/crm/lead-bridge.js (Sync LocalStorage + Broadcast)"]
    RpcBridge["Supabase RPC: crm.capture_website_lead()"]
  end

  subgraph CrmApp["Amberly CRM (/crm -> crm.html)"]
    CrmEntry["src/js/crm/crm-app.js + src/css/crm.css"]
    CrmStorage["src/js/crm/storage.js (Reactive Store + Dual Adapter)"]
    CrmSeed["src/js/crm/seed-data.js ([DEMO] Seed Set)"]
    CrmAssets["src/js/crm/illustrations.js + confetti.js"]
  end

  subgraph Backend["Supabase Postgres — Walled-Off 'crm' Schema"]
    Auth["Supabase GoTrue Auth (/auth/v1) + crm_authenticated Role"]
    Tables["PostgREST 'crm' Schema Tables + Views (/rest/v1, Profile: crm)"]
  end

  Contact --> LocalBridge
  Catalog --> LocalBridge
  LocalBridge --> Models
  LocalBridge --> RpcBridge
  RpcBridge --> Tables
  ListingsJSON --> CrmEntry
  CrmEntry --> CrmAssets
  CrmEntry --> CrmStorage
  CrmStorage --> Models
  CrmStorage --> CrmSeed
  CrmStorage <--> Tables
  Auth --> Tables
```

To guarantee strict bundle isolation:
1. [`src/js/crm/lead-bridge.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/lead-bridge.js) imports **only** pure normalization helpers from [`src/js/crm/models.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/models.js) (~2 KB). It never imports [`src/js/crm/storage.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/storage.js) or [`src/js/crm/seed-data.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/seed-data.js), preventing CRM demo seed data or UI logic from entering the public marketing site bundle.
2. Conversely, [`crm.html`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/crm.html) boots exclusively via [`src/js/crm/crm-app.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/crm-app.js) and never imports [`src/js/main.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/main.js) or [`src/js/floorplan3d.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/floorplan3d.js), preventing Three.js (`~500 KB`) from loading on `/crm`.
3. Both [`src/js/crm/storage.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/storage.js) and [`src/js/crm/lead-bridge.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/lead-bridge.js) communicate with Supabase Auth (`/auth/v1/...`), PostgREST (`/rest/v1/...`), and RPC (`/rest/v1/rpc/capture_website_lead`) using zero-dependency native `fetch()` calls configured via `import.meta.env.VITE_SUPABASE_URL` and `import.meta.env.VITE_SUPABASE_ANON_KEY`, sending `Accept-Profile: crm` (on `GET`/`HEAD`) and `Content-Profile: crm` (on `POST`/`PATCH`/`DELETE`/RPC) so every query targets the isolated `crm` schema exclusively and requires zero new runtime packages in [`package.json`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/package.json).

### 4.2 Pipeline Stage State Machine & Semantics

Amberly CRM implements the 6 required pipeline states, supporting Buyer, Seller, and Dual (`Buyer & Seller`) workflows:

```mermaid
stateDiagram-v2
  [*] --> Lead: Website Inquiry / Manual Add
  Lead --> Touring: First Showing Logged / Active Search
  Touring --> Offer: Offer Submitted / Negotiating
  Offer --> UnderContract: Executed TREC Contract (Option & Title Open)
  UnderContract --> Closed: Closing & Funding Complete (Confetti 🎉)
  Lead --> LostArchived: Paused / Chose Another Agent / Archived
  Touring --> LostArchived: Search Paused / Lost
  Offer --> Touring: Offer Countered / Declined (Resume Touring)
  UnderContract --> Touring: Terminated in Option Period
  Closed --> LostArchived: Archived to Past-Client Sphere
  LostArchived --> Lead: Reactivated Client
```

| Stage Key | Display Label | Badge Color | Default Check-In Interval | Real Estate Workflow Semantics |
| :--- | :--- | :--- | :---: | :--- |
| `lead` | **Lead** | Honey Gold (`#8A5A00` on `#FEF5E1`) | `7 days` (or Immediate if never contacted) | New inquiry from website, sign call, open house, or referral awaiting initial qualification. |
| `touring` | **Touring** | Bluebonnet Slate (`#2E4A7D` on `#EBF1FA`) | `7 days` | Actively touring homes in Parker County (or preparing listing/staging for sellers). |
| `offer` | **Offer** | Wild Plum (`#6E2B4B` on `#F9ECF3`) | `3 days` | Writing, submitting, or negotiating a purchase offer. |
| `under_contract` | **Under Contract** | Terracotta Clay (`#B84320` on `#F9EFEA`) | `5 days` | Executed TREC contract; tracking Option Period, Inspection, Appraisal, and Closing Date. |
| `closed` | **Closed** | Brazos Sage (`#234233` on `#EBF3EE`) | `60 days` | Deal closed! Triggers celebratory confetti and annual Closing Anniversary key date reminder. |
| `lost_archived` | **Lost / Archived** | Muted Bark (`#5A4E44` on `#EFECE6`) | `90 days` (or Muted if `archive_reason = 'lost'`) | Dormant lead or deal fell through (`archive_reason: 'lost'`), or archived past client (`archive_reason: 'archived'`). |

When a client's stage is changed in the UI and their `check_in_interval_days` still equals the default interval of their previous stage, `check_in_interval_days` automatically updates to the new stage's default interval (`STAGE_DEFAULT_INTERVALS[newStage]`). If Amberly customized `check_in_interval_days` to a non-default number, her custom interval is preserved.

---

## 5. Data Model, SQL Schema & Deduplication Algorithms

### 5.1 Entity-Relationship Diagram

```mermaid
erDiagram
  CRM_CLIENTS ||--o{ CRM_NOTES : "has timestamped notes"
  CRM_CLIENTS ||--o{ CRM_CONTACT_LOGS : "logs calls/texts/emails/meetings"
  CRM_CLIENTS ||--o{ CRM_KEY_DATES : "tracks birthdays/anniversaries/deadlines"
  CRM_CLIENTS ||--o{ CRM_SHOWINGS : "records toured properties"
  CRM_CLIENTS ||--o{ CRM_REMINDER_QUEUE : "schedules future digest/push alerts"

  CRM_CLIENTS {
    uuid id PK
    uuid owner_id FK
    text full_name
    text email
    text email_norm
    text phone
    text phone_norm
    text stage
    text archive_reason
    text client_role
    text preferred_contact
    text source_page
    text source_listing_id
    text source_label
    integer min_price
    integer max_price
    numeric min_beds
    numeric min_baths
    text home_type
    text_array areas
    text_array must_haves
    text_array tags
    integer check_in_interval_days
    date snoozed_until
    timestamptz last_contacted_at
    boolean has_unread_lead
    timestamptz last_lead_inquiry_at
    boolean is_demo
    timestamptz created_at
    timestamptz updated_at
  }

  CRM_NOTES {
    uuid id PK
    uuid owner_id FK
    uuid client_id FK
    text body
    boolean via_voice
    boolean is_demo
    timestamptz created_at
  }

  CRM_CONTACT_LOGS {
    uuid id PK
    uuid owner_id FK
    uuid client_id FK
    text channel
    text outcome
    text note
    timestamptz contacted_at
    boolean is_demo
    timestamptz created_at
  }

  CRM_KEY_DATES {
    uuid id PK
    uuid owner_id FK
    uuid client_id FK
    text date_type
    text label
    date event_date
    boolean recurring_annual
    integer reminder_days_before
    integer last_acknowledged_year
    boolean is_demo
    timestamptz created_at
  }

  CRM_SHOWINGS {
    uuid id PK
    uuid owner_id FK
    uuid client_id FK
    text listing_id
    text listing_slug
    text mls_number
    text property_address
    text property_city
    integer property_price
    text property_thumb_url
    text showing_instructions
    boolean is_amberly_listing
    date showing_date
    integer rating
    text interest_level
    text feedback
    boolean is_demo
    timestamptz created_at
  }

  CRM_NOTIFICATION_PREFS {
    uuid owner_id PK
    boolean daily_email_digest_enabled
    boolean daily_sms_digest_enabled
    time digest_time_local
    jsonb web_push_subscription
    timestamptz updated_at
  }

  CRM_REMINDER_QUEUE {
    uuid id PK
    uuid owner_id FK
    uuid client_id FK
    text reminder_kind
    date scheduled_for
    text channel
    text delivery_status
    jsonb payload
    timestamptz created_at
  }
```

### 5.2 Supabase Postgres Migration Schema — Walled-Off `crm` Schema ([`supabase/migrations/20261103000000_amberly_crm.sql`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/supabase/migrations/20261103000000_amberly_crm.sql))

To share the existing Hearth Supabase project (`https://esptevwgjgfvwdxwesgs.supabase.co`) while keeping Amberly CRM 100% walled off, the SQL migration file creates a dedicated `crm` schema (`CREATE SCHEMA IF NOT EXISTS crm;`) and places **every** CRM table, view, function, trigger, and RLS policy inside `crm` (never `public`), without reading or modifying any Hearth tables:

```sql
-- 0. Walled-Off Schema & Role Isolation (Never touches public.* or private.*)
CREATE SCHEMA IF NOT EXISTS crm;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crm_authenticated') THEN
    CREATE ROLE crm_authenticated NOLOGIN NOINHERIT;
  END IF;
END
$$;

GRANT crm_authenticated TO authenticator;
GRANT crm_authenticated TO postgres;

-- Ensure crm_authenticated has ZERO access to public or private (Hearth) schemas
REVOKE ALL ON SCHEMA public FROM crm_authenticated;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'private') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA private FROM crm_authenticated';
  END IF;
END
$$;

-- Expose crm schema to PostgREST alongside existing schemas
ALTER ROLE authenticator SET pgrst.db_schemas = 'public, storage, graphql_public, crm';
NOTIFY pgrst, 'reload config';

-- Explicit CRM Owner Registry (walls off Hearth users from accessing crm.*)
CREATE TABLE IF NOT EXISTS crm.owners (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE crm.owners ENABLE ROW LEVEL SECURITY;

-- 1. Phone Normalization Helper (matches JS normalizePhone exactly)
CREATE OR REPLACE FUNCTION crm.normalize_us_phone(p_raw TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = crm
AS $$
DECLARE
  v_clean TEXT;
  v_digits TEXT;
BEGIN
  IF p_raw IS NULL OR btrim(p_raw) = '' THEN
    RETURN NULL;
  END IF;
  -- Strip extension suffix (e.g. "ext 12", "ext. 4", "x102") before extracting digits
  v_clean := regexp_replace(p_raw, '(?i)(?:ext\.?|x)\s*\d+\s*$', '');
  v_digits := regexp_replace(v_clean, '\D', '', 'g');
  IF length(v_digits) = 11 AND left(v_digits, 1) = '1' THEN
    v_digits := substr(v_digits, 2);
  END IF;
  IF length(v_digits) < 7 THEN
    RETURN NULL;
  END IF;
  RETURN v_digits;
END;
$$;

-- Helper: Returns true ONLY for authorized Amberly CRM owners (blocks Hearth users)
CREATE OR REPLACE FUNCTION crm.is_crm_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = crm
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM crm.owners WHERE user_id = auth.uid())
    OR COALESCE(auth.jwt() -> 'app_metadata' ->> 'app', '') = 'amberly_crm'
    OR current_user = 'crm_authenticated'
  );
$$;

-- Helper: Registers a Supabase auth user as a walled-off CRM owner (sets role = crm_authenticated)
CREATE OR REPLACE FUNCTION crm.register_crm_owner(p_email TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = crm
AS $$
DECLARE
  v_uid UUID;
BEGIN
  SELECT id INTO v_uid
  FROM auth.users
  WHERE lower(btrim(email)) = lower(btrim(p_email))
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'No auth.users account found for %', p_email;
  END IF;

  INSERT INTO crm.owners (user_id, email)
  VALUES (v_uid, lower(btrim(p_email)))
  ON CONFLICT (user_id) DO UPDATE SET email = EXCLUDED.email;

  -- Lock the user's Supabase JWT role to crm_authenticated so they cannot query public/private Hearth tables
  UPDATE auth.users
  SET role = 'crm_authenticated',
      raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"app":"amberly_crm"}'::jsonb
  WHERE id = v_uid;

  RETURN v_uid;
END;
$$;

-- 2. Core Tables (All in 'crm' schema — never 'public')
CREATE TABLE IF NOT EXISTS crm.clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  full_name TEXT NOT NULL CHECK (char_length(btrim(full_name)) > 0),
  email TEXT,
  email_norm TEXT GENERATED ALWAYS AS (NULLIF(lower(btrim(email)), '')) STORED,
  phone TEXT,
  phone_norm TEXT GENERATED ALWAYS AS (crm.normalize_us_phone(phone)) STORED,
  stage TEXT NOT NULL DEFAULT 'lead' CHECK (stage IN ('lead', 'touring', 'offer', 'under_contract', 'closed', 'lost_archived')),
  archive_reason TEXT CHECK (archive_reason IN ('lost', 'archived') OR archive_reason IS NULL),
  client_role TEXT NOT NULL DEFAULT 'Buyer' CHECK (client_role IN ('Buyer', 'Seller', 'Buyer & Seller')),
  preferred_contact TEXT NOT NULL DEFAULT 'Text' CHECK (preferred_contact IN ('Call', 'Text', 'Email')),
  source_page TEXT,
  source_listing_id TEXT,
  source_label TEXT NOT NULL DEFAULT 'Manual Add',
  min_price INTEGER CHECK (min_price IS NULL OR min_price >= 0),
  max_price INTEGER CHECK (max_price IS NULL OR max_price >= 0),
  min_beds NUMERIC(3,1) CHECK (min_beds IS NULL OR min_beds >= 0),
  min_baths NUMERIC(3,1) CHECK (min_baths IS NULL OR min_baths >= 0),
  home_type TEXT NOT NULL DEFAULT 'Single Family',
  areas TEXT[] NOT NULL DEFAULT '{}',
  must_haves TEXT[] NOT NULL DEFAULT '{}',
  tags TEXT[] NOT NULL DEFAULT '{}',
  check_in_interval_days INTEGER NOT NULL DEFAULT 14 CHECK (check_in_interval_days >= 1 AND check_in_interval_days <= 365),
  snoozed_until DATE,
  last_contacted_at TIMESTAMPTZ,
  has_unread_lead BOOLEAN NOT NULL DEFAULT false,
  last_lead_inquiry_at TIMESTAMPTZ,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(btrim(body)) > 0),
  via_voice BOOLEAN NOT NULL DEFAULT false,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.contact_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('call', 'text', 'email', 'meeting', 'inquiry')),
  outcome TEXT NOT NULL DEFAULT 'Connected',
  note TEXT NOT NULL DEFAULT '',
  contacted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.key_dates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE,
  date_type TEXT NOT NULL CHECK (date_type IN ('birthday', 'closing_anniversary', 'option_deadline', 'closing_date', 'custom')),
  label TEXT NOT NULL CHECK (char_length(btrim(label)) > 0),
  event_date DATE NOT NULL,
  recurring_annual BOOLEAN NOT NULL DEFAULT true,
  reminder_days_before INTEGER NOT NULL DEFAULT 7 CHECK (reminder_days_before >= 0 AND reminder_days_before <= 90),
  last_acknowledged_year INTEGER,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.showings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE,
  listing_id TEXT,
  listing_slug TEXT,
  mls_number TEXT,
  property_address TEXT NOT NULL CHECK (char_length(btrim(property_address)) > 0),
  property_city TEXT NOT NULL DEFAULT 'Weatherford, TX',
  property_price INTEGER CHECK (property_price IS NULL OR property_price >= 0),
  property_thumb_url TEXT,
  showing_instructions TEXT NOT NULL DEFAULT '',
  is_amberly_listing BOOLEAN NOT NULL DEFAULT false,
  showing_date DATE NOT NULL,
  rating INTEGER NOT NULL DEFAULT 4 CHECK (rating >= 1 AND rating <= 5),
  interest_level TEXT NOT NULL DEFAULT 'Loved it' CHECK (interest_level IN ('Loved it', 'Top Contender', 'Maybe', 'Passed')),
  feedback TEXT NOT NULL DEFAULT '',
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.notification_prefs (
  owner_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  daily_email_digest_enabled BOOLEAN NOT NULL DEFAULT false,
  daily_sms_digest_enabled BOOLEAN NOT NULL DEFAULT false,
  digest_time_local TIME NOT NULL DEFAULT '08:00',
  web_push_subscription JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.reminder_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE,
  reminder_kind TEXT NOT NULL CHECK (reminder_kind IN ('followup_overdue', 'key_date', 'new_lead')),
  scheduled_for DATE NOT NULL,
  channel TEXT NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app', 'email_digest', 'sms_digest', 'web_push')),
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'sent', 'dismissed')),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

#### 5.2.1 Indexes, Triggers & Views
* **Indexes**:
  * `idx_crm_clients_stage ON crm.clients(stage)`
  * `idx_crm_clients_email_norm ON crm.clients(email_norm) WHERE email_norm IS NOT NULL`
  * `idx_crm_clients_phone_norm ON crm.clients(phone_norm) WHERE phone_norm IS NOT NULL`
  * `idx_crm_notes_client_created ON crm.notes(client_id, created_at DESC)`
  * `idx_crm_contact_logs_client_date ON crm.contact_logs(client_id, contacted_at DESC)`
  * `idx_crm_key_dates_client_date ON crm.key_dates(client_id, event_date)`
  * `idx_crm_showings_client_date ON crm.showings(client_id, showing_date DESC)`
* **Triggers**:
  1. `trg_crm_clients_updated_at`: Calls `crm.set_updated_at()` on `BEFORE UPDATE ON crm.clients`.
  2. `trg_sync_client_last_contacted`: Calls `crm.sync_client_last_contacted()` on `AFTER INSERT OR UPDATE OR DELETE ON crm.contact_logs`, updating `crm.clients.last_contacted_at = (SELECT MAX(contacted_at) FROM crm.contact_logs WHERE client_id = v_client_id AND channel <> 'inquiry')`. Filtering `channel <> 'inquiry'` ensures inbound website inquiries do not mark a new or overdue lead as already contacted by Amberly.
* **Read-Only Due Reminders View (`crm.due_reminders_v`)**:
  * Computes live follow-up due dates in `America/Chicago` across active clients (`WHERE NOT (stage = 'lost_archived' AND COALESCE(archive_reason, 'lost') = 'lost')`) so future daily email/SMS digest workers can query due items directly without relying on mutable queue state.

#### 5.2.2 Walled-Off Row-Level Security (RLS) & `crm.capture_website_lead` RPC
* **Schema & Role Grants**:
  * `GRANT USAGE ON SCHEMA crm TO anon, authenticated, crm_authenticated, service_role;`
  * `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA crm TO authenticated, crm_authenticated, service_role;`
  * `REVOKE ALL ON ALL TABLES IN SCHEMA crm FROM anon;` (Anonymous visitors have zero direct table access in `crm`).
* **RLS Policies**: All tables in `crm` enable RLS (`ALTER TABLE crm.<table_name> ENABLE ROW LEVEL SECURITY`). Every table policy enforces `crm.is_crm_owner()` so that Hearth users (`authenticated` users who are not in `crm.owners`) are completely blocked from reading or writing any `crm.*` rows:
  ```sql
  CREATE POLICY crm_owner_policy ON crm.<table_name>
    FOR ALL
    TO authenticated, crm_authenticated
    USING (crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL))
    WITH CHECK (crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL));
  ```
* **Public Website Lead Capture RPC (`crm.capture_website_lead`)**:
  * Signature: `crm.capture_website_lead(p_name TEXT, p_email TEXT, p_phone TEXT, p_inquiry_type TEXT, p_property TEXT, p_source_page TEXT, p_source_listing_id TEXT, p_message TEXT) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = crm`
  * Granted to `anon`, `authenticated`, `crm_authenticated`, and `service_role`, invoked via PostgREST `/rest/v1/rpc/capture_website_lead` with header `Content-Profile: crm`.
  * Validation & Length Bounds: Rejects calls where `btrim(COALESCE(p_name, '')) = ''` or where both `v_email` and `v_phone` are `NULL` (returning `jsonb_build_object('ok', false, 'error', 'missing_contact')`). Truncates `p_name`, `p_property`, and `p_source_page` to `240` chars and `p_message` to `4000` chars.
  * Owner Resolution: Resolves `v_owner_id := COALESCE(v_existing.owner_id, (SELECT user_id FROM crm.owners ORDER BY created_at ASC LIMIT 1))` and writes `owner_id = v_owner_id` on `crm.clients`, `crm.notes`, and `crm.contact_logs`.
  * Deduplication & Append-Only Merge: Looks up `crm.clients` by `(v_email IS NOT NULL AND email_norm = v_email) OR (v_phone IS NOT NULL AND phone_norm = v_phone)` ordered by `created_at ASC LIMIT 1`. If found, preserves `stage`, `full_name`, and preferences; backfills missing `email` or `phone`; appends source tags; sets `has_unread_lead = true` and `last_lead_inquiry_at = now()`; inserts a timestamped `crm.notes` record and an inbound `crm.contact_logs` record (`channel = 'inquiry'`); and returns constant `jsonb_build_object('ok', true)`.

### 5.3 Deterministic Deduplication & Normalization Rules ([`src/js/crm/models.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/models.js))

Both the JavaScript client store and the Postgres RPC apply identical normalization:
1. **Email Normalization (`normalizeEmail(email)`)**:
   * `String(email || '').trim().toLowerCase() || null`.
2. **Phone Normalization (`normalizePhone(phone)`)**:
   * Strip extension suffix: `const clean = String(phone || '').replace(/(?:ext\.?|x)\s*\d+\s*$/i, '')`.
   * Strip non-digits: `let digits = clean.replace(/\D/g, '')`.
   * If `digits.length === 11 && digits.startsWith('1')`, set `digits = digits.slice(1)`.
   * If `digits.length < 7`, return `null`; otherwise return `digits` (10-digit US string such as `"6828039296"`).
3. **Showing Instructions Extraction & XML Entity Decoding (`extractShowingInstructions(listing)`)**:
   * Inspects `(listing?.features || []).find(f => f.category === 'Showing Instructions')?.items || []`.
   * Strips raw XML/HTML carriage-return entities (`&#x0d;`, `&#X0d;`, `\r`) and joins items with `' · '` before rendering through `escapeHtml()`, turning `"1 Hour Notice -&#X0d;\nContact Homeowner"` into `"1 Hour Notice - Contact Homeowner"`.

### 5.4 Timezone-Safe Calendar Math (`America/Chicago`)

To prevent Coordinated Universal Time (UTC) midnight off-by-one-day bugs in Texas (`America/Chicago`):
1. **Today in Texas (`getTodayDateString(now = new Date())`)**:
   ```js
   export function getTodayDateString(now = new Date()) {
     return new Intl.DateTimeFormat('en-CA', {
       timeZone: 'America/Chicago',
       year: 'numeric',
       month: '2-digit',
       day: '2-digit',
     }).format(now); // Returns "YYYY-MM-DD"
   }
   ```
2. **Calendar Day Difference (`calendarDaysBetween(dateStrA, dateStrB)`)**:
   ```js
   export function calendarDaysBetween(dateStrA, dateStrB) {
     const [yA, mA, dA] = String(dateStrA).slice(0, 10).split('-').map(Number);
     const [yB, mB, dB] = String(dateStrB).slice(0, 10).split('-').map(Number);
     return Math.round((Date.UTC(yB, mB - 1, dB) - Date.UTC(yA, mA - 1, dA)) / 86400000);
   }
   ```
3. **Last Contacted & Follow-Up Computation (`computeFollowUpStatus(client, todayStr)`)**:
   * Note: `client.last_contacted_at` is computed from the latest contact log where `channel !== 'inquiry'`.
   * If `client.stage === 'lost_archived' && (client.archive_reason || 'lost') === 'lost'`, follow-up urgency is `'muted'`.
   * If `client.snoozed_until && calendarDaysBetween(todayStr, client.snoozed_until) > 0`, follow-up urgency is `'upcoming'` (`daysUntilDue = calendarDaysBetween(todayStr, client.snoozed_until)`).
   * If `client.last_contacted_at` is `null`:
     * `lastContactedLabel = 'Never contacted (New!)'`
     * Status is **`due_today`** (`urgencyLabel = 'New Lead — Say Hi 👋'`, `sortWeight = 1000` so brand-new leads sort to the top alongside overdue clients).
   * If `client.last_contacted_at` is present:
     * Convert `last_contacted_at` ISO timestamp to its `America/Chicago` calendar date `lastDateStr`.
     * `daysAgo = Math.max(0, calendarDaysBetween(lastDateStr, todayStr))`.
     * `lastContactedLabel = daysAgo === 0 ? 'Last contacted today' : daysAgo === 1 ? 'Last contacted 1 day ago' : 'Last contacted ' + daysAgo + ' days ago'`.
     * `daysUntilDue = client.check_in_interval_days - daysAgo`.
     * `daysUntilDue < 0`: **`overdue`** by `Math.abs(daysUntilDue)` days (`sortWeight = 2000 + Math.abs(daysUntilDue)`).
     * `daysUntilDue === 0`: **`due_today`** (`sortWeight = 1000`).
     * `daysUntilDue > 0`: **`upcoming`** (`Due in ${daysUntilDue}d`, `sortWeight = -daysUntilDue`).
4. **Recurring Annual Key Date Math (`computeKeyDateStatus(keyDate, todayStr)`)**:
   * For `recurring_annual === true` (`birthday`, `closing_anniversary`), extracts `[origY, origM, origD] = keyDate.event_date.split('-').map(Number)`. In `currentYear`, clamps `origM === 2 && origD === 29` to day `28` if `currentYear` is not a leap year. If that candidate date is earlier than `todayStr`, evaluates `currentYear + 1`.
   * Computes `daysUntil = calendarDaysBetween(todayStr, nextOccurrenceStr)` and marks `isUpcoming = daysUntil >= 0 && daysUntil <= (keyDate.reminder_days_before ?? 7)`.

### 5.5 Local Storage Envelope (`amberly_crm_v1`) & Module Contracts

1. **Root JSON Envelope in `localStorage.getItem('amberly_crm_v1')`**:
   ```json
   {
     "version": 1,
     "demo_wiped": false,
     "client_safe_view": false,
     "clients": [],
     "notes": [],
     "contact_logs": [],
     "key_dates": [],
     "showings": [],
     "notification_prefs": {
       "daily_email_digest_enabled": false,
       "daily_sms_digest_enabled": false,
       "digest_time_local": "08:00"
     },
     "reminder_queue": []
   }
   ```
2. **Cross-Tab Notification (`BroadcastChannel('amberly_crm_channel')` + `window.addEventListener('storage')`)**:
   * Whenever [`src/js/crm/lead-bridge.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/lead-bridge.js) writes a website lead into `localStorage['amberly_crm_v1']`, it posts `{ type: 'CRM_LEAD_CAPTURED', clientId, timestamp }` on `BroadcastChannel('amberly_crm_channel')` so an open `/crm` tab refreshes its state immediately.
3. **Exported Module Signatures**:
   * [`src/js/crm/models.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/models.js): `STAGES`, `STAGE_MAP`, `STAGE_DEFAULT_INTERVALS`, `PARKER_COUNTY_AREAS`, `HOME_TYPES`, `CONTACT_OUTCOMES`, `escapeHtml(str)`, `normalizeEmail(email)`, `normalizePhone(phone)`, `formatPhoneDisplay(phone)`, `formatCurrency(num)`, `getTodayDateString(now)`, `calendarDaysBetween(a, b)`, `computeFollowUpStatus(client, todayStr)`, `computeKeyDateStatus(keyDate, todayStr)`, `extractShowingInstructions(listing)`, `upsertLeadIntoState(state, leadPayload)`.
   * [`src/js/crm/lead-bridge.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/lead-bridge.js): `captureWebsiteLead(payload)` — validates and normalizes `payload`, synchronously updates `localStorage['amberly_crm_v1']` via `upsertLeadIntoState()`, broadcasts on `amberly_crm_channel`, and if `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` are configured, fires `fetch(`${url}/rest/v1/rpc/capture_website_lead`, { method: 'POST', keepalive: true, headers: { ..., 'Accept-Profile': 'crm', 'Content-Profile': 'crm' } })`.
   * [`src/js/crm/storage.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/storage.js): `createCrmStore()` returning `{ getState, subscribe, init, signInWithSupabase, signOut, enterDemoMode, upsertClient, updateClientStage, deleteClient, addNote, logContact, undoContactLog, updateContactOutcome, addShowing, deleteShowing, addKeyDate, deleteKeyDate, snoozeClientFollowUp, markLeadRead, wipeDemoData, resetDemoData, setClientSafeView, exportBackupJson, importBackupJson }`. All PostgREST calls attach `'Accept-Profile': 'crm'` and `'Content-Profile': 'crm'` headers so every query targets the isolated `crm` schema.

---

## 6. Responsive Layout & Feature Specifications (`390px` vs. `1440px`)

### 6.1 Responsive Breakpoint Architecture

1. **Mobile (`390px` Android Phone — Default Base Styles `< 1024px`)**:
   * **Top Header Bar**: Brand badge (`Amberly CRM`), mode/sync status pill (`Demo Mode` with one-tap `Wipe Demo Data` / `Reset Demo Data` buttons, or `Live · Saved`), **Client-Safe View** toggle (`Hide Private Notes`), **Sign In / Mode** button (`#btn-open-auth-gate`), and `+ Add Client` button (`>= 44px`).
   * **Sticky Search & Filter Bar**: Instant search input + horizontally scrollable filter controls (`Stage`, `Tag`, `Area`, `Max Price`, `Overdue Only`).
   * **Single-Column Card Stack**: Full-width rounded cards with zero horizontal page overflow (`scrollWidth <= clientWidth`). Every card displays:
     * Client Name + `[DEMO]` badge (if `is_demo: true`) + Stage pill + Role badge (`Buyer` / `Seller`).
     * Prominent **`"Last contacted X days ago"`** badge and follow-up status pill (`Overdue by 4d · Time to say hi to Sarah 👋` or `Next check-in in 9d`).
     * Buyer preferences summary (`Weatherford, Aledo · $350k–$450k · 3+ bd / 2+ ba · Acreage`).
     * **One-Tap Action Row (`>= 44px` height buttons, `>= 8px` gap)**: `📞 Call`, `💬 Text`, `✉️ Email`, `🏡 +Showing`, and `📝 Profile`.
   * **Mobile Pipeline Stage Switching**: On mobile (`< 1024px`), the Pipeline view displays horizontally scrollable stage tabs with counts (`Lead`, `Touring`, `Offer`, `Under Contract`, `Closed`, `Lost/Archived`), plus a one-tap **Stage Selector** pill and **Prev / Next Stage** buttons (and horizontal touch swipe support) on each card to change stages with one thumb.
   * **Fixed Bottom Navigation Bar (`height: 68px + env(safe-area-inset-bottom)`)**: 5 thumb-friendly tabs (`>= 44x44px` each):
     1. **Today** (Overdue & Due Today badge count)
     2. **Pipeline** (Kanban / Stage switcher)
     3. **Clients** (Search & multi-filter directory)
     4. **Showings** (All property tours & linked C21 listings)
     5. **Key Dates** (Birthdays, closing anniversaries & custom reminders)

2. **Desktop (`1440px` Widescreen — `@media (min-width: 1024px)`)**:
   * **Left Navigation Sidebar (`260px` fixed rail)**: Brand header, daily summary card, vertical navigation links (`Today Dashboard`, `Pipeline Board`, `All Clients`, `Showing Tracker`, `Key Dates`), **Client-Safe View** toggle, **Sign In / Mode** button, and Demo Data controls (`Wipe Demo Data`, `Reset Demo Data`, `Export JSON`).
   * **Main Workspace (`1fr`)**:
     * **Today Dashboard**: 2-column dashboard grid featuring (1) **Due Today & Overdue Follow-Ups** (*"Time to say hi to..."*), (2) **New Website Leads** (with source page/listing badge and timestamp), (3) **Upcoming Key Dates** (birthdays, closing anniversaries, contract deadlines), and (4) **Recent Showings & Quick Stats**.
     * **Desktop Kanban Pipeline Board**: 6 side-by-side drag-and-drop columns (`Lead`, `Touring`, `Offer`, `Under Contract`, `Closed`, `Lost / Archived`) with HTML5 Drag-and-Drop (`draggable="true"`, visual drop-zone highlight) **plus** an accessible stage selector on every card.
   * **Slide-Over Client Profile Drawer (`560px` right sheet via native `<dialog id="client-profile-dialog">`)**: Opens when clicking any client card, displaying tabs for **Overview & Preferences**, **Notes (with Voice Mic)**, **Call / Contact Log**, **Showings (Linked to `listings.json`)**, and **Key Dates**.

### 6.2 Public Website Inquiry Auto-Add Integration

1. **[`contact.html`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/contact.html) & [`src/js/contact.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/contact.js)**:
   * Reads URL query parameters `?listing=<slug>&address=<address>&type=<type>` on page load to pre-populate `#inq-property` and `#inq-type` (matching `"Buying in Parker County"`, `"Selling a Property"`, `"Private Showing Request"`, or `"General Consultation"`).
   * Maps `inqType === 'Selling a Property'` to `client_role = 'Seller'`, and all other values to `client_role = 'Buyer'`.
   * Adds a primary **"Send Inquiry to Amberly"** button (`#btn-form-submit`) alongside `#btn-form-mailto` and `#btn-form-copy`.
   * Whenever a valid form is submitted (via `#btn-form-submit`, `#btn-form-mailto`, or `#btn-form-copy`), `initContactForm()` invokes `captureWebsiteLead()` synchronously before any `window.location.href = mailtoUrl` navigation and shows a confirmation toast: *"Inquiry saved for Amberly! She will reach out shortly."*
2. **Generated Listing Detail Pages ([`scripts/build-listings.mjs`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/scripts/build-listings.mjs))**:
   * Injects `<form class="listing-inquiry-form" data-source-page="/listings/${escapeHtml(listing.slug)}/" data-listing-id="${escapeHtml(listing.id)}" data-listing-slug="${escapeHtml(listing.slug)}" data-listing-address="${escapeHtml(listing.address)}" novalidate>` inside `<aside class="showing-card">` on every generated `/listings/<slug>/index.html` page.
   * Form inputs use separate `.inq-name`, `.inq-email`, `.inq-phone`, and `.inq-message` fields (matching the validation contract of `contact.html`: name required + either email or phone required) and a submit button `.btn-listing-inquire`.
   * `initContactForm()` in [`src/js/contact.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/contact.js) binds both `#contact-form` and all `.listing-inquiry-form` elements so submitting a showing request on any listing detail page auto-adds and deduplicates the lead in Amberly CRM tagged with that listing's address, ID, and timestamp.

---

## 7. Alternatives Considered

### 7.1 Architecture & Implementation Trade-off Matrix

| Design Area | Option Considered | Selected Approach | Rationale for Selection / Rejection |
| :--- | :--- | :--- | :--- |
| **Frontend Stack for `/crm`** | React / Vue / Tailwind Single-Page Application (SPA) | **Vanilla JS ES Modules + Scoped CSS ([`src/js/crm/crm-app.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/crm-app.js) + [`src/css/crm.css`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/css/crm.css))** | Rejecting a secondary JS framework preserves the repository's zero-framework Vite architecture, keeps the CRM bundle under `30 KB` gzipped, and avoids dependency sprawl. |
| **Supabase Client Transport** | Adding `@supabase/supabase-js` npm package | **Zero-Dependency Native `fetch()` against Supabase PostgREST (`Profile: crm`) & GoTrue Auth** | `@supabase/supabase-js` adds ~45 KB gzipped and extra transitive dependencies. Native `fetch()` against `/rest/v1/...`, `/rest/v1/rpc/capture_website_lead`, and `/auth/v1/...` with `Accept-Profile: crm` / `Content-Profile: crm` headers requires ~80 lines of code and zero npm dependencies. |
| **Shared Supabase Project Isolation & Public Lead Deduplication** | Placing CRM tables in `public` or using direct client-side `SELECT` + `INSERT`/`UPDATE` | **Dedicated `crm` Schema + `crm_authenticated` Role + `crm.capture_website_lead` `SECURITY DEFINER` RPC** | Placing tables in `public` would mix CRM objects with Hearth's `public` schema, and granting `anon` `SELECT` on `crm.clients` would expose client PII. Using a walled-off `crm` schema, `crm_authenticated` role (with zero privileges on `public`/`private`), `crm.is_crm_owner()` RLS policies, and `crm.capture_website_lead` isolates both apps completely. |
| **Showing Property Reference Storage** | Foreign key to `listing.id` only | **Nullable `listing_id` + Immutable Snapshot Fields (`property_address`, `property_price`, `property_thumb_url`, `showing_instructions`)** | Active listings in [`src/data/listings.json`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/data/listings.json) are pruned by [`scripts/sync-listings.mjs`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/scripts/sync-listings.mjs) when sold, and buyers also tour homes listed by other brokerages. Storing snapshot fields alongside `listing_id` supports both Amberly's listings and custom addresses without data loss when a home sells. |
| **Kanban & Mobile Stage UX** | Desktop-only HTML5 Drag-and-Drop | **Hybrid Desktop Drag-and-Drop + Mobile Stage Tabs, Swipe & 1-Tap Stage Switcher** | Native HTML5 Drag-and-Drop does not fire on mobile touchscreens. Providing both desktop drag-and-drop and a 1-tap stage switcher supports stage updates on both 390px phones and 1440px desktops. |

---

## 8. Non-Functional Requirements, Risks & Mitigations

### 8.1 Risk & Mitigation Matrix

| Category | Requirement / Risk | Mitigation & Target Threshold |
| :--- | :--- | :--- |
| **Security & Privacy** | Public visitors must never access client data; `/crm` must not be indexed by search engines. | 1. `<meta name="robots" content="noindex, nofollow">` in [`crm.html`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/crm.html) and `Disallow: /crm` in [`public/robots.txt`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/robots.txt).<br>2. Login & Mode gate `<dialog>` on `/crm` (Supabase Auth when env vars configured; labeled Demo Mode sandbox with `[DEMO]` badges otherwise).<br>3. Strict authenticated RLS on all Supabase tables.<br>4. Strict HTML escaping (`escapeHtml()`) on all user/lead inputs to prevent Cross-Site Scripting (XSS). |
| **Accessibility (WCAG 2.1 AA)** | High outdoor glare when Amberly checks her phone between showings; motor accuracy while walking. | 1. All color pairings exceed `4.5:1` contrast (primary text is `16.8:1`).<br>2. Every tap target enforces `min-height: 44px; min-width: 44px` with `>= 8px` spacing.<br>3. Native `<dialog>` modals with focus return, `Escape` dismissal, and `aria-live="polite"` status announcements.<br>4. `prefers-reduced-motion: reduce` disables confetti and spring transforms. |
| **Resilience & Offline PWA** | Spotty rural cell service on acreage showings in Parker County; Vite hashed asset filenames in `dist/`. | [`src/js/crm/crm-app.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/crm-app.js) statically imports [`src/data/listings.json`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/data/listings.json) into the Vite bundle, and [`public/crm-sw.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/crm-sw.js) uses a **network-first with cache-fallback** strategy on `/crm` navigation and same-origin `/assets/` requests (never hardcoding unhashed `/src/` URLs). |
| **Voice-to-Text Browser Support** | Web Speech API (`SpeechRecognition`) is unavailable in some desktop browsers or denied mic permission. | Feature-detects `window.SpeechRecognition || window.webkitSpeechRecognition`. When unavailable or denied, displays a clear status note and focuses the note textarea so mobile users can use their native Android keyboard dictation mic. |

---

## 9. Detailed Implementation Plan & File Impact Manifest

### 9.1 Authoritative File Impact Manifest

| File Path | Action | Scope & Detailed Changes |
| :--- | :---: | :--- |
| [`vite.config.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/vite.config.js) | **Modify** | Register `crm: resolve(__dirname, 'crm.html')` in `getHtmlInputs()` so Vite bundles `crm.html` and its assets alongside the public pages. |
| [`crm.html`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/crm.html) | **Create** | Private login-protected CRM application shell with `<meta name="robots" content="noindex, nofollow">`, `<link rel="manifest" href="/crm-manifest.webmanifest">`, apple/android PWA meta tags, responsive sidebar/bottom-nav layout, and `<dialog>` containers (Profile Drawer, Add/Edit Client, Add Showing, Add Key Date, Login/Mode Gate). |
| [`src/css/crm.css`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/css/crm.css) | **Create** | Complete **"Parker County Porchlight"** stylesheet: color tokens, rounded tactile cards, desktop 6-column Kanban board, mobile stage tabs & bottom nav bar, client profile drawer, custom SVG illustration containers, confetti canvas overlay, and `390px` / `1440px` responsive rules. |
| [`src/js/crm/crm-app.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/crm-app.js) | **Create** | Main entry point for `crm.html`: initializes auth/demo gate, hydrates store, wires Today Dashboard, Pipeline Kanban/mobile switcher, Clients search/filter directory, Showings view, Key Dates view, Client Profile Drawer, voice-to-text, one-tap auto-logging, and Service Worker registration. |
| [`src/js/crm/models.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/models.js) | **Create** | Constants (stages, Parker County areas, home types, outcomes), `America/Chicago` timezone-safe calendar date helpers, email/phone normalization & deduplication helpers (`upsertLeadIntoState`), follow-up urgency calculator, `extractShowingInstructions()`, and `escapeHtml()`. |
| [`src/js/crm/seed-data.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/seed-data.js) | **Create** | Clearly labeled `[DEMO]` seed dataset (`is_demo: true`) with fake Parker County clients across all 6 stages, overdue and due-today follow-ups, birthdays and closing anniversaries, call/text logs, timestamped notes, new website leads, and showings linked to real listings in [`src/data/listings.json`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/data/listings.json). |
| [`src/js/crm/storage.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/storage.js) | **Create** | Reactive in-memory store & Dual-Mode Repository: connects to Supabase (GoTrue Auth + PostgREST RLS tables via native `fetch()`) when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are configured and authenticated, and provides full local persistence in `localStorage` (`amberly_crm_v1`) with `wipeDemoData()`, `resetDemoData()`, and JSON export/import. |
| [`src/js/crm/lead-bridge.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/lead-bridge.js) | **Create** | Lightweight lead-capture module imported by [`src/js/contact.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/contact.js) (depending only on [`src/js/crm/models.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/models.js)) that auto-adds and deduplicates inquiries from `contact.html` and `/listings/<slug>/index.html` into both `localStorage['amberly_crm_v1']` and the Supabase `capture_website_lead` RPC. |
| [`src/js/crm/illustrations.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/illustrations.js) | **Create** | Original SVG illustrations for the "Parker County Porchlight" brand crest, empty Today state (porch rocker & teacup), empty Clients/Pipeline state (wildflower wreath door), empty Showings state (heart house keys), and empty Key Dates state. |
| [`src/js/crm/confetti.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/confetti.js) | **Create** | Accessible, `prefers-reduced-motion`-aware `<canvas>` confetti burst triggered when a client transitions to `Closed`. |
| [`src/js/contact.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/contact.js) | **Modify** | Wire `initContactForm()` to bind both `#contact-form` and `.listing-inquiry-form`, support `?listing=`, `?address=`, and `?type=` query prefill, call `captureWebsiteLead()` on submission, and display confirmation toasts. |
| [`contact.html`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/contact.html) | **Modify** | Add primary **"Send Inquiry to Amberly"** button (`#btn-form-submit`) to `#contact-form` alongside the Email Client and Copy buttons. |
| [`scripts/build-listings.mjs`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/scripts/build-listings.mjs) | **Modify** | Add `<form class="listing-inquiry-form">` inside `<aside class="showing-card">` on generated `/listings/<slug>/index.html` pages so listing inquiries auto-capture into the CRM tagged with the specific listing. |
| [`scripts/convert-assets.mjs`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/scripts/convert-assets.mjs) | **Modify** | Add rasterization step using `sharp` to generate `public/crm-icon-192.png` (`192x192`), `public/crm-icon-512.png` (`512x512`), `public/crm-icon-maskable-512.png` (`512x512`), and `public/crm-splash.png` (`1080x1920`) from `public/crm-icon.svg`. |
| [`supabase/migrations/20261103000000_amberly_crm.sql`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/supabase/migrations/20261103000000_amberly_crm.sql) | **Create** | Complete Postgres DDL migration strictly in `crm` schema (never `public`): `crm_authenticated` role isolation, `crm.owners`, `crm.normalize_us_phone()`, `crm.is_crm_owner()`, `crm.register_crm_owner()`, 7 CRM tables, indexes, triggers, `crm.due_reminders_v` view, RLS policies, and `crm.capture_website_lead` `SECURITY DEFINER` RPC. |
| [`.env.example`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/.env.example) | **Create** | Environment configuration template for the shared Supabase project (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPABASE_SCHEMA=crm`). |
| [`public/crm-manifest.webmanifest`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/crm-manifest.webmanifest) | **Create** | Installable PWA Web App Manifest with custom icons, splash screen colors (`#FAF6F0` / `#234233`), `start_url: "/crm.html"`, and app shortcuts. |
| [`public/crm-sw.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/crm-sw.js) | **Create** | Network-first with cache-fallback Service Worker for `/crm` offline shell support and future Web Push notification listener. |
| [`public/crm-icon.svg`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/crm-icon.svg) | **Create** | Vector source for the custom Amberly CRM "Parker County Porchlight" brass house-key & wildflower app icon. |
| [`public/crm-icon-192.png`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/crm-icon-192.png) | **Create** | `192x192` PNG PWA icon generated from `public/crm-icon.svg`. |
| [`public/crm-icon-512.png`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/crm-icon-512.png) | **Create** | `512x512` PNG PWA icon generated from `public/crm-icon.svg`. |
| [`public/crm-icon-maskable-512.png`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/crm-icon-maskable-512.png) | **Create** | `512x512` maskable PNG PWA icon with safe-zone padding for Android adaptive icons. |
| [`public/crm-splash.png`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/crm-splash.png) | **Create** | `1080x1920` PNG splash screen image for Android PWA / Capacitor launch screen. |
| [`capacitor.config.json`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/capacitor.config.json) | **Create** | Capacitor Android configuration (`appId: "com.amberlyplyler.crm"`, `appName: "Amberly CRM"`, `webDir: "dist"`, splash screen configuration). |
| [`public/robots.txt`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/robots.txt) | **Modify** | Add `Disallow: /crm` and `Disallow: /crm.html` to prevent search engine indexing of the private CRM entry point. |
| [`README.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/README.md) | **Modify** | Add **Amberly CRM** setup, Supabase migration instructions, Demo Mode / Wipe / Reset guide, PWA installation, and Capacitor Android wrap instructions. |

### 9.2 Phased Implementation & Checkpoints

1. **Phase 1: Database Schema, Core Models, Seed Data & Dual Storage Adapter**:
   * Create [`supabase/migrations/20261103000000_amberly_crm.sql`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/supabase/migrations/20261103000000_amberly_crm.sql), [`src/js/crm/models.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/models.js), [`src/js/crm/seed-data.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/seed-data.js), [`src/js/crm/storage.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/storage.js), and [`src/js/crm/lead-bridge.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/lead-bridge.js).
   * *Checkpoint 1*: Verify date math (`America/Chicago`), email/phone normalization, deduplication, and `storage.js` CRUD operations in Node.
2. **Phase 2: Public Website Lead Capture Integration**:
   * Update [`contact.html`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/contact.html), [`src/js/contact.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/contact.js), and [`scripts/build-listings.mjs`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/scripts/build-listings.mjs) to wire `.listing-inquiry-form` and `#contact-form` to `captureWebsiteLead()`.
   * *Checkpoint 2*: Run `node scripts/build-listings.mjs` and `node src/js/validate-data.js` to confirm static listing generation passes.
3. **Phase 3: PWA Icons, Manifest, Service Worker & Capacitor Config**:
   * Create [`public/crm-icon.svg`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/crm-icon.svg), update [`scripts/convert-assets.mjs`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/scripts/convert-assets.mjs) to generate the PNG icons and splash screen via `sharp`, and create [`public/crm-manifest.webmanifest`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/crm-manifest.webmanifest), [`public/crm-sw.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/crm-sw.js), [`capacitor.config.json`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/capacitor.config.json), and [`public/robots.txt`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/public/robots.txt).
   * *Checkpoint 3*: Confirm all icon and splash PNG assets exist on disk with valid dimensions.
4. **Phase 4: CRM Application Shell, "Parker County Porchlight" UI, Illustrations & Confetti**:
   * Create [`src/js/crm/illustrations.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/illustrations.js), [`src/js/crm/confetti.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/confetti.js), [`src/css/crm.css`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/css/crm.css), [`crm.html`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/crm.html), and [`src/js/crm/crm-app.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/js/crm/crm-app.js), and register `crm.html` in [`vite.config.js`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/vite.config.js).
   * *Checkpoint 4*: Run `npm run build` and verify exit code `0` with `dist/crm.html` emitted and zero Three.js chunks imported by `crm.html`.
5. **Phase 5: End-to-End Playwright Verification, Visual Audit (`390px` & `1440px`), Code Review & Documentation**:
   * Run automated Playwright tests and capture full screenshots at `390px` and `1440px`, run `egm-review` on the finished code and UI, update [`README.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/README.md), and run `egm-drift-report`.

### 9.3 Verification & Test Plan

1. **Build & Data Validation**:
   * Execute `npm run build` (`sync-listings.mjs` → `sync-reviews.mjs` → `validate-data.js` → `validate-floorplans.mjs` → `build-listings.mjs` → `vite build`) and verify exit code `0` with `dist/crm.html` generated and zero Three.js leakage in the CRM bundle.
2. **End-to-End Automated Playwright Verification (`390px` Mobile & `1440px` Desktop)**:
   * Verify **Auto-Add Leads & Deduplication**: Submit an inquiry on `/contact.html` and on `/listings/7101-horseshoe-bend-trail/`; confirm the lead appears in `/crm` with the listing tag and timestamp, and submitting again with the same phone/email updates the existing client without creating a duplicate.
   * Verify **Pipeline**: Confirm all 6 stages (`Lead`, `Touring`, `Offer`, `Under Contract`, `Closed`, `Lost / Archived`) display accurate counts, support desktop drag-and-drop and mobile tap stage changes, and trigger confetti + Closing Anniversary key date creation when moving a client to `Closed`.
   * Verify **Client Profile, Notes (Voice-to-Text), & Call/Contact Log**: Create/edit a client profile, add a timestamped note, trigger a one-tap call/text action, verify automatic contact logging, `"Last contacted today"` badge update everywhere, and quick-outcome / undo bar functionality.
   * Verify **Follow-Up Reminders, Key Dates, Showing Tracker, Today Dashboard, & Search/Filter**: Confirm overdue clients sort to the top, key dates display advance reminders, showings link to [`src/data/listings.json`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/src/data/listings.json) (`7101 Horseshoe Bend Trail`, `2856 Fox Trail Lane`, `605 28th Avenue`) with decoded showing instructions as well as custom addresses, and search/filter by stage, tag, area, price, and overdue status work accurately.
   * Verify **Demo Data Wipe & Reset**: Click **Wipe Demo Data**, verify empty states with custom SVG illustrations, then click **Reset Demo Data** and verify restoration.
   * Capture screenshots at both **`390px` (Mobile)** and **`1440px` (Desktop)** across every main CRM screen (Porchlight Welcome/Login Gate, Today Dashboard, Pipeline Board, Client Directory & Filters, Client Profile Drawer — Overview/Notes/Contact Log/Showings/Key Dates, Showing Tracker, Key Dates, and Empty States after Wipe) and verify zero element bounding-box overlap, minimum `8px` control spacing, and zero horizontal overflow (`scrollWidth <= clientWidth`).

---

*Drafted and Remediated with EGM (`egm-draft` & `egm-review-loop`)*
