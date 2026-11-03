# Goldfish Review Report: Amberly CRM (`docs/crm-design.md`)

**Target:** [`docs/crm-design.md`](file:///c:/Users/gagee/Downloads/Amberly%20Realty/docs/crm-design.md) (`Lines 1-495`, `full file`)
**Standards Applied:** `feature-spec-standard.md`, `implementation-readiness-standard.md`, `zoom-out-standard.md`
**Review Round:** Round 1 (7 Concurrent Fresh-Context Goldfish Reviewers)

---

## 1. Reviewer Status

| Reviewer Persona | Agent ID | Status | Findings Summary |
| :--- | :--- | :---: | :--- |
| Hostile Design Critic | `egm-design` | `completed` | 2 Blockers, 2 Majors, 1 Nit |
| Pragmatic Tech Lead | `egm-implementation-readiness` | `completed` | 3 Blockers, 4 Majors, 1 Nit |
| Skeptical Architect | `egm-zoom-out` | `completed` | 1 Blocker, 3 Majors, 2 Nits |
| Pedantic Codebase Auditor | `egm-codebase-details` | `completed` | 0 Blockers, 5 Majors, 3 Nits |
| Document Architect | `egm-structural` | `completed` | 0 Blockers, 3 Majors, 4 Nits |
| Naive Reader & UX Auditor | `egm-comprehension` | `completed` | 0 Blockers, 3 Majors, 2 Nits |
| Technical Copy Editor | `egm-style` | `completed` | 0 Blockers, 4 Majors, 2 Nits |

---

## 2. Prioritized Consolidated Findings (Blockers -> Majors -> Nits)

### [Issue 1] Anonymous Website Leads Created via `capture_website_lead` RPC Have `owner_id = NULL` and Are Hidden by RLS — Severity: 🔴 Blocker
* **Reviewer Lenses:** `egm-design`, `egm-implementation-readiness`, `egm-zoom-out`, `egm-codebase-details`, `egm-comprehension`
* **Affected Scope:** Section 5.2 (`Lines 268-347`)
* **Discrepancy Description:** `crm_clients.owner_id` defaults to `auth.uid()`, and the Row-Level Security (RLS) policy on all tables is `USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id)`. When `public.capture_website_lead` is invoked by an unauthenticated website visitor (`anon` role), `auth.uid()` is `NULL`. Consequently, newly inserted leads and child inquiry notes/contact logs receive `owner_id = NULL`, which evaluates `auth.uid() = NULL` as `UNKNOWN` (`false`) when Amberly logs in, hiding all website-captured leads.
* **Rationale & Recommendation:** Make `owner_id` nullable on all tables with `DEFAULT auth.uid()`, resolve `v_owner_id := COALESCE(v_existing.owner_id, (SELECT id FROM auth.users ORDER BY created_at ASC LIMIT 1))` inside `public.capture_website_lead`, explicitly set `owner_id = v_owner_id` on inserted rows, and update the authenticated RLS policy to `TO authenticated USING (auth.uid() = owner_id OR owner_id IS NULL) WITH CHECK (auth.uid() = owner_id OR owner_id IS NULL)`.

### [Issue 2] Phone Normalization Diverges Between Postgres RPC and JS Store, and `phone_norm` Lacks Automatic SQL Maintenance — Severity: 🔴 Blocker
* **Reviewer Lenses:** `egm-design`, `egm-implementation-readiness`
* **Affected Scope:** Section 5.2 (`Lines 270-271`, `Line 343`) & Section 5.3 (`Lines 350-359`)
* **Discrepancy Description:** In SQL, `right(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'), 10)` takes the last 10 digits (which corrupts numbers with extensions like `ext 12`), whereas JS strips a leading `'1'` only when length is 11. Additionally, `email_norm` is a `GENERATED ALWAYS AS` stored column, while `phone_norm` is a plain `TEXT` column without automatic generation, and `capture_website_lead` lacks empty-input guards and payload length bounds.
* **Rationale & Recommendation:** Define an `IMMUTABLE` SQL function `public.normalize_us_phone(text)` that strips extensions (`(?:ext\.?|x)\s*\d+$`), strips non-digits, strips leading `'1'` on 11-digit numbers, and returns the 10-digit string (matching JS `normalizePhone()`), and declare `phone_norm TEXT GENERATED ALWAYS AS (public.normalize_us_phone(phone)) STORED`. Add input validation and length bounds inside `capture_website_lead`.

### [Issue 3] Phantom `src/js/crm/store.js` in Architecture Diagram & Unspecified `amberly_crm_v1` JSON Envelope / Module Signatures — Severity: 🔴 Blocker
* **Reviewer Lenses:** `egm-implementation-readiness`, `egm-zoom-out`, `egm-codebase-details`, `egm-structural`, `egm-design`, `egm-comprehension`
* **Affected Scope:** Section 4.1 (`Lines 158-184`) & Section 9.1 (`Lines 457-479`)
* **Discrepancy Description:** Section 4.1 depicts `CrmStore["src/js/crm/store.js"]` as a separate file, but `src/js/crm/store.js` is absent from Section 9.1's Authoritative File Impact Manifest. Furthermore, `lead-bridge.js` must not import `storage.js` (which imports `seed-data.js`) into public pages, and the exact JSON envelope for `localStorage['amberly_crm_v1']` and exported JS module signatures are unspecified.
* **Rationale & Recommendation:** Consolidate `CrmStore` into `src/js/crm/storage.js` in the Section 4.1 diagram, ensure `lead-bridge.js` imports only `src/js/crm/models.js`, and add Section 5.5 defining the exact `amberly_crm_v1` JSON envelope, `BroadcastChannel` contract, and exported function signatures for all CRM modules.

### [Issue 4] Unspecified Supabase Client Transport (`@supabase/supabase-js` vs. Native `fetch()`) — Severity: 🔴 Blocker
* **Reviewer Lenses:** `egm-implementation-readiness`, `egm-zoom-out`, `egm-codebase-details`
* **Affected Scope:** Section 4.1 (`Line 160`), Section 7 (`Line 435`), & Section 9.1 (`Lines 465-466`)
* **Discrepancy Description:** `package.json` does not include `@supabase/supabase-js` and is not listed in Section 9.1, leaving the transport mechanism ambiguous.
* **Rationale & Recommendation:** Explicitly specify that `src/js/crm/storage.js` and `src/js/crm/lead-bridge.js` communicate with Supabase Auth (`/auth/v1/...`), PostgREST (`/rest/v1/...`), and RPC (`/rest/v1/rpc/capture_website_lead` with `keepalive: true`) via zero-dependency native `fetch()`, keeping zero new runtime dependencies in `package.json`.

### [Issue 5] Inbound Website Inquiry (`channel = 'inquiry'`) Triggers `last_contacted_at` Update — Severity: 🟡 Major
* **Reviewer Lenses:** `egm-comprehension`
* **Affected Scope:** Section 2.2 (`Lines 67-68`), Section 5.2 (`Line 302`), & Section 5.4 (`Lines 373-379`)
* **Discrepancy Description:** Inserting an inbound contact log with `channel = 'inquiry'` triggers `trg_sync_client_last_contacted`, setting `last_contacted_at = now()` on a brand-new website lead and preventing it from displaying `"Never contacted (New!)"` and `Due Today (New Lead)`.
* **Rationale & Recommendation:** Filter `trg_sync_client_last_contacted` and client-side `last_contacted_at` calculation with `WHERE channel <> 'inquiry'` so only Amberly's outbound/interactive contacts (`call`, `text`, `email`, `meeting`) update `last_contacted_at`.

### [Issue 6] Production Service Worker (`public/crm-sw.js`) Caching Strategy for Vite Hashed Assets — Severity: 🟡 Major
* **Reviewer Lenses:** `egm-design`, `egm-zoom-out`
* **Affected Scope:** Section 8 (`Line 448`) & Section 9.1 (`Line 474`)
* **Discrepancy Description:** `src/data/listings.json`, `src/css/crm.css`, and `src/js/crm/crm-app.js` are bundled into hashed `/assets/*` files by Vite in production (`dist/`); hardcoding `/src/...` URLs in `cache.addAll()` would 404.
* **Rationale & Recommendation:** Specify that `crm-app.js` imports `src/data/listings.json` via ES module import and that `public/crm-sw.js` uses a network-first with cache-fallback strategy for `/crm` navigation and same-origin `/assets/` requests.

### [Issue 7] Complete DDL Constraints, Indexes, and Deterministic `crm_due_reminders_v` SQL View — Severity: 🟡 Major
* **Reviewer Lenses:** `egm-zoom-out`, `egm-implementation-readiness`
* **Affected Scope:** Section 5.2 (`Lines 262-347`)
* **Discrepancy Description:** Tables 6 and 7 (`crm_notification_prefs` and `crm_reminder_queue`) lacked full column constraints, foreign keys, and indexes in Section 5.2, and a deterministic SQL view over due follow-ups and key dates avoids dead queue state.
* **Rationale & Recommendation:** Include complete SQL DDL constraints, indexes, triggers, and the `public.crm_due_reminders_v` view in Section 5.2.

### [Issue 8] Deterministic Stage Transitions, Closing Anniversary Creation, and Boot/Login Gate Behavior — Severity: 🟡 Major
* **Reviewer Lenses:** `egm-implementation-readiness`, `egm-style`
* **Affected Scope:** Section 2.3 (`Line 76`), Section 2.4 (`Line 83`), Section 4.2 (`Lines 209-214`), & Section 6.1 (`Line 397`)
* **Discrepancy Description:** CUJ-3 and CUJ-4 used "prompts—or automatically updates" phrasing, and the relationship between Demo Mode boot state and the Login/Welcome Gate modal needed a single deterministic specification.
* **Rationale & Recommendation:** Mandate deterministic auto-transitions (logging a showing on a `lead` client auto-advances to `touring`; moving to `closed` auto-creates an annual `closing_anniversary` key date for today's `America/Chicago` date if absent) and specify that `/crm` boots into the Today Dashboard in Demo Mode when unauthenticated while offering a header **"Sign In / Mode"** button (and `?login=1` query trigger) that opens the **Porchlight Welcome & Login `<dialog>`**.

### [Issue 9] Exact DOM Contract for Listing Detail Inquiry Form & `contact.html` Query Prefill — Severity: 🟡 Major
* **Reviewer Lenses:** `egm-codebase-details`, `egm-implementation-readiness`, `egm-zoom-out`
* **Affected Scope:** Section 6.2 (`Lines 420-428`)
* **Discrepancy Description:** The inline listing inquiry form in `scripts/build-listings.mjs` needed exact input selectors (separate email and phone inputs matching `contact.html`) and explicit mapping from `inqType` to `client_role`.
* **Rationale & Recommendation:** Specify `form.listing-inquiry-form` with `.inq-name`, `.inq-email`, `.inq-phone`, `.inq-message` inputs in Section 6.2, plus exact `?listing=`, `?address=`, and `?type=` prefill rules in `src/js/contact.js`.

### [Issue 10] `showing_instructions` Column on `crm_showings` & XML Entity Decoding (`&#X0d;`) — Severity: 🟡 Major
* **Reviewer Lenses:** `egm-codebase-details`, `egm-design`, `egm-comprehension`, `egm-implementation-readiness`
* **Affected Scope:** Section 2.3 (`Line 74`), Section 5.2 (`Lines 318-334`), & Section 9.1 (`Line 463`)
* **Discrepancy Description:** `src/data/listings.json` contains `"1 Hour Notice -&#X0d;\nContact Homeowner"` in `listing.features`, and `crm_showings` lacked a `showing_instructions` column.
* **Rationale & Recommendation:** Add `showing_instructions TEXT NOT NULL DEFAULT ''` to `public.crm_showings` and specify `extractShowingInstructions(listing)` in `src/js/crm/models.js` to strip `&#x0d;|&#X0d;|\r` before HTML escaping.

### [Issue 11] Phased Implementation Plan & Checkpoints in Section 9 — Severity: 🟡 Major
* **Reviewer Lenses:** `egm-implementation-readiness`
* **Affected Scope:** Section 9 (`Lines 453-491`)
* **Discrepancy Description:** `implementation-readiness-standard.md` requires incremental phases with buildable checkpoints.
* **Rationale & Recommendation:** Add `### 9.2 Phased Implementation & Checkpoints` with 5 incremental phases before `### 9.3 Verification & Test Plan`.

### [Issue 12] Mermaid `<slug>` Label Escaping & Complete 7-Table ER Diagram — Severity: 🟡 Major
* **Reviewer Lenses:** `egm-structural`, `egm-codebase-details`, `egm-design`
* **Affected Scope:** Section 4.1 (`Line 153`) & Section 5.1 (`Lines 222-260`)
* **Discrepancy Description:** Angle brackets `<slug>` in the Section 4.1 Mermaid flowchart label can be parsed as HTML tags, and the Section 5.1 `erDiagram` omitted `preferred_contact`, `snoozed_until`, and child entity attribute blocks.
* **Rationale & Recommendation:** Replace `<slug>` with `{slug}` in the Mermaid node label and expand the `erDiagram` to cover all 7 tables and all columns.

### [Issue 13] Terminology Alignment, Dry Engineering Prose, Acronym Expansion & Explicit PNG Asset Rows — Severity: 🟢 Nit
* **Reviewer Lenses:** `egm-style`, `egm-structural`, `egm-comprehension`, `egm-codebase-details`, `egm-implementation-readiness`
* **Affected Scope:** Full file (`Lines 16-490`)
* **Discrepancy Description:** Align `sub_status` → `archive_reason`, `Restore Demo Data` → `Reset Demo Data`, `--crm-surface-OAT` → `--crm-surface-oat`, fix `" Garrett & Hannah Boone"`, remove promotional buzzwords/adverbs, expand acronyms (`ES`, `SVG`, `UX`, `PII`, `RPC`, `UI`, `CSS`, `MPA`, `SPA`, `UUID`, `UTC`, `ISO`, `DDL`, `APK`) on first use, briefly define Hearth as an external reference project, and list generated PWA PNG icon/splash assets explicitly in Section 9.1.
* **Rationale & Recommendation:** Apply all copy, terminology, and manifest updates across `docs/crm-design.md`.
