# Design: Amberly CRM redesign and feature pass

Inputs: `concepts_brief.md`, `docs/feature-inventory.md`, mockup `docs/design/crm-mockup-middle.png`.
Code touched: `crm.html`, `src/css/crm.css`, `src/js/crm/*`, `public/crm-*`, `supabase/migrations/`, `tests/crm/`.
Code not touched: public site pages, `src/css/*` other than `crm.css`, `src/js/crm/lead-bridge.js`, `src/js/contact.js`.

## 1. Today screen
### 1.1 Buckets and dedupe (fixes R1, R2)
`buildTodayBuckets(state, today, filters)` in `src/js/crm/today.js` returns `{ overdue, dueToday, newLeads, keyDates }`.
1. Start from active clients: `stage !== 'lost_archived'`, and passing search and filters.
2. Skip clients snoozed past today.
3. For each client, in this order, take the first rule that matches and put the client in that bucket only:
   - `overdue`: follow-up status is `overdue`.
   - `dueToday` : follow-up status is `due_today` and the client has been contacted before (`last_contacted_at` set).
   - `newLeads`: `has_unread_lead` is true, or (`stage === 'lead'` and never contacted).
   - A client due today who has never been contacted and is not a lead (for example a manually added "Touring" client) goes to `dueToday`.
4. Hence the stated order Overdue > Due today > New leads is the precedence order for any client matching more than one rule, except that never-contacted leads are New leads (otherwise every new lead would be "due today" and New leads would always be empty).
5. `keyDates`: key dates with status `today` or `soon` for active clients not already placed in steps 3 to 4. One entry per client (the soonest date, plus "+N more" text). Clients that were placed above and also have a soon key date get a small chip on their card ("Birthday in 3 days") so the information is not lost.
6. Each bucket is sorted: overdue by days since contact (most late first), due today by name, new leads by `last_lead_inquiry_at` or `created_at` newest first, key dates by days until.
7. "Recent showings" stays as a compact list of property rows (address, rating, date, first name as plain text). It lists properties, not client cards.

### 1.2 Archived never show
`computeFollowUpStatus` returns `muted` for any client with `stage === 'lost_archived'` (before: only reason `lost`). Key-date reminders, sidebar badges, stat tiles and the `crm.due_reminders_v` view (new migration) skip archived clients. Archived clients keep their data and their own key dates on their profile.

### 1.3 Card
One component `renderClientCard(client, ctx)`:
- Row 1: avatar (initials on a teal or terracotta or honey tint, no photos), name, small badges (stage, "New", "Overdue 5d").
- Row 2: one meta line: `Last contact 14 days ago` or `New lead from website`. No greeting line.
- Row 3: chips: beds/baths, price range, first area (bd/ba in one chip, price, first area, one tag). Remaining areas and tags are in the profile.
- Row 4: two `<details>` disclosures, closed by default: `Looking for` (areas, home type, price, beds/baths, role) and `Must-haves` (list). Summary buttons are 44px tall. Open state is stored in `uiState.openDetails` (a Set of `${clientId}:${kind}`) and written back from a captured `toggle` event, so a re-render keeps what the user opened (R7).
- Row 5: actions: `Contact` (primary), `Note` (opens profile Notes tab), `Open` (profile), and a `More` button (opens the action sheet: Log tour, Snooze 3 days, Archive).
- Key-date chip if one is due soon.

### 1.4 Contact chooser (replaces Call/Text/Email buttons)
`Contact` has `data-open-contact="<clientId>"`. It opens `<dialog id="crm-contact-dialog">`, which is a bottom sheet at 390px and a small centered popover at 1440px. It holds three links:
- `<a href="tel:+1..." data-one-tap-contact="call" data-client-id>`, `sms:`, and `mailto:` (the real hrefs from QA fix 8).
- A channel with no number or email renders as a disabled row with the text "No phone" or "No email" and no link.
- On click (before the browser follows the link) the existing handler runs `store.logContact(clientId, channel, 'Connected')`, which writes `channel` and `contacted_at = now` and updates `last_contacted_at`. Then the dialog closes and the quick outcome bar opens (feature G3). If `window.__CRM_SUPPRESS_PROTOCOL_NAV__` is true the click is `preventDefault()`ed so tests do not navigate.
- The dialog uses native `<dialog>` for focus trap and Escape. Each row is 56px tall.

