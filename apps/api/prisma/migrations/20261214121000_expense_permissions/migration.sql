-- Grant operating expense permissions to existing organizations. New
-- organizations receive the same grants from the system role setup.
INSERT INTO "permissions" ("id", "key", "description")
VALUES
  (gen_random_uuid(), 'expense:read', 'View operating expenses and categories'),
  (gen_random_uuid(), 'expense:manage', 'Record and void expenses and manage categories')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role."id", permission."id"
FROM "roles" AS role
JOIN "permissions" AS permission
  ON permission."key" IN ('expense:read', 'expense:manage')
WHERE role."key" IN ('owner', 'admin', 'manager')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
