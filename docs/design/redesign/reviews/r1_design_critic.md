Severity: Blocker
Affected Scope: docs/design/redesign/design.md (Section 3.1, 4, 7), src/js/crm/storage.js (sanitizeClientForDb, restoreClient, flushDirtyOps)
Finding: Broken database synchronization and dirtyOps queue deadlock during client restore and unmigrated database fallback (R4).
1. Client restore data loss on Supabase: Section 3.1 states `restoreClient(id)` clears the four archive fields (`archive_reason`, `archive_note`, `archived_at`, `archived_from_stage`). Section 4 line 64 and `storage.js` (`sanitizeClientForDb`) state: "Client PATCH/POST bodies include the three new archive columns only when they have values, so clients that were never archived still save against a database without the new migration." Under PostgREST HTTP PATCH semantics, omitting keys from the payload leaves their remote column values untouched. Because null fields are stripped, restoring a client locally never clears `archive_note`, `archived_at`, or `archived_from_stage` in PostgreSQL. Subsequent calls to `syncFromSupabase()` or queries from other clients will merge stale archive metadata back into local state.
2. Queue lockup on unmigrated databases: If an agent archives a client while connected to an unmigrated database, `archive_note`, `archived_at`, and `archived_from_stage` are populated with non-null values. They are included in the PATCH body. PostgREST immediately rejects the request with HTTP 400 (`column "archived_at" of relation "clients" does not exist`). Unlike `liked_houses` (which is skipped in `flushDirtyOps`), an unhandled error on `clients` halts the queue at line 569 (`return { ok: false, error: msg }`), permanently blocking all subsequent client edits, stage transitions, notes, and contact logs from syncing.
Recommendation:
1. When syncing with a migrated database, explicit `null` values must be retained in the PATCH payload for restored clients to clear archive columns in PostgreSQL.
2. For unmigrated database resilience (R4), `flushDirtyOps` must catch schema mismatch errors (HTTP 400 with missing column code/message) on `clients` without terminating the sync queue, or gate new schema columns behind a database migration handshake.

---

Severity: Major
Affected Scope: docs/design/redesign/design.md (Section 1.1, lines 12–17)
Finding: Today screen deduplication precedence silences incoming website inquiries from existing clients (R1, R2).
Section 1.1 defines the bucketing precedence order as: Overdue > Due today > New leads > Key dates. If an existing client who has been contacted in the past (e.g. in `touring` or `closed`) is overdue for a routine follow-up, and then submits a new website contact form or listing inquiry, `lead-bridge.js` sets `has_unread_lead = true`. Under Rule 3, the client matches the `overdue` condition first and is placed exclusively into the `overdue` bucket. An urgent inbound customer inquiry asking for a showing will be buried inside routine overdue check-ins and will not appear in the "New leads" bucket, causing the "New leads" stat tile and card count to diverge and hiding incoming leads from the agent.
Recommendation:
Invert the precedence between inbound unread leads and routine follow-up timers. Any active client with `has_unread_lead === true` must be placed in the `newLeads` bucket before evaluating timer-based `overdue` and `dueToday` rules.

---

Severity: Major
Affected Scope: docs/design/redesign/design.md (Section 1.3 line 31; Section 3.3)
Finding: Underspecified action sheet architecture and focus management on client cards.
Section 1.3 states Row 5 includes "a More button (opens the action sheet: Log tour, Snooze 3 days, Archive)". Section 1.4 defines `<dialog id="crm-contact-dialog">` with exact dimensions and accessibility behavior, but the card "action sheet" has no architectural specification. The document does not specify whether this is a native `<dialog>`, a popover, or an inline menu; how focus is trapped and restored; how backdrop clicks and Escape key dismissals are handled; or how it behaves on desktop viewports (where bottom sheets are an anti-pattern). Furthermore, Section 3.3 states Archive opens "the confirm dialog with a segmented control ... and an optional text field", conflating the simple generic confirm modal (`openConfirmModal`, QA Fix 10) with a complex form dialog.
Recommendation:
Explicitly specify `<dialog id="crm-action-sheet">` and `<dialog id="crm-archive-dialog">` (or define dedicated modal markup), detailing trigger attributes (`data-open-actions="${client.id}"`), responsive positioning (bottom sheet at 390px, dropdown/anchored popover at 1440px), focus restoration, and form submission semantics.

