-- Amberly CRM: purchased home on a client + house photo thumbnails.
-- Everything lives in the `crm` schema. No public, private or Hearth object is touched.
-- NOT APPLIED. File only: review it, then apply it yourself before the new CRM build syncs.
-- Apply AFTER 20261104000000_amberly_crm_liked_archive.sql (it adds crm.liked_houses).
-- Existing RLS policies on crm.clients and crm.liked_houses already cover new columns
-- (owner-only: crm.is_crm_owner() AND owner_id = auth.uid()), so no policy changes are needed.

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Purchased home on clients (shown when a client closes)
-- -----------------------------------------------------------------------------
ALTER TABLE crm.clients
  ADD COLUMN IF NOT EXISTS purchased_address TEXT
    CHECK (purchased_address IS NULL OR char_length(btrim(purchased_address)) BETWEEN 1 AND 240),
  ADD COLUMN IF NOT EXISTS purchased_city TEXT
    CHECK (purchased_city IS NULL OR char_length(purchased_city) <= 120),
  ADD COLUMN IF NOT EXISTS purchased_listing_slug TEXT
    CHECK (purchased_listing_slug IS NULL OR char_length(purchased_listing_slug) <= 160),
  ADD COLUMN IF NOT EXISTS purchased_listing_url TEXT
    CHECK (purchased_listing_url IS NULL OR (char_length(purchased_listing_url) <= 500 AND purchased_listing_url ~* '^https?://')),
  ADD COLUMN IF NOT EXISTS purchased_price INTEGER
    CHECK (purchased_price IS NULL OR purchased_price >= 0),
  ADD COLUMN IF NOT EXISTS purchased_closing_date DATE,
  ADD COLUMN IF NOT EXISTS purchased_thumbnail_url TEXT
    CHECK (purchased_thumbnail_url IS NULL OR (char_length(purchased_thumbnail_url) <= 1000 AND purchased_thumbnail_url ~* '^(https?://|/)'));

-- -----------------------------------------------------------------------------
-- 2. Thumbnail on liked houses (og:image of the saved link, her listing photo, or a pasted URL)
-- -----------------------------------------------------------------------------
ALTER TABLE crm.liked_houses
  ADD COLUMN IF NOT EXISTS thumbnail_url TEXT
    CHECK (thumbnail_url IS NULL OR (char_length(thumbnail_url) <= 1000 AND thumbnail_url ~* '^(https?://|/)'));

-- -----------------------------------------------------------------------------
-- 3. Tours at someone else's listing can keep the link they were shown from
-- -----------------------------------------------------------------------------
ALTER TABLE crm.showings
  ADD COLUMN IF NOT EXISTS property_listing_url TEXT
    CHECK (property_listing_url IS NULL OR (char_length(property_listing_url) <= 500 AND property_listing_url ~* '^https?://'));

COMMIT;
