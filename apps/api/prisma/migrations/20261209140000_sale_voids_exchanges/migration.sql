-- CreateEnum
CREATE TYPE "SaleVoidReason" AS ENUM ('CUSTOMER_REQUEST', 'PRICING_ERROR', 'PAYMENT_ERROR', 'DUPLICATE', 'OTHER');

-- CreateEnum
CREATE TYPE "ExchangeSettlementType" AS ENUM ('CUSTOMER_PAYS', 'STORE_REFUNDS', 'EVEN');

-- AlterTable
ALTER TABLE "refunds" ADD COLUMN     "sale_void_id" UUID,
ALTER COLUMN "sale_return_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "sale_void_id" UUID;

-- AlterTable
ALTER TABLE "tax_settings" ADD COLUMN     "last_exchange_number" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "last_void_number" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "sale_voids" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "void_number" VARCHAR(32) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "subtotal" DECIMAL(14,4) NOT NULL,
    "discount_total" DECIMAL(14,4) NOT NULL,
    "tax_total" DECIMAL(14,4) NOT NULL,
    "total" DECIMAL(14,4) NOT NULL,
    "reason" "SaleVoidReason" NOT NULL,
    "notes" VARCHAR(500),
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "voided_by_user_id" UUID NOT NULL,
    "completed_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_voids_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_exchanges" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "original_sale_id" UUID NOT NULL,
    "replacement_sale_id" UUID NOT NULL,
    "sale_return_id" UUID NOT NULL,
    "exchange_number" VARCHAR(32) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "return_total" DECIMAL(14,4) NOT NULL,
    "replacement_total" DECIMAL(14,4) NOT NULL,
    "customer_payment_total" DECIMAL(14,4) NOT NULL,
    "store_refund_total" DECIMAL(14,4) NOT NULL,
    "settlement_type" "ExchangeSettlementType" NOT NULL,
    "reason" "SaleReturnReason" NOT NULL,
    "notes" VARCHAR(500),
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "completed_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_exchanges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sale_voids_organization_id_created_at_idx" ON "sale_voids"("organization_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "sale_voids_organization_id_id_key" ON "sale_voids"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_voids_organization_id_sale_id_key" ON "sale_voids"("organization_id", "sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_voids_organization_id_void_number_key" ON "sale_voids"("organization_id", "void_number");

-- CreateIndex
CREATE UNIQUE INDEX "sale_voids_organization_id_idempotency_key_key" ON "sale_voids"("organization_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "sale_exchanges_organization_id_original_sale_id_idx" ON "sale_exchanges"("organization_id", "original_sale_id");

-- CreateIndex
CREATE INDEX "sale_exchanges_organization_id_created_at_idx" ON "sale_exchanges"("organization_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "sale_exchanges_organization_id_id_key" ON "sale_exchanges"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_exchanges_organization_id_exchange_number_key" ON "sale_exchanges"("organization_id", "exchange_number");

-- CreateIndex
CREATE UNIQUE INDEX "sale_exchanges_organization_id_idempotency_key_key" ON "sale_exchanges"("organization_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "sale_exchanges_organization_id_sale_return_id_key" ON "sale_exchanges"("organization_id", "sale_return_id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_exchanges_organization_id_replacement_sale_id_key" ON "sale_exchanges"("organization_id", "replacement_sale_id");

-- CreateIndex
CREATE INDEX "refunds_organization_id_sale_void_id_idx" ON "refunds"("organization_id", "sale_void_id");

-- CreateIndex
CREATE INDEX "stock_movements_organization_id_sale_void_id_idx" ON "stock_movements"("organization_id", "sale_void_id");

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_sale_void_id_fkey" FOREIGN KEY ("sale_void_id") REFERENCES "sale_voids"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_organization_id_sale_void_id_fkey" FOREIGN KEY ("organization_id", "sale_void_id") REFERENCES "sale_voids"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_voids" ADD CONSTRAINT "sale_voids_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_voids" ADD CONSTRAINT "sale_voids_organization_id_sale_id_fkey" FOREIGN KEY ("organization_id", "sale_id") REFERENCES "sales"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_voids" ADD CONSTRAINT "sale_voids_organization_id_branch_id_fkey" FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_voids" ADD CONSTRAINT "sale_voids_voided_by_user_id_fkey" FOREIGN KEY ("voided_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_exchanges" ADD CONSTRAINT "sale_exchanges_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_exchanges" ADD CONSTRAINT "sale_exchanges_organization_id_original_sale_id_fkey" FOREIGN KEY ("organization_id", "original_sale_id") REFERENCES "sales"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_exchanges" ADD CONSTRAINT "sale_exchanges_organization_id_replacement_sale_id_fkey" FOREIGN KEY ("organization_id", "replacement_sale_id") REFERENCES "sales"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_exchanges" ADD CONSTRAINT "sale_exchanges_organization_id_sale_return_id_fkey" FOREIGN KEY ("organization_id", "sale_return_id") REFERENCES "sale_returns"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_exchanges" ADD CONSTRAINT "sale_exchanges_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A refund now belongs to exactly one document: a return or a void.
ALTER TABLE "refunds"
    ADD CONSTRAINT "refunds_document_check"
    CHECK (num_nonnulls("sale_return_id", "sale_void_id") = 1);

ALTER TABLE "tax_settings"
    ADD CONSTRAINT "tax_settings_void_number_check" CHECK ("last_void_number" >= 0),
    ADD CONSTRAINT "tax_settings_exchange_number_check" CHECK ("last_exchange_number" >= 0);

ALTER TABLE "sale_voids"
    ADD CONSTRAINT "sale_voids_sequence_positive_check" CHECK ("sequence" > 0),
    ADD CONSTRAINT "sale_voids_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT "sale_voids_number_check" CHECK (length(btrim("void_number")) >= 3),
    ADD CONSTRAINT "sale_voids_amounts_nonnegative_check" CHECK (
        "subtotal" >= 0 AND "discount_total" >= 0 AND "tax_total" >= 0 AND "total" >= 0
    ),
    ADD CONSTRAINT "sale_voids_total_check" CHECK ("total" = "subtotal" + "tax_total"),
    ADD CONSTRAINT "sale_voids_idempotency_key_check" CHECK (
        length("idempotency_key") BETWEEN 8 AND 128
    ),
    ADD CONSTRAINT "sale_voids_request_hash_check" CHECK ("request_hash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "sale_exchanges"
    ADD CONSTRAINT "sale_exchanges_sequence_positive_check" CHECK ("sequence" > 0),
    ADD CONSTRAINT "sale_exchanges_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT "sale_exchanges_number_check" CHECK (length(btrim("exchange_number")) >= 3),
    ADD CONSTRAINT "sale_exchanges_amounts_nonnegative_check" CHECK (
        "return_total" >= 0 AND "replacement_total" >= 0
        AND "customer_payment_total" >= 0 AND "store_refund_total" >= 0
    ),
    ADD CONSTRAINT "sale_exchanges_settlement_check" CHECK (
        "replacement_total" - "return_total"
            = "customer_payment_total" - "store_refund_total"
        AND (
            ("settlement_type" = 'CUSTOMER_PAYS' AND "customer_payment_total" > 0 AND "store_refund_total" = 0)
            OR ("settlement_type" = 'STORE_REFUNDS' AND "store_refund_total" > 0 AND "customer_payment_total" = 0)
            OR ("settlement_type" = 'EVEN' AND "customer_payment_total" = 0 AND "store_refund_total" = 0)
        )
    ),
    ADD CONSTRAINT "sale_exchanges_idempotency_key_check" CHECK (
        length("idempotency_key") BETWEEN 8 AND 128
    ),
    ADD CONSTRAINT "sale_exchanges_request_hash_check" CHECK ("request_hash" ~ '^[0-9a-f]{64}$');

-- Refunds must target an approved return or a void in its original sale,
-- using the original tender method.
CREATE OR REPLACE FUNCTION "validate_refund_payment"() RETURNS trigger AS $$
DECLARE
    payment_sale_id UUID;
    payment_method "PaymentMethod";
    payment_amount NUMERIC(14,4);
    return_sale_id UUID;
    return_status "SaleReturnStatus";
    void_sale_id UUID;
    void_sale_status "SaleStatus";
BEGIN
    SELECT "sale_id", "method", "amount"
      INTO payment_sale_id, payment_method, payment_amount
      FROM "payments"
     WHERE "organization_id" = NEW."organization_id"
       AND "id" = NEW."original_payment_id";

    IF payment_sale_id IS NULL THEN
        RAISE EXCEPTION 'refund references an unknown payment'
            USING ERRCODE = '23514';
    END IF;

    IF NEW."sale_return_id" IS NOT NULL AND NEW."sale_void_id" IS NOT NULL THEN
        RAISE EXCEPTION 'a refund must belong to exactly one return or void'
            USING ERRCODE = '23514';
    ELSIF NEW."sale_return_id" IS NOT NULL THEN
        SELECT "sale_id", "status"
          INTO return_sale_id, return_status
          FROM "sale_returns"
         WHERE "organization_id" = NEW."organization_id"
           AND "id" = NEW."sale_return_id";

        IF return_sale_id IS NULL THEN
            RAISE EXCEPTION 'refund references an unknown return'
                USING ERRCODE = '23514';
        END IF;

        IF return_status <> 'PENDING_APPROVAL' THEN
            RAISE EXCEPTION 'refunds can only be recorded while a return is pending'
                USING ERRCODE = '23514';
        END IF;

        IF return_sale_id <> NEW."sale_id" THEN
            RAISE EXCEPTION 'refund does not belong to the same sale as the return'
                USING ERRCODE = '23514';
        END IF;
    ELSIF NEW."sale_void_id" IS NOT NULL THEN
        SELECT "sale_id"
          INTO void_sale_id
          FROM "sale_voids"
         WHERE "organization_id" = NEW."organization_id"
           AND "id" = NEW."sale_void_id";

        IF void_sale_id IS NULL OR void_sale_id <> NEW."sale_id" THEN
            RAISE EXCEPTION 'refund does not belong to the same sale as the void'
                USING ERRCODE = '23514';
        END IF;

        SELECT "status"
          INTO void_sale_status
          FROM "sales"
         WHERE "organization_id" = NEW."organization_id"
           AND "id" = NEW."sale_id";

        IF void_sale_status IS DISTINCT FROM 'COMPLETED' THEN
            RAISE EXCEPTION 'void refunds must be recorded before the sale is voided'
                USING ERRCODE = '23514';
        END IF;
    ELSE
        RAISE EXCEPTION 'a refund must belong to a return or a void'
            USING ERRCODE = '23514';
    END IF;

    IF payment_sale_id <> NEW."sale_id" THEN
        RAISE EXCEPTION 'refund does not belong to the payment sale'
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

-- A void must reverse the whole sale, exactly once. The status changes and
-- compensating records are checked at commit, after all of them are visible.
CREATE FUNCTION "validate_sale_void_totals"() RETURNS trigger AS $$
DECLARE
    sale_row RECORD;
    invoice_status "InvoiceStatus";
    refund_total NUMERIC(14,4);
BEGIN
    SELECT "status", "subtotal", "discount_total", "tax_total", "total", "currency"
      INTO sale_row
      FROM "sales"
     WHERE "organization_id" = NEW."organization_id"
       AND "id" = NEW."sale_id";

    IF NOT FOUND THEN
        RAISE EXCEPTION 'void does not reference a known sale'
            USING ERRCODE = '23514';
    END IF;

    IF sale_row."subtotal" <> NEW."subtotal"
        OR sale_row."discount_total" <> NEW."discount_total"
        OR sale_row."tax_total" <> NEW."tax_total"
        OR sale_row."total" <> NEW."total"
        OR sale_row."currency" <> NEW."currency" THEN
        RAISE EXCEPTION 'void totals do not match the original sale'
            USING ERRCODE = '23514';
    END IF;

    IF sale_row."status" <> 'VOIDED' THEN
        RAISE EXCEPTION 'a void requires the sale status to be VOIDED'
            USING ERRCODE = '23514';
    END IF;

    SELECT "status"
      INTO invoice_status
      FROM "invoices"
     WHERE "organization_id" = NEW."organization_id"
       AND "sale_id" = NEW."sale_id";

    IF invoice_status IS DISTINCT FROM 'VOIDED' THEN
        RAISE EXCEPTION 'a void requires the invoice status to be VOIDED'
            USING ERRCODE = '23514';
    END IF;

    SELECT COALESCE(SUM("amount"), 0)
      INTO refund_total
      FROM "refunds"
     WHERE "organization_id" = NEW."organization_id"
       AND "sale_void_id" = NEW."id";

    IF refund_total <> NEW."total" THEN
        RAISE EXCEPTION 'void refunds do not match the sale total'
            USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
        SELECT 1
          FROM "sale_items" AS item
          LEFT JOIN (
              SELECT "product_id", SUM("quantity_delta") AS "quantity"
                FROM "stock_movements"
               WHERE "organization_id" = NEW."organization_id"
                 AND "sale_void_id" = NEW."id"
               GROUP BY "product_id"
          ) AS movement
            ON movement."product_id" = item."product_id"
         WHERE item."organization_id" = NEW."organization_id"
           AND item."sale_id" = NEW."sale_id"
           AND movement."quantity" IS DISTINCT FROM item."quantity"
    ) THEN
        RAISE EXCEPTION 'void stock movements must restore every sold quantity'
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

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "sale_voids_totals_consistent"
    AFTER INSERT ON "sale_voids"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW
    EXECUTE FUNCTION "validate_sale_void_totals"();

-- An exchange links a completed return to a replacement sale. Its net
-- settlement must reconcile the two documents at commit time.
CREATE FUNCTION "validate_sale_exchange"() RETURNS trigger AS $$
DECLARE
    return_row RECORD;
    replacement_row RECORD;
BEGIN
    SELECT "status", "sale_id", "total", "currency"
      INTO return_row
      FROM "sale_returns"
     WHERE "organization_id" = NEW."organization_id"
       AND "id" = NEW."sale_return_id";

    IF NOT FOUND THEN
        RAISE EXCEPTION 'exchange references an unknown return'
            USING ERRCODE = '23514';
    END IF;

    IF return_row."status" <> 'COMPLETED' THEN
        RAISE EXCEPTION 'exchange returns must be completed'
            USING ERRCODE = '23514';
    END IF;

    IF return_row."sale_id" <> NEW."original_sale_id" THEN
        RAISE EXCEPTION 'exchange return does not belong to the original sale'
            USING ERRCODE = '23514';
    END IF;

    IF return_row."total" <> NEW."return_total" OR return_row."currency" <> NEW."currency" THEN
        RAISE EXCEPTION 'exchange return totals do not match'
            USING ERRCODE = '23514';
    END IF;

    SELECT "status", "total", "currency"
      INTO replacement_row
      FROM "sales"
     WHERE "organization_id" = NEW."organization_id"
       AND "id" = NEW."replacement_sale_id";

    IF NOT FOUND THEN
        RAISE EXCEPTION 'exchange references an unknown replacement sale'
            USING ERRCODE = '23514';
    END IF;

    IF replacement_row."status" <> 'COMPLETED' THEN
        RAISE EXCEPTION 'exchange replacement sales must be completed'
            USING ERRCODE = '23514';
    END IF;

    IF replacement_row."total" <> NEW."replacement_total"
        OR replacement_row."currency" <> NEW."currency" THEN
        RAISE EXCEPTION 'exchange replacement totals do not match'
            USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
        SELECT 1
          FROM "invoices"
         WHERE "organization_id" = NEW."organization_id"
           AND "sale_id" = NEW."replacement_sale_id"
           AND "status" = 'ISSUED'
    ) THEN
        RAISE EXCEPTION 'exchange replacement sale requires an issued invoice'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "sale_exchanges_consistent"
    AFTER INSERT ON "sale_exchanges"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW
    EXECUTE FUNCTION "validate_sale_exchange"();

-- Completed sale financial fields are fixed. The only legal status change is
-- COMPLETED -> VOIDED, and it must already have a matching void document.
CREATE OR REPLACE FUNCTION "protect_sale_financials"() RETURNS trigger AS $$
BEGIN
    IF NEW."organization_id" <> OLD."organization_id"
        OR NEW."branch_id" <> OLD."branch_id"
        OR NEW."customer_id" IS DISTINCT FROM OLD."customer_id"
        OR NEW."currency" <> OLD."currency"
        OR NEW."subtotal" <> OLD."subtotal"
        OR NEW."discount_total" <> OLD."discount_total"
        OR NEW."tax_total" <> OLD."tax_total"
        OR NEW."total" <> OLD."total"
        OR NEW."amount_paid" <> OLD."amount_paid"
        OR NEW."change_due" <> OLD."change_due"
        OR NEW."prices_include_tax" <> OLD."prices_include_tax"
        OR NEW."idempotency_key" <> OLD."idempotency_key"
        OR NEW."request_hash" <> OLD."request_hash"
        OR NEW."created_by_user_id" <> OLD."created_by_user_id"
        OR NEW."completed_at" <> OLD."completed_at" THEN
        RAISE EXCEPTION 'completed sale financial details are immutable'
            USING ERRCODE = '23514';
    END IF;

    IF NEW."status" <> OLD."status" THEN
        IF NOT (OLD."status" = 'COMPLETED' AND NEW."status" = 'VOIDED') THEN
            RAISE EXCEPTION 'sales may only transition from COMPLETED to VOIDED'
                USING ERRCODE = '23514';
        END IF;

        IF NOT EXISTS (
            SELECT 1
              FROM "sale_voids"
             WHERE "organization_id" = NEW."organization_id"
               AND "sale_id" = NEW."id"
        ) THEN
            RAISE EXCEPTION 'a sale can only be voided through a sale void document'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Invoices stay append-only, except that a sale void may mark the invoice
-- VOIDED. No other invoice header field can change.
CREATE OR REPLACE FUNCTION "protect_invoice_mutation"() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'invoices are append-only'
            USING ERRCODE = '23514';
    END IF;

    IF NEW."id" <> OLD."id"
        OR NEW."organization_id" <> OLD."organization_id"
        OR NEW."sale_id" <> OLD."sale_id"
        OR NEW."invoice_number" <> OLD."invoice_number"
        OR NEW."sequence" <> OLD."sequence"
        OR NEW."currency" <> OLD."currency"
        OR NEW."snapshot" IS DISTINCT FROM OLD."snapshot"
        OR NEW."issued_at" <> OLD."issued_at"
        OR NEW."created_at" <> OLD."created_at" THEN
        RAISE EXCEPTION 'invoices are append-only'
            USING ERRCODE = '23514';
    END IF;

    IF NEW."status" <> OLD."status" THEN
        IF NOT (OLD."status" = 'ISSUED' AND NEW."status" = 'VOIDED') THEN
            RAISE EXCEPTION 'invoices may only transition from ISSUED to VOIDED'
                USING ERRCODE = '23514';
        END IF;

        IF NOT EXISTS (
            SELECT 1
              FROM "sale_voids"
             WHERE "organization_id" = OLD."organization_id"
               AND "sale_id" = OLD."sale_id"
        ) THEN
            RAISE EXCEPTION 'an invoice can only be voided through a sale void document'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER "invoices_append_only" ON "invoices";

CREATE TRIGGER "invoices_financials_immutable"
    BEFORE UPDATE OR DELETE ON "invoices"
    FOR EACH ROW
    EXECUTE FUNCTION "protect_invoice_mutation"();

CREATE TRIGGER "sale_voids_append_only"
    BEFORE UPDATE OR DELETE ON "sale_voids"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_financial_child_mutation"();

CREATE TRIGGER "sale_exchanges_append_only"
    BEFORE UPDATE OR DELETE ON "sale_exchanges"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_financial_child_mutation"();