---

Severity: Major
Affected Scope: docs/design/redesign/design.md (Section 4 line 60; Section 5.4), docs/feature-inventory.md (Item D2)
Finding: Profile tab strip overflow and touch target collision at 390px mobile viewport (QA Fix 5).
Feature Inventory D2 specifies adding a 6th tab (`Liked`) to the existing profile dialog tabs (`Overview`, `Notes`, `Log`, `Showings`, `Key dates`). QA Fix 5 previously resolved tab squishing at 390px by adding `flex-wrap: wrap`. Adding `Liked (N)` brings the total to 6 tabs with badge counters. Within a 390px viewport with modal padding and 44px touch target height constraints, 6 tabs will wrap into 3 vertical rows, pushing client profile content below the fold. Section 5.4 lacks a responsive specification for profile dialog tab navigation.
Recommendation:
Specify a mobile-friendly tab navigation strategy for the profile modal at 390px, such as a horizontally scrollable container with scroll snapping (`overflow-x: auto; scrollbar-width: none;`), or shortened tab labels (`Dates`, `Homes`) to ensure compliance with 44px tap targets and zero horizontal viewport overflow.

---

Severity: Major
Affected Scope: docs/design/redesign/design.md (Section 2 lines 44, 47), docs/feature-inventory.md (Items C1, C7)
Finding: Kanban drag-and-drop interaction breaks when a stage filter is active.
Section 2 line 44 specifies: "Stage filter: when it is not 'all', the board renders only that stage column (desktop) and selects that stage tab (mobile); other tabs still show counts, which will be 0." Section 2 line 47 asserts: "Drag and drop and mobile swipe stay." When an agent selects a stage filter on desktop (e.g. "Touring"), only the Touring column is rendered in the DOM. Drag-and-drop requires a target column to emit `dragover` and `drop` events. With all other columns hidden, drag-and-drop is non-functional.
Recommendation:
Specify board behavior during stage filtering: either disable draggable handles and show a visual indicator when a single stage column is isolated, or retain empty column drop targets on the desktop board while filtering.

---

Severity: Major
Affected Scope: docs/design/redesign/design.md (Section 1.4 line 38), src/js/crm/storage.js (logContact)
Finding: Contact chooser API signature mismatch and potential protocol navigation cancellation.
1. Signature mismatch: Section 1.4 states "the existing handler runs `store.logContact(clientId, channel, 'Connected')`". In `src/js/crm/storage.js`, the signature is `logContact(clientId, { channel = 'call', outcome = 'Connected', note = '', contactedAt } = {})`. Passing positional strings passes a primitive string as the second parameter, causing the third argument `'Connected'` to be discarded.
2. Navigation race condition: Invoking `dialog.close()` synchronously in the click event listener before the browser dispatches `tel:` or `sms:` URIs can terminate protocol handler execution in WebKit and Chromium when the link or dialog unmounts.
Recommendation:
Update the specification to use `store.logContact(clientId, { channel, outcome: 'Connected' })`, and specify that dialog dismissal and outcome bar triggering must occur on the next event loop tick (`requestAnimationFrame` or `setTimeout(..., 0)`) to ensure the OS protocol handler launches reliably.

---

Severity: Major
Affected Scope: docs/design/redesign/design.md (Section 5.4, 5.7), docs/feature-inventory.md (Item A6)
Finding: Mobile top bar layout collision and underspecified "More" menu button.
Section 5.7 states: "Key dates on mobile: Today shows the Key dates section with a 'See all' link that opens the Key dates view; the view is also reachable from the top-bar menu button (More)." Section 5.4 sets top bar height to 52px. Feature Inventory A6 specifies keeping view title, sync pill, Retry sync, Safe view, Sign in, and Add client in the top bar. Attempting to fit active view title, sync status pill, Safe View toggle, Auth button, Add Client button, and a new "More" menu button within a 390px mobile header will cause horizontal overflow (violating QA Fix 15). The design does not specify what the top-bar "More" menu contains or how it consolidates existing header controls.
Recommendation:
Specify the exact DOM layout and responsive breakpoints for `#crm-topbar`. Consolidate secondary header actions (Client-Safe View toggle, Sign In / Mode, and Key Dates navigation) into the top-bar "More" dropdown/drawer on viewports under 640px.

