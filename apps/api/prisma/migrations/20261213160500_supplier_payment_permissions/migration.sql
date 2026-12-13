-- Grant the supplier payment permission to existing organizations. New
-- organizations receive the same grant from the system role setup.
INSERT INTO "permissions" ("id", "key", "description")
VALUES (gen_random_uuid(), 'supplier:pay', 'Record and void supplier payments')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role."id", permission."id"
FROM "roles" AS role
JOIN "permissions" AS permission
  ON permission."key" = 'supplier:pay'
WHERE role."key" IN ('owner', 'admin', 'manager')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

UPDATE "permissions"
SET "description" = 'View purchase orders, receipts, invoices, returns, and payables'
WHERE "key" = 'purchase:read';