## 2. Pipeline
- `ACTIVE_STAGES = ['lead','touring','offer','under_contract','closed']`. `lost_archived` is removed from `STAGES` list used by the board and from stage `<select>`s. `STAGE_MAP` keeps `lost_archived` for lookup.
- One function `getFilteredClients(state, today, filters)` is the only source. The board renders from it and counts come from `cards.length` of the same arrays. Archived are excluded unconditionally.
- Stage filter: when it is not "all", the board renders only that stage column (desktop) and selects that stage tab (mobile); other tabs still show counts, which will be 0.
- Price filter ranges no longer overlap: `<=300000`, `>300000 and <=450000`, `>450000` against the client's max price (null max counts as not matching a bounded range).
- Filter bar is shown on Today, Pipeline, Clients. It is hidden on Archived (which has its own search), Showings, Key dates.
- Drag and drop and mobile swipe stay. Dropping on Closed still fires confetti and the closing anniversary.

## 3. Lost / Archived
### 3.1 Data (R3)
New client columns (migration): `archive_note TEXT`, `archived_at TIMESTAMPTZ`, `archived_from_stage TEXT`. `archive_reason` stays `'lost' | 'archived'`.
Store: `archiveClient(id, { reason: 'lost'|'archived', note })` sets stage `lost_archived`, `archive_reason`, `archive_note` (trimmed, max 240), `archived_at = now`, `archived_from_stage = previous stage`, clears `snoozed_until`. `restoreClient(id)` sets `stage = archived_from_stage` if it is one of the 5 active stages else `lead`, clears the four archive fields, sets `has_unread_lead=false`. Both go through the dirtyOps path like any update.
### 3.2 View
`Lost / Archived` has nav id `archived`. It has its own search input `#crm-archived-search` (name, email, phone, reason text). Each row: avatar, name, reason line (`Lost: <note>` / `Archived: <note>`, or just `Lost` / `Archived`), date `Archived Mar 4, 2026`, a `Restore` button and an `Open` button. Sorted newest archive first. Rows with no `archived_at` (older data) show "Date unknown" and sort last.
### 3.3 Archive action
`Archive` (profile footer and card action sheet) opens the confirm dialog with a segmented control (`Lost` / `Archived`, default Archived) and an optional text field "Reason". Confirm button text: `Archive`. Cancel: `Cancel`. No stage select option archives a client any more, so every archive goes through this confirm.

## 4. Liked houses
Table `liked_houses` (local key `liked_houses`, Supabase `crm.liked_houses`): `id, owner_id, client_id, address, city, price, listing_id, listing_slug, listing_url, is_amberly_listing, note, is_demo, created_at, updated_at`.
- UI: profile tab `Liked`. List of cards, `Add` button, `Edit` and `Remove` per row. Form fields: `Listing` select (first option "Other address", then Amberly listings from `listings.json`), `Address` (prefilled from a picked listing, editable), `Note` (max 280), `Link` (optional URL).
- Link rules: `getLikedHouseHref(h)`: Amberly listing (has `listing_slug`) -> `/listings/<slug>/`; else `listing_url` if it parses as `http:` or `https:`; else a map search link `https://www.google.com/maps/search/?api=1&query=<address>`. Always rendered as `<a>` with `rel="noopener noreferrer"` and `target="_blank"` for external. `javascript:` and other schemes are rejected at save time (error text "Link must start with http").
- Remove opens the confirm dialog. The Liked count shows on the profile tab label.
- Store functions: `addLikedHouse`, `updateLikedHouse`, `deleteLikedHouse`, `getLikedHouses(clientId)`. Included in `persistLocal`, `hydrate`, `exportBackupJson`, `deleteClient` (cascade), `wipeDemoData`, `resetDemoData`, `syncFromSupabase` and the dirtyOps table list.
- R4: the fetch of `liked_houses` in `syncFromSupabase` is isolated: if that request fails (table missing) the other tables still sync and liked houses stay local with a one-line sync note. Client PATCH/POST bodies include the three new archive columns only when they have values, so clients that were never archived still save against a database without the new migration.

