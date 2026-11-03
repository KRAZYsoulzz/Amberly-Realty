-- Homeward CRM: custom follow-up reasons + client photos.
-- NOT APPLIED. File only: review it, then apply it yourself.
-- Apply AFTER 20261105000000_amberly_crm_purchased_thumbnails.sql.
--
-- Scope: new columns on crm.clients, plus ONE private Storage bucket (`crm-avatars`) with
-- policies on storage.objects that only touch that bucket. No public table, no Hearth object.
-- Existing RLS on crm.clients (crm.is_crm_owner() AND owner_id = auth.uid()) already covers the new columns.
-- The app works before this runs: it hides the photo upload, and leaves the new columns out of its saves.

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Follow-up reasons and the photo path on clients
-- -----------------------------------------------------------------------------
ALTER TABLE crm.clients
  -- default label for this client's check-ins, e.g. "Monthly check-in" (cadence = existing check_in_interval_days)
  ADD COLUMN IF NOT EXISTS followup_label TEXT
    CHECK (followup_label IS NULL OR char_length(btrim(followup_label)) BETWEEN 1 AND 60),
  -- one-off reminder for this client: what it is for and when it is due, e.g. "Send closing gift"
  ADD COLUMN IF NOT EXISTS next_followup_on DATE,
  ADD COLUMN IF NOT EXISTS next_followup_label TEXT
    CHECK (next_followup_label IS NULL OR char_length(btrim(next_followup_label)) BETWEEN 1 AND 60),
  -- object path inside the private bucket: {owner_id}/{client_id}.webp
  ADD COLUMN IF NOT EXISTS avatar_path TEXT
    CHECK (avatar_path IS NULL OR (char_length(avatar_path) <= 200 AND avatar_path ~ '^[^/]+/[^/]+\.webp$'));

-- -----------------------------------------------------------------------------
-- 2. Private bucket for client photos (256px webp, so a small size cap)
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('crm-avatars', 'crm-avatars', FALSE, 262144, ARRAY['image/webp'])
ON CONFLICT (id) DO UPDATE
  SET public = FALSE,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- 3. Storage RLS: CRM owners only, and only inside their own folder ({auth.uid()}/...)
--    No anon access; photos are shown through short-lived signed URLs.
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS crm_avatars_select ON storage.objects;
CREATE POLICY crm_avatars_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'crm-avatars'
    AND crm.is_crm_owner()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS crm_avatars_insert ON storage.objects;
CREATE POLICY crm_avatars_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'crm-avatars'
    AND crm.is_crm_owner()
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND name ~ '\.webp$'
  );

DROP POLICY IF EXISTS crm_avatars_update ON storage.objects;
CREATE POLICY crm_avatars_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'crm-avatars'
    AND crm.is_crm_owner()
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'crm-avatars'
    AND crm.is_crm_owner()
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND name ~ '\.webp$'
  );

DROP POLICY IF EXISTS crm_avatars_delete ON storage.objects;
CREATE POLICY crm_avatars_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'crm-avatars'
    AND crm.is_crm_owner()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

COMMIT;

-- Make PostgREST see the new columns right away.
NOTIFY pgrst, 'reload schema';
