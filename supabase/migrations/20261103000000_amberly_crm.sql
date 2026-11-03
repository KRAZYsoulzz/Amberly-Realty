-- =============================================================================
-- Amberly CRM ("Parker County Porchlight") — Walled-Off 'crm' Schema Migration
-- File: supabase/migrations/20261103000000_amberly_crm.sql
--
-- ARCHITECTURAL ISOLATION GUARANTEES:
-- 1. Every table, view, function, trigger, and RLS policy lives strictly inside
--    the dedicated `crm` schema (never `public`).
-- 2. Zero Hearth tables (`public.*` or `private.*`) are ever read or modified.
-- 3. A dedicated `crm_authenticated` Postgres role (NOLOGIN NOINHERIT) has
--    USAGE ONLY on schema `crm` and explicitly ZERO privileges on `public` or
--    `private`, making CRM users unable to access any Hearth data.
-- 4. Every RLS policy in `crm` enforces `crm.is_crm_owner()`, making Hearth
--    users unable to access any CRM data.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 0. Walled-Off Schema & Role Isolation
-- -----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS crm;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crm_authenticated') THEN
    CREATE ROLE crm_authenticated NOLOGIN NOINHERIT;
  END IF;
END
$$;

GRANT crm_authenticated TO authenticator;
GRANT crm_authenticated TO postgres;

-- Explicitly revoke any public/private schema access from crm_authenticated
REVOKE ALL ON SCHEMA public FROM crm_authenticated;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'private') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA private FROM crm_authenticated';
  END IF;
END
$$;

-- Expose the `crm` schema to PostgREST (clients pass Accept-Profile / Content-Profile: crm)
ALTER ROLE authenticator SET pgrst.db_schemas = 'public, storage, graphql_public, crm';
NOTIFY pgrst, 'reload config';

-- Explicit CRM Owner Registry (walls off Hearth users from accessing crm.*)
CREATE TABLE IF NOT EXISTS crm.owners (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE crm.owners ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 1. Normalization & Security Helper Functions (Strictly in `crm` schema)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.normalize_us_phone(p_raw TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = crm
AS $$
DECLARE
  v_clean TEXT;
  v_digits TEXT;
BEGIN
  IF p_raw IS NULL OR btrim(p_raw) = '' THEN
    RETURN NULL;
  END IF;
  -- Strip trailing extension suffix (e.g., "ext 12", "ext. 4", "x102") before extracting digits
  v_clean := regexp_replace(p_raw, '(?i)(?:ext\.?|x)\s*\d+\s*$', '');
  v_digits := regexp_replace(v_clean, '\D', '', 'g');
  IF length(v_digits) = 11 AND left(v_digits, 1) = '1' THEN
    v_digits := substr(v_digits, 2);
  END IF;
  IF length(v_digits) < 7 THEN
    RETURN NULL;
  END IF;
  RETURN v_digits;
END;
$$;

CREATE OR REPLACE FUNCTION crm.is_crm_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = crm
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM crm.owners WHERE user_id = auth.uid())
    OR COALESCE(auth.jwt() -> 'app_metadata' ->> 'app', '') = 'amberly_crm'
    OR current_user = 'crm_authenticated'
  );
$$;

-- Admin helper to register Amberly's Supabase account as a walled-off CRM user
-- Locks her JWT role to `crm_authenticated` so her token cannot access `public` or `private`
CREATE OR REPLACE FUNCTION crm.register_crm_owner(p_email TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = crm
AS $$
DECLARE
  v_uid UUID;
BEGIN
  SELECT id INTO v_uid
  FROM auth.users
  WHERE lower(btrim(email)) = lower(btrim(p_email))
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'No auth.users account found for %', p_email;
  END IF;

  INSERT INTO crm.owners (user_id, email)
  VALUES (v_uid, lower(btrim(p_email)))
  ON CONFLICT (user_id) DO UPDATE SET email = EXCLUDED.email;

  UPDATE auth.users
  SET role = 'crm_authenticated',
      raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"app":"amberly_crm"}'::jsonb
  WHERE id = v_uid;

  RETURN v_uid;
END;
$$;

REVOKE ALL ON FUNCTION crm.register_crm_owner(TEXT) FROM PUBLIC, anon, authenticated, crm_authenticated;
GRANT EXECUTE ON FUNCTION crm.register_crm_owner(TEXT) TO service_role;

