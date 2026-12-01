-- Roles are tenant-owned. Moving a role to another organization would break the
-- membership/role tenant invariant that the application and membership trigger
-- both rely on, so the ownership is immutable at the database boundary.
CREATE FUNCTION "prevent_role_organization_change"() RETURNS trigger AS $$
BEGIN
    IF NEW."organization_id" <> OLD."organization_id" THEN
        RAISE EXCEPTION 'role organization cannot be changed'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "roles_organization_immutable"
    BEFORE UPDATE OF "organization_id" ON "roles"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_role_organization_change"();
