-- Test fixture: an Amberly-style legacy owner created before the multi-tenant migration (scratch Postgres only).
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ('99999999-0000-0000-0000-000000000009', 'legacy.owner@example.test', now());
SELECT crm.register_crm_owner('legacy.owner@example.test');
