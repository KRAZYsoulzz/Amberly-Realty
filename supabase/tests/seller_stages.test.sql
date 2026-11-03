-- Seller stages + seller listing link tests. Run by tests/crm/db-isolation.test.mjs AFTER multi_tenant.test.sql,
-- on the same SCRATCH Postgres (never Supabase). Needs every migration applied and multi_tenant.test.sql's t.* helpers.
\set ON_ERROR_STOP on
CREATE SCHEMA IF NOT EXISTS t;
GRANT USAGE ON SCHEMA t TO anon, authenticated;
CREATE OR REPLACE FUNCTION t.ok(cond boolean, msg text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', msg; END IF; RAISE NOTICE 'PASS: %', msg; END; $$;
CREATE OR REPLACE FUNCTION t.login(uid uuid, anonymous boolean DEFAULT false) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', uid::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', anonymous)::text, true);
  SET LOCAL ROLE authenticated;
END; $$;
CREATE OR REPLACE FUNCTION t.fails(sql text, pat text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN EXECUTE sql; RETURN false;
EXCEPTION WHEN OTHERS THEN RETURN SQLERRM ~* pat; END; $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO anon, authenticated;

-- fixtures (superuser): two agents, each with a listing
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('a5a5a5a5-0000-0000-0000-0000000000a5', 'sell-a@example.test', now()),
  ('b6b6b6b6-0000-0000-0000-0000000000b6', 'sell-b@example.test', now());
INSERT INTO crm.owners (user_id, slug, email, display_name) VALUES
  ('a5a5a5a5-0000-0000-0000-0000000000a5', 'sell-agent-a', 'sell-a@example.test', 'Sell Agent A'),
  ('b6b6b6b6-0000-0000-0000-0000000000b6', 'sell-agent-b', 'sell-b@example.test', 'Sell Agent B');
INSERT INTO crm.listings (id, owner_id, source_listing_id, address, status) VALUES
  ('11111111-1111-1111-1111-111111111111', 'a5a5a5a5-0000-0000-0000-0000000000a5', 'SA-1', '1 A Street', 'Active'),
  ('22222222-2222-2222-2222-222222222222', 'b6b6b6b6-0000-0000-0000-0000000000b6', 'SB-1', '2 B Street', 'Active');

-- 0. clients that existed before the migration (only present on the upgrade path, see seller_stages.pre.sql)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM crm.clients WHERE full_name LIKE 'Pre %') THEN
    PERFORM t.ok((SELECT string_agg(full_name || '=' || stage, ',' ORDER BY full_name) FROM crm.clients WHERE full_name LIKE 'Pre Seller%' AND stage <> 'lost_archived')
      = 'Pre Seller Closed=seller_closed,Pre Seller Lead=seller_lead,Pre Seller Offer=seller_active,Pre Seller Tour=listing_prep,Pre Seller UC=seller_under_contract', 'existing Sellers moved to seller stages');
    PERFORM t.ok((SELECT archived_from_stage FROM crm.clients WHERE full_name = 'Pre Seller Arch') = 'seller_closed', 'archived Seller remembers the seller stage');
    PERFORM t.ok((SELECT stage FROM crm.clients WHERE full_name = 'Pre Buyer Closed') = 'closed', 'existing Buyer untouched');
    PERFORM t.ok((SELECT stage FROM crm.clients WHERE full_name = 'Pre Both Offer') = 'offer', 'existing Buyer & Seller untouched');
  ELSE
    RAISE NOTICE 'PASS: (fresh project: no pre-existing clients to remap)';
  END IF;
END $$;

