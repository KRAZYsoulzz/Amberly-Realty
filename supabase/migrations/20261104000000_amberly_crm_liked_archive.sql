-- Amberly CRM: archive details and Liked Houses.
-- Everything lives in the `crm` schema. No public, private or Hearth object is touched.
-- NOT APPLIED. File only: review it, then apply it yourself before the new CRM build syncs.

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Archive details on clients (archive_reason already exists: 'lost' | 'archived')
-- -----------------------------------------------------------------------------
ALTER TABLE crm.clients
  ADD COLUMN IF NOT EXISTS archive_note TEXT
    CHECK (archive_note IS NULL OR char_length(archive_note) <= 240),
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_from_stage TEXT
    CHECK (archived_from_stage IS NULL OR archived_from_stage IN ('lead', 'touring', 'offer', 'under_contract', 'closed'));

-- -----------------------------------------------------------------------------
-- 2. Liked houses (saved homes on a client profile)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS crm.liked_houses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES crm.owners(user_id) ON DELETE CASCADE DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE,
  address TEXT NOT NULL CHECK (char_length(btrim(address)) BETWEEN 1 AND 240),
  city TEXT CHECK (city IS NULL OR char_length(city) <= 120),
  price INTEGER CHECK (price IS NULL OR price >= 0),
  listing_id TEXT CHECK (listing_id IS NULL OR char_length(listing_id) <= 80),
  listing_slug TEXT CHECK (listing_slug IS NULL OR char_length(listing_slug) <= 160),
  listing_url TEXT CHECK (listing_url IS NULL OR (char_length(listing_url) <= 500 AND listing_url ~* '^https?://')),
  is_amberly_listing BOOLEAN NOT NULL DEFAULT false,
  note TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 280),
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_crm_liked_houses_client_created
  ON crm.liked_houses(client_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_crm_liked_houses_updated_at ON crm.liked_houses;
CREATE TRIGGER trg_crm_liked_houses_updated_at
  BEFORE UPDATE ON crm.liked_houses
  FOR EACH ROW
  EXECUTE FUNCTION crm.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Row-level security: same owner rule as every other crm table
-- -----------------------------------------------------------------------------
ALTER TABLE crm.liked_houses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS crm_liked_houses_owner_policy ON crm.liked_houses;
CREATE POLICY crm_liked_houses_owner_policy ON crm.liked_houses
  FOR ALL
  TO authenticated
  USING (crm.is_crm_owner() AND owner_id = auth.uid())
  WITH CHECK (crm.is_crm_owner() AND owner_id = auth.uid());

REVOKE ALL ON TABLE crm.liked_houses FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE crm.liked_houses TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Archived clients never appear in reminders (was: only "lost" ones were excluded)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW crm.due_reminders_v
WITH (security_invoker = true)
AS
SELECT
  c.id AS client_id,
  c.owner_id,
  c.full_name,
  c.stage,
  c.phone,
  c.email,
  c.check_in_interval_days,
  c.last_contacted_at,
  c.has_unread_lead,
  CASE
    WHEN c.last_contacted_at IS NULL THEN 0
    ELSE GREATEST(0, ((now() AT TIME ZONE 'America/Chicago')::date - (c.last_contacted_at AT TIME ZONE 'America/Chicago')::date))
  END AS days_since_contact,
  CASE
    WHEN c.last_contacted_at IS NULL THEN 'due_today'
    WHEN ((now() AT TIME ZONE 'America/Chicago')::date - (c.last_contacted_at AT TIME ZONE 'America/Chicago')::date) > c.check_in_interval_days THEN 'overdue'
    WHEN ((now() AT TIME ZONE 'America/Chicago')::date - (c.last_contacted_at AT TIME ZONE 'America/Chicago')::date) = c.check_in_interval_days THEN 'due_today'
    ELSE 'upcoming'
  END AS followup_status
FROM crm.clients c
WHERE c.stage <> 'lost_archived'
  AND (c.snoozed_until IS NULL OR c.snoozed_until <= (now() AT TIME ZONE 'America/Chicago')::date);

GRANT SELECT ON crm.due_reminders_v TO authenticated, service_role;

COMMIT;