## 5. Visual design
### 5.1 Tokens (`:root` in `crm.css`)
| Token | Value | Use |
|---|---|---|
| `--bg` | `#FBFAF8` | page |
| `--surface` | `#FFFFFF` | cards |
| `--line` | `#E6E2DB` | hairlines |
| `--ink` | `#16302F` | text (14.9:1 on white) |
| `--muted` | `#566B69` | secondary text (5.6:1 on white) |
| `--teal` | `#0F5E5C` | primary (7.9:1 on white, white text on it 7.9:1) |
| `--teal-ink` | `#0A4443` | hover |
| `--teal-tint` | `#E5F1F0` | tint backgrounds |
| `--terra` | `#B04A28` | accent, overdue (5.4:1 on white) |
| `--terra-tint` | `#FBEBE3` | tint |
| `--honey` | `#F0B13E` | fills only |
| `--honey-ink` | `#7A5200` | text on honey tint (6.6:1) |
| `--honey-tint` | `#FFF1CF` | tint |
No pink hue (all hues between 340 and 20 degrees are excluded except terracotta at about 16 degrees with saturation under 65 percent), no sage greens.
### 5.2 Type
Headings `Fraunces Variable` with `font-variation-settings: "SOFT" 100, "opsz" auto`, weight 600; one italic word allowed in the page greeting. Body `Inter Variable` 15px/1.5. Numbers use `font-variant-numeric: tabular-nums`. Fonts imported through `@fontsource-variable/fraunces` and `@fontsource-variable/inter` (replaces Jakarta and JetBrains Mono in the CRM only).
### 5.3 Shape and motion
Cards radius 14px, 1px `--line` border, 4px colored left stripe by bucket (terracotta overdue, honey due today, teal new, gold key date), shadow `0 1px 2px rgba(22,48,47,.06)`. Buttons radius 12px, 44px min height. Page background is flat (no gradient, no glow). Motion: 150ms color and transform, disabled under `prefers-reduced-motion`.
### 5.4 Layout
- 1440px: 248px sidebar (white, hairline right border, teal active pill with the nav icon), content max 1120px; Today is a 2-column grid under the hero (cards left, key dates and showings right) at 1200px and up.
- 390px: top bar 52px, hero image 150px high, content padding 16px, bottom nav with 5 items (Today, Pipeline, Clients, Showings, Archived). Key dates moves to the Today page section and the sidebar only (it stays reachable on mobile through the Today "Key dates" section "See all" and `?tab=keydates`) — see 5.7.
### 5.5 Art and icons
- `src/assets/crm/icons/i-*.webp` (27 files, 192px, 4 to 10 KB each): today, pipeline, clients, showings, archived, contact, call, text, email, note, log, add, liked, birthday, keydates, lead, restore, search, filter, safe, settings, trash, snooze, export, signin, pin, heart. Rendered by `icon(name, size)` in `src/js/crm/icons.js`, as `<img alt="" aria-hidden="true" width height loading="lazy">` next to a text label (decorative; the label is the accessible name).
- `src/assets/crm/art/hero-house.webp` (Today hero) and `empty-today|pipeline|archive|liked.webp` (empty states, one line of text each). The art is multiplied onto a light tint panel (`mix-blend-mode: multiply`).
- No mascots, no stock emoji. Legacy emoji in stored data (old labels) is stripped at render by `plain(text)`.
### 5.6 Copy
Buttons: `Contact`, `Note`, `Log`, `Add`, `Edit`, `Save`, `Cancel`, `Open`, `Archive`, `Restore`, `Remove`, `Snooze`, `Search`, `Clear`, `Call`, `Text`, `Email`, `More`, `Sync`, `Sign in`, `Sign out`. Helper paragraphs are removed or cut to one short line. Headings: `Overdue`, `Due today`, `New leads`, `Key dates`, `Recent tours`. Empty states: one heading of at most 4 words.
### 5.7 Navigation
Sidebar: Today, Pipeline, Clients, Showings, Key dates, Archived. Mobile bottom nav: Today, Pipeline, Clients, Showings, Archived (five items, matching the mockup). Key dates on mobile: Today shows the Key dates section with a "See all" link that opens the Key dates view; the view is also reachable from the top-bar menu button (More). The router accepts `?tab=keydates` as before.
### 5.8 Not Hearth
Review criteria: white base not peach, no radial glow, Inter not Nunito, 14px cards not 28px, hairline borders and left stripes not soft shadows, tab bar uses full-color 3D icons with small labels but is a 5-slot bar on a white surface with a teal top indicator (Hearth has a pill tab bar). Fraunces is shared by instruction; it is used with the SOFT axis, italic accent, and tighter weight scale to differ.