-- 1. the checks accept all eleven stages and Archived, and refuse nonsense
SELECT t.ok((SELECT count(*) FROM pg_constraint WHERE conrelid = 'crm.clients'::regclass AND conname IN ('clients_stage_check', 'clients_archived_from_stage_check')) = 2, 'both stage checks exist exactly once');
BEGIN; SELECT t.login('a5a5a5a5-0000-0000-0000-0000000000a5');
SELECT t.ok(NOT t.fails($$INSERT INTO crm.clients (owner_id, full_name, client_role, stage) VALUES ('a5a5a5a5-0000-0000-0000-0000000000a5', 'Buyer Stage', 'Buyer', 'touring')$$, '.'), 'a buyer can be on a buyer stage');
SELECT t.ok(NOT t.fails($$INSERT INTO crm.clients (owner_id, full_name, client_role, stage) VALUES ('a5a5a5a5-0000-0000-0000-0000000000a5', 'Seller Stage', 'Seller', 'listing_prep')$$, '.'), 'a seller can be on a seller stage');
SELECT t.ok(NOT t.fails($$INSERT INTO crm.clients (owner_id, full_name, client_role, stage) VALUES ('a5a5a5a5-0000-0000-0000-0000000000a5', 'Both Stage', 'Buyer & Seller', 'seller_active')$$, '.'), 'Buyer & Seller can be on a seller stage');
SELECT t.ok(t.fails($$INSERT INTO crm.clients (owner_id, full_name, stage) VALUES ('a5a5a5a5-0000-0000-0000-0000000000a5', 'Bad', 'listing')$$, 'clients_stage_check'), 'an unknown stage is refused');
SELECT t.ok(t.fails($$INSERT INTO crm.clients (owner_id, full_name, stage, archived_from_stage) VALUES ('a5a5a5a5-0000-0000-0000-0000000000a5', 'Bad2', 'lost_archived', 'lost_archived')$$, 'archived_from_stage_check'), 'archived_from_stage cannot be Archived');
SELECT t.ok(NOT t.fails($$INSERT INTO crm.clients (owner_id, full_name, client_role, stage, archived_from_stage) VALUES ('a5a5a5a5-0000-0000-0000-0000000000a5', 'Arch Seller', 'Seller', 'lost_archived', 'listing_appt')$$, '.'), 'archived seller remembers a seller stage');
COMMIT;

-- 2. a Seller inserted on a buyer stage (website lead form inserts 'lead') lands on the seller stage; buyers are untouched
BEGIN; SELECT t.login('a5a5a5a5-0000-0000-0000-0000000000a5');
INSERT INTO crm.clients (id, owner_id, full_name, client_role, stage) VALUES ('c0000000-0000-0000-0000-000000000001', 'a5a5a5a5-0000-0000-0000-0000000000a5', 'Lead Seller', 'Seller', 'lead');
INSERT INTO crm.clients (id, owner_id, full_name, client_role, stage) VALUES ('c0000000-0000-0000-0000-000000000002', 'a5a5a5a5-0000-0000-0000-0000000000a5', 'Lead Buyer', 'Buyer', 'lead');
INSERT INTO crm.clients (id, owner_id, full_name, client_role, stage) VALUES ('c0000000-0000-0000-0000-000000000003', 'a5a5a5a5-0000-0000-0000-0000000000a5', 'Lead Both', 'Buyer & Seller', 'lead');
INSERT INTO crm.clients (id, owner_id, full_name, client_role) VALUES ('c0000000-0000-0000-0000-000000000004', 'a5a5a5a5-0000-0000-0000-0000000000a5', 'Default Seller', 'Seller');
SELECT t.ok((SELECT stage FROM crm.clients WHERE id = 'c0000000-0000-0000-0000-000000000001') = 'seller_lead', 'Seller on lead -> seller_lead');
SELECT t.ok((SELECT stage FROM crm.clients WHERE id = 'c0000000-0000-0000-0000-000000000002') = 'lead', 'Buyer on lead stays lead');
SELECT t.ok((SELECT stage FROM crm.clients WHERE id = 'c0000000-0000-0000-0000-000000000003') = 'lead', 'Buyer & Seller on lead stays lead');
SELECT t.ok((SELECT stage FROM crm.clients WHERE id = 'c0000000-0000-0000-0000-000000000004') = 'seller_lead', 'Seller with no stage starts at seller_lead');
COMMIT;

-- 3. the website lead form (capture_website_lead) for "Selling a Property" lands on the seller stage, through the real function
SELECT t.ok((crm.capture_website_lead('Web Seller', 'webseller@example.test', '(682) 555-0188', 'Selling a Property', '', '/contact.html', NULL, 'I want to sell', 'sell-agent-a') ->> 'ok')::boolean, 'seller lead from the website accepted');
SELECT t.ok((SELECT client_role || '/' || stage FROM crm.clients WHERE full_name = 'Web Seller' AND owner_id = 'a5a5a5a5-0000-0000-0000-0000000000a5') = 'Seller/seller_lead', 'website seller lead lands on seller_lead');
SELECT t.ok((crm.capture_website_lead('Web Buyer', 'webbuyer@example.test', '(682) 555-0189', 'General Consultation', '', '/contact.html', NULL, 'I want to buy', 'sell-agent-a') ->> 'ok')::boolean, 'buyer lead from the website accepted');
SELECT t.ok((SELECT client_role || '/' || stage FROM crm.clients WHERE full_name = 'Web Buyer' AND owner_id = 'a5a5a5a5-0000-0000-0000-0000000000a5') = 'Buyer/lead', 'website buyer lead stays on lead');

