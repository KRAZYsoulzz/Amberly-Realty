-- Homeward CRM: multi-tenant agent sign-up, agent profiles, per-slug lead capture.
-- NOT APPLIED. File only: review it, then apply it yourself.
-- Apply AFTER 20261106000000_amberly_crm_followups_avatars.sql.
-- (A separate listings migration, 20261108000000_*, is written by the listing-sync branch and goes AFTER this one.)
--
-- HEARTH / FAMILY HUB SAFETY
--  * Everything here lives in the `crm` schema. No `public`, `private`, `storage` or `auth` object is created,
--    altered or dropped. There is NO trigger on `auth.users` (that table is shared with Hearth).
--  * Sign-up is an RPC the signed-in user calls (`crm.register_self`), not a trigger, so Hearth sign-ins are untouched.
--  * Only crm.owners column defaults, crm.register_crm_owner (service_role only) and crm.capture_website_lead
--    (same signature, same body, owner slug now required) are replaced.
--
-- WHAT IT DOES
--  1. Removes Amberly's hardcoded defaults from crm.owners (slug, display_name).
--  2. crm.agent_profiles: one row per agent (name, brokerage, phone, public email, website, listing source URL,
--     area label and service areas, brand bits). Owner-scoped RLS.
--  3. crm.register_self(): a signed-in, email-confirmed, non-anonymous user creates their own owner + profile.
--  4. crm.get_public_agent_profile(slug): anon-readable public card for a website (no listing source URL, no ids).
--  5. crm.register_crm_owner(): kept for admins (service_role) but without Amberly defaults; also writes the profile.
--  6. Backfills Amberly's profile row from her existing owner row, so her version keeps her data.
--  7. crm.capture_website_lead(): the slug is required (no more silent fallback to Amberly), the follow-up text is
--     neutral, and each owner is capped at 120 inbound leads per hour so one public slug can't be used to flood.

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. No more Amberly defaults on owners
-- -----------------------------------------------------------------------------
ALTER TABLE crm.owners ALTER COLUMN slug DROP DEFAULT;
ALTER TABLE crm.owners ALTER COLUMN display_name DROP DEFAULT;

-- -----------------------------------------------------------------------------
-- 2. Agent profiles
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS crm.agent_profiles (
  owner_id UUID PRIMARY KEY REFERENCES crm.owners(user_id) ON DELETE CASCADE,  -- the agent's auth user id
  slug TEXT NOT NULL UNIQUE CHECK (slug = lower(slug)),                         -- copy of crm.owners.slug (public_listings joins on it)
  display_name TEXT NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 120),
  brokerage TEXT CHECK (brokerage IS NULL OR char_length(brokerage) <= 160),
  phone TEXT CHECK (phone IS NULL OR char_length(phone) <= 40),
  public_email TEXT CHECK (public_email IS NULL OR char_length(public_email) <= 254),
  website_url TEXT CHECK (website_url IS NULL OR (char_length(website_url) <= 300 AND website_url ~* '^https?://[^\s]+$')),
  listing_source_url TEXT,
  area_label TEXT CHECK (area_label IS NULL OR char_length(area_label) <= 80),
  service_areas TEXT[] NOT NULL DEFAULT '{}' CHECK (COALESCE(cardinality(service_areas), 0) <= 40),
  brand JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(brand) = 'object' AND char_length(brand::text) <= 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Same constraint name the listing-sync migration (20261108) looks for, so it skips adding its own.
  CONSTRAINT agent_profiles_listing_source_url_https CHECK (listing_source_url IS NULL OR (char_length(listing_source_url) <= 300 AND listing_source_url ~* '^https://[^\s]+$'))
);

DROP TRIGGER IF EXISTS trg_crm_agent_profiles_updated_at ON crm.agent_profiles;
CREATE TRIGGER trg_crm_agent_profiles_updated_at
  BEFORE UPDATE ON crm.agent_profiles
  FOR EACH ROW
  EXECUTE FUNCTION crm.set_updated_at();

ALTER TABLE crm.agent_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS crm_agent_profiles_owner_policy ON crm.agent_profiles;
CREATE POLICY crm_agent_profiles_owner_policy ON crm.agent_profiles
  FOR ALL
  TO authenticated
  USING (crm.is_crm_owner() AND owner_id = auth.uid())
  WITH CHECK (crm.is_crm_owner() AND owner_id = auth.uid());