## 6. Code structure
New: `today.js` (buckets), `icons.js`, `ui.js` (escape, plain, avatars, chips), `liked.js` (href, validation). Changed: `models.js` (stage lists, muted rule, no emoji labels), `storage.js` (archive, restore, liked houses, sync), `seed-data.js` (liked houses, archive fields, no emoji), `crm-app.js` (views), `crm.html` (shell), `crm.css` (rewrite). `lead-bridge.js` unchanged.
All inline `style="..."` in views move to classes. Rendering stays "build string, set `innerHTML` of `#crm-view-root`", with the existing delegated click/change/submit handlers.

## 7. Migration (file only): `supabase/migrations/20261104000000_amberly_crm_liked_archive.sql`
- `ALTER TABLE crm.clients ADD COLUMN IF NOT EXISTS archive_note TEXT CHECK (archive_note IS NULL OR char_length(archive_note) <= 240)`, `archived_at TIMESTAMPTZ`, `archived_from_stage TEXT CHECK (archived_from_stage IS NULL OR archived_from_stage IN ('lead','touring','offer','under_contract','closed'))`.
- `CREATE TABLE IF NOT EXISTS crm.liked_houses (...)` with `owner_id UUID NOT NULL REFERENCES crm.owners(user_id) ON DELETE CASCADE DEFAULT auth.uid()`, `client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE`, length checks, `listing_url` check `listing_url ~* '^https?://'`, index on `(client_id, created_at DESC)`, `updated_at` trigger using `crm.set_updated_at()`.
- `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`, policy `crm_liked_houses_owner_policy` (`FOR ALL TO authenticated USING/WITH CHECK (crm.is_crm_owner() AND owner_id = auth.uid())`), `GRANT SELECT, INSERT, UPDATE, DELETE ... TO authenticated, service_role`.
- `CREATE OR REPLACE VIEW crm.due_reminders_v` with `WHERE c.stage <> 'lost_archived'`. Keeps `security_invoker = true` and the grant.
- Everything inside `BEGIN; ... COMMIT;`. No `public`, no `private`, no Hearth object is referenced.
- Order of use: apply the migration before the new build talks to Supabase. Until then the app still works locally and clients that were never archived still sync (R4).

## 8. Tests (`tests/crm/crm.e2e.mjs`, node:test + playwright-core + system Chrome, 390 and 1440)
Each check below runs at both sizes unless noted. Local storage mode with the demo seed.
1. Today dedupe + order: every client name appears once across the Today card sections; section order in DOM is Overdue, Due today, New leads, Key dates; an archived client (archive one first) never appears.
2. Contact chooser: Contact opens the dialog; the three hrefs are `tel:`, `sms:`, `mailto:` with the client's values; clicking each adds a log entry with that channel and a timestamp within 10 seconds; a client with no email has a disabled Email row.
3. Collapse/expand: `Looking for` and `Must-haves` start closed; clicking opens; a re-render (typing in search then clearing) keeps it open.
4. Pipeline filters + counts: 5 columns (or 5 tabs); stage filter shows one column; search filters; each count equals visible cards in that column.
5. Archive/restore: Archive with a reason -> client leaves Today and Pipeline; appears in Archived with reason and date; archived search finds it; Restore returns it to its earlier stage.
6. Liked houses: add from the picker (link is `/listings/<slug>/`), add a typed address with a link (href equals the link), add a typed address without a link (map link), edit note, remove with confirm; survives reload.
7. Add/edit client save: add a client, reload, still there; edit phone, reload, still changed.
8. Layout checks per screen at both sizes: no horizontal overflow (`scrollWidth <= innerWidth`), no `\uFFFD` or "Ã" or "â€" in body text, every visible `button`, `a`, `select`, `input` is at least 44px in its smaller side (inline text links inside paragraphs excluded), screenshot saved.
9. Regression: A5 URL params, G3 outcome bar, C4 closing confetti and anniversary date, D4 notes, F2 showing auto-advance, H7 wipe and reset demo, I1 lead bridge dedupe (existing scripts re-run).
Screenshots: Today, Pipeline, Clients, Showings, Key dates, Archived, profile (overview and Liked), Contact chooser, client form, at both sizes into `docs/design/shots/`.

