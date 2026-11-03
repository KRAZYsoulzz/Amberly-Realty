-- =============================================================================
-- Amberly CRM ("Parker County Porchlight") — Walled-Off 'crm' Schema Migration
-- File: supabase/migrations/20261103000000_amberly_crm.sql
--
-- SHARED HEARTH PROJECT SAFETY & ISOLATION GUARANTEES:
-- 1. Every table, view, function, trigger, and RLS policy lives strictly inside
--    the dedicated `crm` schema (never `public` or `private`).
-- 2. Zero Hearth tables (`public.*` or `private.*`), roles, or PostgREST
--    `pgrst.db_schemas` settings are ever read or modified by this migration.
--    Exposing the `crm` schema is performed manually in the Supabase Dashboard
--    (Settings -> API -> Exposed schemas -> add `crm`).
-- 3. Uses the standard Supabase `authenticated` role with an explicit owner
--    table (`crm.owners`) mapping `auth.uid()` to a registered CRM owner.
--    Never mutates `auth.users.role`.
-- 4. Every CRM table requires `owner_id UUID NOT NULL REFERENCES crm.owners(user_id)`
--    (no shared NULL-owner rows) and enforces `crm.is_crm_owner() AND owner_id = auth.uid()`.
-- 5. Shared `auth.users` note: Amberly's login lives in the shared project's
--    `auth.users`. See README.md for verifying/guarding any Hearth `auth.users`
--    trigger before creating her user account.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 0. Walled-Off Schema & Explicit CRM Owner Registry
-- -----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS crm;

-- NOTE: Do NOT run `ALTER ROLE authenticator SET pgrst.db_schemas = ...` here,
-- because doing so would overwrite Hearth's exposed schema list.
-- Instead, add `crm` manually in Supabase Dashboard -> Settings -> API -> Exposed schemas.

CREATE TABLE IF NOT EXISTS crm.owners (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE DEFAULT 'amberly-plyler' CHECK (slug ~ '^[a-z0-9][a-z0-9\-]{1,62}[a-z0-9]$'),
  email TEXT NOT NULL CHECK (char_length(btrim(email)) BETWEEN 3 AND 254),
  display_name TEXT NOT NULL DEFAULT 'Amberly Plyler' CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 120),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE crm.owners ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 1. Normalization & Security Helper Functions (Strictly in `crm` schema)
-- -----------------------------------------------------------------------------
-- Normalizes a US phone input to strictly 10 digits for deterministic deduplication.
-- Returns NULL if the input does not yield an exact 10-digit US phone number.
CREATE OR REPLACE FUNCTION crm.normalize_us_phone(p_raw TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = crm, pg_temp
AS $$
DECLARE
  v_clean TEXT;
  v_digits TEXT;
BEGIN
  IF p_raw IS NULL OR btrim(p_raw) = '' THEN
    RETURN NULL;
  END IF;
  -- Strip trailing extension suffix (e.g., "ext 12", "ext. 4", "x102") before extracting digits
  v_clean := regexp_replace(left(p_raw, 80), '(?i)(?:ext\.?|x)\s*\d+\s*$', '');
  v_digits := regexp_replace(v_clean, '\D', '', 'g');
  IF length(v_digits) = 11 AND left(v_digits, 1) = '1' THEN
    v_digits := substr(v_digits, 2);
  END IF;
  IF length(v_digits) <> 10 THEN
    RETURN NULL;
  END IF;
  RETURN v_digits;
END;
$$;

-- Standard `authenticated` role check against `crm.owners`.
-- Never relies on custom Postgres roles or mutable JWT metadata.
CREATE OR REPLACE FUNCTION crm.is_crm_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = crm, pg_temp
AS $$
  SELECT auth.role() = 'authenticated'
     AND auth.uid() IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM crm.owners o
       WHERE o.user_id = auth.uid()
         AND o.is_active = true
     );
$$;

