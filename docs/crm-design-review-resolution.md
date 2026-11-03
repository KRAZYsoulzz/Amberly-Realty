# Goldfish Design Review Resolution Report (`egm-resolve`)

* **Target Design Specification:** [`docs/crm-design.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/docs/crm-design.md)
* **Upstream Review Report:** [`docs/crm-design-review.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/docs/crm-design-review.md)
* **Upstream Concept Brief:** [`docs/crm-concepts-brief.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/docs/crm-concepts-brief.md)
* **Review Panel:** 7 Fresh-Context Goldfish Reviewers (`egm-design`, `egm-implementation-readiness`, `egm-zoom-out`, `egm-codebase-details`, `egm-structural`, `egm-comprehension`, `egm-style`) + User Architecture Mandate (`crm` Schema Isolation)
* **Resolution Date:** 2026-11-03
* **Final Status:** ✅ **0 Blockers, 0 Majors, 0 Nits Remaining — Ready for Implementation**

---

## 1. Executive Summary

A 7-reviewer Goldfish review panel audited [`docs/crm-design.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/docs/crm-design.md) across architecture, security, implementation readiness, codebase reuse, UX comprehension, document structure, and technical copy style. Concurrently, the user issued a critical architectural mandate:

> *"Use the existing Hearth Supabase project, but fully walled off: put every CRM table, function and policy in a separate `crm` schema (never `public`), never read or modify Hearth tables, and make CRM users unable to access any Hearth data. Write migrations as files only; do not apply them."*

All 13 review findings (4 Blockers, 8 Majors, 1 Consolidated Nit) and the `crm` schema isolation requirement have been resolved in [`docs/crm-design.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/docs/crm-design.md) and [`docs/crm-concepts-brief.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/docs/crm-concepts-brief.md).

---

## 2. Item-by-Item Resolution Ledger

### [Architecture Mandate] Walled-Off `crm` Schema in the Shared Hearth Supabase Project
* **Source:** User Requirement (Mid-Session Mandate)
* **Status:** ✅ **Resolved**
* **Resolution Applied in `docs/crm-design.md` (Sections 1.3, 2.2, 4.1, 5.2, 5.5, 7.1, 9.1):**
  1. **Dedicated `crm` Schema Only (Never `public`)**: Every CRM table (`crm.owners`, `crm.clients`, `crm.notes`, `crm.contact_logs`, `crm.key_dates`, `crm.showings`, `crm.notification_prefs`, `crm.reminder_queue`), view (`crm.due_reminders_v`), function (`crm.normalize_us_phone`, `crm.is_crm_owner`, `crm.register_crm_owner`, `crm.set_updated_at`, `crm.sync_client_last_contacted`, `crm.capture_website_lead`), trigger, and RLS policy is created strictly inside `crm` (`CREATE SCHEMA IF NOT EXISTS crm;`). Zero objects are created in `public`, and zero Hearth tables (`public.*` or `private.*`) are ever read or modified.
  2. **CRM User Isolation from Hearth Data (`crm_authenticated` Role)**: Created a dedicated PostgreSQL role `crm_authenticated` (`NOLOGIN NOINHERIT`) granted to `authenticator` with `REVOKE ALL ON SCHEMA public FROM crm_authenticated` and `REVOKE ALL ON SCHEMA private FROM crm_authenticated`, and granted `USAGE` only on schema `crm`. Provided `crm.register_crm_owner(p_email)` which adds Amberly to `crm.owners` and sets `auth.users.role = 'crm_authenticated'` so her Supabase JWT executes under `crm_authenticated` and cannot query or invoke any Hearth table or function at the PostgreSQL permission layer.
  3. **Hearth User Isolation from CRM Data (`crm.is_crm_owner()`)**: Every RLS policy on `crm.*` tables requires `crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL)`, preventing any Hearth user (`authenticated` role not in `crm.owners`) from reading or writing any CRM data.
  4. **PostgREST Schema Profile Routing**: Configured `ALTER ROLE authenticator SET pgrst.db_schemas = 'public, storage, graphql_public, crm'` in the migration file, and specified that all `fetch()` calls in `src/js/crm/storage.js` and `src/js/crm/lead-bridge.js` send `Accept-Profile: crm` and `Content-Profile: crm` headers.

---

