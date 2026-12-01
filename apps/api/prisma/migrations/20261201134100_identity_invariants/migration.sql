-- Reference data: permissions are global capabilities, while roles and their
-- grants are created per organization by the application.
INSERT INTO "permissions" ("id", "key", "description") VALUES
    (gen_random_uuid(), 'organization:read', 'View organization details'),
    (gen_random_uuid(), 'organization:manage', 'Manage organization settings'),
    (gen_random_uuid(), 'member:read', 'View organization members'),
    (gen_random_uuid(), 'member:manage', 'Add, update, and remove organization members'),
    (gen_random_uuid(), 'branch:read', 'View branches'),
    (gen_random_uuid(), 'branch:manage', 'Manage branches'),
    (gen_random_uuid(), 'role:read', 'View roles and permissions'),
    (gen_random_uuid(), 'audit:read', 'View the audit log'),
    (gen_random_uuid(), 'report:read', 'View reports'),
    (gen_random_uuid(), 'product:read', 'View products'),
    (gen_random_uuid(), 'product:manage', 'Manage products'),
    (gen_random_uuid(), 'inventory:adjust', 'Adjust stock levels'),
    (gen_random_uuid(), 'sale:create', 'Create sales'),
    (gen_random_uuid(), 'sale:refund', 'Refund sales'),
    (gen_random_uuid(), 'sale:void', 'Void sales'),
    (gen_random_uuid(), 'discount:override', 'Override discount limits')
ON CONFLICT ("key") DO NOTHING;

-- Invariants that Prisma cannot express directly.
ALTER TABLE "organizations"
    ADD CONSTRAINT "organizations_slug_format_check"
    CHECK ("slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$');

ALTER TABLE "organizations"
    ADD CONSTRAINT "organizations_currency_format_check"
    CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "users"
    ADD CONSTRAINT "users_email_normalized_check"
    CHECK ("email" = lower("email"));

CREATE FUNCTION "enforce_membership_role_organization"() RETURNS trigger AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM "roles"
        WHERE "id" = NEW."role_id"
          AND "organization_id" = NEW."organization_id"
    ) THEN
        RAISE EXCEPTION 'membership role must belong to the same organization'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "memberships_role_organization_check"
    BEFORE INSERT OR UPDATE OF "organization_id", "role_id" ON "memberships"
    FOR EACH ROW
    EXECUTE FUNCTION "enforce_membership_role_organization"();

-- Audit rows are evidence: application and database writes cannot rewrite them.
-- Retention or legal removal must be a deliberate privileged operation that
-- disables this trigger.
CREATE FUNCTION "prevent_audit_log_mutation"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "audit_logs_append_only"
    BEFORE UPDATE OR DELETE ON "audit_logs"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_audit_log_mutation"();