## 9. Decisions recorded for review
- D1 Never-contacted leads go to New leads, not Due today (see 1.1).
- D2 Key date chips on cards instead of a second card.
- D3 Stage selects never offer Archived; every archive goes through the Archive confirm.
- D4 Liked house without a link falls back to a map search link.
- D5 Mobile bottom nav matches the mockup (5 items) and Key dates moves behind Today and the top-bar menu.

## 10. Amendments after review round 1 (as built)
These replace any conflicting text above. Details of each finding and its fix are in `resolution_r1.md`.

1. Contact log call: `store.logContact(clientId, { channel, outcome: 'Connected', note: 'One-tap <channel> initiated from CRM' })`. Options object, not positional.
2. Stage keys: use `ACTIVE_STAGE_KEYS` (strings) for the five keys. `ACTIVE_STAGES` stays the array of stage objects from `models.js`.
3. Store gets `getLikedHouses(clientId)` (added) next to `addLikedHouse`, `updateLikedHouse`, `deleteLikedHouse`.
4. Stage stepper (Prev, stage select, Next) stays on cards in the mobile Pipeline list and the Clients list. `renderClientCard(client, state, today, { stepper, bucket })` renders it only when `stepper` is true. Desktop kanban cards use the stage select only.
5. The Contact chooser is the only contact control on Today cards, Pipeline cards, Clients cards, key date and showing cards, and the profile header. `#crm-contact-dialog` is a bottom sheet on phones and a centered dialog on desktop.
6. The "More" sheet is `#crm-more-dialog` (`.crm-sheet`). Rows: Log tour, Snooze 3 days, Archive. Each row closes the sheet first.
7. Archive uses its own dialog body (`openArchiveConfirm` in `dialogs.js`): Lost or Archived choice, optional reason, Archive and Cancel. `openConfirmModal` stays plain-text only.
8. Profile header for an archived client shows a read-only stage badge and a Restore button instead of the stage select.
9. The mobile top bar has icon buttons for Key dates, Safe view, Mode, and Add. Key dates is not in the bottom nav. The bottom nav has five items: Today, Pipeline, Clients, Showings, Archived. Key dates is also reached from the Today Key dates section.
10. Stat tiles on Today: Overdue, Due today, New leads, Key dates (four, 2 by 2 on phones).
11. When a stage filter is set, desktop shows only that column, so drag and drop to another column is not possible in that state. The card stepper and select still move stages. On phones, choosing a stage filter selects that tab once and the other tabs show 0.
12. Full DDL for `crm.liked_houses` and the archive columns lives in `supabase/migrations/20261104000000_amberly_crm_liked_archive.sql` (file only, not applied). Custom addresses leave `price`, `city`, `listing_id`, `listing_slug` null.
13. Tests are new: `tests/crm/crm.e2e.mjs`, run with `npm run test:crm`. It starts its own Vite server with Supabase env vars blanked and aborts any request to supabase hosts. Chrome or Edge is found automatically or via `CHROME_PATH`.
14. File manifest. Create: `dialogs.js`, `liked.js`, `icons.js`, `ui.js`, `today.js`, `ctx.js`, `views.js`, icon and art assets, tests, migration. Modify: `crm.html`, `crm.css`, `crm-app.js`, `storage.js`, `models.js`, `seed-data.js`, `confetti.js`, PWA manifest, service worker, PWA icons. Delete: `illustrations.js` (old crest, unused). Untouched: `lead-bridge.js`.
15. Hearth guard rails kept from the style review: terracotta stays `#B04A28`, the hero panel uses `--teal-tint`, all heading levels use Fraunces with SOFT 100, the active tab marker is a flat teal bar, no hand-drawn squiggles in CSS.

