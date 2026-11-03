**What this proposes**
This document outlines a redesign and technical refactor of the Amberly CRM to match an approved storybook-style 3D mockup while eliminating client duplication and visual clutter. It introduces a deduplicated Today screen ordered strictly by urgency (Overdue, Due today, New leads, Key dates), replaces individual communication buttons with a unified Contact chooser, and collapses client criteria behind details disclosures. Pipeline Kanban and stage lists are narrowed to five active stages, moving Lost/Archived records to a dedicated management page with search and restoration. Additionally, the proposal introduces a Liked Houses tracking feature on client profiles with offline local-storage fallback, an accompanying Supabase schema migration, and a comprehensive end-to-end test suite.

**How the existing system works, per this document**
The existing system displays clients across multiple Today sections simultaneously (as leads, inquiries, and follow-ups) with crowded card surfaces and stock emojis. Archived clients reside in a collapsed Kanban rail where only records archived under reason "lost" are muted from reminders, causing "archived" clients to still trigger follow-up alerts. Pipeline stage filter controls do not update the Kanban board, causing column card counts to disagree with visible cards. There is no dedicated interface or schema for storing client-favorited houses, and database constraints restrict archive reasons strictly to "lost" or "archived" without supporting contextual notes.

---

### Finding 1
* **Severity**: Major
* **Affected Scope**: Section 1.4 (`Lines 34-40`), Section 4 (`Line 60`), and `docs/feature-inventory.md` (Item J4)
* **Finding**: The Contact chooser dialog (`<dialog id="crm-contact-dialog">`) is specified for client cards (Row 5), but its integration into the Client Profile drawer is omitted. Feature inventory item J4 requires the Contact chooser on "every card and profile", and existing code in `src/js/crm/crm-app.js` renders three separate Call, Text, and Email buttons in the profile header (`renderClientProfileModal`). The design does not state whether those three buttons are replaced by a single `Contact` button or how the profile drawer triggers the chooser dialog.
* **Recommendation**: Explicitly state in Section 1.4 that the three standalone contact buttons in the profile drawer header are replaced with a single `Contact` button containing `data-open-contact="<clientId>"`, reusing the same `<dialog id="crm-contact-dialog">`.

---

### Finding 2
* **Severity**: Major
* **Affected Scope**: Section 1.4 (`Line 38`)
* **Finding**: API signature mismatch on `store.logContact`. Line 38 states that clicking a contact link runs `store.logContact(clientId, channel, 'Connected')`. In `src/js/crm/storage.js`, the function signature is `logContact(clientId, { channel = 'call', outcome = 'Connected', note = '', contactedAt } = {})`. Passing `channel` as a second positional argument treats the string as the options object, resulting in `channel.channel` evaluating to `undefined` and defaulting to `'call'`—logging every text and email as a phone call.
* **Recommendation**: Update line 38 to pass options as an object: `store.logContact(clientId, { channel, outcome: 'Connected' })`.

---

### Finding 3
* **Severity**: Major
* **Affected Scope**: Section 7 (`Line 108`), Section 4 (`Lines 59-64`)
* **Finding**: Incomplete DDL specification for `crm.liked_houses`. Line 108 defines `CREATE TABLE IF NOT EXISTS crm.liked_houses (...)` using ellipses, omitting column data types, constraints, nullability, and defaults for `address`, `city`, `price`, `listing_id`, `listing_slug`, `listing_url`, `is_amberly_listing`, `note`, and `is_demo`. Furthermore, Section 4 specifies form fields for `Listing`, `Address`, `Note`, and `Link`, but fails to clarify whether `city` and `price` can be entered for custom addresses ("Other address") or if they remain null.
* **Recommendation**: Replace the `(...)` ellipsis in Section 7 with the complete, explicit SQL DDL statement defining all column data types and constraints. Clarify in Section 4 whether custom addresses leave `price` and `city` null or if additional inputs are provided.

---

