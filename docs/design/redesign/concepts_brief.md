# Concepts brief: Amberly CRM redesign and feature pass

Owner: Gage Ewalt (for Amberly Plyler, Century 21 Judge Fite, Weatherford TX). Approved look: `docs/design/crm-mockup-middle.png`.
Feature baseline: `docs/feature-inventory.md` (commit 345b292).

## Problem
1. The Today screen shows the same client more than once (as a lead, as an inquiry, as a due follow-up). Cards are crowded (areas, price, beds, tags, must-haves, three contact buttons, a greeting line).
2. Pipeline filters do not change the board, and the stage counts do not match the cards shown.
3. Archived clients sit in a collapsed rail on the board. Archiving only mutes clients archived as "lost", so "archived" clients still show up in reminders.
4. There is nowhere to keep the houses a client loved.
5. The look is green and cream with stock emoji and inline styles. Amberly wants a brighter, more characterful app that still reads as professional, and that clearly is not Gage's family app (Hearth).

## Goals (what "done" means)
- Today: each client shows once. Order: Overdue, Due today, New leads, Key dates. Archived clients never appear.
- One Contact button per client. It opens a chooser (Call / Text / Email), opens the matching app link, and writes a log entry (channel plus time).
- Looking for and Must-haves are collapsed by default and keep all their info.
- Pipeline shows 5 stages. Filters work. Counts equal visible cards.
- Lost / Archived is its own page with reason, date, search, Restore. Archive from the profile or card menu with an optional reason and a confirm.
- Liked houses on each profile: add, edit, remove (confirm), link, works offline in local-storage mode.
- Whole app restyled to the approved mockup, with a custom 3D icon set and storybook art. Short verb buttons. Short copy.
- No feature from the inventory is lost. All 15 prior QA fixes stay.

## Non-goals
- No change to the public website pages or their CSS.
- No Supabase changes are applied. Migration is a file only.
- No push, no deploy, no Capacitor build.
- No new auth flow, no new sync engine, no photo uploads for clients.

## Constraints
- Vite multi-page app, vanilla JS, no framework. Keep it that way (the bundle must stay small and `/crm` must keep loading offline through the service worker).
- Data stays in `crm` schema tables with RLS (`crm.is_crm_owner() AND owner_id = auth.uid()`). Never touch Hearth tables.
- Works in local-storage mode with no login.
- Must not look like Hearth. Hearth uses a peach paper gradient with a pink glow, Nunito body, 18 to 28px rounded cards, apricot accent, a tab bar. Both apps use Fraunces for headings (the request fixes this), so everything else has to differ.

## Key decisions (made by the owner's request, restated here)
- Palette: warm white base, deep teal primary, terracotta and honey accents, no pink, no cream, no sage.
- Type: Fraunces (soft, variable) for headings, Inter for body.
- Icons: one custom 3D cartoon icon per button or nav item, saved as small webp.
- Copy: one-word verbs on buttons.

## Open risks the design has to answer
- R1 Dedupe rule when a client is both overdue and has a birthday soon.
- R2 What "New leads" means once leads and inquiries merge.
- R3 Archive reasons today are only `lost` / `archived` (DB check constraint). Free-text reason needs a new column.
- R4 App code that writes new columns will fail against a database that has not had the new migration applied.
- R5 Hearth look-alike risk because the font is shared.
- R6 Tap targets and contrast with a light palette and small chips.
- R7 Re-rendering the whole view on each change would collapse the open "Looking for" panels.
