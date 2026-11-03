-- Fixture for the seller-stage migration (scratch Postgres only): clients that exist BEFORE 20261109 runs, on buyer stages.
-- Needs the legacy owner from legacy-owner.sql.
INSERT INTO crm.clients (owner_id, full_name, client_role, stage, archived_from_stage)
SELECT o.user_id, v.name, v.role, v.stage, v.arch
  FROM crm.owners o,
       (VALUES
         ('Pre Seller Lead',  'Seller', 'lead',           NULL),
         ('Pre Seller Tour',  'Seller', 'touring',        NULL),
         ('Pre Seller Offer', 'Seller', 'offer',          NULL),
         ('Pre Seller UC',    'Seller', 'under_contract', NULL),
         ('Pre Seller Closed','Seller', 'closed',         NULL),
         ('Pre Seller Arch',  'Seller', 'lost_archived',  'closed'),
         ('Pre Buyer Closed', 'Buyer',  'closed',         NULL),
         ('Pre Both Offer',   'Buyer & Seller', 'offer',  NULL)
       ) AS v(name, role, stage, arch)
 WHERE o.email = 'legacy.owner@example.test';