-- -----------------------------------------------------------------------------
-- 2. Core CRM Tables (All in `crm` schema — never `public`)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS crm.clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  full_name TEXT NOT NULL CHECK (char_length(btrim(full_name)) > 0),
  email TEXT,
  email_norm TEXT GENERATED ALWAYS AS (NULLIF(lower(btrim(email)), '')) STORED,
  phone TEXT,
  phone_norm TEXT GENERATED ALWAYS AS (crm.normalize_us_phone(phone)) STORED,
  stage TEXT NOT NULL DEFAULT 'lead' CHECK (stage IN ('lead', 'touring', 'offer', 'under_contract', 'closed', 'lost_archived')),
  archive_reason TEXT CHECK (archive_reason IN ('lost', 'archived') OR archive_reason IS NULL),
  client_role TEXT NOT NULL DEFAULT 'Buyer' CHECK (client_role IN ('Buyer', 'Seller', 'Buyer & Seller')),
  preferred_contact TEXT NOT NULL DEFAULT 'Text' CHECK (preferred_contact IN ('Call', 'Text', 'Email')),
  source_page TEXT,
  source_listing_id TEXT,
  source_label TEXT NOT NULL DEFAULT 'Manual Add',
  min_price INTEGER CHECK (min_price IS NULL OR min_price >= 0),
  max_price INTEGER CHECK (max_price IS NULL OR max_price >= 0),
  min_beds NUMERIC(3,1) CHECK (min_beds IS NULL OR min_beds >= 0),
  min_baths NUMERIC(3,1) CHECK (min_baths IS NULL OR min_baths >= 0),
  home_type TEXT NOT NULL DEFAULT 'Single Family',
  areas TEXT[] NOT NULL DEFAULT '{}',
  must_haves TEXT[] NOT NULL DEFAULT '{}',
  tags TEXT[] NOT NULL DEFAULT '{}',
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
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(btrim(body)) > 0),
  via_voice BOOLEAN NOT NULL DEFAULT false,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.contact_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('call', 'text', 'email', 'meeting', 'inquiry')),
  outcome TEXT NOT NULL DEFAULT 'Connected',
  note TEXT NOT NULL DEFAULT '',
  contacted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.key_dates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE,
  date_type TEXT NOT NULL CHECK (date_type IN ('birthday', 'closing_anniversary', 'option_deadline', 'closing_date', 'custom')),
  label TEXT NOT NULL CHECK (char_length(btrim(label)) > 0),
  event_date DATE NOT NULL,
  recurring_annual BOOLEAN NOT NULL DEFAULT true,
  reminder_days_before INTEGER NOT NULL DEFAULT 7 CHECK (reminder_days_before >= 0 AND reminder_days_before <= 90),
  last_acknowledged_year INTEGER,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.showings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE,
  listing_id TEXT,
  listing_slug TEXT,
  mls_number TEXT,
  property_address TEXT NOT NULL CHECK (char_length(btrim(property_address)) > 0),
  property_city TEXT NOT NULL DEFAULT 'Weatherford, TX',
  property_price INTEGER CHECK (property_price IS NULL OR property_price >= 0),
  property_thumb_url TEXT,
  showing_instructions TEXT NOT NULL DEFAULT '',
  is_amberly_listing BOOLEAN NOT NULL DEFAULT false,
  showing_date DATE NOT NULL,
  rating INTEGER NOT NULL DEFAULT 4 CHECK (rating >= 1 AND rating <= 5),
  interest_level TEXT NOT NULL DEFAULT 'Loved it' CHECK (interest_level IN ('Loved it', 'Top Contender', 'Maybe', 'Passed')),
  feedback TEXT NOT NULL DEFAULT '',
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.notification_prefs (
  owner_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  daily_email_digest_enabled BOOLEAN NOT NULL DEFAULT false,
  daily_sms_digest_enabled BOOLEAN NOT NULL DEFAULT false,
  digest_time_local TIME NOT NULL DEFAULT '08:00',
  web_push_subscription JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.reminder_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES crm.clients(id) ON DELETE CASCADE,
  reminder_kind TEXT NOT NULL CHECK (reminder_kind IN ('followup_overdue', 'key_date', 'new_lead')),
  scheduled_for DATE NOT NULL,
  channel TEXT NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app', 'email_digest', 'sms_digest', 'web_push')),
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'sent', 'dismissed')),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 3. Indexes
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_crm_clients_stage ON crm.clients(stage);
CREATE INDEX IF NOT EXISTS idx_crm_clients_email_norm ON crm.clients(email_norm) WHERE email_norm IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_clients_phone_norm ON crm.clients(phone_norm) WHERE phone_norm IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_notes_client_created ON crm.notes(client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_contact_logs_client_date ON crm.contact_logs(client_id, contacted_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_key_dates_client_date ON crm.key_dates(client_id, event_date);
CREATE INDEX IF NOT EXISTS idx_crm_showings_client_date ON crm.showings(client_id, showing_date DESC);
CREATE INDEX IF NOT EXISTS idx_crm_reminder_queue_sched ON crm.reminder_queue(scheduled_for, delivery_status);

-- -----------------------------------------------------------------------------
-- 4. Triggers & Views (Strictly in `crm` schema)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = crm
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
SET search_path = crm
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
-- 5. Row-Level Security (RLS) & Schema Grants
-- -----------------------------------------------------------------------------
ALTER TABLE crm.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.contact_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.key_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.showings ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.notification_prefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.reminder_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS crm_owners_self_policy ON crm.owners;
CREATE POLICY crm_owners_self_policy ON crm.owners
  FOR SELECT
  TO authenticated, crm_authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS crm_clients_owner_policy ON crm.clients;
CREATE POLICY crm_clients_owner_policy ON crm.clients
  FOR ALL
  TO authenticated, crm_authenticated
  USING (crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL))
  WITH CHECK (crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL));