---

Severity: Major
Affected Scope: docs/design/redesign/design.md (Section 7 line 107)
Finding: Invalid PostgreSQL DDL syntax in migration specification.
Section 7 line 107 specifies:
`ALTER TABLE crm.clients ADD COLUMN IF NOT EXISTS archive_note TEXT CHECK (archive_note IS NULL OR char_length(archive_note) <= 240), archived_at TIMESTAMPTZ, archived_from_stage TEXT CHECK (archived_from_stage IS NULL OR archived_from_stage IN ('lead','touring','offer','under_contract','closed'));`
In PostgreSQL, chaining multiple column additions in a single `ALTER TABLE` statement requires repeating `ADD COLUMN [IF NOT EXISTS]` before each column definition. Executing the statement as written fails with a PostgreSQL syntax error (`syntax error at or near "archived_at"`).
Recommendation:
Update the migration DDL to repeat `ADD COLUMN IF NOT EXISTS` for each added column:
`ALTER TABLE crm.clients ADD COLUMN IF NOT EXISTS archive_note TEXT ..., ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS archived_from_stage TEXT ...;`

---

Severity: Major
Affected Scope: docs/design/redesign/design.md (Section 1.2, 5.4, 5.5), docs/feature-inventory.md (Item A8)
Finding: Omission of Overdue counter in stat tiles and divergence from approved mockup.
Feature Inventory A8 requires: "Greeting + stat strip (due today, overdue, new leads, showings, key dates) | CHANGE: restyled into stat tiles". Approved mockup `crm-mockup-middle.png` displays three tiles at 390px: `Due today`, `New leads`, and `Birthday`. The design document notes that stat tiles skip archived clients (§1.2), but never defines the full tile manifest for desktop vs mobile. If Overdue is omitted on mobile as depicted in the mockup, Amberly loses visibility into her most critical triage count. If Overdue is lumped into Due Today, the stat tile count will conflict with the Today section counts.
Recommendation:
Specify the stat tile schema explicitly: on desktop (>=1024px), display all 5 tiles (`Overdue`, `Due today`, `New leads`, `Showings`, `Key dates`). On mobile (390px), either provide a horizontally swipeable tile row or explicitly define the label and aggregation formula (e.g., `Due / Overdue`) to preserve triage visibility without breaking the 390px layout.

---

Severity: Nit
Affected Scope: docs/design/redesign/design.md (Section 1.3 line 30)
Finding: Focus reset on `<summary>` toggle string re-render (R7).
Section 1.3 line 30 specifies tracking open states for `Looking for` and `Must-haves` `<details>` elements in `uiState.openDetails`. Re-rendering the view via `innerHTML` rebuilding restores the `open` attribute, but drops browser focus from the active `<summary>` element. For keyboard and screen reader users, toggling details will dump focus back to `document.body`.
Recommendation:
Specify that re-renders triggered by `<details>` toggles must preserve and re-apply focus to the active `<summary>` element.

---

Severity: Nit
Affected Scope: docs/design/redesign/design.md (Section 5.5 lines 92–93), public/crm-sw.js
Finding: Uncached WebP art in service worker precache list.
`public/crm-sw.js` precaches only `/crm.html`, `/crm-manifest.webmanifest`, `/crm-icon.svg`, `/crm-icon-192.png`, and `/crm-icon-512.png`. New icons (`src/assets/crm/icons/*.webp`) and hero art (`src/assets/crm/art/*.webp`) are fetched network-first. If an agent launches the PWA offline before navigating to all screens, empty-state illustrations and icons will fail to render.
Recommendation:
Specify CSS background color fallbacks for all icon and illustration containers, or add core navigation icons to the service worker cache strategy.
