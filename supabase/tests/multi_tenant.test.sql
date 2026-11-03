-- Homeward multi-tenant isolation tests. Run by tests/crm/db-isolation.test.mjs against a SCRATCH Postgres only.
-- Needs supabase/tests/stub-supabase.sql (auth/storage/roles stand-ins) and every migration applied in order.
\set ON_ERROR_STOP on
CREATE SCHEMA IF NOT EXISTS t;
GRANT USAGE ON SCHEMA t TO anon, authenticated;

CREATE OR REPLACE FUNCTION t.ok(cond boolean, msg text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', msg; END IF; RAISE NOTICE 'PASS: %', msg; END; $$;

-- run sql as a signed-in user (role authenticated, jwt sub set); returns nothing, use t.as_anon / t.as_service similarly
CREATE OR REPLACE FUNCTION t.login(uid uuid, anonymous boolean DEFAULT false) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', uid::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', anonymous)::text, true);
  SET LOCAL ROLE authenticated;
END; $$;
CREATE OR REPLACE FUNCTION t.as_anon() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  SET LOCAL ROLE anon;
END; $$;
-- true when the statement fails with an error matching pat
CREATE OR REPLACE FUNCTION t.fails(sql text, pat text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN EXECUTE sql; RETURN false;
EXCEPTION WHEN OTHERS THEN RETURN SQLERRM ~* pat; END; $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO anon, authenticated;

-- fixtures (as superuser)
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'alice@example.test', now()),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'bob@example.test', now()),
  ('cccccccc-0000-0000-0000-00000000000c', 'carol@example.test', NULL),
  ('dddddddd-0000-0000-0000-00000000000d', 'dave@example.test', now()),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'erin@example.test', now());

-- 1. Amberly's legacy owner row got a profile from the backfill (legacy owner is created by the runner)
SELECT t.ok((SELECT count(*) FROM crm.agent_profiles p JOIN crm.owners o ON o.user_id = p.owner_id WHERE o.slug = 'amberly-plyler' AND p.brokerage ILIKE 'Century 21%') = 1, 'Amberly profile backfilled');
SELECT t.ok((SELECT count(*) FROM crm.agent_profiles) = (SELECT count(*) FROM crm.owners), 'every owner has exactly one profile after backfill');

-- 2. register_self
BEGIN; SELECT t.login('aaaaaaaa-0000-0000-0000-00000000000a');
SELECT t.ok((crm.register_self('alice-agent', 'Alice Agent', 'Maple Realty', '555-0100', NULL, 'https://alice.example.test', 'https://alice.moxi.example.test/listings', 'Maple County', ARRAY['Northfield']) ->> 'ok')::boolean, 'Alice registers');
SELECT t.ok(crm.register_self('alice-two', 'Alice Again') ->> 'error' = 'already_registered', 'second registration for the same user is refused');
SELECT t.ok(crm.is_crm_owner(), 'Alice is an owner after registering');
SELECT t.ok((SELECT public_email FROM crm.agent_profiles) = 'alice@example.test', 'public email defaults to the auth email, not caller input');
COMMIT;

BEGIN; SELECT t.login('bbbbbbbb-0000-0000-0000-00000000000b');
SELECT t.ok(crm.register_self('alice-agent', 'Bob Taker') ->> 'error' = 'slug_taken', 'slug already taken is refused');
SELECT t.ok(crm.register_self('Alice-Agent', 'Bob Taker') ->> 'error' = 'slug_taken', 'slug match is case-insensitive');
SELECT t.ok(crm.register_self('admin', 'Bob') ->> 'error' = 'slug_reserved', 'reserved slug refused');
SELECT t.ok(crm.register_self('a', 'Bob') ->> 'error' = 'invalid_slug', 'too-short slug refused');
SELECT t.ok(crm.register_self('bob--x', 'Bob') ->> 'error' = 'invalid_slug', 'double dash refused');
SELECT t.ok(crm.register_self('bob realty', 'Bob') ->> 'error' = 'invalid_slug', 'spaces refused');
SELECT t.ok(crm.register_self('bob-realty', '   ') ->> 'error' = 'invalid_name', 'blank name refused');
SELECT t.ok(crm.register_self('bob-realty', 'Bob', NULL, NULL, NULL, 'javascript:alert(1)') ->> 'error' = 'invalid_url', 'non-http website refused');
SELECT t.ok(crm.register_self('bob-realty', 'Bob', NULL, NULL, NULL, NULL, 'http://insecure.test') ->> 'error' = 'invalid_url', 'http listing source refused');
SELECT t.ok(crm.register_self('bob-realty', 'Bob', NULL, NULL, NULL, NULL, NULL, NULL, '{}', '[1]'::jsonb) ->> 'error' = 'invalid_brand', 'non-object brand refused');
SELECT t.ok(NOT crm.is_crm_owner(), 'Bob is not an owner until he registers');
SELECT t.ok((crm.register_self('bob-realty', 'Bob Broker') ->> 'ok')::boolean, 'Bob registers');
COMMIT;