-- Owners may read their profile and edit only these columns (rows are created by crm.register_self only;
-- owner_id and slug can never be changed by an agent).
REVOKE ALL ON TABLE crm.agent_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE crm.agent_profiles TO authenticated;
GRANT UPDATE (display_name, brokerage, phone, public_email, website_url, listing_source_url, area_label, service_areas, brand)
  ON TABLE crm.agent_profiles TO authenticated;
GRANT ALL ON TABLE crm.agent_profiles TO service_role;

-- -----------------------------------------------------------------------------
-- 3. Self-serve registration (called by the signed-in user; never a trigger on auth.users)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.register_self(
  p_slug TEXT,
  p_display_name TEXT,
  p_brokerage TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL,
  p_public_email TEXT DEFAULT NULL,
  p_website_url TEXT DEFAULT NULL,
  p_listing_source_url TEXT DEFAULT NULL,
  p_area_label TEXT DEFAULT NULL,
  p_service_areas TEXT[] DEFAULT '{}',
  p_brand JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = crm, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT;
  v_confirmed TIMESTAMPTZ;
  v_slug TEXT := lower(btrim(COALESCE(p_slug, '')));
  v_name TEXT := btrim(COALESCE(p_display_name, ''));
  v_brand JSONB := COALESCE(p_brand, '{}'::jsonb);
  v_areas TEXT[] := COALESCE(p_service_areas, '{}');
  v_reserved TEXT[] := ARRAY['admin','api','app','www','crm','demo','support','help','login','signin','signup','auth',
    'listings','contact','about','calculator','homeward','test','null','undefined','static','assets','public','root'];
BEGIN
  IF v_uid IS NULL OR auth.role() <> 'authenticated' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_signed_in');
  END IF;
  -- Supabase anonymous sign-ins are not real accounts.
  IF COALESCE(auth.jwt() ->> 'is_anonymous', 'false') = 'true' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'anonymous_not_allowed');
  END IF;

  -- The email comes from auth.users, never from the caller, and must be confirmed.
  SELECT lower(btrim(u.email)), u.email_confirmed_at INTO v_email, v_confirmed
  FROM auth.users u WHERE u.id = v_uid;
  IF v_email IS NULL OR v_email = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'no_email');
  END IF;
  IF v_confirmed IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'email_not_confirmed');
  END IF;

  IF EXISTS (SELECT 1 FROM crm.owners o WHERE o.user_id = v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_registered');
  END IF;

  IF v_name = '' OR char_length(v_name) > 120 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_name');
  END IF;
  IF v_slug !~ '^[a-z0-9][a-z0-9\-]{1,62}[a-z0-9]$' OR v_slug LIKE '%--%' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_slug');
  END IF;
  IF v_slug = ANY (v_reserved) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'slug_reserved');
  END IF;
  IF jsonb_typeof(v_brand) <> 'object' OR char_length(v_brand::text) > 2000 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_brand');
  END IF;
  IF cardinality(v_areas) > 40 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'too_many_areas');
  END IF;
  IF COALESCE(NULLIF(btrim(p_website_url), ''), 'https://x') !~* '^https?://[^\s]+$'
     OR COALESCE(NULLIF(btrim(p_listing_source_url), ''), 'https://x') !~* '^https://[^\s]+$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_url');
  END IF;

  BEGIN
    INSERT INTO crm.owners (user_id, slug, email, display_name, is_active)
    VALUES (v_uid, v_slug, v_email, v_name, true);
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'error', 'slug_taken');
  END;

  INSERT INTO crm.agent_profiles (
    owner_id, slug, display_name, brokerage, phone, public_email, website_url, listing_source_url,
    area_label, service_areas, brand
  )
  VALUES (
    v_uid, v_slug, v_name,
    left(NULLIF(btrim(p_brokerage), ''), 160),
    left(NULLIF(btrim(p_phone), ''), 40),
    left(COALESCE(NULLIF(btrim(p_public_email), ''), v_email), 254),
    NULLIF(btrim(p_website_url), ''),
    NULLIF(btrim(p_listing_source_url), ''),
    left(NULLIF(btrim(p_area_label), ''), 80),
    v_areas,
    v_brand
  );

  RETURN jsonb_build_object('ok', true, 'slug', v_slug);
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Public agent card for websites (anon). Only fields the agent publishes anyway.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.get_public_agent_profile(p_slug TEXT)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = crm, pg_temp
AS $$
  SELECT jsonb_build_object(
    'slug', o.slug,
    'display_name', p.display_name,
    'brokerage', p.brokerage,
    'phone', p.phone,
    'public_email', p.public_email,
    'website_url', p.website_url,
    'area_label', p.area_label,
    'brand', p.brand
  )
  FROM crm.owners o
  JOIN crm.agent_profiles p ON p.owner_id = o.user_id
  WHERE o.is_active = true
    AND o.slug = lower(btrim(COALESCE(p_slug, '')))
  LIMIT 1;
