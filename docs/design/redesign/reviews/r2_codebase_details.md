### Review Overview
* **Role**: Codebase Details Goldfish (Technical Quality Auditor)
* **Mode**: REVIEW of Built Implementation (Round 2)
* **Audited Targets**: `crm.html`, `src/css/crm.css`, `src/js/crm/*.js`, `supabase/migrations/20261104000000_amberly_crm_liked_archive.sql`, `tests/crm/crm.e2e.mjs`, `docs/feature-inventory.md`, `docs/design/redesign/design.md` (§10 amendments), `docs/design/shots/*.png`.

---

### Feature Inventory Verification Summary
All 45 functional line items from [feature-inventory.md](file:///workspace/amberly/repo/docs/feature-inventory.md) (Groups A through J) remain intact and operational in the built code:
* **Shell & Nav (A1–A10)**: Clean `/crm` routing, 6-item desktop sidebar with live count badges, 5-item mobile bottom nav, sticky top bar with sync pill, interactive demo banner, greeting with 4 stat tiles, toast with undo/retry action, and generic confirm dialog.
* **Today (B1–B11)**: Strict client deduplication across buckets in precedence order (Overdue > Due today > New leads > Key dates), inquiries merged into New leads, key-date chips on cards for already-placed clients, recent showings property strip, collapsible Looking for / Must-haves via `<details>`, single Contact button opening the bottom-sheet/popover chooser, 3-day snooze from card menu, and complete exclusion of archived clients.
* **Pipeline (C1–C8)**: 5 active stages on board and stage selects, desktop drag-and-drop, mobile stage swipe and card stepper, Closed confetti burst and 1-year closing anniversary date creation, and synchronized filter bar where counts match visible cards.
* **Clients Directory & Profile (D1–D10)**: Active clients listing with stepper, profile modal with 6 tabs (Overview, Notes, Log, Showings, Liked, Dates), Web Speech voice dictation, manual call logging, cascade deletion with confirmation, automatic `has_unread_lead` clearing on profile open, and complete private note/tag redaction under Safe view.
* **Forms & Logs (E1–E4, F1–F4, G1–G4)**: Client add/edit with `name="client_id"` preservation, phone/email duplicate detection, default interval assignment by stage, showings logging with Amberly listing picker and lead auto-advancement to Touring, key dates creation, semantic `tel:`, `sms:`, and `mailto:` protocol links, one-tap contact logging updating `last_contacted_at`, and the quick outcome bar.
* **Store, Sync & Offline (H1–H8, I1–I4, J1–J6)**: Offline local storage fallback (`amberly_crm_v1`), `dirtyOps` queue with transient failure retries, token refresh before expiry, merge sync handling `liked_houses`, demo wipe/reset, untouched website lead bridge, PWA manifest with teal `#0F5E5C` theme, dedicated Lost/Archived view with search and Restore, Liked houses tab with link validation and confirm dialog, and custom 3D webp icon set.

---

### Findings

#### 1. Missing Read-Only Stage Badge in Archived Client Profile Header
* **Severity**: Major
* **Affected Scope**: [views.js:860-867](file:///workspace/amberly/repo/src/js/crm/views.js#L860-L867), [profile-overview-1440.png](file:///workspace/amberly/repo/docs/design/shots/profile-overview-1440.png), [profile-overview-390.png](file:///workspace/amberly/repo/docs/design/shots/profile-overview-390.png)
* **Finding**: 
  Design §10.8 explicitly mandates: *"Profile header for an archived client shows a read-only stage badge and a Restore button instead of the stage select."* 
  In [`renderProfileHtml()`](file:///workspace/amberly/repo/src/js/crm/views.js#L860-L867), when `client.stage === 'lost_archived'`, `.crm-profile-bar` conditionally renders only the Restore button and Contact button:
  ```javascript
  client.stage === 'lost_archived'
    ? btn('Restore', `data-restore-client="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'restore' })
    : stageSelect(client, 'profile-stage-select')
  ```
  The read-only stage badge (e.g. `badge('Lost', 'terra')` or `badge('Archived', 'neutral')`) was omitted from the profile header bar, leaving the user with no visual stage indicator in the header for archived clients.
* **Recommendation**: 
  Render the read-only stage badge next to the Restore button when `client.stage === 'lost_archived'`:
  ```javascript
  client.stage === 'lost_archived'
    ? `${badge(client.archive_reason === 'lost' ? 'Lost' : 'Archived', client.archive_reason === 'lost' ? 'terra' : 'neutral')} ${btn('Restore', `data-restore-client="${escapeHtml(client.id)}"`, { variant: 'primary', ico: 'restore' })}`
    : stageSelect(client, 'profile-stage-select')
  ```

---

#### 2. Supabase Client Upsert Sanitization Strips `null` Archive Fields, Preventing Clearing of Archive Metadata in Remote DB Upon Restore
* **Severity**: Major
* **Affected Scope**: [storage.js:62-73](file:///workspace/amberly/repo/src/js/crm/storage.js#L62-L73)
* **Finding**: 
  In [`storage.js`](file:///workspace/amberly/repo/src/js/crm/storage.js#L66-L68), `sanitizeClientForDb()` unconditionally deletes `archive_note`, `archived_at`, and `archived_from_stage` whenever they are `null` or `undefined` to allow clients that were never archived to save against an unmigrated database:
  ```javascript
  for (const key of ['archive_note', 'archived_at', 'archived_from_stage']) {
    if (rest[key] === null || rest[key] === undefined) delete rest[key];
  }
  ```
  However, when an archived client is restored via [`restoreClient()`](file:///workspace/amberly/repo/src/js/crm/storage.js#L1050-L1057), [`updateClientStage()`](file:///workspace/amberly/repo/src/js/crm/storage.js#L973-L988) sets `archive_note: null`, `archived_at: null`, and `archived_from_stage: null`. Because `sanitizeClientForDb` deletes these keys, the upsert payload sent to PostgREST (`Prefer: resolution=merge-duplicates`) omits them. PostgREST `ON CONFLICT DO UPDATE` only mutates columns included in the request body. 
  Consequently, on a database where the migration has been applied, `stage` updates to the restored stage, but the old `archive_note`, `archived_at`, and `archived_from_stage` remain permanently populated in Supabase. Subsequent calls to `syncFromSupabase()` will re-fetch these stale archive fields.
* **Recommendation**: 
  Only delete archive keys from the payload when `newStage !== 'lost_archived'` and the client record previously had no archive fields, or explicitly allow `null` values to pass through during a restore operation so PostgREST clears the columns in the database.

---

#### 3. E2E Confetti Assertion Is a Non-Assertive No-Op
* **Severity**: Nit
* **Affected Scope**: [crm.e2e.mjs:691](file:///workspace/amberly/repo/tests/crm/crm.e2e.mjs#L691)
* **Finding**: 
  In `tests/crm/crm.e2e.mjs`, the closed celebratory confetti check asserts:
  ```javascript
  assert.ok(await page.locator('canvas').count() >= 0);
  ```
  Playwright's `.count()` always returns an integer `>= 0`. This statement always passes regardless of whether `triggerClosingConfetti()` created the `<canvas id="crm-confetti-canvas">` element in the DOM.
* **Recommendation**: 
  Change the assertion to verify that `#crm-confetti-canvas` was attached:
  ```javascript
  assert.equal(await page.locator('#crm-confetti-canvas').count(), 1);
  ```
