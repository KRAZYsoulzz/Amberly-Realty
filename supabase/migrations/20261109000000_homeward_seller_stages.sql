-- Homeward: seller stages + "their listing" link on a client.
-- Everything lives in the `crm` schema. No public, private or Hearth object is touched.
-- Apply AFTER 20261108000000_crm_listings_sync.sql (the link points at crm.listings).
-- Safe to run twice.
--
--  1. Stage checks now allow the six seller stages next to the five buyer stages:
--       seller_lead, listing_appt, listing_prep, seller_active, seller_under_contract, seller_closed
--     (buyers keep lead, touring, offer, under_contract, closed; lost_archived is shared)
--  2. Existing Seller-role clients on a buyer stage are moved to the matching seller stage.
--  3. New Seller-role clients that arrive on a buyer stage (the website lead form inserts 'lead') are
--     moved to the matching seller stage by a small trigger, so capture_website_lead needs no rewrite.
--  4. A seller client can point at one of the agent's synced listings (seller_listing_id) or keep a typed
--     address, link and photo. A trigger refuses a link to another agent's listing.
-- Existing RLS policies and the table-level grants on crm.clients already cover the new columns.

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Stage checks (drop whatever CHECK on crm.clients mentions stage, then add the new ones)
-- -----------------------------------------------------------------------------
DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'crm.clients'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ~ '\m(archived_from_stage|stage)\M'
  LOOP
    EXECUTE format('ALTER TABLE crm.clients DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Move existing Seller clients off the buyer stages (before the new checks go on)
-- -----------------------------------------------------------------------------
UPDATE crm.clients
   SET stage = CASE stage
                 WHEN 'lead'           THEN 'seller_lead'
                 WHEN 'touring'        THEN 'listing_prep'
                 WHEN 'offer'          THEN 'seller_active'
                 WHEN 'under_contract' THEN 'seller_under_contract'
                 WHEN 'closed'         THEN 'seller_closed'
               END
 WHERE client_role = 'Seller'
   AND stage IN ('lead', 'touring', 'offer', 'under_contract', 'closed');

UPDATE crm.clients
   SET archived_from_stage = CASE archived_from_stage
                 WHEN 'lead'           THEN 'seller_lead'
                 WHEN 'touring'        THEN 'listing_prep'
                 WHEN 'offer'          THEN 'seller_active'
                 WHEN 'under_contract' THEN 'seller_under_contract'
                 WHEN 'closed'         THEN 'seller_closed'
               END
 WHERE client_role = 'Seller'
   AND archived_from_stage IN ('lead', 'touring', 'offer', 'under_contract', 'closed');

ALTER TABLE crm.clients
  ADD CONSTRAINT clients_stage_check
  CHECK (stage IN (
    'lead', 'touring', 'offer', 'under_contract', 'closed',
    'seller_lead', 'listing_appt', 'listing_prep', 'seller_active', 'seller_under_contract', 'seller_closed',
    'lost_archived'));

ALTER TABLE crm.clients
  ADD CONSTRAINT clients_archived_from_stage_check
  CHECK (archived_from_stage IS NULL OR archived_from_stage IN (
    'lead', 'touring', 'offer', 'under_contract', 'closed',
    'seller_lead', 'listing_appt', 'listing_prep', 'seller_active', 'seller_under_contract', 'seller_closed'));

-- -----------------------------------------------------------------------------
-- 3. New Seller clients never start on a buyer stage
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.clients_default_seller_stage()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.client_role = 'Seller' THEN
    NEW.stage := CASE NEW.stage
                   WHEN 'lead'           THEN 'seller_lead'
                   WHEN 'touring'        THEN 'listing_prep'
                   WHEN 'offer'          THEN 'seller_active'
                   WHEN 'under_contract' THEN 'seller_under_contract'
                   WHEN 'closed'         THEN 'seller_closed'
                   ELSE NEW.stage
                 END;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION crm.clients_default_seller_stage() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_crm_clients_default_seller_stage ON crm.clients;
CREATE TRIGGER trg_crm_clients_default_seller_stage
  BEFORE INSERT ON crm.clients
  FOR EACH ROW EXECUTE FUNCTION crm.clients_default_seller_stage();

-- -----------------------------------------------------------------------------
-- 4. Their listing: a synced listing (by row id) or a typed address, link and photo
-- -----------------------------------------------------------------------------
ALTER TABLE crm.clients
  ADD COLUMN IF NOT EXISTS seller_listing_id UUID REFERENCES crm.listings(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS seller_listing_address TEXT
    CHECK (seller_listing_address IS NULL OR char_length(btrim(seller_listing_address)) BETWEEN 1 AND 240),
  ADD COLUMN IF NOT EXISTS seller_listing_url TEXT
    CHECK (seller_listing_url IS NULL OR (char_length(seller_listing_url) <= 500 AND seller_listing_url ~* '^https?://')),
  ADD COLUMN IF NOT EXISTS seller_listing_thumbnail_url TEXT
    CHECK (seller_listing_thumbnail_url IS NULL OR (char_length(seller_listing_thumbnail_url) <= 1000 AND seller_listing_thumbnail_url ~* '^(https?://|/)'));

CREATE INDEX IF NOT EXISTS idx_crm_clients_seller_listing ON crm.clients (seller_listing_id) WHERE seller_listing_id IS NOT NULL;

-- A client can only point at a listing that belongs to the same agent (RLS would hide it, but the id alone must not link across agents).
CREATE OR REPLACE FUNCTION crm.clients_check_seller_listing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.seller_listing_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM crm.listings l WHERE l.id = NEW.seller_listing_id AND l.owner_id = NEW.owner_id) THEN
    RAISE EXCEPTION 'seller_listing_not_found' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION crm.clients_check_seller_listing() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_crm_clients_check_seller_listing ON crm.clients;
CREATE TRIGGER trg_crm_clients_check_seller_listing
  BEFORE INSERT OR UPDATE OF seller_listing_id, owner_id ON crm.clients
  FOR EACH ROW EXECUTE FUNCTION crm.clients_check_seller_listing();

COMMIT;