BEGIN; SELECT t.login('cccccccc-0000-0000-0000-00000000000c');
SELECT t.ok(crm.register_self('carol-homes', 'Carol') ->> 'error' = 'email_not_confirmed', 'unconfirmed email cannot register');
COMMIT;
BEGIN; SELECT t.login('dddddddd-0000-0000-0000-00000000000d', true);
SELECT t.ok(crm.register_self('dave-homes', 'Dave') ->> 'error' = 'anonymous_not_allowed', 'anonymous session cannot register');
COMMIT;
BEGIN; SELECT t.as_anon();
SELECT t.ok(t.fails($q$SELECT crm.register_self('anon-homes','Anon')$q$, 'permission denied'), 'anon cannot call register_self');
SELECT t.ok(t.fails($q$SELECT crm.register_crm_owner('x@y.z','x-y','X')$q$, 'permission denied'), 'anon cannot call register_crm_owner');
COMMIT;
BEGIN; SELECT t.login('eeeeeeee-0000-0000-0000-00000000000e');
SELECT t.ok(t.fails($q$SELECT crm.register_crm_owner('erin@example.test','erin-x','Erin')$q$, 'permission denied'), 'signed-in user cannot call the admin register function');
SELECT t.ok(t.fails($q$INSERT INTO crm.owners (user_id, slug, email, display_name) VALUES (auth.uid(), 'erin-x', 'erin@example.test', 'Erin')$q$, 'permission denied'), 'cannot insert into owners directly');
SELECT t.ok(t.fails($q$INSERT INTO crm.clients (full_name) VALUES ('Sneaky')$q$, 'violates|row-level|foreign key'), 'non-owner cannot create clients');
COMMIT;

-- 3. isolation between tenants
BEGIN; SELECT t.login('aaaaaaaa-0000-0000-0000-00000000000a');
INSERT INTO crm.clients (id, full_name, email) VALUES ('11111111-1111-1111-1111-111111111111', 'Alice Client', 'ac@example.test');
INSERT INTO crm.notes (client_id, body) VALUES ('11111111-1111-1111-1111-111111111111', 'private to Alice');
SELECT t.ok((SELECT count(*) FROM crm.clients) = 1, 'Alice sees her client');
COMMIT;

BEGIN; SELECT t.login('bbbbbbbb-0000-0000-0000-00000000000b');
SELECT t.ok((SELECT count(*) FROM crm.clients) = 0, 'Bob sees none of Alice''s clients');
SELECT t.ok((SELECT count(*) FROM crm.notes) = 0, 'Bob sees none of Alice''s notes');
SELECT t.ok((SELECT count(*) FROM crm.owners) = 1, 'Bob sees only his own owner row');
SELECT t.ok((SELECT count(*) FROM crm.agent_profiles) = 1 AND (SELECT display_name FROM crm.agent_profiles) = 'Bob Broker', 'Bob sees only his own profile');
SELECT t.ok(t.fails($q$INSERT INTO crm.clients (owner_id, full_name) VALUES ('aaaaaaaa-0000-0000-0000-00000000000a', 'Planted')$q$, 'row-level security'), 'Bob cannot plant a client in Alice''s book');
SELECT t.ok(t.fails($q$UPDATE crm.agent_profiles SET owner_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$q$, 'permission denied'), 'Bob cannot re-point his profile');
SELECT t.ok(t.fails($q$UPDATE crm.agent_profiles SET slug = 'alice-maple'$q$, 'permission denied'), 'Bob cannot change his profile slug');
SELECT t.ok((SELECT p.slug = o.slug FROM crm.agent_profiles p JOIN crm.owners o ON o.user_id = p.owner_id), 'profile slug matches owner slug');
SELECT t.ok(t.fails($q$UPDATE crm.owners SET slug = 'hijack-slug'$q$, 'permission denied'), 'Bob cannot change his slug or owner row');
SELECT t.ok(t.fails($q$INSERT INTO crm.agent_profiles (owner_id, slug, display_name) VALUES (auth.uid(), 'x-y-z', 'X')$q$, 'permission denied'), 'profiles are only created by register_self');
WITH u AS (UPDATE crm.clients SET full_name = 'Pwned' WHERE id = '11111111-1111-1111-1111-111111111111' RETURNING 1) SELECT t.ok((SELECT count(*) FROM u) = 0, 'Bob''s update of Alice''s client touches 0 rows');
WITH d AS (DELETE FROM crm.clients WHERE id = '11111111-1111-1111-1111-111111111111' RETURNING 1) SELECT t.ok((SELECT count(*) FROM d) = 0, 'Bob''s delete of Alice''s client touches 0 rows');
UPDATE crm.agent_profiles SET brokerage = 'Bob Brokers', brand = '{"tagline":"Hi"}'::jsonb;
SELECT t.ok((SELECT brokerage FROM crm.agent_profiles) = 'Bob Brokers', 'Bob can edit his own profile fields');
COMMIT;

