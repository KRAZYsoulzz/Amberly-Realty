### Finding 1
* **Severity**: Blocker
* **Affected Scope**: `docs/design/redesign/design.md` Section 7 (lines 106–112) & Section 4 (lines 58–65); `supabase/migrations/20261104000000_amberly_crm_liked_archive.sql`
* **Finding**: Incomplete SQL DDL schema for `crm.liked_houses` and migration definition gaps.
  Section 7 uses high-level placeholders:
  `CREATE TABLE IF NOT EXISTS crm.liked_houses (...) with owner_id UUID NOT NULL REFERENCES crm.owners(user_id) ON DELETE CASCADE DEFAULT auth.uid(), client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE, length checks, listing_url check listing_url ~* '^https?://', index on (client_id, created_at DESC), updated_at trigger using crm.set_updated_at().`
  The design omits concrete column definitions, data types, nullabilities, and defaults for `id`, `address`, `city`, `price`, `listing_id`, `listing_slug`, `listing_url`, `is_amberly_listing`, `note`, `is_demo`, `created_at`, and `updated_at`. It also leaves "length checks" and the exact trigger syntax unspecified. If left to the implementer, column types (e.g., `price INTEGER` vs `NUMERIC`, length limits on `address` vs `note`) will diverge from the client-side validation in [`src/js/crm/liked.js`](file:///workspace/amberly/repo/src/js/crm/liked.js#L6-L55) and existing table standards in [`supabase/migrations/20261103000000_amberly_crm.sql`](file:///workspace/amberly/repo/supabase/migrations/20261103000000_amberly_crm.sql#L150-L260). Furthermore, the `crm.due_reminders_v` update specifies `WHERE c.stage <> 'lost_archived'` without providing the full view definition, risking accidental removal of the `snoozed_until` filter.
* **Recommendation**: Provide the complete, copy-pasteable SQL DDL for `20261104000000_amberly_crm_liked_archive.sql`, including:
  1. Full `crm.liked_houses` table definition with primary key (`id UUID PRIMARY KEY DEFAULT gen_random_uuid()`), length checks (`char_length(btrim(address)) BETWEEN 1 AND 240`, `city <= 120`, `note <= 280`, `listing_id <= 80`, `listing_slug <= 160`, `listing_url <= 500`), URL check `CHECK (listing_url IS NULL OR listing_url ~* '^https?://')`, and defaults (`is_demo BOOLEAN NOT NULL DEFAULT false`, `is_amberly_listing BOOLEAN NOT NULL DEFAULT false`).
  2. The exact trigger statement (`CREATE TRIGGER trg_liked_houses_updated_at BEFORE UPDATE ON crm.liked_houses FOR EACH ROW EXECUTE FUNCTION crm.set_updated_at();`).
  3. The full `CREATE OR REPLACE VIEW crm.due_reminders_v` statement with both `c.stage <> 'lost_archived'` and the active snooze predicate.

---

### Finding 2
* **Severity**: Blocker
* **Affected Scope**: `docs/design/redesign/design.md` Section 1.3 (lines 25–33) & Section 2 (lines 41–48); [`docs/feature-inventory.md`](file:///workspace/amberly/repo/docs/feature-inventory.md) items C2, C3, D1
* **Finding**: Omission of Stage Stepper and Stage `<select>` on cards for mobile Pipeline and Clients directory.
  [`docs/feature-inventory.md`](file:///workspace/amberly/repo/docs/feature-inventory.md) explicitly requires retaining stage progression on cards:
  - `C2`: "Mobile stage tabs with counts, swipe left/right, stage stepper on cards | CHANGE: 5 stages"
  - `C3`: "Stage select on cards and in profile | CHANGE: 5 stages; archive uses Archive action"
  - `D1`: "Clients directory with search/filters and stage stepper | KEEP, archived clients not listed"
  However, Section 1.3 defines a unified `renderClientCard(client, ctx)` with a rigid 5-row structure whose actions row (Row 5) only includes `Contact`, `Note`, `Open`, and `More`. It completely omits where and how the stage stepper (`← Prev`, stage `<select>`, `Next →`) renders. Because mobile devices do not support HTML5 drag-and-drop, mobile users on the Pipeline view and Clients directory will have no way to advance or change client stages without opening the profile dialog.
* **Recommendation**: Explicitly define in Section 1.3 how `renderClientCard(client, ctx)` renders the stage stepper when enabled via `ctx` (e.g., `ctx.showStageStepper: true`). Specify its markup (`data-change-stage-client`, `data-target-stage`, and `<select data-stage-select-client>`) restricted to the 5 active stages (`ACTIVE_STAGES`), placed between Row 4 and Row 5 or within the card action block.

---

### Finding 3
* **Severity**: Major
* **Affected Scope**: `docs/design/redesign/design.md` Section 1.4 (line 38); [`src/js/crm/storage.js`](file:///workspace/amberly/repo/src/js/crm/storage.js#L1162)
* **Finding**: Incompatible API call signature for `store.logContact`.
  Section 1.4 states:
  `store.logContact(clientId, channel, 'Connected')`
  However, in [`src/js/crm/storage.js`](file:///workspace/amberly/repo/src/js/crm/storage.js#L1162), the implementation signature is:
  `logContact(clientId, { channel = 'call', outcome = 'Connected', note = '', contactedAt = null } = {})`
  Passing positional strings will cause `{ channel }` destructuring in `storage.js` to evaluate to `undefined`, silently defaulting the channel to `'call'` regardless of whether the user clicked Call, Text, or Email.
* **Recommendation**: Correct the invocation specification in Section 1.4 to match the existing object signature: `store.logContact(clientId, { channel, outcome: 'Connected' })`.

---

### Finding 4
* **Severity**: Major
* **Affected Scope**: `docs/design/redesign/design.md` Section 1.3 (line 31) & Section 3.3 (line 56); [`crm.html`](file:///workspace/amberly/repo/crm.html)
* **Finding**: Undefined DOM structure, markup, and event contracts for Card "More" Action Sheet.
  Section 1.3 specifies a `More` button on cards that "opens the action sheet: Log tour, Snooze 3 days, Archive", and Section 3.3 references "card action sheet". Unlike the Contact Chooser dialog, which is explicitly detailed in Section 1.4 (`<dialog id="crm-contact-dialog">`, attributes, dimensions), the action sheet has no defined DOM element in [`crm.html`](file:///workspace/amberly/repo/crm.html), no specified ID, no trigger attribute contract, and no click handling specification.
* **Recommendation**: Specify the action sheet container element in [`crm.html`](file:///workspace/amberly/repo/crm.html) (e.g., `<dialog id="crm-card-actions-dialog">`), document the trigger attribute on the More button (`data-open-card-menu="${clientId}"`), and define the event delegation handlers for its three actions (`data-action="log-tour"`, `data-action="snooze"`, `data-action="archive"`).

---

### Finding 5
* **Severity**: Major
* **Affected Scope**: `docs/design/redesign/design.md` Section 3.3 (lines 55–57); [`src/js/crm/crm-app.js`](file:///workspace/amberly/repo/src/js/crm/crm-app.js#L108-L135); [`docs/feature-inventory.md`](file:///workspace/amberly/repo/docs/feature-inventory.md) item A10
* **Finding**: Archive confirm dialog form interaction cannot be fulfilled by existing `openConfirmModal`.
  Section 3.3 states that the Archive action "opens the confirm dialog with a segmented control (`Lost` / `Archived`, default Archived) and an optional text field 'Reason'. Confirm button text: `Archive`. Cancel: `Cancel`."
  The existing `openConfirmModal` helper in [`src/js/crm/crm-app.js`](file:///workspace/amberly/repo/src/js/crm/crm-app.js#L108-L135) only renders static paragraph text (`<p>${escapeHtml(message)}</p>`) and accepts a parameterless `onConfirm` callback. It provides no mechanism for rendering interactive form inputs, managing segmented control selection, or passing form values (`reason`, `note`) to the confirm handler.
* **Recommendation**: Specify whether `openConfirmModal` is extended to support custom interactive body markup and form serialization (`onConfirm(formData)`), or introduce a dedicated `<dialog id="crm-archive-dialog">` with explicit DOM IDs for the segmented control options (`#crm-archive-reason-lost`, `#crm-archive-reason-archived`) and reason note (`#crm-archive-note-input`).

---

### Finding 6
* **Severity**: Major
* **Affected Scope**: `docs/design/redesign/design.md` Section 4 (lines 60–63); [`src/js/crm/crm-app.js`](file:///workspace/amberly/repo/src/js/crm/crm-app.js#L1200-L1380)
* **Finding**: Undefined UI presentation and state mechanics for Adding/Editing Liked Houses in Profile.
  Section 4 specifies:
  "UI: profile tab `Liked`. List of cards, `Add` button, `Edit` and `Remove` per row. Form fields: `Listing` select (first option 'Other address', then Amberly listings from `listings.json`), `Address` (prefilled from a picked listing, editable), `Note` (max 280), `Link` (optional URL)."
  The design omits:
  1. The form display pattern: whether adding/editing uses an inline collapsible form within the tab (analogous to `#profile-note-form`) or a modal dialog.
  2. UI state management for edit mode (e.g., `uiState.editingLikedHouseId`).
  3. Exact method signatures for store updates (`store.addLikedHouse(clientId, data)` vs `store.addLikedHouse(data)`).
* **Recommendation**: Document the concrete form pattern for the Liked tab in `crm-app.js` (inline collapsible form toggled by `#btn-add-liked-house`), state tracking (`uiState.activeLikedHouseId`), and define explicit store function signatures:
  - `store.addLikedHouse(clientId, houseInput)`
  - `store.updateLikedHouse(houseId, houseInput)`
  - `store.deleteLikedHouse(houseId)`

---

### Finding 7
* **Severity**: Major
* **Affected Scope**: `docs/design/redesign/design.md` Section 5.4 (lines 90–91), Section 5.7 (line 98), Section 9 (line 132); [`crm.html`](file:///workspace/amberly/repo/crm.html#L80-L111); [`docs/feature-inventory.md`](file:///workspace/amberly/repo/docs/feature-inventory.md) items A3, F3
* **Finding**: Missing top-bar menu button ("More") in shell for mobile Key Dates navigation.
  Section 5.7 and decision D5 state that Key Dates is removed from mobile bottom navigation and "is also reachable from the top-bar menu button (More)".
  In [`crm.html`](file:///workspace/amberly/repo/crm.html#L80-L111), the mobile top bar contains only the brand title, sync pill, `Safe View`, `Mode`, and `+ Client`. There is no top-bar "More" menu button in the markup, nor is one defined anywhere in Section 5 or Section 6. Without this element, users on mobile have no route to navigate to Key Dates from Pipeline, Clients, Showings, or Archived.
* **Recommendation**: Either specify the exact markup and dropdown behavior for a `#btn-header-more` button in [`crm.html`](file:///workspace/amberly/repo/crm.html), or clarify that mobile navigation to Key Dates is accessed via the "See all" action on Today and URL routing (`?tab=keydates`).

---

### Finding 8
* **Severity**: Major
* **Affected Scope**: [`docs/feature-inventory.md`](file:///workspace/amberly/repo/docs/feature-inventory.md) item J4; `docs/design/redesign/design.md` Section 1.4 (lines 34–40) & Section 4; [`src/js/crm/crm-app.js`](file:///workspace/amberly/repo/src/js/crm/crm-app.js#L1445-L1455)
* **Finding**: Unspecified Contact Chooser replacement in Client Profile modal header.
  [`docs/feature-inventory.md`](file:///workspace/amberly/repo/docs/feature-inventory.md) item J4 requires: "Contact chooser (Call / Text / Email) on every card and profile". Section 1.4 details the button on client cards (`data-open-contact="<clientId>"`), but Section 4 and Section 1.4 omit the profile header where three separate buttons (`📞 Call`, `💬 Text`, `✉️ Email`) currently live in [`src/js/crm/crm-app.js`](file:///workspace/amberly/repo/src/js/crm/crm-app.js#L1445-L1455).
* **Recommendation**: Explicitly specify that the Client Profile modal header replaces the legacy three contact buttons with a single Contact chooser button: `<button type="button" class="crm-btn crm-btn-primary crm-btn-sm" data-open-contact="${client.id}"><span>Contact</span></button>`.

---

### Finding 9
* **Severity**: Major
* **Affected Scope**: `docs/design/redesign/design.md` Section 8 (lines 114–126); [`package.json`](file:///workspace/amberly/repo/package.json)
* **Finding**: Undefined test runner script and missing Chrome launch configuration for Playwright.
  Section 8 specifies end-to-end tests in `tests/crm/crm.e2e.mjs` using `node:test` and `playwright-core`. However:
  1. [`package.json`](file:///workspace/amberly/repo/package.json) contains no test script (e.g. `"test:crm"`).
  2. In Linux environments without bundled Playwright browsers, `playwright-core` requires an explicit executable path (`/usr/bin/google-chrome`) or `channel: 'chrome'`, or `chromium.launch()` will fail.
  3. The document does not specify whether the tests launch against a running Vite dev server or spawn `vite preview` internally.
* **Recommendation**: Add `"test:crm": "node --test tests/crm/crm.e2e.mjs"` to `package.json` scripts, and specify in Section 8 that the test harness must pass `executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome'` and connect to Vite at `http://localhost:5173/crm`.

---

### Finding 10
* **Severity**: Nit
* **Affected Scope**: `docs/design/redesign/design.md` Section 1.1 (line 9) vs [`src/js/crm/today.js`](file:///workspace/amberly/repo/src/js/crm/today.js#L21-L34)
* **Finding**: Mismatch in `buildTodayBuckets` signature and return contract.
  Section 1.1 specifies `buildTodayBuckets(state, today, filters)` returning `{ overdue, dueToday, newLeads, keyDates }`. However, in the drafted implementation ([`src/js/crm/today.js`](file:///workspace/amberly/repo/src/js/crm/today.js#L34)), the signature is `buildTodayBuckets(state, todayStr, clients)` (taking pre-filtered clients) and returns `{ overdue, dueToday, newLeads, keyDates, chipsByClient, total }`. The `chipsByClient` map is required to render the key-date chips on cards in other buckets.
* **Recommendation**: Update Section 1.1 to specify the exact signature `buildTodayBuckets(state, todayStr, filteredClients)` and explicitly document `chipsByClient` in the returned object.

---

### Finding 11
* **Severity**: Nit
* **Affected Scope**: `docs/design/redesign/design.md` Section 1.1 (line 19), Section 5.4 (line 89), Section 8 (line 116)
* **Finding**: Layout column wrapping may conflict with sequential DOM order test.
  Section 8 Test 1 asserts that the Today DOM order is strictly `Overdue -> Due today -> New leads -> Key dates`. Section 5.4 specifies a two-column desktop grid where cards are on the left and Key dates and Showings are on the right. Using nested column wrapper divs (as in legacy `crm-today-grid`) will place all card buckets before the right-hand column, which risks failing the assertion if Key dates is wrapped inside the second column.
* **Recommendation**: Specify that the desktop Today dashboard uses a flat CSS Grid on the container (e.g., cards mapped to `grid-column: 1` and Key dates/Showings mapped to `grid-column: 2`) without intermediate column wrapper divs, preserving sequential DOM order.

---

### Finding 12
* **Severity**: Nit
* **Affected Scope**: `docs/design/redesign/design.md` Section 1.3 (line 30)
* **Finding**: Undefined handling for empty `must_haves` in card disclosures.
  Section 1.3 states cards render two `<details>` disclosures: `Looking for` and `Must-haves`. Many client records have an empty `must_haves` array. The design does not specify whether the `Must-haves` `<details>` disclosure should be omitted or rendered with an empty placeholder.
* **Recommendation**: Specify that when `client.must_haves` is empty or missing, the `Must-haves` `<details>` element is omitted from the card.
