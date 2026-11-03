Finding 1
Severity: Blocker
Affected Scope: `docs/design/redesign/design.md` (lines 38), `src/js/crm/crm-app.js` (lines 2253-2260), `src/js/crm/storage.js` (lines 1044-1055)
Finding: Contradicts the Code. The design states that on link click, "the existing handler runs `store.logContact(clientId, channel, 'Connected')`". In actual implementation, `store.logContact` takes an options object as its second argument: `store.logContact(clientId, { channel = 'call', outcome = 'Connected', note = '', contactedAt } = {})`. The existing click handler in `src/js/crm/crm-app.js` calls `store.logContact(clientId, { channel, outcome: 'Connected', note: ... })`. Calling `store.logContact(clientId, channel, 'Connected')` treats the string `channel` as the options object (destructuring `channel.channel` to `undefined`, which defaults to `'call'`), and completely drops `'Connected'`.
Recommendation: Update line 38 of `docs/design/redesign/design.md` to reflect the actual function signature: `store.logContact(clientId, { channel, outcome: 'Connected', note })`.

Finding 2
Severity: Major
Affected Scope: `docs/design/redesign/design.md` (lines 4, 102-105)
Finding: File Operations Not Explicitly Categorized. The design lists touched files in line 4 (`crm.html`, `src/css/crm.css`, `src/js/crm/*`, `public/crm-*`, `supabase/migrations/`, `tests/crm/`) and lists selected JS files in Section 6, but fails to mark each file with explicit `Create`, `Modify`, or `Delete` actions. Specifically, existing files such as `src/js/crm/illustrations.js`, `src/js/crm/confetti.js`, `public/crm-manifest.webmanifest`, `public/crm-sw.js`, PWA icons in `public/crm-*`, and `supabase/migrations/20261103000000_amberly_crm.sql` are left without designated lifecycle operations.
Recommendation: Explicitly categorize all touched paths into distinct `Create`, `Modify`, `Delete`, or `Keep Unchanged` manifests across Section 6 and Section 7.

Finding 3
Severity: Major
Affected Scope: `docs/design/redesign/design.md` (line 124)
Finding: Non-Existent References. Section 8 line 124 states under regression testing: "(existing scripts re-run)". There are no pre-existing test scripts or test harnesses in `scripts/` or `package.json` for running CRM regressions.
Recommendation: Clarify line 124 to indicate that regression test cases will be newly implemented within `tests/crm/crm.e2e.mjs` rather than re-running existing scripts.

Finding 4
Severity: Major
Affected Scope: `docs/design/redesign/design.md` (line 63), `src/js/crm/storage.js` (lines 1540-1570)
Finding: Non-Existent References. Section 4 line 63 lists `getLikedHouses(clientId)` among the store functions. The store in `src/js/crm/storage.js` exports `addLikedHouse`, `updateLikedHouse`, and `deleteLikedHouse`, but does not provide or export `getLikedHouses(clientId)`. Client liked houses are accessed via `state.liked_houses.filter(h => h.client_id === clientId)` identical to notes, showings, and key dates.
Recommendation: Either update `storage.js` to explicitly expose `getLikedHouses(clientId)` or revise line 63 to state that liked houses are queried directly from `store.getState().liked_houses`.

Finding 5
Severity: Major
Affected Scope: `docs/design/redesign/design.md` (line 42), `src/js/crm/models.js` (lines 62-63)
Finding: Contradicts the Code. Line 42 defines `ACTIVE_STAGES = ['lead','touring','offer','under_contract','closed']`. In `src/js/crm/models.js`, `ACTIVE_STAGES` is exported as an array of stage configuration objects (`STAGES.filter((s) => s.key !== 'lost_archived')`), while the array of stage key strings is exported as `ACTIVE_STAGE_KEYS`. Redefining `ACTIVE_STAGES` as string keys conflicts with the existing model structure and any code referencing stage metadata.
Recommendation: Update line 42 to cite `ACTIVE_STAGE_KEYS = ['lead','touring','offer','under_contract','closed']` for stage key strings, preserving `ACTIVE_STAGES` for stage objects.

Finding 6
Severity: Major
Affected Scope: `docs/design/redesign/design.md` (lines 26-32), `docs/feature-inventory.md` (items C2, D1), `src/js/crm/crm-app.js` (lines 431-450)
Finding: Missing Logic Detail. Feature inventory items C2 ("Mobile stage tabs with counts, swipe left/right, stage stepper on cards") and D1 ("Clients directory with search/filters and stage stepper") require the stage stepper on client cards. The new unified card component `renderClientCard(client, ctx)` in Section 1.3 defines Rows 1–5 but omits the stage stepper controls (`options.showStageStepper` in the current code).
Recommendation: Document where and how the stage stepper is rendered within `renderClientCard` when invoked in mobile Pipeline and Clients directory views (via `ctx.showStageStepper`).