### [Issue 1] Anonymous Website Leads Created via `capture_website_lead` RPC Have `owner_id = NULL` and Are Hidden by RLS — Severity: 🔴 Blocker
* **Source:** `egm-design`, `egm-implementation-readiness`, `egm-zoom-out`, `egm-codebase-details`, `egm-comprehension`
* **Status:** ✅ **Resolved**
* **Resolution Applied in `docs/crm-design.md` (Section 5.2):**
  * Made `owner_id` nullable (`UUID REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid()`) on all `crm.*` tables.
  * Updated `crm.capture_website_lead` to resolve `v_owner_id := COALESCE(v_existing.owner_id, (SELECT user_id FROM crm.owners ORDER BY created_at ASC LIMIT 1))` and write `owner_id = v_owner_id` on `crm.clients`, `crm.notes`, and `crm.contact_logs`.
  * Updated all authenticated RLS policies in `crm.*` to `USING (crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL)) WITH CHECK (crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL))`.

---

### [Issue 2] Phone Normalization Diverges Between Postgres RPC and JS Store, and `phone_norm` Lacks Automatic SQL Maintenance — Severity: 🔴 Blocker
* **Source:** `egm-design`, `egm-implementation-readiness`
* **Status:** ✅ **Resolved**
* **Resolution Applied in `docs/crm-design.md` (Sections 5.2 & 5.3):**
  * Defined `crm.normalize_us_phone(p_raw TEXT)` as an `IMMUTABLE` PL/pgSQL function that strips extension suffixes (`(?i)(?:ext\.?|x)\s*\d+\s*$`), removes non-digits, strips a leading `'1'` when 11 digits long, and returns `NULL` if fewer than 7 digits remain—matching `normalizePhone()` in `src/js/crm/models.js` character-for-character.
  * Declared `phone_norm TEXT GENERATED ALWAYS AS (crm.normalize_us_phone(phone)) STORED` on `crm.clients`.
  * Added input validation and length bounds (`240` chars for name/property/source, `4000` chars for message) inside `crm.capture_website_lead`.

---

### [Issue 3] Phantom `src/js/crm/store.js` in Architecture Diagram & Unspecified `amberly_crm_v1` JSON Envelope / Module Signatures — Severity: 🔴 Blocker
* **Source:** `egm-implementation-readiness`, `egm-zoom-out`, `egm-codebase-details`, `egm-structural`, `egm-design`, `egm-comprehension`
* **Status:** ✅ **Resolved**
* **Resolution Applied in `docs/crm-design.md` (Sections 4.1, 5.5, & 9.1):**
  * Consolidated state management into `src/js/crm/storage.js` in the Section 4.1 Mermaid architecture diagram and removed the phantom `store.js` node.
  * Specified that `src/js/crm/lead-bridge.js` imports only `src/js/crm/models.js` (~2 KB) and never imports `storage.js` or `seed-data.js`.
  * Added Section 5.5 documenting the exact `amberly_crm_v1` JSON envelope, `BroadcastChannel('amberly_crm_channel')` payload, and exported function signatures for `models.js`, `lead-bridge.js`, and `storage.js`.

---

### [Issue 4] Unspecified Supabase Client Transport (`@supabase/supabase-js` vs. Native `fetch()`) — Severity: 🔴 Blocker
* **Source:** `egm-implementation-readiness`, `egm-zoom-out`, `egm-codebase-details`
* **Status:** ✅ **Resolved**
* **Resolution Applied in `docs/crm-design.md` (Sections 4.1, 5.5, & 7.1):**
  * Explicitly specified that `src/js/crm/storage.js` and `src/js/crm/lead-bridge.js` use zero-dependency native `fetch()` against Supabase GoTrue (`/auth/v1/...`), PostgREST (`/rest/v1/...`), and RPC (`/rest/v1/rpc/capture_website_lead` with `keepalive: true` and `Accept-Profile: crm` / `Content-Profile: crm`), requiring zero new runtime packages in `package.json`.

---

### [Issue 5] Inbound Website Inquiry (`channel = 'inquiry'`) Triggers `last_contacted_at` Update — Severity: 🟡 Major
* **Source:** `egm-comprehension`
* **Status:** ✅ **Resolved**
* **Resolution Applied in `docs/crm-design.md` (Sections 2.2, 5.2.1, & 5.4):**
  * Updated `trg_sync_client_last_contacted` (`crm.sync_client_last_contacted()`) and client-side `last_contacted_at` calculation to filter `WHERE channel <> 'inquiry'`, ensuring that inbound website inquiries do not overwrite `last_contacted_at` or hide a brand-new or overdue lead from the **Due Today & Overdue** queue.

---