### Finding 4
* **Severity**: Major
* **Affected Scope**: Section 1.3 (`Lines 25-33`), Section 2 (`Line 47`), `docs/feature-inventory.md` (Items C2, D1)
* **Finding**: Omission of the card stage stepper from `renderClientCard`. Feature inventory baseline items C2 and D1 specify that client cards in the Pipeline mobile card list and Clients directory have a stage stepper (`← prevStage`, `<select>`, `nextStage →`) allowing direct stage promotion. Section 1.3 defines `renderClientCard(client, ctx)` with five fixed rows, omitting the stage stepper and leaving implementers without guidance on where it renders or how `ctx` flags enable it.
* **Recommendation**: Document where the stage stepper is rendered within `renderClientCard` (e.g. an optional row or within the card action block controlled by `ctx.showStageStepper`) when rendered inside the mobile Pipeline and Clients directory views.

---

### Finding 5
* **Severity**: Major
* **Affected Scope**: Section 5.4 (`Line 90`), Section 5.7 (`Line 98`), Section 9 (`Line 132`)
* **Finding**: Undefined UI element and workflow prerequisite: "top-bar menu button (More)". Section 5.7 states: "Key dates on mobile: Today shows the Key dates section with a 'See all' link that opens the Key dates view; the view is also reachable from the top-bar menu button (More)." However, `crm.html` has no top-bar "More" menu button, Section 5.4 omits it from the mobile top-bar specification, and Section 6 does not describe its markup, contents, or behavior.
* **Recommendation**: Define the top-bar menu button in Section 5.4 and Section 6, specifying its HTML element/ID, icon, menu items (e.g., links to Key Dates, Safe View toggle, Auth), and whether it opens a `<dialog>`, popover, or dropdown menu.

---

### Finding 6
* **Severity**: Major
* **Affected Scope**: Section 1.3 (`Line 31`), Section 3.3 (`Line 56`)
* **Finding**: Undefined interaction contract for the card "More" action sheet. Section 1.3 states Row 5 includes a `More` button that "opens the action sheet: Log tour, Snooze 3 days, Archive". The document does not define the DOM structure of this action sheet (whether it is an overlay `<dialog>`, popover, or inline menu), how click-outside/dismissal is handled, or what event "Log tour" triggers (e.g., opening the new showing modal with the client pre-selected).
* **Recommendation**: Define the component type, DOM ID, dismissal mechanism, and specific action triggers for each action in the card action sheet.

---

### Finding 7
* **Severity**: Major
* **Affected Scope**: Section 1.1 (`Lines 9-19`), Section 1.3 (`Line 26`)
* **Finding**: Vague return contract for `buildTodayBuckets` and undefined `ctx` parameter in `renderClientCard`. Section 1.1 states `buildTodayBuckets` returns `{ overdue, dueToday, newLeads, keyDates }` where `keyDates` contains "One entry per client (the soonest date, plus '+N more' text)". It does not specify whether `keyDates` holds raw client records, key date records, or composite objects `{ client, keyDate, moreCount }`. Additionally, line 26 introduces `renderClientCard(client, ctx)` without defining the schema of `ctx` or explaining how `renderClientCard` renders the key date label and chip when iterating over `keyDates`.
* **Recommendation**: Explicitly specify the object structure in the `keyDates` bucket array, and document the properties on `ctx` passed to `renderClientCard(client, ctx)`.

---

### Finding 8
* **Severity**: Major
* **Affected Scope**: Section 1.1 (`Line 18`), `docs/feature-inventory.md` (Item F3)
* **Finding**: Undefined status concept: key dates with status "`today` or `soon`". Section 1.1 filters key dates matching status "`today` or `soon`", but existing code in `src/js/crm/models.js` (`computeKeyDateStatus`) returns boolean flags `isToday`, `isUpcoming`, `isOverdue` and integer `daysUntil`, with no `'soon'` status value. The design does not define what day range constitutes `soon` (e.g., `daysUntil <= reminder_days_before` or `daysUntil <= 7`).
* **Recommendation**: Define the explicit predicate for `soon` (e.g., `daysUntil > 0 && daysUntil <= (kd.reminder_days_before || 7)`).

