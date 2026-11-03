-- Homeward CRM: automatic listing sync (crm.listings, crm.listing_sync_runs, public photo bucket, public read RPC).
-- NOT APPLIED. File only: review it, then apply it yourself.
-- Apply AFTER the multi-tenant migration that creates crm.agent_profiles (this file stops with a clear error if that table,
-- or its owner_id / slug columns, are missing, and changes nothing in that case).
--
-- Scope (nothing outside the `crm` schema, one new Storage bucket):
--   * new tables crm.listings and crm.listing_sync_runs, both RLS-enabled
--   * new columns on crm.agent_profiles: listing_source_url, slug (both ADD COLUMN IF NOT EXISTS)
--   * new function crm.public_listings(slug) so an agent's website can read ACTIVE listings without logging in
--   * new public-read Storage bucket `crm-listing-photos` (writes only by the service role; no storage.objects policies added)
-- No Hearth table, policy, function or existing bucket is touched. Existing crm.* grants are not changed.
--
-- Writes to crm.listings / crm.listing_sync_runs come only from the Netlify sync (service role). Agents can read their own rows
-- and change one thing: which photo is the hero (hero_index).

BEGIN;

-- -----------------------------------------------------------------------------
-- 0. Dependency check + the profile columns the sync needs
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('crm.agent_profiles') IS NULL THEN
    RAISE EXCEPTION 'crm.agent_profiles does not exist yet. Apply the multi-tenant profile migration first, then re-run this file.';
  END IF;
END $$;

ALTER TABLE crm.agent_profiles
  ADD COLUMN IF NOT EXISTS listing_source_url TEXT,
  ADD COLUMN IF NOT EXISTS slug TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'crm' AND table_name = 'agent_profiles' AND column_name = 'owner_id'
  ) THEN
    RAISE EXCEPTION 'crm.agent_profiles has no owner_id column; crm.public_listings and the sync expect agent_profiles.owner_id (the agent''s auth user id).';
  END IF;

  -- The source must be an https address (the sync also re-checks this and refuses private addresses on every request).
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'crm.agent_profiles'::regclass AND conname = 'agent_profiles_listing_source_url_https'
  ) THEN
    ALTER TABLE crm.agent_profiles
      ADD CONSTRAINT agent_profiles_listing_source_url_https
      CHECK (listing_source_url IS NULL OR (listing_source_url ~ '^https://[^/[:space:]]+' AND char_length(listing_source_url) <= 500));
  END IF;
END $$;

-- The sync reads the agent list with the service role.
GRANT SELECT ON TABLE crm.agent_profiles TO service_role;

-- -----------------------------------------------------------------------------
-- 1. crm.listings
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS crm.listings (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id           UUID NOT NULL REFERENCES crm.owners(user_id) ON DELETE CASCADE,
  source_listing_id  TEXT NOT NULL CHECK (char_length(source_listing_id) BETWEEN 1 AND 64),  -- the C21 / MLS listing id
  mls                TEXT,                                                                   -- MLS number
  slug               TEXT,                                                                   -- url-friendly address
  address            TEXT NOT NULL,
  city               TEXT,
  state              TEXT,
  zip                TEXT,
  county             TEXT,
  price              BIGINT CHECK (price IS NULL OR price >= 0),
  original_price     BIGINT CHECK (original_price IS NULL OR original_price >= 0),
  status             TEXT NOT NULL DEFAULT 'Active',                                         -- the source's wording (Active, Pending...)
  is_active          BOOLEAN NOT NULL DEFAULT TRUE,                                          -- FALSE once it left the source; rows are never deleted
  deactivated_at     TIMESTAMPTZ,
  property_type      TEXT,
  beds               INTEGER,
  baths              NUMERIC(4,1),
  sqft               INTEGER,
  lot_sqft           INTEGER,
  year_built         INTEGER,
  description        TEXT,
  photos             JSONB NOT NULL DEFAULT '[]'::jsonb,                                     -- [{url, path, sourceUrl, width, height, copied}]
  hero_index         INTEGER NOT NULL DEFAULT 0 CHECK (hero_index BETWEEN 0 AND 199),
  url                TEXT,                                                                   -- the listing page at the source
  details            JSONB NOT NULL DEFAULT '{}'::jsonb,                                     -- features, price history, schools, attribution / MLS disclaimer
  source_updated_at  TIMESTAMPTZ,                                                            -- when the source says the listing last changed
  synced_at          TIMESTAMPTZ NOT NULL DEFAULT now(),                                     -- when we last wrote it
  last_seen_at       TIMESTAMPTZ NOT NULL DEFAULT now(),                                     -- when we last saw it on the source
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, source_listing_id)
);