BEGIN; SELECT t.login('aaaaaaaa-0000-0000-0000-00000000000a');
SELECT t.ok((SELECT full_name FROM crm.clients WHERE id = '11111111-1111-1111-1111-111111111111') = 'Alice Client', 'Alice''s client untouched');
SELECT t.ok((SELECT brokerage FROM crm.agent_profiles) = 'Maple Realty', 'Alice''s profile untouched');
COMMIT;

-- 4. anon: public card only, no tables
BEGIN; SELECT t.as_anon();
SELECT t.ok(crm.get_public_agent_profile('alice-agent') ->> 'display_name' = 'Alice Agent', 'anon can read the public card by slug');
SELECT t.ok(NOT (crm.get_public_agent_profile('alice-agent') ? 'listing_source_url') AND NOT (crm.get_public_agent_profile('alice-agent') ? 'user_id'), 'public card has no internal fields');
SELECT t.ok(crm.get_public_agent_profile('nobody-here') IS NULL, 'unknown slug gives nothing');
SELECT t.ok(t.fails($q$SELECT * FROM crm.clients$q$, 'permission denied'), 'anon cannot read clients');
SELECT t.ok(t.fails($q$SELECT * FROM crm.agent_profiles$q$, 'permission denied'), 'anon cannot read profiles table');
SELECT t.ok(t.fails($q$SELECT * FROM crm.owners$q$, 'permission denied'), 'anon cannot read owners');
COMMIT;

-- 5. per-slug lead capture
BEGIN; SELECT t.as_anon();
SELECT t.ok((crm.capture_website_lead('Lead One', 'lead1@example.test', NULL, 'General Consultation', '', '/contact.html', NULL, 'hi', 'alice-agent') ->> 'ok')::boolean, 'lead for alice-agent accepted');
SELECT t.ok(crm.capture_website_lead('Lead Two', 'lead2@example.test') ->> 'error' = 'owner_slug_required', 'no slug means no lead (no default owner)');
SELECT t.ok(crm.capture_website_lead('Lead Two', 'lead2@example.test', NULL, 'General Consultation', '', '/contact.html', NULL, '', 'no-such-agent') ->> 'error' = 'owner_not_configured', 'unknown slug refused');
COMMIT;
BEGIN; SELECT t.login('aaaaaaaa-0000-0000-0000-00000000000a');
SELECT t.ok((SELECT count(*) FROM crm.clients WHERE email = 'lead1@example.test' AND has_unread_lead) = 1, 'the lead landed in Alice''s book');
SELECT t.ok((SELECT body FROM crm.notes WHERE body LIKE '[Website Inquiry%' LIMIT 1) NOT ILIKE '%amberly%', 'lead note text carries no hardcoded agent name');
COMMIT;
BEGIN; SELECT t.login('bbbbbbbb-0000-0000-0000-00000000000b');
SELECT t.ok((SELECT count(*) FROM crm.clients WHERE email = 'lead1@example.test') = 0, 'Bob did not get Alice''s lead');
COMMIT;

-- 6. flood cap per owner
INSERT INTO crm.lead_rate_limits (rate_key) SELECT 'owner:' || o.user_id::text FROM crm.owners o, generate_series(1, 120) WHERE o.slug = 'bob-realty';
BEGIN; SELECT t.as_anon();
SELECT t.ok(crm.capture_website_lead('Flood', 'flood@example.test', NULL, 'General Consultation', '', '/contact.html', NULL, '', 'bob-realty') ->> 'error' = 'rate_limited', 'a flooded slug is rate limited');
COMMIT;

-- 7. disabled owner loses access and the public card
UPDATE crm.owners SET is_active = false WHERE slug = 'bob-realty';
BEGIN; SELECT t.login('bbbbbbbb-0000-0000-0000-00000000000b');
SELECT t.ok(NOT crm.is_crm_owner() AND (SELECT count(*) FROM crm.agent_profiles) = 0, 'deactivated owner sees nothing');
COMMIT;
BEGIN; SELECT t.as_anon();
SELECT t.ok(crm.get_public_agent_profile('bob-realty') IS NULL, 'deactivated owner has no public card');
COMMIT;

SELECT 'ALL TESTS PASSED' AS result;
