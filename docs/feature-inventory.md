# Homeward (Amberly CRM) feature inventory (baseline: commit 345b292, before the redesign)

Written before any redesign code was changed. Every row has an ID. At the end of the pass each row is verified and marked in `docs/2026-11-03_REDESIGN_DRIFT_REPORT.md`.
"Change" says what the redesign does to it. KEEP means behavior stays the same and only the look changes.

## A. Shell and navigation
| ID | Feature | Change |
|---|---|---|
| A1 | `/crm` clean route (Vite plugin) serves `crm.html`; `/crm.html` also works | KEEP |
| A2 | Desktop left sidebar: Today, Pipeline, Clients, Showings, Key dates, live count badges | CHANGE: adds Lost / Archived, drops stock emoji |
| A3 | Mobile bottom nav with Today badge | CHANGE: adds Archived item |
| A4 | Sidebar: New client, New showing, Client-safe view, Sign in/Sign out, link to public site | KEEP |
| A5 | URL params: `?tab=`, `?action=new-showing`, `?login=1` (used by PWA shortcuts) | KEEP |
| A6 | Sticky top bar: view title, sync pill (desktop + mobile), Retry sync, Safe view, Sign in, Add client | KEEP |
| A7 | Demo banner: Wipe demo, Reset demo, Dismiss | KEEP |
| A8 | Greeting + stat strip (due today, overdue, new leads, showings, key dates) | CHANGE: restyled into stat tiles |
| A9 | Toast with optional action button (e.g. Retry now, Undo) | KEEP |
| A10 | Confirm dialog (`openConfirmModal`) for destructive actions | KEEP, reused for archive and remove |

## B. Today
| ID | Feature | Change |
|---|---|---|
| B1 | Overdue and due-today follow-up cards with "days since contact" | CHANGE: one section per client, new order |
| B2 | Leads section and website-inquiry section (unread leads, `has_unread_lead`) | CHANGE: merged into "New leads" |
| B3 | Key dates coming up (birthday, anniversary, deadlines) | CHANGE: key-date-only clients, one card per client |
| B4 | Recent showings strip | KEEP (property rows) |
| B5 | Empty-state card | CHANGE: illustration, short text |
| B6 | Card: avatar/initials, name, stage, areas, price, beds/baths, tags, Looking for, Must-haves, last contacted | CHANGE: Looking for / Must-haves collapse |
| B7 | Friendly prompt line ("Time to say hi to X") | REMOVED by request |
| B8 | Separate Call / Text / Email buttons with one-tap logging | CHANGE: one Contact button with chooser |
| B9 | Snooze 3 days from a card | KEEP (card menu) |
| B10 | Search and filters apply to Today | KEEP |
| B11 | Archived clients excluded from reminders | CHANGE: now all archived clients are excluded (before, only reason `lost`) |

## C. Pipeline
| ID | Feature | Change |
|---|---|---|
| C1 | Desktop Kanban with drag and drop between stages | CHANGE: 5 active stages only |
| C2 | Mobile stage tabs with counts, swipe left/right, stage stepper on cards | CHANGE: 5 stages |
| C3 | Stage select on cards and in profile | CHANGE: 5 stages; archive uses Archive action |
| C4 | Moving to Closed fires confetti and creates the closing-anniversary key date (closing date + 1 year, recurring) | KEEP |
| C5 | Stage-change toast | KEEP |
| C6 | Collapsible "Lost / Archived" rail on the board | MOVED to own section (G) |
| C7 | Filters: search, stage, area, tag, price, overdue toggle, clear, mobile filters toggle | CHANGE: fixed so board and counts match |
| C8 | Stage defaults for check-in interval (7/7/3/5/60/90) | KEEP |

