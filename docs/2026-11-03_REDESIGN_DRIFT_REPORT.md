# Amberly CRM redesign: drift report (2026-11-03)

Baseline: commit 345b292 and `docs/feature-inventory.md`. Result: every inventory row is verified; no row is lost. Drift between design and build is listed at the end and is intentional.

Evidence key:
- **T:name** = Playwright test in `tests/crm/crm.e2e.mjs` (runs at 390px and 1440px, 24/24 pass on SuperPuter with Windows Chrome; also 24/24 on the box).
- **S:file** = screenshot in `docs/design/shots/` (`-390` and `-1440`).
- **C** = checked in the code only (no browser test; reason given).
- `npx vite build` passes.

Test names: **Today** (dedupe, order, archived, no emoji), **Contact** (chooser, links, auto-log), **Collapse**, **Pipeline** (5 stages, filters, counts), **Archive** (own section, archive with reason, search, restore), **Liked** (liked houses), **Client form** (add and edit), **Layout** (overflow, mojibake, 44px targets, screenshots), **Regression A** (URL params, outcome bar and undo, notes, showing auto-advance), **Regression B** (confetti, anniversary, key dates, demo wipe/reset, lead bridge dedupe), **Snooze**, **Safe view** (hides notes/tags, export).

## A. Shell and navigation
| ID | Status | Evidence |
|---|---|---|
| A1 | Verified, untouched | T:Regression A (`/crm` loads), T:Layout |
| A2 | Verified, changed as planned (Archived added, no stock emoji) | T:Layout, T:Today (no emoji), S:today |
| A3 | Verified, changed as planned | T:Layout (mobile nav tap targets), S:today-390 |
| A4 | Verified | T:Safe view, T:Client form (New client), T:Regression A (new showing), S:today-1440 |
| A5 | Verified | T:Regression A (`?tab=pipeline`, `?tab=archived`, `?action=new-showing`, `?login=1`) |
| A6 | Verified | S:today (sync pill, Safe view, Add), T:Safe view; Retry sync button in `crm.html`, C (needs a failing network to show) |
| A7 | Verified | T:Regression B (Wipe/Reset demo), S:today-390 (banner, Dismiss) |
| A8 | Verified, restyled into tiles | S:today |
| A9 | Verified | T:Regression A (toast, Undo in outcome bar), T:Regression B (stage toast) |
| A10 | Verified, reused by archive and remove | T:Archive, T:Liked, S:archive-confirm |

## B. Today
| ID | Status | Evidence |
|---|---|---|
| B1 | Verified, new order and one section per client | T:Today (precedence, order) |
| B2 | Verified, merged into New leads | T:Today (no Inquiries heading), T:Regression B (lead bridge) |
| B3 | Verified, one card per client, chip on cards already placed | T:Today (key date chip), S:keydates |
| B4 | Verified | S:today-full (recent showings strip) |
| B5 | Verified, illustration plus short text | S:archived (empty states), C for Today empty |
| B6 | Verified | S:today-full, T:Collapse |
| B7 | Removed by request | T:Today (no "time to say hi") |
| B8 | Verified, one Contact button | T:Contact |
| B9 | Verified, via More menu | T:Snooze |
| B10 | Verified | T:Today (search), T:Pipeline (filters) |
| B11 | Verified, all archived clients excluded | T:Today, T:Archive (Today exclusion); migration view `crm.due_reminders_v` excludes them too (file only) |

## C. Pipeline
| ID | Status | Evidence |
|---|---|---|
| C1 | Verified, 5 stages. Drag and drop kept (C). | T:Pipeline, S:pipeline-1440 |
| C2 | Verified | T:Pipeline (mobile tabs, counts), S:pipeline-390 |
| C3 | Verified | T:Pipeline, T:Archive |
| C4 | Verified | T:Regression B (confetti canvas, anniversary key date) |
| C5 | Verified | T:Regression B |
| C6 | Moved to Lost / Archived | T:Pipeline (no Lost stage on the board), T:Archive |
| C7 | Verified, fixed (board and counts match) | T:Pipeline |
| C8 | Verified, unchanged defaults (C: `models.js`) | T:Client form (stage sets interval) |

