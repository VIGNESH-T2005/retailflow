-- Inventory levels are provisioned for every active branch/product combination.
-- The application can then rely on a row existing before it locks and adjusts it.
CREATE FUNCTION "provision_inventory_for_branch"() RETURNS trigger AS $$
BEGIN
    INSERT INTO "inventory_levels" (
        "id",
        "organization_id",
        "branch_id",
        "product_id",
        "quantity",
        "created_at",
        "updated_at"
    )
    SELECT
        gen_random_uuid(),
        NEW."organization_id",
        NEW."id",
        product."id",
        0,
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
    FROM "products" AS product
    WHERE product."organization_id" = NEW."organization_id"
    ON CONFLICT ("organization_id", "branch_id", "product_id") DO NOTHING;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "branches_provision_inventory"
    AFTER INSERT ON "branches"
    FOR EACH ROW
    WHEN (NEW."is_active")
    EXECUTE FUNCTION "provision_inventory_for_branch"();

CREATE FUNCTION "provision_inventory_for_product"() RETURNS trigger AS $$
BEGIN
    INSERT INTO "inventory_levels" (
        "id",
        "organization_id",
        "branch_id",
        "product_id",
        "quantity",
        "created_at",
        "updated_at"
    )
    SELECT
        gen_random_uuid(),
        NEW."organization_id",
        branch."id",
        NEW."id",
        0,
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
    FROM "branches" AS branch
    WHERE branch."organization_id" = NEW."organization_id"
      AND branch."is_active"
    ON CONFLICT ("organization_id", "branch_id", "product_id") DO NOTHING;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "products_provision_inventory"
    AFTER INSERT ON "products"
    FOR EACH ROW
    EXECUTE FUNCTION "provision_inventory_for_product"();

-- Backfill combinations for any rows that predate this migration.
INSERT INTO "inventory_levels" (
    "id",
    "organization_id",
    "branch_id",
    "product_id",
    "quantity",
    "created_at",
    "updated_at"
)
SELECT
    gen_random_uuid(),
    product."organization_id",
    branch."id",
    product."id",
    0,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "products" AS product
JOIN "branches" AS branch
  ON branch."organization_id" = product."organization_id"
 AND branch."is_active"
ON CONFLICT ("organization_id", "branch_id", "product_id") DO NOTHING;

-- The stock ledger is the source of truth. Every inserted movement locks and
-- updates the matching inventory level, and records the resulting balance.
CREATE FUNCTION "apply_stock_movement"() RETURNS trigger AS $$
DECLARE
    resulting_quantity NUMERIC(14,3);
BEGIN
    UPDATE "inventory_levels"
       SET "quantity" = "quantity" + NEW."quantity_delta",
           "updated_at" = CURRENT_TIMESTAMP
     WHERE "organization_id" = NEW."organization_id"
       AND "branch_id" = NEW."branch_id"
       AND "product_id" = NEW."product_id"
    RETURNING "quantity" INTO resulting_quantity;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'inventory level is missing for branch % and product %',
            NEW."branch_id", NEW."product_id"
            USING ERRCODE = '23514';
    END IF;

    NEW."quantity_after" := resulting_quantity;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "stock_movements_apply"
    BEFORE INSERT ON "stock_movements"
    FOR EACH ROW
    EXECUTE FUNCTION "apply_stock_movement"();

-- Ledger history is append-only. Corrections are compensating movements.
CREATE FUNCTION "prevent_stock_movement_mutation"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'stock_movements are append-only'
        USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "stock_movements_append_only"
    BEFORE UPDATE OR DELETE ON "stock_movements"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_stock_movement_mutation"();