Finding 7
Severity: Major
Affected Scope: `docs/design/redesign/design.md` (lines 35-39, 41-47), `docs/feature-inventory.md` (item J4), `docs/design/redesign/concepts_brief.md` (Goal 2)
Finding: Missing Logic Detail. Concepts brief Goal 2 ("One Contact button per client. It opens a chooser...") and inventory item J4 ("Contact chooser (Call / Text / Email) on every card and profile") require the chooser on every card and profile. Section 1.4 specifies the Contact chooser dialog only in the context of Today client cards. It omits how Kanban cards in the Pipeline board (which currently render separate Call/Text links in `src/js/crm/crm-app.js:830-831`) and the Client Profile modal header (which currently renders separate Call/Text/Email buttons in `src/js/crm/crm-app.js:1444-1446`) integrate the single Contact button and dialog.
Recommendation: Document that Kanban cards and the Client Profile modal header replace their existing multi-button contact groups with the single `Contact` button opening `<dialog id="crm-contact-dialog">`.

Finding 8
Severity: Major
Affected Scope: `docs/design/redesign/design.md` (line 56), `src/js/crm/crm-app.js` (lines 108-135)
Finding: Missing Logic Detail / Unstated Assumptions. Section 3.3 specifies that Archive "opens the confirm dialog with a segmented control (`Lost` / `Archived`, default Archived) and an optional text field 'Reason'". In the existing codebase, `openConfirmModal` only supports plain string messages (`escapeHtml(message)`) without interactive form fields or input data capture. The design does not specify whether `openConfirmModal` is refactored to support interactive form controls or if a dedicated `<dialog id="crm-archive-dialog">` is added to `crm.html`.
Recommendation: Specify the implementation mechanism for capturing archive inputs (e.g. extending `openConfirmModal` options to accept custom form bodies or introducing a dedicated archive dialog in `crm.html`).

Finding 9
Severity: Major
Affected Scope: `docs/design/redesign/design.md` (lines 42, 56), `src/js/crm/crm-app.js` (lines 1438-1442)
Finding: Undocumented Edge Case. Section 2 removes `lost_archived` from `STAGES` used by stage `<select>` elements, and Section 3.3 notes that "no stage select option archives a client any more". However, the Client Profile header contains `#profile-stage-select` populated from `STAGES`. When viewing an archived client, removing `lost_archived` from `<select>` options causes the browser to default-select the first option (`lead`), which risks accidental unarchiving or displaying incorrect stage state.
Recommendation: Document how the profile header displays stage for an archived client (e.g. rendering a read-only "Archived" badge and a "Restore" button in place of the stage `<select>`).

Finding 10
Severity: Nit
Affected Scope: `docs/design/redesign/design.md` (lines 31, 98), `crm.html` (lines 80-110)
Finding: Missing Logic Detail. Section 1.3 line 31 specifies a `More` button on cards that "opens the action sheet: Log tour, Snooze 3 days, Archive", and Section 5.7 line 98 references a "top-bar menu button (More)". Neither the action sheet component nor the mobile top-bar "More" button exists in `crm.html`. Their markup structure and styling are not defined.
Recommendation: Specify the markup and container for the card action sheet (e.g. popover or dialog) and define the top-bar "More" button addition to `crm.html`.

Finding 11
Severity: Nit
Affected Scope: `docs/design/redesign/design.md` (line 108)
Finding: Undocumented Edge Case. Section 7 specifies `listing_url check listing_url ~* '^https?://'`. If a record inserts an empty string `""` for `listing_url` instead of `NULL`, Postgres regex matching fails the check constraint.
Recommendation: Define the constraint as `CHECK (listing_url IS NULL OR listing_url ~* '^https?://')` and ensure empty strings are normalized to `NULL` prior to persistence.

Finding 12
Severity: Nit
Affected Scope: `docs/design/redesign/design.md` (line 23), `docs/feature-inventory.md` (item A8), `src/js/crm/crm-app.js` (lines 2084-2103)
Finding: Missing Logic Detail. Feature inventory A8 specifies restyling the stat strip into stat tiles, and line 23 mentions "stat tiles". In `crm-app.js`, stat pills are interactive buttons that filter overdue clients or switch tabs. The design does not specify whether the restyled stat tiles maintain these shortcut interactions.
Recommendation: Specify the layout, metrics, and click action behaviors of the restyled stat tiles.