## D. Clients directory and profile
| ID | Feature | Change |
|---|---|---|
| D1 | Clients directory with search/filters and stage stepper | KEEP, archived clients not listed |
| D2 | Profile dialog with tabs: Overview, Notes, Log, Showings, Key dates | CHANGE: adds Liked tab |
| D3 | Overview: contact info, areas, price, beds/baths, home type, must-haves, tags, source, interval, snooze | KEEP |
| D4 | Notes: add, delete, timestamps, voice dictation (Web Speech) | KEEP |
| D5 | Call log: list entries, manual log form (channel, outcome, note) | KEEP |
| D6 | Showings tab: list, add showing, delete showing | KEEP |
| D7 | Key dates tab: add, delete | KEEP |
| D8 | Edit client (opens form), delete client with confirm (cascades notes/logs/dates/showings) | KEEP, delete stays as "Trash" style confirm |
| D9 | Mark lead read when opening profile | KEEP |
| D10 | Client-safe view hides notes/tags and excludes them from search | KEEP |

## E. Add / edit client form
| ID | Feature | Change |
|---|---|---|
| E1 | Fields: name, phone, email, role, preferred contact, stage, source, price min/max, beds/baths, home type, areas chips, must-haves, tags, interval | KEEP |
| E2 | Save persists for add and edit (QA fix 1: `name="client_id"`) | KEEP |
| E3 | Duplicate detection by email/phone on add | KEEP |
| E4 | Stage default sets interval | KEEP |

## F. Showings and key dates
| ID | Feature | Change |
|---|---|---|
| F1 | Showings view with Amberly listings grid (from `listings.json`), history, rating, interest level, feedback | KEEP |
| F2 | New showing form: client, listing picker or custom address, date, rating, interest, feedback; auto-advances lead to Touring | KEEP |
| F3 | Key dates view with status badges (today, soon, past), add and delete, acknowledge | KEEP |
| F4 | New key date form (type, label, date, recurring, reminder days) | KEEP |

## G. Contact logging
| ID | Feature | Change |
|---|---|---|
| G1 | `tel:`, `sms:`, `mailto:` real links (QA fix 8) | KEEP, inside the Contact chooser |
| G2 | One-tap auto log with channel and timestamp, updates `last_contacted_at` | KEEP |
| G3 | Quick outcome bar after a contact (Connected, Voicemail, No answer, etc.), Undo, Dismiss | KEEP |
| G4 | `__CRM_SUPPRESS_PROTOCOL_NAV__` test hook | KEEP |

## H. Store, sync, auth
| ID | Feature | Change |
|---|---|---|
| H1 | Local storage fallback (`amberly_crm_v1`), demo seed, hydrate, export JSON | KEEP, adds liked houses |
| H2 | Supabase REST on `crm` schema (Accept-Profile / Content-Profile), RLS | KEEP |
| H3 | dirtyOps queue, retry now, write-error toast (QA fix 7) | KEEP |
| H4 | Session persistence and token refresh 60 s before expiry, 401 retry (QA fix 7) | KEEP |
| H5 | Merge sync (`mergeTableRecords`) | KEEP, adds `liked_houses` table |
| H6 | Auth gate dialog: password sign in, magic link, sign out, Sync now | KEEP |
| H7 | Wipe demo data, Reset demo data | KEEP |
| H8 | Cross-tab storage events | KEEP |

## I. Website lead bridge and PWA
| ID | Feature | Change |
|---|---|---|
| I1 | `lead-bridge.js`: public contact form and listing page inquiries create or merge a lead (dedupe by email/phone) | UNTOUCHED |
| I2 | PWA: manifest, service worker (network-first), icons, shortcuts, install | KEEP, theme color to teal |
| I3 | Confetti on Closed | KEEP |
| I4 | Public website pages and CSS | UNTOUCHED |

## J. New in this pass
| ID | Feature |
|---|---|
| J1 | Lost / Archived view: list with reason and date, search, Restore |
| J2 | Archive from profile or card menu with optional reason and confirm |
| J3 | Liked houses on the profile: picker or typed address, note, optional link, hyperlink, add/edit/remove with confirm, local-storage mode, migration file |
| J4 | Contact chooser (Call / Text / Email) on every card and profile |
| J5 | Collapsible Looking for / Must-haves |
| J6 | Custom 3D icon set and storybook art |