### [Issue 6] Production Service Worker (`public/crm-sw.js`) Caching Strategy for Vite Hashed Assets — Severity: 🟡 Major
* **Source:** `egm-design`, `egm-zoom-out`
* **Status:** ✅ **Resolved**
* **Resolution Applied in `docs/crm-design.md` (Sections 8.1 & 9.1):**
  * Specified that `src/js/crm/crm-app.js` imports `src/data/listings.json` via static ES module import and that `public/crm-sw.js` uses a network-first with cache-fallback strategy for `/crm` navigation and same-origin `/assets/` requests rather than hardcoding unhashed `/src/` URLs.

---

### [Issue 7] Complete DDL Constraints, Indexes, and Deterministic `crm.due_reminders_v` SQL View — Severity: 🟡 Major
* **Source:** `egm-zoom-out`, `egm-implementation-readiness`
* **Status:** ✅ **Resolved**
* **Resolution Applied in `docs/crm-design.md` (Section 5.2):**
  * Added full DDL definitions, check constraints, foreign keys, and indexes for all tables in `crm`, plus the `crm.due_reminders_v` view (`security_invoker = true`).

---

### [Issue 8] Deterministic Stage Transitions, Closing Anniversary Creation, and Boot/Login Gate Behavior — Severity: 🟡 Major
* **Source:** `egm-implementation-readiness`, `egm-style`
* **Status:** ✅ **Resolved**
* **Resolution Applied in `docs/crm-design.md` (Sections 2.3, 2.4, 2.5, 4.2, & 6.1):**
  * Specified deterministic stage and interval transitions (`STAGE_DEFAULT_INTERVALS`), automatic `closing_anniversary` key date creation when moving a client to `Closed`, and deterministic boot into Demo Mode with a header **"Sign In / Mode"** button (`#btn-open-auth-gate`) and `?login=1` query support to open the **Porchlight Welcome & Login `<dialog>`**.

---

### [Issue 9] Exact DOM Contract for Listing Detail Inquiry Form & `contact.html` Query Prefill — Severity: 🟡 Major
* **Source:** `egm-codebase-details`, `egm-implementation-readiness`, `egm-zoom-out`
* **Status:** ✅ **Resolved**
* **Resolution Applied in `docs/crm-design.md` (Section 6.2):**
  * Defined `<form class="listing-inquiry-form">` with `.inq-name`, `.inq-email`, `.inq-phone`, `.inq-message` inputs in `scripts/build-listings.mjs`, and specified `?listing=`, `?address=`, and `?type=` query prefill and `client_role` mapping in `src/js/contact.js`.

---

### [Issue 10] `showing_instructions` Column on `crm.showings` & XML Entity Decoding (`&#X0d;`) — Severity: 🟡 Major
* **Source:** `egm-codebase-details`, `egm-design`, `egm-comprehension`, `egm-implementation-readiness`
* **Status:** ✅ **Resolved**
* **Resolution Applied in `docs/crm-design.md` (Sections 2.3, 5.2, & 5.3):**
  * Added `showing_instructions TEXT NOT NULL DEFAULT ''` to `crm.showings` and defined `extractShowingInstructions(listing)` in `src/js/crm/models.js` to strip `&#x0d;|&#X0d;|\r` before HTML escaping.

---

### [Issue 11] Phased Implementation Plan & Checkpoints in Section 9 — Severity: 🟡 Major
* **Source:** `egm-implementation-readiness`
* **Status:** ✅ **Resolved**
* **Resolution Applied in `docs/crm-design.md` (Section 9.2):**
  * Added `### 9.2 Phased Implementation & Checkpoints` breaking the build into 5 incremental phases with verification checkpoints.

---

### [Issue 12] Mermaid `{slug}` Label Escaping & Complete ER Diagram — Severity: 🟡 Major
* **Source:** `egm-structural`, `egm-codebase-details`, `egm-design`
* **Status:** ✅ **Resolved**
* **Resolution Applied in `docs/crm-design.md` (Sections 4.1 & 5.1):**
  * Escaped `{slug}` in the Section 4.1 Mermaid flowchart and expanded the Section 5.1 `erDiagram` to include all columns across all tables.

---

### [Issue 13] Terminology Alignment, Dry Engineering Prose, Acronym Expansion & Explicit PNG Asset Rows — Severity: 🟢 Nit
* **Source:** `egm-style`, `egm-structural`, `egm-comprehension`, `egm-codebase-details`, `egm-implementation-readiness`
* **Status:** ✅ **Resolved**
* **Resolution Applied in `docs/crm-design.md` (Full Document):**
  * Standardized `archive_reason`, `Reset Demo Data`, `--crm-surface-oat`, expanded all acronyms on first use, removed promotional buzzwords, defined Hearth on first mention, and listed all generated PNG icon/splash assets explicitly in Section 9.1.
