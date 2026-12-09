-- CreateEnum
CREATE TYPE "SaleReturnStatus" AS ENUM ('PENDING_APPROVAL', 'COMPLETED', 'REJECTED');

-- CreateEnum
CREATE TYPE "SaleReturnReason" AS ENUM ('DAMAGED', 'EXPIRED', 'WRONG_ITEM', 'CHANGED_MIND', 'QUALITY', 'OTHER');

-- CreateEnum
CREATE TYPE "ReturnDisposition" AS ENUM ('RESTOCK', 'WRITE_OFF');

-- CreateEnum
CREATE TYPE "CreditNoteStatus" AS ENUM ('ISSUED');

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "sale_return_id" UUID;

-- AlterTable
ALTER TABLE "tax_settings" ADD COLUMN     "credit_note_prefix" VARCHAR(16) NOT NULL DEFAULT 'CN',
ADD COLUMN     "last_credit_note_number" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "last_return_number" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "sale_returns" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "return_number" VARCHAR(32) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "status" "SaleReturnStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "currency" CHAR(3) NOT NULL,
    "subtotal" DECIMAL(14,4) NOT NULL,
    "discount_total" DECIMAL(14,4) NOT NULL,
    "tax_total" DECIMAL(14,4) NOT NULL,
    "total" DECIMAL(14,4) NOT NULL,
    "reason" "SaleReturnReason" NOT NULL,
    "notes" VARCHAR(500),
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "decision_idempotency_key" VARCHAR(128),
    "decision_request_hash" CHAR(64),
    "requested_by_user_id" UUID NOT NULL,
    "decided_by_user_id" UUID,
    "completed_at" TIMESTAMPTZ(3),
    "rejected_at" TIMESTAMPTZ(3),
    "rejection_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sale_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_return_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sale_return_id" UUID NOT NULL,
    "sale_item_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "sku" VARCHAR(64) NOT NULL,
    "barcode" VARCHAR(64),
    "unit" "ProductUnit" NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit_price" DECIMAL(14,4) NOT NULL,
    "gross_amount" DECIMAL(14,4) NOT NULL,
    "discount_amount" DECIMAL(14,4) NOT NULL,
    "net_amount" DECIMAL(14,4) NOT NULL,
    "tax_category" "TaxCategory" NOT NULL,
    "tax_rate_bps" INTEGER NOT NULL,
    "tax_amount" DECIMAL(14,4) NOT NULL,
    "line_total" DECIMAL(14,4) NOT NULL,
    "disposition" "ReturnDisposition" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_return_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sale_return_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "original_payment_id" UUID NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "amount" DECIMAL(14,4) NOT NULL,
    "reference" VARCHAR(120),
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_notes" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "sale_return_id" UUID NOT NULL,
    "credit_note_number" VARCHAR(32) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "status" "CreditNoteStatus" NOT NULL DEFAULT 'ISSUED',
    "currency" CHAR(3) NOT NULL,
    "snapshot" JSONB NOT NULL,
    "issued_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credit_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sale_returns_organization_id_created_at_idx" ON "sale_returns"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "sale_returns_organization_id_sale_id_idx" ON "sale_returns"("organization_id", "sale_id");