---

### Finding 9
* **Severity**: Nit
* **Affected Scope**: Section 1.1 (`Line 20`), Section 5.6 (`Line 96`)
* **Finding**: Inconsistent heading naming between sections. Section 1.1 line 20 refers to the section as `"Recent showings"`, whereas Section 5.6 line 96 lists the allowed headings as `"Headings: Overdue, Due today, New leads, Key dates, Recent tours."`
* **Recommendation**: Standardize the heading name to either "Recent showings" or "Recent tours" across both sections.

---

### Finding 10
* **Severity**: Nit
* **Affected Scope**: Section 4 (`Line 61`)
* **Finding**: Missing URL encoding for Google Maps search fallback URL. Line 61 specifies the fallback href as `https://www.google.com/maps/search/?api=1&query=<address>`. Unencoded addresses containing `#` (e.g. suite/unit numbers), `&`, or spaces will produce truncated or invalid navigation URLs.
* **Recommendation**: Specify that `<address>` must be escaped using `encodeURIComponent(address)`.

---

### Finding 11
* **Severity**: Nit
* **Affected Scope**: Section 5.3 (`Line 87`), Section 5.1 (`Lines 68-82`)
* **Finding**: Undefined color token reference: "gold key date". Section 5.3 describes cards as having a "4px colored left stripe by bucket (terracotta overdue, honey due today, teal new, gold key date)". Section 5.1 defines tokens for `--honey`, `--terra`, and `--teal`, but defines no token or hex value for "gold".
* **Recommendation**: Clarify whether key date stripes use `--honey` or define a dedicated token (e.g., `--gold`) in the token table in Section 5.1.

---

### Finding 12
* **Severity**: Nit
* **Affected Scope**: Section 2 (`Lines 43-44`), `docs/feature-inventory.md` (Item C7)
* **Finding**: Ambiguous synchronization between stage filter select and mobile stage tabs. Line 43 specifies: "Stage filter: when it is not 'all', the board renders only that stage column (desktop) and selects that stage tab (mobile); other tabs still show counts, which will be 0." It does not state what happens if the mobile user subsequently taps one of the other stage tabs (whether tapping another tab resets the stage filter or keeps it filtered to 0).
* **Recommendation**: Specify that tapping a mobile stage tab updates the stage filter to match that stage, or clears the filter back to 'all'.

---

### Finding 13
* **Severity**: Nit
* **Affected Scope**: Section 5.4 (`Lines 89-90`), Section 1.1 (`Line 20`), `docs/feature-inventory.md` (Item B4)
* **Finding**: Unstated mobile layout placement for Recent Showings. Section 5.4 specifies the desktop 2-column layout (cards left, key dates and showings right at 1200px+), but for 390px mobile, line 90 does not state where Recent Showings renders or if it is placed below Key Dates.
* **Recommendation**: Explicitly state that on mobile (390px), Recent Showings renders below Key Dates at the bottom of the Today view.

---

### Finding 14
* **Severity**: Nit
* **Affected Scope**: Section 5.5 (`Line 92`), Section 6 (`Line 103`)
* **Finding**: Dynamic runtime asset resolution in ES modules. Section 5.5 references `src/assets/crm/icons/i-*.webp` rendered by `icon(name, size)` in `src/js/crm/icons.js`. In Vite multi-page builds, dynamic image strings constructed at runtime (`<img src="...">`) are not automatically processed by the bundler unless imported or placed in `public/`.
* **Recommendation**: Clarify whether icon assets are located in `public/crm/icons/` so paths resolve directly at runtime (e.g., `/crm/icons/i-${name}.webp`) or imported via `new URL(..., import.meta.url).href`.