$$;

-- -----------------------------------------------------------------------------
-- 5. Admin helper (service_role only): no Amberly defaults any more
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS crm.register_crm_owner(TEXT, TEXT, TEXT);
CREATE FUNCTION crm.register_crm_owner(
  p_email TEXT,
  p_slug TEXT,
  p_display_name TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = crm, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_clean_email TEXT := lower(btrim(COALESCE(p_email, '')));
  v_clean_slug TEXT := lower(btrim(COALESCE(p_slug, '')));
  v_clean_name TEXT := btrim(COALESCE(p_display_name, ''));
BEGIN
  IF v_clean_email = '' OR v_clean_slug = '' OR v_clean_name = '' THEN
    RAISE EXCEPTION 'email, slug and display name are all required';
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

  INSERT INTO crm.agent_profiles (owner_id, slug, display_name, public_email)
  VALUES (v_uid, v_clean_slug, v_clean_name, v_clean_email)
  ON CONFLICT (owner_id) DO NOTHING;

  -- keep the profile's copy of the slug in step with crm.owners
  UPDATE crm.agent_profiles SET slug = v_clean_slug WHERE owner_id = v_uid AND slug <> v_clean_slug;

  RETURN v_uid;
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Amberly's profile (public details from her own site), so her version keeps her data
-- -----------------------------------------------------------------------------
INSERT INTO crm.agent_profiles (
  owner_id, slug, display_name, brokerage, phone, public_email, website_url, listing_source_url, area_label, service_areas
)
SELECT o.user_id, o.slug, o.display_name, 'Century 21 Judge Fite Company', '(682) 803-9296', o.email,
       'https://amberlyplyler.com', 'https://amberlyplyler.sites.c21.homes/listings/my-active-listings', 'Parker County',
       ARRAY['Weatherford','Aledo','Horseshoe Bend','Brock','Springtown','Benbrook','Willow Park','Hudson Oaks','Peaster','Mineral Wells']
FROM crm.owners o
WHERE o.slug = 'amberly-plyler'
ON CONFLICT (owner_id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 7. Lead capture: slug is required, per-owner flood cap
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS crm.capture_website_lead(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT);
CREATE FUNCTION crm.capture_website_lead(
  p_name TEXT,
  p_email TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL,
  p_inquiry_type TEXT DEFAULT 'General Consultation',
  p_property TEXT DEFAULT '',
  p_source_page TEXT DEFAULT '/contact.html',
  p_source_listing_id TEXT DEFAULT NULL,
  p_message TEXT DEFAULT '',
  p_owner_slug TEXT DEFAULT NULL,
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
  v_owner_slug TEXT := lower(btrim(COALESCE(p_owner_slug, '')));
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

  -- 5. The target owner must be named (slug or UUID); there is no default owner
  IF p_owner_id IS NULL AND v_owner_slug = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'owner_slug_required');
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

  -- Per-owner flood cap (public slugs are guessable): 120 inbound leads per hour
  SELECT COUNT(*) INTO v_rate_count
  FROM crm.lead_rate_limits r
  WHERE r.rate_key = 'owner:' || v_owner_id::text
    AND r.created_at >= now() - interval '1 hour';
  IF v_rate_count >= 120 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'rate_limited');
  END IF;
  INSERT INTO crm.lead_rate_limits (rate_key) VALUES ('owner:' || v_owner_id::text);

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
      CASE WHEN v_message <> '' THEN v_message ELSE 'Requested a follow-up.' END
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

REVOKE ALL ON FUNCTION crm.capture_website_lead(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION crm.capture_website_lead(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION crm.register_self(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT[], JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION crm.get_public_agent_profile(TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION crm.register_crm_owner(TEXT, TEXT, TEXT) TO service_role;
REVOKE ALL ON FUNCTION crm.register_self(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT[], JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION crm.get_public_agent_profile(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION crm.register_crm_owner(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

COMMIT;

-- Make PostgREST see the new objects right away.
NOTIFY pgrst, 'reload schema';