## D. Clients and profile
| ID | Status | Evidence |
|---|---|---|
| D1 | Verified, archived not listed | T:Archive, S:clients |
| D2 | Verified, Liked tab added | T:Liked, S:profile-liked |
| D3 | Verified | S:profile-overview |
| D4 | Verified. Note add and delete tested; voice dictation is C (needs a microphone and the Web Speech API) | T:Regression A |
| D5 | Verified | T:Contact (log list), T:Regression A (manual log) |
| D6 | Verified | T:Regression A (showings), S:showings |
| D7 | Verified | T:Regression B (key date add) |
| D8 | Verified | T:Client form (edit), C for delete cascade (unchanged code path) |
| D9 | Verified | T:Contact (`has_unread_lead` reset) |
| D10 | Verified | T:Safe view |

## E. Client form
| ID | Status | Evidence |
|---|---|---|
| E1 | Verified | T:Client form, S:client-form |
| E2 | Verified | T:Client form (save and reload, add and edit) |
| E3 | Verified | T:Regression B (lead bridge dedupe); form duplicate check is C (unchanged) |
| E4 | Verified | T:Client form |

## F. Showings and key dates
| ID | Status | Evidence |
|---|---|---|
| F1 | Verified | S:showings, T:Layout |
| F2 | Verified | T:Regression A (auto-advance to Touring) |
| F3 | Verified | S:keydates, T:Regression B |
| F4 | Verified | T:Regression B |

## G. Contact logging
| ID | Status | Evidence |
|---|---|---|
| G1 | Verified, inside the chooser | T:Contact (tel/sms/mailto hrefs) |
| G2 | Verified | T:Contact (log entry, timestamp, `last_contacted_at`) |
| G3 | Verified | T:Regression A |
| G4 | Verified | all Contact tests use the hook |

## H. Store, sync, auth
| ID | Status | Evidence |
|---|---|---|
| H1 | Verified, plus liked houses | T:Safe view (export), T:Liked (persistence) |
| H2 | Verified in code only. Tests block every supabase.co request on purpose. | C: `Accept-Profile` / `Content-Profile: crm` untouched |
| H3 | Verified in code. New: restore queues `_clear_archive`. | C, T:Archive (queued payload) |
| H4 | Code only (needs a live session) | C: refresh 60 s before expiry and 401 retry untouched |
| H5 | Verified in code, `liked_houses` added to merge | C |
| H6 | Verified | T:Regression A (`?login=1`), T:Safe view (auth dialog opens, export) |
| H7 | Verified | T:Regression B |
| H8 | Code only (storage event listener unchanged) | C |

## I. Bridge and PWA
| ID | Status | Evidence |
|---|---|---|
| I1 | Untouched (file is byte-identical to 345b292) | T:Regression B (dynamic import, dedupe) |
| I2 | Verified, theme to teal, cache bumped to `amberly-crm-storybook-v2`, new icons | C: manifest, `crm-sw.js` |
| I3 | Verified | T:Regression B |
| I4 | Untouched | `git status` shows no public site files changed; `vite build` passes |

## J. New
| ID | Status | Evidence |
|---|---|---|
| J1 | Done | T:Archive, S:archived |
| J2 | Done | T:Archive, T:Today (archive from card), S:archive-confirm |
| J3 | Done. Migration file only, not applied. | T:Liked, S:profile-liked, S:liked-form, `supabase/migrations/20261104000000_amberly_crm_liked_archive.sql` |
| J4 | Done | T:Contact, S:contact-chooser |
| J5 | Done | T:Collapse |
| J6 | Done | S:today, `src/assets/crm/` |

## Intentional drift from the design
- Background is warm white `#FBFAF8`, not the mockup's cream, because the brief asks for bright warm-white.
- With a stage filter on desktop only that column renders, so drag between columns needs the card stage select or stepper while filtered.
- Closed stage uses the heart icon; key date chips use the icon of their type (round 2).
- Goldfish reviewers ran on `gemini-3.8-flash-medium` through headless `agy` (default model out of quota). Hearth comparison verdict: DISTINCT in rounds 1 and 2.

## Open items
- Apply the migration before the new build can sync archive columns and liked houses. A client restored before that would send nulls for columns that do not exist yet.
- Fraunces variable font is about 500 KB.
- PWA splash image is a simple composition.
