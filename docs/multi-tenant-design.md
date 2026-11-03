# Homeward multi-tenant (agent sign-up) - design notes

Branch `feat/multi-tenant`. Migration: `supabase/migrations/20261107000000_homeward_multi_tenant.sql` (files only, nothing applied to any Supabase project yet).

## What changed

- **Sign-up is self-serve.** Create an account with email + password, or ask for an email link (magic link creates the account). After the first sign-in the agent fills one short form (name, brokerage, phone, email, site, listing page, towns, web address name). That calls `crm.register_self(...)`, which creates their `crm.owners` row and `crm.agent_profiles` row. The owner id always comes from `auth.uid()` in the database, never from the browser.
- **No more hand setup.** `register_crm_owner` (service role only) still exists for support but no longer has anyone's name as a default.
- **Nothing personal is hardcoded in the CRM app.** Name, brokerage, area, towns, phone and site come from `crm.agent_profiles` (`src/js/crm/profile.js`), or generic defaults. Demo mode shows a made-up agent, fake clients in made-up towns, and 3 fake listings.
- **Amberly's version is unchanged for her.** The migration backfills her profile (keyed on her existing owner slug `amberly-plyler`). Her build keeps `VITE_CRM_OWNER_SLUG=amberly-plyler`; her bundled `listings.json` is used only as a fallback for that slug, and only if `crm.listings` is empty or missing.
- **Listings.** One reader, `getListings()` (`src/js/crm/listings.js`): demo listings before sign-in; the signed-in agent's `crm.listings` rows (synced by the listing-sync worker); then, for Amberly's slug only, bundled `listings.json`. Showings, Liked Houses and the Listings tab all read it. `details.attribution` (MLS credit and disclaimer) shows wherever a listing shows.
- **Leads are per agent.** `capture_website_lead` needs a slug (no default owner) and rejects unknown slugs; capped at 120 leads per hour per agent.

## Isolation model

| Layer | Rule |
|---|---|
| Rows | RLS on every `crm` table: `crm.is_crm_owner() AND owner_id = auth.uid()` |
| Profile | agents can UPDATE only display fields; `owner_id` and `slug` are immutable for them (column grants) |
| Sign-up RPC | requires a signed-in, non-anonymous, email-confirmed user; one profile per user; slug 3-64 chars, lowercase, single dashes, not on the reserved list, unique |
| Public | anon can call only `get_public_agent_profile(slug)`, `capture_website_lead(slug, ...)` and (sync migration) `public_listings(slug)`; each returns only public fields |
| Device | local data is tagged with the user id; a different agent signing in on the same device starts from a clean demo. Sign-out clears the profile and listings from memory |

Tested: `supabase/tests/multi_tenant.test.sql` (57 assertions on a scratch Postgres: two agents cannot read or write each other's rows, profile columns, slug immutability, sign-up errors, lead routing and flood cap), `tests/crm/db-isolation.test.mjs` (runs that file when `HW_PG_ARGS` is set), Node tests for profile validation and listing rows, and Playwright at 390 and 1440 px for sign-up, onboarding, profile edit, listings with attribution and cross-agent local data.

## Shared Supabase project (Hearth)

Both apps share `auth.users`. Therefore:
- **No triggers on `auth.users`.** Sign-up runs as an RPC the signed-in person calls.
- Anyone who signs up to Hearth could also sign up to Homeward with the same account (and the reverse). That is harmless for data (separate schemas), but means Hearth users can see "Create an agent account". If the email-confirm setting changes for Hearth it changes for Homeward too.
- Turning on open sign-ups in Supabase Auth affects Hearth as well.

## Self adversarial review (done by me, no fresh-context reviewer was available)

Things I attacked, and what I found:
1. *Can an agent claim someone else's slug or owner id?* No: slug unique, owner id from `auth.uid()`; tested.
2. *Can an agent change their slug later to hijack leads?* No: not in the UPDATE grant; tested.
3. *Enumeration of emails at sign-up.* The sign-up screen gives the same answer ("check your email") for any address when confirmations are on. If email confirmation is OFF in Supabase, the existing-email case still looks the same from the browser side but Supabase may sign them in; keep confirmations ON.
4. *Anonymous Supabase users.* `register_self` rejects them.
5. *Lead spam.* Per-agent hourly cap; it is a blunt cap (one spammer can fill an agent's quota). CAPTCHA/rate limit at the edge is still TODO.
6. *Script injection through profile fields.* Everything is escaped on render; URLs must be http(s); listing source must be https; a DB check enforces https for the listing source.
7. *Stale tenant data on shared devices.* Handled (user id tag). The service-worker cache holds only app files, not data.
8. *Owner lookup treats 401/403 as "no profile".* A user with an expired token could briefly see onboarding; they sign in again and it resolves. `register_self` itself refuses without a valid session.
9. *Migration run order.* `20261107` must run before `20261108` (the sync migration reads `agent_profiles.owner_id/slug`). Verified both together on the scratch DB.
10. *App before migration.* The app falls back gracefully: profile loads from the owners row alone; sign-up shows "Sign-up isn't open yet" if the RPC is missing.

Known gaps (not fixed here):
- Amberly's public website (`index.html`, `listings.html`, `contact.html`) is static and still builds from `listings.json` at build time and talks to `capture_website_lead` with her slug. A generic multi-agent public site template is NOT built. Other agents get the CRM and their own synced listing data, and `public_listings(slug)` / `get_public_agent_profile(slug)` exist for a future template.
- No account deletion / data export request flow.
- No per-agent custom domain, no admin screen to disable an agent (use `crm.owners.is_active = false`).
- No email verification beyond Supabase's own settings; no CAPTCHA.

## Billing (TODO only, nothing built)

- Stripe Checkout + customer portal; webhook (Netlify/Supabase function) writes `crm.agent_billing(owner_id, status, plan, current_period_end)`.
- `crm.is_crm_owner()` (or a new `crm.has_active_plan()`) then gates writes when `status` is not `trialing`/`active`. Reads stay open so people can always export their data.
- Free trial length, plan price and whether Amberly is exempt are product decisions for Gage.
- Needs Stripe keys: never in the repo; Netlify env only.

## Deploy checklist (when Gage says go)

1. Decide Hearth risk (see report): same project vs separate Supabase project for the sellable version.
2. Apply `20261107...` then `20261108...` (SQL only with Gage's explicit approval).
3. Netlify env: `VITE_CRM_OWNER_SLUG` MUST be set (lead capture now requires a slug). Amberly's value: `amberly-plyler`.
4. Supabase Auth: keep email confirmation ON; add the site URL + `/crm` to redirect URLs.