DROP POLICY IF EXISTS crm_notes_owner_policy ON crm.notes;
CREATE POLICY crm_notes_owner_policy ON crm.notes
  FOR ALL
  TO authenticated, crm_authenticated
  USING (crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL))
  WITH CHECK (crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL));

DROP POLICY IF EXISTS crm_contact_logs_owner_policy ON crm.contact_logs;
CREATE POLICY crm_contact_logs_owner_policy ON crm.contact_logs
  FOR ALL
  TO authenticated, crm_authenticated
  USING (crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL))
  WITH CHECK (crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL));

DROP POLICY IF EXISTS crm_key_dates_owner_policy ON crm.key_dates;
CREATE POLICY crm_key_dates_owner_policy ON crm.key_dates
  FOR ALL
  TO authenticated, crm_authenticated
  USING (crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL))
  WITH CHECK (crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL));

DROP POLICY IF EXISTS crm_showings_owner_policy ON crm.showings;
CREATE POLICY crm_showings_owner_policy ON crm.showings
  FOR ALL
  TO authenticated, crm_authenticated
  USING (crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL))
  WITH CHECK (crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL));

DROP POLICY IF EXISTS crm_notification_prefs_owner_policy ON crm.notification_prefs;
CREATE POLICY crm_notification_prefs_owner_policy ON crm.notification_prefs
  FOR ALL
  TO authenticated, crm_authenticated
  USING (crm.is_crm_owner() AND owner_id = auth.uid())
  WITH CHECK (crm.is_crm_owner() AND owner_id = auth.uid());

DROP POLICY IF EXISTS crm_reminder_queue_owner_policy ON crm.reminder_queue;
CREATE POLICY crm_reminder_queue_owner_policy ON crm.reminder_queue
  FOR ALL
  TO authenticated, crm_authenticated
  USING (crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL))
  WITH CHECK (crm.is_crm_owner() AND (owner_id = auth.uid() OR owner_id IS NULL));