-- CreateIndex
CREATE INDEX "sale_returns_organization_id_status_idx" ON "sale_returns"("organization_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "sale_returns_organization_id_id_key" ON "sale_returns"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_returns_organization_id_return_number_key" ON "sale_returns"("organization_id", "return_number");

-- CreateIndex
CREATE UNIQUE INDEX "sale_returns_organization_id_idempotency_key_key" ON "sale_returns"("organization_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "sale_returns_organization_id_decision_idempotency_key_key" ON "sale_returns"("organization_id", "decision_idempotency_key");

-- CreateIndex
CREATE INDEX "sale_return_items_organization_id_sale_return_id_idx" ON "sale_return_items"("organization_id", "sale_return_id");

-- CreateIndex
CREATE INDEX "sale_return_items_organization_id_sale_item_id_idx" ON "sale_return_items"("organization_id", "sale_item_id");

-- CreateIndex
CREATE INDEX "refunds_organization_id_sale_return_id_idx" ON "refunds"("organization_id", "sale_return_id");

-- CreateIndex
CREATE INDEX "refunds_organization_id_sale_id_idx" ON "refunds"("organization_id", "sale_id");

-- CreateIndex
CREATE INDEX "refunds_organization_id_original_payment_id_idx" ON "refunds"("organization_id", "original_payment_id");

-- CreateIndex
CREATE INDEX "credit_notes_organization_id_issued_at_idx" ON "credit_notes"("organization_id", "issued_at");

-- CreateIndex
CREATE UNIQUE INDEX "credit_notes_organization_id_sale_return_id_key" ON "credit_notes"("organization_id", "sale_return_id");

-- CreateIndex
CREATE UNIQUE INDEX "credit_notes_organization_id_credit_note_number_key" ON "credit_notes"("organization_id", "credit_note_number");

-- CreateIndex
CREATE UNIQUE INDEX "sale_items_organization_id_id_key" ON "sale_items"("organization_id", "id");

-- CreateIndex
CREATE INDEX "stock_movements_organization_id_sale_return_id_idx" ON "stock_movements"("organization_id", "sale_return_id");

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_sale_return_id_fkey" FOREIGN KEY ("sale_return_id") REFERENCES "sale_returns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_returns" ADD CONSTRAINT "sale_returns_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_returns" ADD CONSTRAINT "sale_returns_organization_id_sale_id_fkey" FOREIGN KEY ("organization_id", "sale_id") REFERENCES "sales"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_returns" ADD CONSTRAINT "sale_returns_organization_id_branch_id_fkey" FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_returns" ADD CONSTRAINT "sale_returns_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_returns" ADD CONSTRAINT "sale_returns_decided_by_user_id_fkey" FOREIGN KEY ("decided_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_return_items" ADD CONSTRAINT "sale_return_items_organization_id_sale_return_id_fkey" FOREIGN KEY ("organization_id", "sale_return_id") REFERENCES "sale_returns"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_return_items" ADD CONSTRAINT "sale_return_items_organization_id_sale_item_id_fkey" FOREIGN KEY ("organization_id", "sale_item_id") REFERENCES "sale_items"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_return_items" ADD CONSTRAINT "sale_return_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_organization_id_sale_return_id_fkey" FOREIGN KEY ("organization_id", "sale_return_id") REFERENCES "sale_returns"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_organization_id_sale_id_fkey" FOREIGN KEY ("organization_id", "sale_id") REFERENCES "sales"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_original_payment_id_fkey" FOREIGN KEY ("original_payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_organization_id_sale_id_fkey" FOREIGN KEY ("organization_id", "sale_id") REFERENCES "sales"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_organization_id_sale_return_id_fkey" FOREIGN KEY ("organization_id", "sale_return_id") REFERENCES "sale_returns"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Return invariants, approval workflow, and append-only financial history.
-- ---------------------------------------------------------------------------

-- One return can wait for approval per sale. A manager's auto-approved return
-- completes immediately and therefore does not occupy this slot.
CREATE UNIQUE INDEX "sale_returns_one_pending_per_sale"
    ON "sale_returns" ("organization_id", "sale_id")
    WHERE "status" = 'PENDING_APPROVAL';

CREATE UNIQUE INDEX "sale_return_items_organization_id_sale_return_id_sale_item_id_key"
    ON "sale_return_items" ("organization_id", "sale_return_id", "sale_item_id");

ALTER TABLE "tax_settings"
    ADD CONSTRAINT "tax_settings_last_return_number_nonnegative_check"
        CHECK ("last_return_number" >= 0),
    ADD CONSTRAINT "tax_settings_last_credit_note_number_nonnegative_check"
        CHECK ("last_credit_note_number" >= 0),
    ADD CONSTRAINT "tax_settings_credit_note_prefix_check"
        CHECK (length(btrim("credit_note_prefix")) BETWEEN 1 AND 16);

ALTER TABLE "sale_returns"
    ADD CONSTRAINT "sale_returns_sequence_positive_check" CHECK ("sequence" > 0),
    ADD CONSTRAINT "sale_returns_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT "sale_returns_number_check" CHECK (length(btrim("return_number")) >= 3),
    ADD CONSTRAINT "sale_returns_amounts_nonnegative_check" CHECK (
        "subtotal" >= 0 AND "discount_total" >= 0 AND "tax_total" >= 0 AND "total" >= 0
    ),
    ADD CONSTRAINT "sale_returns_total_check" CHECK ("total" = "subtotal" + "tax_total"),
    ADD CONSTRAINT "sale_returns_idempotency_key_check"
        CHECK (length("idempotency_key") BETWEEN 8 AND 128),
    ADD CONSTRAINT "sale_returns_decision_idempotency_key_check" CHECK (
        "decision_idempotency_key" IS NULL
        OR length("decision_idempotency_key") BETWEEN 8 AND 128
    ),
    ADD CONSTRAINT "sale_returns_request_hash_check"
        CHECK ("request_hash" ~ '^[0-9a-f]{64}$'),
    ADD CONSTRAINT "sale_returns_decision_request_hash_check" CHECK (
        "decision_request_hash" IS NULL
        OR "decision_request_hash" ~ '^[0-9a-f]{64}$'
    ),
    ADD CONSTRAINT "sale_returns_state_check" CHECK (
        (("status" = 'PENDING_APPROVAL'
            AND "decided_by_user_id" IS NULL
            AND "decision_idempotency_key" IS NULL
            AND "decision_request_hash" IS NULL
            AND "completed_at" IS NULL
            AND "rejected_at" IS NULL
            AND "rejection_reason" IS NULL)
        OR ("status" = 'COMPLETED'
            AND "decided_by_user_id" IS NOT NULL
            AND "decision_idempotency_key" IS NOT NULL
            AND "decision_request_hash" IS NOT NULL
            AND "completed_at" IS NOT NULL
            AND "rejected_at" IS NULL
            AND "rejection_reason" IS NULL)
        OR ("status" = 'REJECTED'
            AND "decided_by_user_id" IS NOT NULL
            AND "decision_idempotency_key" IS NOT NULL
            AND "decision_request_hash" IS NOT NULL
            AND "completed_at" IS NULL
            AND "rejected_at" IS NOT NULL
            AND "rejection_reason" IS NOT NULL
            AND length(btrim("rejection_reason")) BETWEEN 3 AND 500))
    );

ALTER TABLE "sale_return_items"
    ADD CONSTRAINT "sale_return_items_quantity_positive_check" CHECK ("quantity" > 0),
    ADD CONSTRAINT "sale_return_items_unit_price_nonnegative_check" CHECK ("unit_price" >= 0),
    ADD CONSTRAINT "sale_return_items_gross_nonnegative_check" CHECK ("gross_amount" >= 0),
    ADD CONSTRAINT "sale_return_items_discount_nonnegative_check" CHECK ("discount_amount" >= 0),
    ADD CONSTRAINT "sale_return_items_discount_cap_check" CHECK ("discount_amount" <= "gross_amount"),
    ADD CONSTRAINT "sale_return_items_net_nonnegative_check" CHECK ("net_amount" >= 0),
    ADD CONSTRAINT "sale_return_items_tax_rate_check" CHECK ("tax_rate_bps" BETWEEN 0 AND 10000),
    ADD CONSTRAINT "sale_return_items_tax_nonnegative_check" CHECK ("tax_amount" >= 0),
    ADD CONSTRAINT "sale_return_items_total_check" CHECK ("line_total" = "net_amount" + "tax_amount"),
    ADD CONSTRAINT "sale_return_items_total_nonnegative_check" CHECK ("line_total" >= 0);

ALTER TABLE "refunds"
    ADD CONSTRAINT "refunds_amount_positive_check" CHECK ("amount" > 0);

ALTER TABLE "credit_notes"
    ADD CONSTRAINT "credit_notes_sequence_positive_check" CHECK ("sequence" > 0),
    ADD CONSTRAINT "credit_notes_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT "credit_notes_number_check" CHECK (length(btrim("credit_note_number")) >= 3);

-- A return line must be copied from an item of the same sale, and it may only
-- be added while the return is still pending.
CREATE FUNCTION "validate_sale_return_item"() RETURNS trigger AS $$
DECLARE
    return_sale_id UUID;
    return_status "SaleReturnStatus";
    sale_item_quantity NUMERIC(14,3);
    sale_item_product_id UUID;
    sale_item_gross NUMERIC(14,4);
    sale_item_discount NUMERIC(14,4);
    sale_item_net NUMERIC(14,4);
    sale_item_tax NUMERIC(14,4);
    sale_item_total NUMERIC(14,4);
BEGIN
    SELECT "sale_id", "status"
      INTO return_sale_id, return_status
      FROM "sale_returns"
     WHERE "organization_id" = NEW."organization_id"
       AND "id" = NEW."sale_return_id";

    IF return_sale_id IS NULL THEN
        RAISE EXCEPTION 'sale return does not exist' USING ERRCODE = '23514';
    END IF;

    IF return_status <> 'PENDING_APPROVAL' THEN
        RAISE EXCEPTION 'return lines can only be added while a return is pending'
            USING ERRCODE = '23514';
    END IF;

    SELECT "quantity", "product_id", "gross_amount", "discount_amount", "net_amount",
           "tax_amount", "line_total"
      INTO sale_item_quantity, sale_item_product_id, sale_item_gross, sale_item_discount,
           sale_item_net, sale_item_tax, sale_item_total
      FROM "sale_items"
     WHERE "organization_id" = NEW."organization_id"
       AND "id" = NEW."sale_item_id"
       AND "sale_id" = return_sale_id;

    IF sale_item_quantity IS NULL THEN
        RAISE EXCEPTION 'return line does not belong to the sale' USING ERRCODE = '23514';
    END IF;

    IF sale_item_product_id <> NEW."product_id" THEN
        RAISE EXCEPTION 'return line product does not match the sale line'
            USING ERRCODE = '23514';
    END IF;

    IF NEW."quantity" > sale_item_quantity
        OR NEW."gross_amount" > sale_item_gross
        OR NEW."discount_amount" > sale_item_discount
        OR NEW."net_amount" > sale_item_net
        OR NEW."tax_amount" > sale_item_tax
        OR NEW."line_total" > sale_item_total THEN
        RAISE EXCEPTION 'return line exceeds the original sale line'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "sale_return_items_validate"
    BEFORE INSERT ON "sale_return_items"
    FOR EACH ROW
    EXECUTE FUNCTION "validate_sale_return_item"();

-- Refunds must target a captured payment from the same sale and return, using
-- the original tender method.
CREATE FUNCTION "validate_refund_payment"() RETURNS trigger AS $$
DECLARE
    payment_sale_id UUID;
    payment_method "PaymentMethod";
    payment_amount NUMERIC(14,4);
    return_sale_id UUID;
    return_status "SaleReturnStatus";
BEGIN
    SELECT "sale_id", "method", "amount"
      INTO payment_sale_id, payment_method, payment_amount
      FROM "payments"
     WHERE "organization_id" = NEW."organization_id"
       AND "id" = NEW."original_payment_id";

    SELECT "sale_id", "status"
      INTO return_sale_id, return_status
      FROM "sale_returns"
     WHERE "organization_id" = NEW."organization_id"
       AND "id" = NEW."sale_return_id";

    IF payment_sale_id IS NULL OR return_sale_id IS NULL THEN
        RAISE EXCEPTION 'refund references an unknown payment or return'
            USING ERRCODE = '23514';
    END IF;

    IF return_status <> 'PENDING_APPROVAL' THEN
        RAISE EXCEPTION 'refunds can only be recorded while a return is pending'
            USING ERRCODE = '23514';
    END IF;

    IF payment_sale_id <> NEW."sale_id" OR return_sale_id <> NEW."sale_id" THEN
        RAISE EXCEPTION 'refund does not belong to the same sale as the return'
            USING ERRCODE = '23514';
    END IF;

    IF NEW."method" <> payment_method THEN
        RAISE EXCEPTION 'refunds must use the original tender method'
            USING ERRCODE = '23514';
    END IF;

    IF NEW."amount" > payment_amount THEN
        RAISE EXCEPTION 'refund exceeds the original payment amount'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "refunds_validate"
    BEFORE INSERT ON "refunds"
    FOR EACH ROW
    EXECUTE FUNCTION "validate_refund_payment"();

-- A credit note belongs to the return's sale and is issued while the return is
-- still in its approval transaction.
CREATE FUNCTION "validate_credit_note_return"() RETURNS trigger AS $$
DECLARE
    return_sale_id UUID;
    return_status "SaleReturnStatus";
BEGIN
    SELECT "sale_id", "status"
      INTO return_sale_id, return_status
      FROM "sale_returns"
     WHERE "organization_id" = NEW."organization_id"
       AND "id" = NEW."sale_return_id";

    IF return_sale_id IS NULL OR return_sale_id <> NEW."sale_id" THEN
        RAISE EXCEPTION 'credit note does not belong to the return sale'
            USING ERRCODE = '23514';
    END IF;

    IF return_status <> 'PENDING_APPROVAL' THEN
        RAISE EXCEPTION 'credit notes can only be issued while a return is pending'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "credit_notes_validate"
    BEFORE INSERT ON "credit_notes"
    FOR EACH ROW
    EXECUTE FUNCTION "validate_credit_note_return"();

-- Totals and refunds are checked at commit, after every child row is visible.
CREATE FUNCTION "validate_sale_return_totals"() RETURNS trigger AS $$
DECLARE
    line_count INTEGER;
    line_subtotal NUMERIC(14,4);
    line_discount NUMERIC(14,4);
    line_tax NUMERIC(14,4);
    refund_total NUMERIC(14,4);
    current_status "SaleReturnStatus";
BEGIN
    SELECT "status"
      INTO current_status
      FROM "sale_returns"
     WHERE "organization_id" = NEW."organization_id"
       AND "id" = NEW."id";

    IF current_status IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT
        COUNT(*),
        COALESCE(SUM("net_amount"), 0),
        COALESCE(SUM("discount_amount"), 0),
        COALESCE(SUM("tax_amount"), 0)
      INTO line_count, line_subtotal, line_discount, line_tax
      FROM "sale_return_items"
     WHERE "organization_id" = NEW."organization_id"
       AND "sale_return_id" = NEW."id";

    IF line_count = 0 THEN
        RAISE EXCEPTION 'sale returns require at least one line item'
            USING ERRCODE = '23514';
    END IF;

    IF line_subtotal <> NEW."subtotal"
        OR line_discount <> NEW."discount_total"
        OR line_tax <> NEW."tax_total"
        OR NEW."total" <> NEW."subtotal" + NEW."tax_total" THEN
        RAISE EXCEPTION 'sale return totals do not match their line items'
            USING ERRCODE = '23514';
    END IF;

    IF current_status = 'COMPLETED' THEN
        IF NOT EXISTS (
            SELECT 1
              FROM "credit_notes"
             WHERE "organization_id" = NEW."organization_id"
               AND "sale_return_id" = NEW."id"
               AND "sale_id" = NEW."sale_id"
        ) THEN
            RAISE EXCEPTION 'completed returns require a credit note'
                USING ERRCODE = '23514';
        END IF;

        SELECT COALESCE(SUM("amount"), 0)
          INTO refund_total
          FROM "refunds"
         WHERE "organization_id" = NEW."organization_id"
           AND "sale_return_id" = NEW."id";

        IF refund_total <> NEW."total" THEN
            RAISE EXCEPTION 'refunds do not match the completed return total'
                USING ERRCODE = '23514';
        END IF;

        IF EXISTS (
            SELECT 1
              FROM "refunds" AS refund
              JOIN "payments" AS payment
                ON payment."organization_id" = refund."organization_id"
               AND payment."id" = refund."original_payment_id"
             WHERE refund."organization_id" = NEW."organization_id"
               AND refund."sale_id" = NEW."sale_id"
             GROUP BY refund."original_payment_id", payment."amount"
            HAVING SUM(refund."amount") > payment."amount"
        ) THEN
            RAISE EXCEPTION 'cumulative refunds exceed an original payment'
                USING ERRCODE = '23514';
        END IF;
    ELSE
        IF EXISTS (
            SELECT 1 FROM "refunds"
             WHERE "organization_id" = NEW."organization_id"
               AND "sale_return_id" = NEW."id"
        ) OR EXISTS (
            SELECT 1 FROM "credit_notes"
             WHERE "organization_id" = NEW."organization_id"
               AND "sale_return_id" = NEW."id"
        ) THEN
            RAISE EXCEPTION 'only completed returns may hold refunds or credit notes'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "sale_returns_totals_consistent"
    AFTER INSERT OR UPDATE ON "sale_returns"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW
    EXECUTE FUNCTION "validate_sale_return_totals"();

-- Pending and completed returns together can never exceed the sold quantity or
-- refund value of a sale line.
CREATE FUNCTION "validate_sale_return_quantities"() RETURNS trigger AS $$
DECLARE
    offending RECORD;
BEGIN
    SELECT
        item."sale_item_id",
        SUM(item."quantity") AS returned_quantity,
        SUM(item."gross_amount") AS returned_gross,
        SUM(item."discount_amount") AS returned_discount,
        SUM(item."net_amount") AS returned_net,
        SUM(item."tax_amount") AS returned_tax,
        SUM(item."line_total") AS returned_total,
        sale_item."quantity" AS sold_quantity,
        sale_item."gross_amount" AS sold_gross,
        sale_item."discount_amount" AS sold_discount,
        sale_item."net_amount" AS sold_net,
        sale_item."tax_amount" AS sold_tax,
        sale_item."line_total" AS sold_total
      INTO offending
      FROM "sale_return_items" AS item
      JOIN "sale_returns" AS ret
        ON ret."organization_id" = item."organization_id"
       AND ret."id" = item."sale_return_id"
      JOIN "sale_items" AS sale_item
        ON sale_item."organization_id" = item."organization_id"
       AND sale_item."id" = item."sale_item_id"
     WHERE ret."organization_id" = NEW."organization_id"
       AND ret."sale_id" = NEW."sale_id"
       AND ret."status" <> 'REJECTED'
     GROUP BY item."sale_item_id", sale_item."quantity", sale_item."gross_amount",
              sale_item."discount_amount", sale_item."net_amount", sale_item."tax_amount",
              sale_item."line_total"
    HAVING SUM(item."quantity") > sale_item."quantity"
        OR SUM(item."gross_amount") > sale_item."gross_amount"
        OR SUM(item."discount_amount") > sale_item."discount_amount"
        OR SUM(item."net_amount") > sale_item."net_amount"
        OR SUM(item."tax_amount") > sale_item."tax_amount"
        OR SUM(item."line_total") > sale_item."line_total"
     LIMIT 1;

    IF FOUND THEN
        RAISE EXCEPTION 'returns exceed the sold quantity or value of a sale line'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "sale_returns_quantities_consistent"
    AFTER INSERT OR UPDATE ON "sale_returns"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW
    EXECUTE FUNCTION "validate_sale_return_quantities"();

-- Financial fields are fixed at creation. Only the approval decision can move
-- a pending return to its terminal state.
CREATE FUNCTION "protect_sale_return_financials"() RETURNS trigger AS $$
BEGIN
    IF NEW."organization_id" <> OLD."organization_id"
        OR NEW."sale_id" <> OLD."sale_id"
        OR NEW."branch_id" <> OLD."branch_id"
        OR NEW."return_number" <> OLD."return_number"
        OR NEW."sequence" <> OLD."sequence"
        OR NEW."currency" <> OLD."currency"
        OR NEW."subtotal" <> OLD."subtotal"
        OR NEW."discount_total" <> OLD."discount_total"
        OR NEW."tax_total" <> OLD."tax_total"
        OR NEW."total" <> OLD."total"
        OR NEW."reason" <> OLD."reason"
        OR NEW."notes" IS DISTINCT FROM OLD."notes"
        OR NEW."idempotency_key" <> OLD."idempotency_key"
        OR NEW."request_hash" <> OLD."request_hash"
        OR NEW."requested_by_user_id" <> OLD."requested_by_user_id"
        OR NEW."created_at" <> OLD."created_at" THEN
        RAISE EXCEPTION 'sale return financial details are immutable'
            USING ERRCODE = '23514';
    END IF;

    IF OLD."status" <> 'PENDING_APPROVAL' THEN
        IF NEW."status" <> OLD."status"
            OR NEW."decided_by_user_id" IS DISTINCT FROM OLD."decided_by_user_id"
            OR NEW."decision_idempotency_key" IS DISTINCT FROM OLD."decision_idempotency_key"
            OR NEW."decision_request_hash" IS DISTINCT FROM OLD."decision_request_hash"
            OR NEW."completed_at" IS DISTINCT FROM OLD."completed_at"
            OR NEW."rejected_at" IS DISTINCT FROM OLD."rejected_at"
            OR NEW."rejection_reason" IS DISTINCT FROM OLD."rejection_reason" THEN
            RAISE EXCEPTION 'decided sale returns are final'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "sale_returns_financials_immutable"
    BEFORE UPDATE ON "sale_returns"
    FOR EACH ROW
    EXECUTE FUNCTION "protect_sale_return_financials"();

CREATE FUNCTION "prevent_sale_return_delete"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'sale returns are append-only; use a compensating return'
        USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "sale_returns_append_only"
    BEFORE DELETE ON "sale_returns"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_sale_return_delete"();

CREATE TRIGGER "sale_return_items_append_only"
    BEFORE UPDATE OR DELETE ON "sale_return_items"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_financial_child_mutation"();

CREATE TRIGGER "refunds_append_only"
    BEFORE UPDATE OR DELETE ON "refunds"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_financial_child_mutation"();

CREATE TRIGGER "credit_notes_append_only"
    BEFORE UPDATE OR DELETE ON "credit_notes"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_financial_child_mutation"();