CREATE INDEX IF NOT EXISTS listings_owner_active_idx ON crm.listings (owner_id, is_active);

ALTER TABLE crm.listings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS listings_owner_select ON crm.listings;
CREATE POLICY listings_owner_select ON crm.listings
  FOR SELECT TO authenticated
  USING (crm.is_crm_owner() AND owner_id = auth.uid());

-- Owners may only change the hero photo (enforced again by the column grant below).
DROP POLICY IF EXISTS listings_owner_update ON crm.listings;
CREATE POLICY listings_owner_update ON crm.listings
  FOR UPDATE TO authenticated
  USING (crm.is_crm_owner() AND owner_id = auth.uid())
  WITH CHECK (crm.is_crm_owner() AND owner_id = auth.uid());

REVOKE ALL ON TABLE crm.listings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE crm.listings TO authenticated;
GRANT UPDATE (hero_index) ON TABLE crm.listings TO authenticated;
GRANT ALL ON TABLE crm.listings TO service_role;

-- -----------------------------------------------------------------------------
-- 2. crm.listing_sync_runs (one row per agent per run, so the app can show "synced 3h ago" or "sync failed")
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS crm.listing_sync_runs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id          UUID NOT NULL REFERENCES crm.owners(user_id) ON DELETE CASCADE,
  source_url        TEXT,
  status            TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'success', 'partial', 'failed')),
  started_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at       TIMESTAMPTZ,
  found_count       INTEGER NOT NULL DEFAULT 0,
  upserted_count    INTEGER NOT NULL DEFAULT 0,
  deactivated_count INTEGER NOT NULL DEFAULT 0,
  photos_copied     INTEGER NOT NULL DEFAULT 0,
  photo_failures    INTEGER NOT NULL DEFAULT 0,
  error             TEXT CHECK (error IS NULL OR char_length(error) <= 1000),
  details           JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS listing_sync_runs_owner_started_idx ON crm.listing_sync_runs (owner_id, started_at DESC);

ALTER TABLE crm.listing_sync_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS listing_sync_runs_owner_select ON crm.listing_sync_runs;
CREATE POLICY listing_sync_runs_owner_select ON crm.listing_sync_runs
  FOR SELECT TO authenticated
  USING (crm.is_crm_owner() AND owner_id = auth.uid());

REVOKE ALL ON TABLE crm.listing_sync_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE crm.listing_sync_runs TO authenticated;
GRANT ALL ON TABLE crm.listing_sync_runs TO service_role;

-- -----------------------------------------------------------------------------
-- 3. Public read of an agent's ACTIVE listings by agent slug (for websites; no login needed)
--    SECURITY DEFINER with an empty search_path; returns only public listing fields, never owner ids or sync errors.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.public_listings(p_agent_slug TEXT)
RETURNS TABLE (
  source_listing_id TEXT, mls TEXT, slug TEXT, address TEXT, city TEXT, state TEXT, zip TEXT, county TEXT,
  price BIGINT, original_price BIGINT, status TEXT, property_type TEXT, beds INTEGER, baths NUMERIC,
  sqft INTEGER, lot_sqft INTEGER, year_built INTEGER, description TEXT, photos JSONB, hero_index INTEGER,
  url TEXT, details JSONB, source_updated_at TIMESTAMPTZ, synced_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT l.source_listing_id, l.mls, l.slug, l.address, l.city, l.state, l.zip, l.county,
         l.price, l.original_price, l.status, l.property_type, l.beds, l.baths,
         l.sqft, l.lot_sqft, l.year_built, l.description, l.photos, l.hero_index,
         l.url, l.details, l.source_updated_at, l.synced_at
  FROM crm.agent_profiles ap
  JOIN crm.listings l ON l.owner_id = ap.owner_id
  WHERE ap.slug = lower(btrim(p_agent_slug))
    AND char_length(p_agent_slug) BETWEEN 1 AND 80
    AND l.is_active
  ORDER BY l.price DESC NULLS LAST, l.source_listing_id
  LIMIT 200;
$$;

REVOKE ALL ON FUNCTION crm.public_listings(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION crm.public_listings(TEXT) TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Public-read bucket for copied listing photos
--    Public bucket = anyone with the URL can view a photo, nobody can list the bucket. No storage.objects policies are
--    created, so only the service role (the sync) can write. Size and type caps are enforced by Storage itself.
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('crm-listing-photos', 'crm-listing-photos', TRUE, 8388608, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
  SET public = TRUE,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

COMMIT;

-- Make PostgREST see the new tables and function right away.
NOTIFY pgrst, 'reload schema';