-- Admin-only helper (service_role / SQL Editor) to register Amberly's auth.users
-- account in `crm.owners` without modifying `auth.users.role` or any Hearth tables.
CREATE OR REPLACE FUNCTION crm.register_crm_owner(
  p_email TEXT,
  p_slug TEXT DEFAULT 'amberly-plyler',
  p_display_name TEXT DEFAULT 'Amberly Plyler'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = crm, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_clean_email TEXT := lower(btrim(COALESCE(p_email, '')));
  v_clean_slug TEXT := lower(btrim(COALESCE(NULLIF(p_slug, ''), 'amberly-plyler')));
  v_clean_name TEXT := btrim(COALESCE(NULLIF(p_display_name, ''), 'Amberly Plyler'));
BEGIN
  IF v_clean_email = '' THEN
    RAISE EXCEPTION 'Owner email is required';
  END IF;

  SELECT id INTO v_uid
  FROM auth.users
  WHERE lower(btrim(email)) = v_clean_email
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'No auth.users account found for %', v_clean_email;
  END IF;

  INSERT INTO crm.owners (user_id, slug, email, display_name, is_active)
  VALUES (v_uid, v_clean_slug, v_clean_email, v_clean_name, true)
  ON CONFLICT (user_id) DO UPDATE
    SET slug = EXCLUDED.slug,
        email = EXCLUDED.email,
        display_name = EXCLUDED.display_name,
        is_active = true;

  RETURN v_uid;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Core CRM Tables (All in `crm` schema — `owner_id` is strictly NOT NULL)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS crm.clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES crm.owners(user_id) ON DELETE CASCADE DEFAULT auth.uid(),
  full_name TEXT NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 1 AND 120),
  email TEXT CHECK (email IS NULL OR char_length(btrim(email)) <= 254),
  email_norm TEXT GENERATED ALWAYS AS (NULLIF(lower(btrim(email)), '')) STORED,
  phone TEXT CHECK (phone IS NULL OR char_length(btrim(phone)) <= 40),
  phone_norm TEXT GENERATED ALWAYS AS (crm.normalize_us_phone(phone)) STORED,
  stage TEXT NOT NULL DEFAULT 'lead' CHECK (stage IN ('lead', 'touring', 'offer', 'under_contract', 'closed', 'lost_archived')),
  archive_reason TEXT CHECK (archive_reason IN ('lost', 'archived') OR archive_reason IS NULL),
  client_role TEXT NOT NULL DEFAULT 'Buyer' CHECK (client_role IN ('Buyer', 'Seller', 'Buyer & Seller')),
  preferred_contact TEXT NOT NULL DEFAULT 'Text' CHECK (preferred_contact IN ('Call', 'Text', 'Email')),
  source_page TEXT CHECK (source_page IS NULL OR char_length(source_page) <= 240),
  source_listing_id TEXT CHECK (source_listing_id IS NULL OR char_length(source_listing_id) <= 80),
  source_label TEXT NOT NULL DEFAULT 'Manual Add' CHECK (char_length(source_label) <= 160),
  min_price INTEGER CHECK (min_price IS NULL OR min_price >= 0),
  max_price INTEGER CHECK (max_price IS NULL OR max_price >= 0),
  min_beds NUMERIC(3,1) CHECK (min_beds IS NULL OR min_beds >= 0),
  min_baths NUMERIC(3,1) CHECK (min_baths IS NULL OR min_baths >= 0),
  home_type TEXT NOT NULL DEFAULT 'Single Family' CHECK (char_length(home_type) <= 80),
  areas TEXT[] NOT NULL DEFAULT '{}',
  must_haves TEXT[] NOT NULL DEFAULT '{}',
  tags TEXT[] NOT NULL DEFAULT '{}' CHECK ( COALESCE(array_length(tags, 1), 0) <= 25 ),
  check_in_interval_days INTEGER NOT NULL DEFAULT 14 CHECK (check_in_interval_days >= 1 AND check_in_interval_days <= 365),
  snoozed_until DATE,
  last_contacted_at TIMESTAMPTZ,
  has_unread_lead BOOLEAN NOT NULL DEFAULT false,
  last_lead_inquiry_at TIMESTAMPTZ,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES crm.owners(user_id) ON DELETE CASCADE DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
  via_voice BOOLEAN NOT NULL DEFAULT false,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.contact_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES crm.owners(user_id) ON DELETE CASCADE DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('call', 'text', 'email', 'meeting', 'inquiry')),
  outcome TEXT NOT NULL DEFAULT 'Connected' CHECK (char_length(btrim(outcome)) BETWEEN 1 AND 120),
  note TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 2500),
  contacted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.key_dates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES crm.owners(user_id) ON DELETE CASCADE DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE,
  date_type TEXT NOT NULL CHECK (date_type IN ('birthday', 'closing_anniversary', 'option_deadline', 'closing_date', 'custom')),
  label TEXT NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 160),
  event_date DATE NOT NULL,
  recurring_annual BOOLEAN NOT NULL DEFAULT true,
  reminder_days_before INTEGER NOT NULL DEFAULT 7 CHECK (reminder_days_before >= 0 AND reminder_days_before <= 90),
  last_acknowledged_year INTEGER,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.showings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES crm.owners(user_id) ON DELETE CASCADE DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE,
  listing_id TEXT CHECK (listing_id IS NULL OR char_length(listing_id) <= 80),
  listing_slug TEXT CHECK (listing_slug IS NULL OR char_length(listing_slug) <= 160),
  mls_number TEXT CHECK (mls_number IS NULL OR char_length(mls_number) <= 64),
  property_address TEXT NOT NULL CHECK (char_length(btrim(property_address)) BETWEEN 1 AND 240),
  property_city TEXT NOT NULL DEFAULT 'Weatherford, TX' CHECK (char_length(property_city) <= 120),
  property_price INTEGER CHECK (property_price IS NULL OR property_price >= 0),
  property_thumb_url TEXT CHECK (property_thumb_url IS NULL OR char_length(property_thumb_url) <= 500),
  showing_instructions TEXT NOT NULL DEFAULT '' CHECK (char_length(showing_instructions) <= 1000),
  is_amberly_listing BOOLEAN NOT NULL DEFAULT false,
  showing_date DATE NOT NULL,
  rating INTEGER NOT NULL DEFAULT 4 CHECK (rating >= 1 AND rating <= 5),
  interest_level TEXT NOT NULL DEFAULT 'Loved it' CHECK (interest_level IN ('Loved it', 'Top Contender', 'Maybe', 'Passed')),
  feedback TEXT NOT NULL DEFAULT '' CHECK (char_length(feedback) <= 2000),
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.notification_prefs (
  owner_id UUID PRIMARY KEY REFERENCES crm.owners(user_id) ON DELETE CASCADE DEFAULT auth.uid(),
  daily_email_digest_enabled BOOLEAN NOT NULL DEFAULT false,
  daily_sms_digest_enabled BOOLEAN NOT NULL DEFAULT false,
  digest_time_local TIME NOT NULL DEFAULT '08:00',
  web_push_subscription JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.reminder_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES crm.owners(user_id) ON DELETE CASCADE DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE,
  reminder_kind TEXT NOT NULL CHECK (reminder_kind IN ('followup_overdue', 'key_date', 'new_lead')),
  scheduled_for DATE NOT NULL,
  channel TEXT NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app', 'email_digest', 'sms_digest', 'web_push')),
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'sent', 'dismissed')),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Internal rate-limiting table for `crm.capture_website_lead` abuse protection
CREATE TABLE IF NOT EXISTS crm.lead_rate_limits (
  id BIGSERIAL PRIMARY KEY,
  rate_key TEXT NOT NULL CHECK (char_length(rate_key) BETWEEN 1 AND 255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 3. Indexes
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_crm_clients_owner_stage ON crm.clients(owner_id, stage);
CREATE INDEX IF NOT EXISTS idx_crm_clients_owner_email_norm ON crm.clients(owner_id, email_norm) WHERE email_norm IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_clients_owner_phone_norm ON crm.clients(owner_id, phone_norm) WHERE phone_norm IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_notes_client_created ON crm.notes(client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_contact_logs_client_date ON crm.contact_logs(client_id, contacted_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_key_dates_client_date ON crm.key_dates(client_id, event_date);
CREATE INDEX IF NOT EXISTS idx_crm_showings_client_date ON crm.showings(client_id, showing_date DESC);
CREATE INDEX IF NOT EXISTS idx_crm_reminder_queue_sched ON crm.reminder_queue(scheduled_for, delivery_status);
CREATE INDEX IF NOT EXISTS idx_crm_lead_rate_limits_key_time ON crm.lead_rate_limits(rate_key, created_at DESC);

-- -----------------------------------------------------------------------------
-- 4. Triggers & Views (Strictly in `crm` schema)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = crm, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_crm_clients_updated_at ON crm.clients;
CREATE TRIGGER trg_crm_clients_updated_at
  BEFORE UPDATE ON crm.clients
  FOR EACH ROW
  EXECUTE FUNCTION crm.set_updated_at();

DROP TRIGGER IF EXISTS trg_crm_notification_prefs_updated_at ON crm.notification_prefs;
CREATE TRIGGER trg_crm_notification_prefs_updated_at
  BEFORE UPDATE ON crm.notification_prefs
  FOR EACH ROW
  EXECUTE FUNCTION crm.set_updated_at();

-- Sync client.last_contacted_at from outbound/interactive contacts (`channel <> 'inquiry'`)
CREATE OR REPLACE FUNCTION crm.sync_client_last_contacted()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = crm, pg_temp
AS $$
DECLARE
  v_client_id UUID;
BEGIN
  v_client_id := COALESCE(NEW.client_id, OLD.client_id);
  UPDATE crm.clients
  SET last_contacted_at = (
    SELECT MAX(contacted_at)
    FROM crm.contact_logs
    WHERE client_id = v_client_id
      AND channel <> 'inquiry'
  ),
  updated_at = now()
  WHERE id = v_client_id;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_client_last_contacted ON crm.contact_logs;
CREATE TRIGGER trg_sync_client_last_contacted
  AFTER INSERT OR UPDATE OR DELETE ON crm.contact_logs
  FOR EACH ROW
  EXECUTE FUNCTION crm.sync_client_last_contacted();

-- Deterministic Due Reminders View for Future Daily Email/SMS Digest & Push Workers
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
WHERE NOT (c.stage = 'lost_archived' AND COALESCE(c.archive_reason, 'lost') = 'lost')
  AND (c.snoozed_until IS NULL OR c.snoozed_until <= (now() AT TIME ZONE 'America/Chicago')::date);

-- -----------------------------------------------------------------------------
-- 5. Row-Level Security (RLS) Policies (Standard `authenticated` Role + Owner Check)
-- -----------------------------------------------------------------------------
ALTER TABLE crm.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.contact_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.key_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.showings ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.notification_prefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.reminder_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.lead_rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS crm_owners_self_policy ON crm.owners;
CREATE POLICY crm_owners_self_policy ON crm.owners
  FOR SELECT
  TO authenticated
  USING (crm.is_crm_owner() AND user_id = auth.uid());

DROP POLICY IF EXISTS crm_clients_owner_policy ON crm.clients;
CREATE POLICY crm_clients_owner_policy ON crm.clients
  FOR ALL
  TO authenticated
  USING (crm.is_crm_owner() AND owner_id = auth.uid())
  WITH CHECK (crm.is_crm_owner() AND owner_id = auth.uid());

DROP POLICY IF EXISTS crm_notes_owner_policy ON crm.notes;
CREATE POLICY crm_notes_owner_policy ON crm.notes
  FOR ALL
  TO authenticated
  USING (crm.is_crm_owner() AND owner_id = auth.uid())
  WITH CHECK (crm.is_crm_owner() AND owner_id = auth.uid());

DROP POLICY IF EXISTS crm_contact_logs_owner_policy ON crm.contact_logs;
CREATE POLICY crm_contact_logs_owner_policy ON crm.contact_logs
  FOR ALL
  TO authenticated
  USING (crm.is_crm_owner() AND owner_id = auth.uid())
  WITH CHECK (crm.is_crm_owner() AND owner_id = auth.uid());

DROP POLICY IF EXISTS crm_key_dates_owner_policy ON crm.key_dates;
CREATE POLICY crm_key_dates_owner_policy ON crm.key_dates
  FOR ALL
  TO authenticated
  USING (crm.is_crm_owner() AND owner_id = auth.uid())
  WITH CHECK (crm.is_crm_owner() AND owner_id = auth.uid());

DROP POLICY IF EXISTS crm_showings_owner_policy ON crm.showings;
CREATE POLICY crm_showings_owner_policy ON crm.showings
  FOR ALL
  TO authenticated
  USING (crm.is_crm_owner() AND owner_id = auth.uid())
  WITH CHECK (crm.is_crm_owner() AND owner_id = auth.uid());

DROP POLICY IF EXISTS crm_notification_prefs_owner_policy ON crm.notification_prefs;
CREATE POLICY crm_notification_prefs_owner_policy ON crm.notification_prefs
  FOR ALL
  TO authenticated
  USING (crm.is_crm_owner() AND owner_id = auth.uid())
  WITH CHECK (crm.is_crm_owner() AND owner_id = auth.uid());

DROP POLICY IF EXISTS crm_reminder_queue_owner_policy ON crm.reminder_queue;
CREATE POLICY crm_reminder_queue_owner_policy ON crm.reminder_queue
  FOR ALL
  TO authenticated
  USING (crm.is_crm_owner() AND owner_id = auth.uid())
  WITH CHECK (crm.is_crm_owner() AND owner_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 6. Hardened Public Website Lead Capture RPC (`crm.capture_website_lead`)
-- -----------------------------------------------------------------------------
-- Security & Abuse Controls:
-- - Explicit `SET search_path = crm, pg_temp`
-- - Honeypot check (`p_honeypot` must be empty)
-- - Explicit owner routing via `p_owner_slug` or `p_owner_id` (never "earliest owner")
-- - Strict input validation & length bounds on every field
-- - Email format validation + strict 10-digit US phone requirement for phone dedupe
-- - Per-IP, per-email, and per-phone sliding-window rate limiting (`crm.lead_rate_limits`)
-- - Existing clients: never allows `anon` callers to mutate `tags` or append to `crm.notes`;
--   only logs a single bounded `inquiry` entry in `crm.contact_logs` and sets `has_unread_lead`.
CREATE OR REPLACE FUNCTION crm.capture_website_lead(
  p_name TEXT,
  p_email TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL,
  p_inquiry_type TEXT DEFAULT 'General Consultation',
  p_property TEXT DEFAULT '',
  p_source_page TEXT DEFAULT '/contact.html',
  p_source_listing_id TEXT DEFAULT NULL,
  p_message TEXT DEFAULT '',
  p_owner_slug TEXT DEFAULT 'amberly-plyler',
  p_owner_id UUID DEFAULT NULL,
  p_honeypot TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = crm, pg_temp
AS $$
DECLARE
  v_raw_name TEXT := btrim(COALESCE(p_name, ''));
  v_raw_email TEXT := lower(btrim(COALESCE(p_email, '')));
  v_raw_phone TEXT := btrim(COALESCE(p_phone, ''));
  v_name TEXT;
  v_email TEXT;
  v_phone_norm TEXT;
  v_phone_display TEXT;
  v_inquiry_type TEXT := left(btrim(COALESCE(NULLIF(p_inquiry_type, ''), 'General Consultation')), 80);
  v_property TEXT := left(btrim(COALESCE(p_property, '')), 200);
  v_source_page TEXT := left(btrim(COALESCE(NULLIF(p_source_page, ''), '/contact.html')), 200);
  v_source_listing_id TEXT := NULLIF(left(btrim(COALESCE(p_source_listing_id, '')), 64), '');
  v_message TEXT := left(btrim(COALESCE(p_message, '')), 2000);
  v_owner_slug TEXT := lower(btrim(COALESCE(NULLIF(p_owner_slug, ''), 'amberly-plyler')));
  v_headers JSONB;
  v_client_ip TEXT;
  v_rate_count INTEGER;
  v_role TEXT;
  v_source_tag TEXT;
  v_log_note TEXT;
  v_existing crm.clients%ROWTYPE;
  v_owner_id UUID;
  v_client_id UUID;
  v_deduplicated BOOLEAN := false;
  v_initial_tags TEXT[];
BEGIN
  -- 1. Honeypot check: reject automated bots filling the hidden field
  IF btrim(COALESCE(p_honeypot, '')) <> '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'spam_detected');
  END IF;

  -- 2. Validate & length-limit name
  IF v_raw_name = '' OR char_length(v_raw_name) > 120 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_name');
  END IF;
  v_name := v_raw_name;

  -- 3. Validate email format and length if provided
  IF v_raw_email <> '' THEN
    IF char_length(v_raw_email) > 254
       OR v_raw_email !~ '^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'invalid_email');
    END IF;
    v_email := v_raw_email;
  ELSE
    v_email := NULL;
  END IF;

  -- 4. Validate phone length and require 10-digit normalized US phone if provided
  IF v_raw_phone <> '' THEN
    IF char_length(v_raw_phone) > 40 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'invalid_phone');
    END IF;
    v_phone_norm := crm.normalize_us_phone(v_raw_phone);
    IF v_phone_norm IS NULL OR length(v_phone_norm) <> 10 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'invalid_phone_10_digits');
    END IF;
    v_phone_display := left(v_raw_phone, 40);
  ELSE
    v_phone_norm := NULL;
    v_phone_display := NULL;
  END IF;

  -- Require at least one valid contact channel (email or 10-digit US phone)
  IF v_email IS NULL AND v_phone_norm IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'missing_contact');
  END IF;

  -- 5. Resolve target CRM owner explicitly by UUID or slug (never "earliest owner")
  SELECT o.user_id
  INTO v_owner_id
  FROM crm.owners o
  WHERE o.is_active = true
    AND (
      (p_owner_id IS NOT NULL AND o.user_id = p_owner_id)
      OR (p_owner_id IS NULL AND o.slug = v_owner_slug)
    )
  LIMIT 1;

  IF v_owner_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'owner_not_configured');
  END IF;

  -- 6. Sliding-window rate limit check (max 5 submissions per 15 minutes per IP, email, or phone)
  DELETE FROM crm.lead_rate_limits
  WHERE created_at < now() - interval '1 hour';

  BEGIN
    v_headers := COALESCE( NULLIF(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb );
  EXCEPTION WHEN OTHERS THEN
    v_headers := '{}'::jsonb;
  END;

  v_client_ip := left(
    btrim(
      split_part(
        COALESCE(v_headers ->> 'x-forwarded-for', v_headers ->> 'cf-connecting-ip', ''),
        ',',
        1
      )
    ),
    64
  );

  SELECT COUNT(*)
  INTO v_rate_count
  FROM crm.lead_rate_limits r
  WHERE r.created_at >= now() - interval '15 minutes'
    AND (
      (v_email IS NOT NULL AND r.rate_key = 'email:' || v_email)
      OR (v_phone_norm IS NOT NULL AND r.rate_key = 'phone:' || v_phone_norm)
      OR (v_client_ip <> '' AND r.rate_key = 'ip:' || v_client_ip)
    );

  IF v_rate_count >= 5 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'rate_limited');
  END IF;

  IF v_email IS NOT NULL THEN
    INSERT INTO crm.lead_rate_limits (rate_key) VALUES ('email:' || v_email);
  END IF;
  IF v_phone_norm IS NOT NULL THEN
    INSERT INTO crm.lead_rate_limits (rate_key) VALUES ('phone:' || v_phone_norm);
  END IF;
  IF v_client_ip <> '' THEN
    INSERT INTO crm.lead_rate_limits (rate_key) VALUES ('ip:' || v_client_ip);
  END IF;

  -- 7. Prepare bounded inquiry metadata
  v_role := CASE WHEN v_inquiry_type = 'Selling a Property' THEN 'Seller' ELSE 'Buyer' END;
  v_source_tag := left(
    CASE
      WHEN v_property <> '' THEN v_property
      WHEN v_source_page ILIKE '%/listings/%' THEN 'Listing Inquiry'
      ELSE 'Website Contact Form'
    END,
    64
  );

  v_log_note := left(
    format(
      '[Website Inquiry · %s] (%s)%s: %s',
      v_source_page,
      v_inquiry_type,
      CASE WHEN v_property <> '' THEN ' Re: ' || v_property ELSE '' END,
      CASE WHEN v_message <> '' THEN v_message ELSE 'Requested follow-up from Amberly.' END
    ),
    2400
  );

  -- 8. Deduplicate within the resolved owner's clients by email OR 10-digit phone
  SELECT *
  INTO v_existing
  FROM crm.clients c
  WHERE c.owner_id = v_owner_id
    AND (
      (v_email IS NOT NULL AND c.email_norm = v_email)
      OR (v_phone_norm IS NOT NULL AND c.phone_norm = v_phone_norm)
    )
  ORDER BY c.created_at ASC
  LIMIT 1;

  IF FOUND THEN
    v_deduplicated := true;
    v_client_id := v_existing.id;

    -- Do NOT allow anon callers to overwrite existing client notes or append arbitrary tags.
    -- Only backfill a missing email/phone and flag the client as having an unread inquiry.
    UPDATE crm.clients
    SET
      email = COALESCE(crm.clients.email, v_email),
      phone = COALESCE(crm.clients.phone, v_phone_display),
      has_unread_lead = true,
      last_lead_inquiry_at = now(),
      updated_at = now()
    WHERE id = v_client_id
      AND owner_id = v_owner_id;
  ELSE
    -- Cap initial tags to at most 2 bounded elements (well under the 5-tag anon cap)
    v_initial_tags := ARRAY['Website Lead', v_source_tag];

    INSERT INTO crm.clients (
      owner_id,
      full_name,
      email,
      phone,
      stage,
      client_role,
      preferred_contact,
      source_page,
      source_listing_id,
      source_label,
      tags,
      check_in_interval_days,
      has_unread_lead,
      last_lead_inquiry_at,
      is_demo
    )
    VALUES (
      v_owner_id,
      v_name,
      v_email,
      v_phone_display,
      'lead',
      v_role,
      CASE WHEN v_phone_norm IS NOT NULL THEN 'Text' ELSE 'Email' END,
      v_source_page,
      v_source_listing_id,
      v_source_tag,
      v_initial_tags[1:2],
      7,
      true,
      now(),
      false
    )
    RETURNING id INTO v_client_id;

    -- Create initial note only for brand-new lead creation (never on existing clients)
    INSERT INTO crm.notes (owner_id, client_id, body, via_voice, is_demo)
    VALUES (v_owner_id, v_client_id, v_log_note, false, false);
  END IF;

  -- Log the inbound inquiry event in `crm.contact_logs`
  INSERT INTO crm.contact_logs (owner_id, client_id, channel, outcome, note, contacted_at, is_demo)
  VALUES (v_owner_id, v_client_id, 'inquiry', 'Website Inquiry Received', v_log_note, now(), false);

  RETURN jsonb_build_object(
    'ok', true,
    'client_id', v_client_id,
    'deduplicated', v_deduplicated
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. Least-Privilege Schema, Table & Function Grants
-- -----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA crm TO anon, authenticated, service_role;

-- Revoke all default table and sequence privileges from PUBLIC and anon
REVOKE ALL ON ALL TABLES IN SCHEMA crm FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA crm FROM PUBLIC, anon, authenticated;

-- Tighten `crm.owners`: authenticated users can ONLY SELECT their own owner record
GRANT SELECT ON TABLE crm.owners TO authenticated;
GRANT ALL ON TABLE crm.owners TO service_role;

-- Internal rate-limit table: never directly accessible to anon or authenticated
GRANT ALL ON TABLE crm.lead_rate_limits TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA crm TO service_role;

-- Authenticated CRM owner tables (protected by RLS `crm.is_crm_owner() AND owner_id = auth.uid()`)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  crm.clients,
  crm.notes,
  crm.contact_logs,
  crm.key_dates,
  crm.showings,
  crm.notification_prefs,
  crm.reminder_queue
TO authenticated, service_role;

GRANT SELECT ON crm.due_reminders_v TO authenticated, service_role;

-- Revoke EXECUTE on all functions in schema `crm` from PUBLIC, anon, and authenticated first,
-- and ensure future functions in `crm` also default to no PUBLIC execution.
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA crm FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA crm REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

-- Grant EXECUTE only on the exact functions each role requires:
GRANT EXECUTE ON FUNCTION crm.capture_website_lead(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION crm.is_crm_owner() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION crm.normalize_us_phone(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION crm.register_crm_owner(TEXT, TEXT, TEXT) TO service_role;

COMMIT;