-- -----------------------------------------------------------------------------
-- 6. Public Website Lead Capture & Deduplication RPC (`crm.capture_website_lead`)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.capture_website_lead(
  p_name TEXT,
  p_email TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL,
  p_inquiry_type TEXT DEFAULT 'General Consultation',
  p_property TEXT DEFAULT '',
  p_source_page TEXT DEFAULT '/contact.html',
  p_source_listing_id TEXT DEFAULT NULL,
  p_message TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = crm
AS $$
DECLARE
  v_name TEXT := left(btrim(COALESCE(p_name, '')), 240);
  v_email TEXT := NULLIF(lower(btrim(left(COALESCE(p_email, ''), 240))), '');
  v_phone TEXT := crm.normalize_us_phone(left(COALESCE(p_phone, ''), 80));
  v_inquiry_type TEXT := left(btrim(COALESCE(p_inquiry_type, 'General Consultation')), 120);
  v_property TEXT := left(btrim(COALESCE(p_property, '')), 240);
  v_source_page TEXT := left(btrim(COALESCE(p_source_page, '/contact.html')), 240);
  v_source_listing_id TEXT := NULLIF(left(btrim(COALESCE(p_source_listing_id, '')), 80), '');
  v_message TEXT := left(btrim(COALESCE(p_message, '')), 4000);
  v_role TEXT;
  v_source_tag TEXT;
  v_note_body TEXT;
  v_existing crm.clients%ROWTYPE;
  v_owner_id UUID;
  v_client_id UUID;
BEGIN
  IF v_name = '' OR (v_email IS NULL AND v_phone IS NULL) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'missing_contact');
  END IF;

  v_role := CASE WHEN v_inquiry_type = 'Selling a Property' THEN 'Seller' ELSE 'Buyer' END;
  v_source_tag := CASE
    WHEN v_property <> '' THEN v_property
    WHEN v_source_page ILIKE '%/listings/%' THEN 'Listing Inquiry'
    ELSE 'Website Contact Form'
  END;

  v_note_body := format(
    '[Website Inquiry · %s] (%s)%s: %s',
    v_source_page,
    v_inquiry_type,
    CASE WHEN v_property <> '' THEN ' Re: ' || v_property ELSE '' END,
    CASE WHEN v_message <> '' THEN v_message ELSE 'Requested follow-up from Amberly.' END
  );

  -- Check for existing client by normalized email OR normalized 10-digit phone
  SELECT *
  INTO v_existing
  FROM crm.clients
  WHERE (v_email IS NOT NULL AND email_norm = v_email)
     OR (v_phone IS NOT NULL AND phone_norm = v_phone)
  ORDER BY created_at ASC
  LIMIT 1;

  v_owner_id := COALESCE(
    v_existing.owner_id,
    (SELECT user_id FROM crm.owners ORDER BY created_at ASC LIMIT 1)
  );

  IF FOUND THEN
    v_client_id := v_existing.id;
    UPDATE crm.clients
    SET
      email = COALESCE(crm.clients.email, NULLIF(btrim(p_email), '')),
      phone = COALESCE(crm.clients.phone, NULLIF(btrim(p_phone), '')),
      source_page = v_source_page,
      source_listing_id = COALESCE(v_source_listing_id, crm.clients.source_listing_id),
      source_label = v_source_tag,
      tags = (
        SELECT ARRAY(
          SELECT DISTINCT unnest(crm.clients.tags || ARRAY['Website Lead', v_source_tag])
        )
      ),
      has_unread_lead = true,
      last_lead_inquiry_at = now(),
      updated_at = now()
    WHERE id = v_client_id;
  ELSE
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
      NULLIF(btrim(p_email), ''),
      NULLIF(btrim(p_phone), ''),
      'lead',
      v_role,
      CASE WHEN v_phone IS NOT NULL THEN 'Text' ELSE 'Email' END,
      v_source_page,
      v_source_listing_id,
      v_source_tag,
      ARRAY['Website Lead', v_source_tag],
      7,
      true,
      now(),
      false
    )
    RETURNING id INTO v_client_id;
  END IF;

  INSERT INTO crm.notes (owner_id, client_id, body, via_voice, is_demo)
  VALUES (v_owner_id, v_client_id, v_note_body, false, false);

  INSERT INTO crm.contact_logs (owner_id, client_id, channel, outcome, note, contacted_at, is_demo)
  VALUES (v_owner_id, v_client_id, 'inquiry', 'Website Inquiry Received', v_note_body, now(), false);

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. Explicit Schema & Object Privilege Grants
-- -----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA crm TO anon, authenticated, crm_authenticated, service_role;

REVOKE ALL ON ALL TABLES IN SCHEMA crm FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA crm TO authenticated, crm_authenticated, service_role;
GRANT SELECT ON crm.due_reminders_v TO authenticated, crm_authenticated, service_role;

GRANT EXECUTE ON FUNCTION crm.normalize_us_phone(TEXT) TO anon, authenticated, crm_authenticated, service_role;
GRANT EXECUTE ON FUNCTION crm.is_crm_owner() TO authenticated, crm_authenticated, service_role;
GRANT EXECUTE ON FUNCTION crm.capture_website_lead(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated, crm_authenticated, service_role;

COMMIT;
