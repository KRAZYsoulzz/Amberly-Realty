### Finding 1
* **Severity**: Blocker
* **Affected Scope**: Section 1.3 (lines 25–33) & Section 2 (lines 41–48)
* **Finding**: Omission of Stage Stepper / Stage Select on Cards ([`docs/feature-inventory.md`](file:///workspace/amberly/repo/docs/feature-inventory.md) items C2, C3, D1).
  The design specifies a unified card component (`renderClientCard(client, ctx)`) with a fixed Row 5 action bar containing only `Contact`, `Note`, `Open`, and `More`. However, feature inventory items C2, C3, and D1 require stage progression controls (`← Prev`, stage select dropdown, `Next →`) on mobile Pipeline cards and Directory cards. Because mobile touch devices do not support desktop drag-and-drop, removing or failing to define stage progression controls on cards leaves mobile users unable to advance client stages from the Pipeline board or Directory without opening the full profile modal.
* **Recommendation**: Explicitly specify how `renderClientCard` handles context options via `ctx`. When rendered in Pipeline or Directory contexts (particularly on mobile viewports), Row 5 or an adjacent row must support the stage stepper and stage `<select>` controls while preserving the 5 active stages (`lead`, `touring`, `offer`, `under_contract`, `closed`).

---

### Finding 2
* **Severity**: Major
* **Affected Scope**: Section 1.4 (lines 35–39) & Section 4 (lines 58–65)
* **Finding**: Altitude Drops with Inaccurate Invocations and Unnecessary Wrapper Methods.
  The design drops into low-level pseudocode and introduces API discrepancies with existing codebase infrastructure:
  1. Section 1.4 (line 38) states that clicking a contact link runs `store.logContact(clientId, channel, 'Connected')`. In [`src/js/crm/storage.js`](file:///workspace/amberly/repo/src/js/crm/storage.js#L1162), the existing signature is `store.logContact(clientId, { channel, outcome, note, contactedAt })`. Passing positional string arguments will cause `{ channel }` destructuring to evaluate to `undefined`, silently falling back to `'call'` for all text and email clicks.
  2. Section 4 (line 63) lists `getLikedHouses(clientId)` among store functions. In [`src/js/crm/storage.js`](file:///workspace/amberly/repo/src/js/crm/storage.js#L1540-L1570), the store does not expose entity-specific getter methods (e.g., there is no `getNotes` or `getShowings`). All views query data directly from `store.getState()`. Proposing an ad-hoc getter creates an unnecessary abstraction that violates established patterns.
* **Recommendation**: Remove low-level call weeds or correct the specification to reuse the existing `store.logContact(clientId, { channel, outcome: 'Connected' })` signature. For liked houses, align with the existing state pattern by reading `state.liked_houses.filter(h => h.client_id === clientId)` directly from `store.getState()`.

---

### Finding 3
* **Severity**: Major
* **Affected Scope**: Section 6 (lines 102–105)
* **Finding**: Gratuitous File Sprawl and Duplication of Existing Domain Utilities (`ui.js`, `liked.js`).
  Section 6 introduces new files `ui.js` ("escape, plain, avatars, chips") and `liked.js` ("href, validation"):
  1. `escapeHtml` is already defined and utilized across [`src/js/crm/models.js`](file:///workspace/amberly/repo/src/js/crm/models.js#L111). Creating `ui.js` to re-implement `escape` duplicates an existing, tested utility. Pure string formatting like `plain(text)` belongs in `models.js` alongside existing normalization functions (`normalizeSearchQuery`, `normalizeUsPhone`).
  2. `liked.js` contains fewer than 15 lines of logic for `getLikedHouseHref` and basic URL validation. Fragmenting a lightweight, vanilla JS codebase by creating single-purpose micro-modules adds import overhead without architectural benefit.
* **Recommendation**: Adhere to YAGNI and codebase reuse principles. Reuse `escapeHtml` from [`src/js/crm/models.js`](file:///workspace/amberly/repo/src/js/crm/models.js#L111), consolidate liked house domain helpers into `models.js`, and keep DOM card/chip rendering inside [`src/js/crm/crm-app.js`](file:///workspace/amberly/repo/src/js/crm/crm-app.js).

---

### Finding 4
* **Severity**: Major
* **Affected Scope**: Section 5.4 (lines 90–91), Section 5.7 (line 98), Section 9 (line 132)
* **Finding**: Phantom "More" Header Button for Mobile Key Dates Navigation ([`docs/feature-inventory.md`](file:///workspace/amberly/repo/docs/feature-inventory.md) items A3, F3).
  Section 5.7 and decision D5 state that Key Dates is removed from the 5-item mobile bottom navigation bar and is reachable from Today via a "See all" link and "from the top-bar menu button (More)". However, in [`crm.html`](file:///workspace/amberly/repo/crm.html#L80-L111), the mobile top bar contains only the brand title, sync pill, `Safe View`, `Mode`, and `+ Client`. There is no top-bar "More" menu button in the shell, nor is one defined anywhere in Section 5 or Section 6. Relying on an undocumented, non-existent header menu creates an architectural dead-end for mobile users attempting to access Key Dates from Pipeline, Clients, Showings, or Archived.
* **Recommendation**: Explicitly specify the markup, styling, and behavior of the mobile top-bar "More" menu action if it is intended to house secondary navigation links, or clarify that mobile access to the Key Dates view is routed through the Today view section and direct URL parameters (`?tab=keydates`).

---

### Finding 5
* **Severity**: Nit
* **Affected Scope**: Section 1.1 (lines 8–20), Section 5.4 (lines 88–90), Section 8 (lines 115–116)
* **Finding**: Structural Tension Between DOM Order Requirement and Two-Column Desktop Grid.
  Section 1.1 and Section 8 (Test 1) require that Today sections follow a strict DOM order of `Overdue -> Due today -> New leads -> Key dates`. Meanwhile, Section 5.4 specifies a two-column desktop layout where cards are on the left and Key Dates and Showings are on the right. If the layout is implemented using column wrapper `div`s (as in the legacy layout), the DOM sequence will group left-column cards ahead of right-column panels rather than maintaining the asserted sequential order.
* **Recommendation**: Specify that the Today dashboard layout uses a single CSS Grid container with named grid areas or explicit `grid-column` placements for semantic `<section>` landmarks, avoiding wrapper divs and ensuring DOM order matches the test assertions.

---

### Finding 6
* **Severity**: Nit
* **Affected Scope**: Section 1.4 (lines 35–40) & Section 4 (lines 58–65)
* **Finding**: Unspecified Contact Chooser Placement on Client Profile ([`docs/feature-inventory.md`](file:///workspace/amberly/repo/docs/feature-inventory.md) item J4).
  Item J4 states that the Contact chooser must appear on "every card and profile". Section 1.4 details the `<dialog id="crm-contact-dialog">` behavior for client cards, but Section 4 (profile) does not specify how the profile header or overview tab replaces its legacy individual Call/Text/Email action buttons with the unified chooser trigger.
* **Recommendation**: Note in Section 4 that the Client Profile header/overview adopts the same `data-open-contact="<clientId>"` action button to invoke `#crm-contact-dialog`, maintaining UI parity between cards and profile views.

---

### Finding 7
* **Severity**: Nit
* **Affected Scope**: Section 5.1 (lines 67–83) & Section 5.5 (lines 91–95)
* **Finding**: Altitude Drop into Low-Level CSS Math and Asset File Sizes.
  Section 5.1 includes micro-level implementation details such as chromatic angle exclusions (`all hues between 340 and 20 degrees are excluded except terracotta at about 16 degrees with saturation under 65 percent`), exact WCAG contrast ratios for every token, and precise file counts/byte size ranges for icons.
* **Recommendation**: Focus high-level architectural specifications on design token contracts, semantic token roles, and asset directory conventions, leaving concrete color formulas and asset byte limits to the implementation files and automated linters.