### 10.1 Amendments after review round 2
16. Key date chip uses the icon of its key date type. Card chips: beds/baths in one chip, price, first area, one tag.
17. Hero summary counts key dates before saying "all caught up".
18. Restore queues `_clear_archive` so remote archive columns are cleared (see resolution_r2.md).
19. Mobile stage tabs re-center on the active stage after a render. Closed stage uses the heart icon.

## Feedback round 2 amendment (2026-11-03)

- **Name and icon:** the app is now **Homeward** (page title, brand header, sign-in, manifest, PWA splash). Internal names and the `crm` schema are unchanged. Icon source: `docs/design/brand/homeward-icon.jpg` (3D cottage). Generated: `crm-icon-192/512.png`, `crm-icon-maskable-512.png` (cottage at 80% in the safe zone on matching greige), `crm-apple-touch-180.png`, `crm-favicon-32.png/.ico`, `crm-brand-mark.png` (sidebar/topbar), `crm-splash.png`. Service worker cache is `homeward-crm-v3`.
- **Today:** Key dates are a skinny side column under Recent tours (compact block after tours on phones). Each client appears in one section.
- **Key dates page:** month calendar with icon chips, day agenda, add/edit/remove, yearly repeat.
- **Palette:** warm greige base (`#E9E4DC`), slightly lighter cards with soft shadows, no pale green tints; teal/terracotta/honey accents kept.
- **Purchased home** and **thumbnails** (`netlify/functions/listing-preview`), **stage stepper with confirm**, **sign-in / set-password screens** (forgot password, owner-list message, invite and reset links, no sign-up).
- **Migration file (NOT applied):** `supabase/migrations/20261105000000_amberly_crm_purchased_thumbnails.sql` (apply after the 20261104 one).

## Amendment: reasons, custom follow-ups, photos, collapsed Clients, themed menus

- **Reason line.** Every Overdue / Due today card shows one short chip built from the real cause with its age and icon (`Follow-up · 3d late`, `Showing feedback · 2d`, `Birthday card · 1d`, `Stage check-in: Touring 14d`, `New lead not contacted · 1d`), plus `+N` when more are open. Logic lives in `src/js/crm/today.js`.
- **Custom follow-ups.** One reminder per client (`next_followup_on`, `next_followup_label`) and a default label (`followup_label`) with the existing cadence. The custom label wins over the auto text. Logging an outbound contact clears the one-off.
- **Photos.** Circle crop to 256px webp in the browser. Local mode keeps a data URL; cloud uses the private `crm-avatars` bucket (`{owner_id}/{client_id}.webp`) with batch signed URLs. Initials are the fallback. Before the migration is applied the upload and label fields are hidden and the extra columns are never sent.
- **Clients page.** Cards are collapsed (photo, name, stage pill, Contact / Note / Log / More); tapping the card expands it (`aria-expanded`, one open at a time on phones). Sort: Name, Last contacted, Recently added, Stage, Next follow-up, Key date soon, remembered in localStorage. The prev/next stepper is gone; stages change only through the stage pill menu with the Move/Cancel confirm.
- **Themed menus.** Every `<select>` is enhanced (`src/js/crm/menu-select.js`): a rounded warm popover (listbox, arrows, Esc, Tab trapped, outside click closes, stage color dots and a check), a bottom sheet at phone width. The native select stays hidden as the source of truth.
- **Migration (file only, not applied):** `supabase/migrations/20261106000000_amberly_crm_followups_avatars.sql`.
