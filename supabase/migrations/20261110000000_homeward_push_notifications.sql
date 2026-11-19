-- Homeward: Android APK push notifications (per-type toggles, device tokens, delivery dedupe).
-- Everything lives in the `crm` schema. No public, private or Hearth object is touched.
-- Apply AFTER 20261109000000_homeward_seller_stages.sql.
-- Safe to run twice.
--
--  1. Extends crm.notification_prefs with per-type Android push toggles + timezone:
--       push_enabled, push_followups_enabled, push_leads_enabled,
--       push_key_dates_enabled, push_listings_enabled, timezone
--  2. Creates crm.push_tokens for FCM device tokens (one owner can have multiple devices).
--     Strict owner RLS: crm.is_crm_owner() AND owner_id = auth.uid(). Zero grants to anon.
--  3. Expands crm.reminder_queue channels/kinds to support android_fcm + listing_status +
--     daily_digest + dedupe_key so scheduled cron runs never double-notify on the same day.

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Per-type push toggles & timezone on crm.notification_prefs
-- -----------------------------------------------------------------------------
ALTER TABLE crm.notification_prefs
  ADD COLUMN IF NOT EXISTS push_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_followups_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_leads_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_key_dates_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_listings_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_detail_level TEXT NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'America/Chicago';

DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'crm.notification_prefs'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ~ '\m(timezone|push_detail_level)\M'
  LOOP
    EXECUTE format('ALTER TABLE crm.notification_prefs DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE crm.notification_prefs
  ADD CONSTRAINT notification_prefs_timezone_check
  CHECK (char_length(btrim(timezone)) BETWEEN 1 AND 80);

ALTER TABLE crm.notification_prefs
  ADD CONSTRAINT notification_prefs_detail_level_check
  CHECK (push_detail_level IN ('minimal', 'standard', 'detailed'));

-- -----------------------------------------------------------------------------
-- 2. Device push token registry (FCM / future APNs) — strictly owner-isolated
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS crm.push_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES crm.owners(user_id) ON DELETE CASCADE DEFAULT auth.uid(),
  token TEXT NOT NULL CHECK (char_length(btrim(token)) BETWEEN 20 AND 4096),
  platform TEXT NOT NULL DEFAULT 'android' CHECK (platform IN ('android', 'ios', 'web')),
  device_label TEXT NOT NULL DEFAULT '' CHECK (char_length(device_label) <= 120),
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, token)
);

CREATE INDEX IF NOT EXISTS idx_crm_push_tokens_owner_active
  ON crm.push_tokens (owner_id, is_active)
  WHERE is_active = true;

ALTER TABLE crm.push_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS crm_push_tokens_owner_policy ON crm.push_tokens;
CREATE POLICY crm_push_tokens_owner_policy ON crm.push_tokens
  FOR ALL TO authenticated
  USING (crm.is_crm_owner() AND owner_id = auth.uid())
  WITH CHECK (crm.is_crm_owner() AND owner_id = auth.uid());

REVOKE ALL ON TABLE crm.push_tokens FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE crm.push_tokens TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Expand crm.reminder_queue for FCM delivery & idempotent daily dedupe
-- -----------------------------------------------------------------------------
ALTER TABLE crm.reminder_queue
  ALTER COLUMN client_id DROP NOT NULL;

ALTER TABLE crm.reminder_queue
  ADD COLUMN IF NOT EXISTS dedupe_key TEXT,
  ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS error_text TEXT;

DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'crm.reminder_queue'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ~ '\m(reminder_kind|channel|delivery_status)\M'
  LOOP
    EXECUTE format('ALTER TABLE crm.reminder_queue DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE crm.reminder_queue
  ADD CONSTRAINT reminder_queue_kind_check
  CHECK (reminder_kind IN (
    'followup_overdue', 'followup_due', 'daily_digest', 'key_date', 'new_lead', 'listing_status'
  ));

ALTER TABLE crm.reminder_queue
  ADD CONSTRAINT reminder_queue_channel_check
  CHECK (channel IN ('in_app', 'email_digest', 'sms_digest', 'web_push', 'android_fcm'));

ALTER TABLE crm.reminder_queue
  ADD CONSTRAINT reminder_queue_status_check
  CHECK (delivery_status IN ('pending', 'sent', 'failed', 'dismissed'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_crm_reminder_queue_dedupe
  ON crm.reminder_queue (owner_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;

COMMIT;
