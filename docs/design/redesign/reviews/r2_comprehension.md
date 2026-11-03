### What this proposes
The redesign modernizes the Amberly CRM ("Parker County Porchlight") into a characterful, warm-white, teal/terracotta/honey-accented web application distinct from Hearth. It eliminates duplicate client appearances on the Today view through strict priority-ordered bucketing (Overdue > Due today > New leads > Key dates), consolidates channel actions into a one-tap Contact chooser that auto-logs communications, collapses property criteria disclosures by default, separates Lost/Archived records into a dedicated view with reason tracking and restoration, and introduces a Liked Houses management tab on client profiles.

### How the existing system works, per this document
The legacy CRM baseline displayed clients multiple times across concurrent Today sections (as inquiries, unread leads, and overdue follow-ups) with crowded, uncollapsed card metadata and three separate direct communication buttons. The Pipeline board included a collapsible rail for archived records where only clients marked "lost" were muted from reminder calculations, stage filter controls did not accurately narrow visible cards or synchronize column counts, and there was no mechanism to store homes a client loved or record structured archive reasons.

---

### Findings

#### 1. Profile header for archived client omits required read-only stage badge
* **Severity**: Major
* **Affected Scope**: [views.js](file:///workspace/amberly/repo/src/js/crm/views.js#L854-L867), [`profile-overview-1440.png`](file:///workspace/amberly/repo/docs/design/shots/profile-overview-1440.png), [`profile-overview-390.png`](file:///workspace/amberly/repo/docs/design/shots/profile-overview-390.png)
* **Finding**: Section 10 Amendment 8 explicitly specifies: *"Profile header for an archived client shows a read-only stage badge and a Restore button instead of the stage select."* In [`renderProfileHtml`](file:///workspace/amberly/repo/src/js/crm/views.js#L850-L877), when `client.stage === 'lost_archived'`, the code replaces the stage select with a Restore button and a Contact button, but omits the read-only stage badge in the profile header entirely (and line 855 explicitly suppresses the urgency label when archived).
* **Recommendation**: In [views.js](file:///workspace/amberly/repo/src/js/crm/views.js#L860-L867) within `crm-profile-bar`, render a read-only badge (such as `badge('Archived', 'neutral')` or `badge(client.archive_reason === 'lost' ? 'Lost' : 'Archived', 'terra')`) alongside the Restore button when `client.stage === 'lost_archived'`.

---

#### 2. Restoring an archived client will fail to clear remote archive columns in Supabase
* **Severity**: Major
* **Affected Scope**: [storage.js](file:///workspace/amberly/repo/src/js/crm/storage.js#L62-L73), [storage.js](file:///workspace/amberly/repo/src/js/crm/storage.js#L518-L527), [storage.js](file:///workspace/amberly/repo/src/js/crm/storage.js#L1050-L1057)
* **Finding**: In [`storage.js`](file:///workspace/amberly/repo/src/js/crm/storage.js#L1050), [`restoreClient`](file:///workspace/amberly/repo/src/js/crm/storage.js#L1050-L1057) correctly resets `archive_reason`, `archive_note`, `archived_at`, and `archived_from_stage` to `null` in local state. However, [`sanitizeClientForDb`](file:///workspace/amberly/repo/src/js/crm/storage.js#L62-L73) strips null/undefined keys from the client record:
  ```js
  for (const key of ['archive_note', 'archived_at', 'archived_from_stage']) {
    if (rest[key] === null || rest[key] === undefined) delete rest[key];
  }
  ```
  When the dirty upsert is flushed to Supabase via PostgREST with `Prefer: resolution=merge-duplicates`, omitted keys are ignored by PostgreSQL's `ON CONFLICT DO UPDATE`. As a result, remote rows in a migrated Supabase database will retain their stale archive notes, archive timestamps, and `archived_from_stage` values instead of clearing them to `null` upon restoration.
* **Recommendation**: In [`sanitizeClientForDb`](file:///workspace/amberly/repo/src/js/crm/storage.js#L62-L73), only strip archive columns if the client was never archived (`client.stage !== 'lost_archived'` and the archive properties were previously null). When a client transitions out of `lost_archived`, preserve the explicit `null` values in the payload so PostgREST clears the database columns.

---

#### 3. Playwright test does not verify Today bucketing precedence rules or the key-date chip
* **Severity**: Major
* **Affected Scope**: [crm.e2e.mjs](file:///workspace/amberly/repo/tests/crm/crm.e2e.mjs#L197-L233)
* **Finding**: The Playwright test for Today dedupe and ordering (`CRM @ ...px > Today: each client once, order Overdue > Due today > New leads > Key dates, archived never shown`) only asserts the DOM ordering of `<section>` headings and verifies that client IDs across `.crm-today-main` contain no duplicates. It does not actually prove the bucketing precedence logic or information-preservation requirements:
  1. It does not verify that a client matching multiple buckets (such as seeded client `Sarah Jenkins`, who is both overdue and has a birthday soon) is bucketed into Overdue rather than Key dates.
  2. It does not verify that Sarah Jenkins' card receives the key-date chip (`.crm-keychip`), leaving R1 and D2 completely unverified by the E2E suite.
  3. It does not verify that a never-contacted lead is placed in "New leads" rather than "Due today".
* **Recommendation**: In [crm.e2e.mjs](file:///workspace/amberly/repo/tests/crm/crm.e2e.mjs#L197-L233), add explicit assertions verifying that `demo-client-sarah-jenkins` is located specifically within `#crm-sec-overdue`, that `#crm-sec-overdue [data-client-card-id="demo-client-sarah-jenkins"] .crm-keychip` exists and contains birthday text, and that `#crm-sec-keydates [data-client-card-id="demo-client-sarah-jenkins"]` is absent.

---

#### 4. Playwright Contact chooser test does not verify `last_contacted_at` updates or missing phone handling
* **Severity**: Major
* **Affected Scope**: [crm.e2e.mjs](file:///workspace/amberly/repo/tests/crm/crm.e2e.mjs#L235-L291)
* **Finding**: The Playwright test for the Contact chooser verifies that clicking Call, Text, or Email appends an entry to `contact_logs`. However:
  1. It does not assert that the client's `last_contacted_at` property is updated on the client model (Feature inventory G2 & Design 1.4).
  2. It does not assert that `has_unread_lead` is reset to `false` upon contact.
  3. It tests missing email (`email = ''`), but never tests missing phone number to verify that Call and Text rows receive `.is-disabled` and display "No phone".
* **Recommendation**: In [crm.e2e.mjs](file:///workspace/amberly/repo/tests/crm/crm.e2e.mjs#L235-L291), add assertions checking that `(await clientById(page, id)).last_contacted_at` matches the timestamp of the contact log, assert `has_unread_lead === false`, and add a test case where `phone` is blank to verify that `[data-contact-row="call"]` and `[data-contact-row="text"]` are disabled.

---

#### 5. Contact href treats whitespace-only email strings as active mailto links
* **Severity**: Nit
* **Affected Scope**: [dialogs.js](file:///workspace/amberly/repo/src/js/crm/dialogs.js#L87-L94)
* **Finding**: In [`dialogs.js`](file:///workspace/amberly/repo/src/js/crm/dialogs.js#L92), [`contactHref`](file:///workspace/amberly/repo/src/js/crm/dialogs.js#L87-L94) tests:
  ```js
  if (channel === 'email') return client?.email ? `mailto:${String(client.email).trim()}` : '';
  ```
  If `client.email` is a whitespace-only string (e.g. `'   '`), `client?.email` evaluates to truthy and returns `'mailto:'`. Because the returned href is non-empty, [`openContactDialog`](file:///workspace/amberly/repo/src/js/crm/dialogs.js#L96-L115) renders an active `<a>` link rather than the disabled row with "No email".
* **Recommendation**: Trim before checking truthiness:
  ```js
  const cleanEmail = String(client?.email || '').trim();
  if (channel === 'email') return cleanEmail ? `mailto:${cleanEmail}` : '';
  ```

---

#### 6. Today hero summary displays "All caught up" while Key dates are pending
* **Severity**: Nit
* **Affected Scope**: [today.js](file:///workspace/amberly/repo/src/js/crm/today.js#L102-L109)
* **Finding**: [`todaySummary(buckets)`](file:///workspace/amberly/repo/src/js/crm/today.js#L102-L109) returns `'You are all caught up.'` whenever `buckets.overdue.length === 0 && buckets.dueToday.length === 0 && buckets.newLeads.length === 0`. If a user has zero overdue follow-ups and zero new leads, but has active key dates due today or soon in `buckets.keyDates`, the hero header displays "You are all caught up" directly above an active "Key dates" tile and card list.
* **Recommendation**: Check `buckets.keyDates.length` before declaring all caught up, or reflect pending key dates in the summary text when urgent and new lead counts are zero.

---

#### 7. Today client cards exceed the design's 2-chip maximum
* **Severity**: Nit
* **Affected Scope**: [views.js](file:///workspace/amberly/repo/src/js/crm/views.js#L157-L163)
* **Finding**: Design Section 1.3 states: *"Row 3: chips: beds/baths, price range, first area (max 2 chips). Remaining areas and tags are in the profile."* In [`renderClientCard`](file:///workspace/amberly/repo/src/js/crm/views.js#L144-L219), separate chips are pushed for min beds, min baths, price range, first area, and up to two tags (`#Pre-Approved`, `#Dog Lover`), which can produce up to 5-6 chips per card on Today, conflicting with the brief's goal to eliminate card crowding.
* **Recommendation**: Combine beds and baths into a single chip (e.g. `3+ bd / 2+ ba`) and limit the rendered chips to the primary 2 criteria on Today cards, moving additional tags into the profile as specified in Section 1.3.
