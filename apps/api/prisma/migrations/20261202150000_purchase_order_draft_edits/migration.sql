-- Draft purchase orders are editable: branch, supplier, lines, and totals may
-- change until the order is submitted. Identity, numbering, and currency stay
-- immutable for the life of the document.
CREATE OR REPLACE FUNCTION "protect_purchase_order"() RETURNS trigger AS $$
BEGIN
    IF NEW."organization_id" <> OLD."organization_id"
        OR NEW."order_number" <> OLD."order_number"
        OR NEW."sequence" <> OLD."sequence"
        OR NEW."currency" <> OLD."currency"
        OR NEW."created_by_user_id" <> OLD."created_by_user_id" THEN
        RAISE EXCEPTION 'purchase order identity and currency are immutable'
            USING ERRCODE = '23514';
    END IF;

    IF OLD."status" <> 'DRAFT' AND (
        NEW."branch_id" <> OLD."branch_id"
        OR NEW."supplier_id" <> OLD."supplier_id"
        OR NEW."subtotal" <> OLD."subtotal"
        OR NEW."tax_total" <> OLD."tax_total"
        OR NEW."total" <> OLD."total"
    ) THEN
        RAISE EXCEPTION 'only draft purchase orders may change branch, supplier, or financial details'
            USING ERRCODE = '23514';
    END IF;

    IF NEW."status" <> OLD."status" THEN
        IF NOT (
            (OLD."status" = 'DRAFT' AND NEW."status" IN ('ORDERED', 'CANCELLED'))
            OR (OLD."status" = 'ORDERED' AND NEW."status" IN ('PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'))
            OR (OLD."status" = 'PARTIALLY_RECEIVED' AND NEW."status" = 'RECEIVED')
        ) THEN
            RAISE EXCEPTION 'invalid purchase order status transition from % to %',
                OLD."status", NEW."status"
                USING ERRCODE = '23514';
        END IF;

        IF NEW."status" = 'ORDERED' AND NEW."ordered_at" IS NULL THEN
            RAISE EXCEPTION 'ordered purchase orders require ordered_at'
                USING ERRCODE = '23514';
        END IF;

        IF NEW."status" = 'CANCELLED' AND NEW."cancelled_at" IS NULL THEN
            RAISE EXCEPTION 'cancelled purchase orders require cancelled_at'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