-- 4. seller listing link: own listing yes, another agent's no, typed values + checks
BEGIN; SELECT t.login('a5a5a5a5-0000-0000-0000-0000000000a5');
SELECT t.ok(NOT t.fails($$UPDATE crm.clients SET seller_listing_id = '11111111-1111-1111-1111-111111111111' WHERE id = 'c0000000-0000-0000-0000-000000000001'$$, '.'), 'link to my own listing');
SELECT t.ok(t.fails($$UPDATE crm.clients SET seller_listing_id = '22222222-2222-2222-2222-222222222222' WHERE id = 'c0000000-0000-0000-0000-000000000001'$$, 'seller_listing_not_found'), 'link to another agent''s listing refused');
SELECT t.ok(t.fails($$UPDATE crm.clients SET seller_listing_id = '99999999-9999-9999-9999-999999999999' WHERE id = 'c0000000-0000-0000-0000-000000000004'$$, 'seller_listing_not_found|foreign key'), 'link to a listing that does not exist refused');
SELECT t.ok(t.fails($$INSERT INTO crm.clients (owner_id, full_name, client_role, seller_listing_id) VALUES ('a5a5a5a5-0000-0000-0000-0000000000a5', 'X', 'Seller', '22222222-2222-2222-2222-222222222222')$$, 'seller_listing_not_found'), 'insert with another agent''s listing refused');
SELECT t.ok(NOT t.fails($$UPDATE crm.clients SET seller_listing_address = '9 Elm Court', seller_listing_url = 'https://example.com/9-elm', seller_listing_thumbnail_url = 'https://img.example/9.jpg' WHERE id = 'c0000000-0000-0000-0000-000000000004'$$, '.'), 'typed address, link and photo save');
SELECT t.ok(t.fails($$UPDATE crm.clients SET seller_listing_url = 'javascript:alert(1)' WHERE id = 'c0000000-0000-0000-0000-000000000004'$$, 'seller_listing_url'), 'non-http link refused');
SELECT t.ok(t.fails($$UPDATE crm.clients SET seller_listing_address = '   ' WHERE id = 'c0000000-0000-0000-0000-000000000004'$$, 'seller_listing_address'), 'blank address refused');
SELECT t.ok(NOT t.fails($$UPDATE crm.clients SET seller_listing_id = NULL, seller_listing_address = NULL, seller_listing_url = NULL, seller_listing_thumbnail_url = NULL WHERE id = 'c0000000-0000-0000-0000-000000000004'$$, '.'), 'clearing the link works');
COMMIT;

-- 5. another agent never sees or edits these clients, and cannot move a client onto my listing
BEGIN; SELECT t.login('b6b6b6b6-0000-0000-0000-0000000000b6');
SELECT t.ok((SELECT count(*) FROM crm.clients WHERE seller_listing_id IS NOT NULL OR full_name LIKE '%Seller%') = 0, 'agent B sees none of agent A''s sellers');
SELECT t.ok((SELECT count(*) FROM crm.listings WHERE id = '11111111-1111-1111-1111-111111111111') = 0, 'agent B cannot see agent A''s listing');
SELECT t.ok(NOT t.fails($$INSERT INTO crm.clients (id, owner_id, full_name, client_role) VALUES ('c0000000-0000-0000-0000-0000000000b1', 'b6b6b6b6-0000-0000-0000-0000000000b6', 'B Seller', 'Seller')$$, '.'), 'agent B adds a seller');
SELECT t.ok(t.fails($$UPDATE crm.clients SET seller_listing_id = '11111111-1111-1111-1111-111111111111' WHERE id = 'c0000000-0000-0000-0000-0000000000b1'$$, 'seller_listing_not_found'), 'agent B cannot link to agent A''s listing');
COMMIT;

-- 6. deleting a listing keeps the client and clears the link
UPDATE crm.clients SET seller_listing_id = '11111111-1111-1111-1111-111111111111' WHERE id = 'c0000000-0000-0000-0000-000000000001';
DELETE FROM crm.listings WHERE id = '11111111-1111-1111-1111-111111111111';
SELECT t.ok((SELECT count(*) FROM crm.clients WHERE id = 'c0000000-0000-0000-0000-000000000001' AND seller_listing_id IS NULL) = 1, 'listing delete keeps the client, link cleared');

-- 7. the trigger functions are not callable by app roles
SELECT t.ok(NOT has_function_privilege('authenticated', 'crm.clients_check_seller_listing()', 'EXECUTE'), 'authenticated cannot call the listing check');
SELECT t.ok(NOT has_function_privilege('anon', 'crm.clients_default_seller_stage()', 'EXECUTE'), 'anon cannot call the stage trigger');
