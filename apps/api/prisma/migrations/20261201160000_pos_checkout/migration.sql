-- POS checkout: customers, GST configuration, completed sales, split payments,
-- immutable invoices, and sale-linked stock movements.

-- CreateEnum
CREATE TYPE "SaleStatus" AS ENUM ('COMPLETED', 'VOIDED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'UPI', 'CARD');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('CAPTURED', 'FAILED');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('ISSUED', 'VOIDED');

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(32),
    "email" VARCHAR(254),
    "gstin" VARCHAR(32),
    "address" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_settings" (
    "organization_id" UUID NOT NULL,
    "legal_name" VARCHAR(200),
    "gstin" VARCHAR(32),
    "address" VARCHAR(500),
    "standard_rate_bps" INTEGER NOT NULL DEFAULT 1800,
    "reduced_rate_bps" INTEGER NOT NULL DEFAULT 500,
    "prices_include_tax" BOOLEAN NOT NULL DEFAULT false,
    "invoice_prefix" VARCHAR(16) NOT NULL DEFAULT 'INV',
    "last_invoice_number" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tax_settings_pkey" PRIMARY KEY ("organization_id")
);

-- CreateTable
CREATE TABLE "sales" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "customer_id" UUID,
    "status" "SaleStatus" NOT NULL DEFAULT 'COMPLETED',
    "currency" CHAR(3) NOT NULL,
    "subtotal" DECIMAL(14,4) NOT NULL,
    "discount_total" DECIMAL(14,4) NOT NULL,
    "tax_total" DECIMAL(14,4) NOT NULL,
    "total" DECIMAL(14,4) NOT NULL,
    "amount_paid" DECIMAL(14,4) NOT NULL,
    "change_due" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "prices_include_tax" BOOLEAN NOT NULL,
    "notes" VARCHAR(500),
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "completed_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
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
    "cost_price" DECIMAL(14,4) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'CAPTURED',
    "amount" DECIMAL(14,4) NOT NULL,
    "tendered_amount" DECIMAL(14,4),
    "change_amount" DECIMAL(14,4),
    "reference" VARCHAR(120),
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "invoice_number" VARCHAR(32) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'ISSUED',
    "currency" CHAR(3) NOT NULL,
    "snapshot" JSONB NOT NULL,
    "issued_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN "sale_id" UUID;

-- CreateIndex
CREATE INDEX "customers_organization_id_name_idx" ON "customers"("organization_id", "name");

-- CreateIndex
CREATE INDEX "customers_organization_id_phone_idx" ON "customers"("organization_id", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "customers_organization_id_id_key" ON "customers"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_organization_id_id_key" ON "sales"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_organization_id_idempotency_key_key" ON "sales"("organization_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "sales_organization_id_created_at_idx" ON "sales"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "sales_organization_id_branch_id_created_at_idx" ON "sales"("organization_id", "branch_id", "created_at");

-- CreateIndex
CREATE INDEX "sales_organization_id_customer_id_idx" ON "sales"("organization_id", "customer_id");

-- CreateIndex
CREATE INDEX "sale_items_organization_id_sale_id_idx" ON "sale_items"("organization_id", "sale_id");

-- CreateIndex
CREATE INDEX "sale_items_organization_id_product_id_idx" ON "sale_items"("organization_id", "product_id");

-- CreateIndex
CREATE INDEX "payments_organization_id_sale_id_idx" ON "payments"("organization_id", "sale_id");

-- CreateIndex
CREATE INDEX "payments_organization_id_created_at_idx" ON "payments"("organization_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_organization_id_sale_id_key" ON "invoices"("organization_id", "sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_organization_id_invoice_number_key" ON "invoices"("organization_id", "invoice_number");

-- CreateIndex
CREATE INDEX "invoices_organization_id_issued_at_idx" ON "invoices"("organization_id", "issued_at");

-- CreateIndex
CREATE INDEX "stock_movements_organization_id_sale_id_idx" ON "stock_movements"("organization_id", "sale_id");

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_settings" ADD CONSTRAINT "tax_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_organization_id_branch_id_fkey" FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_organization_id_sale_id_fkey" FOREIGN KEY ("organization_id", "sale_id") REFERENCES "sales"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_organization_id_sale_id_fkey" FOREIGN KEY ("organization_id", "sale_id") REFERENCES "sales"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_organization_id_sale_id_fkey" FOREIGN KEY ("organization_id", "sale_id") REFERENCES "sales"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Domain checks. These protect financial records even when a future writer
-- bypasses the service layer.
ALTER TABLE "customers"
    ADD CONSTRAINT "customers_name_check" CHECK (length(btrim("name")) >= 2),
    ADD CONSTRAINT "customers_email_check" CHECK ("email" IS NULL OR length(btrim("email")) >= 3);

ALTER TABLE "tax_settings"
    ADD CONSTRAINT "tax_settings_standard_rate_check" CHECK ("standard_rate_bps" BETWEEN 0 AND 10000),
    ADD CONSTRAINT "tax_settings_reduced_rate_check" CHECK ("reduced_rate_bps" BETWEEN 0 AND 10000),
    ADD CONSTRAINT "tax_settings_invoice_prefix_check" CHECK (length(btrim("invoice_prefix")) BETWEEN 1 AND 16),
    ADD CONSTRAINT "tax_settings_invoice_number_check" CHECK ("last_invoice_number" >= 0);

ALTER TABLE "sales"
    ADD CONSTRAINT "sales_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT "sales_subtotal_nonnegative_check" CHECK ("subtotal" >= 0),
    ADD CONSTRAINT "sales_discount_total_nonnegative_check" CHECK ("discount_total" >= 0),
    ADD CONSTRAINT "sales_tax_total_nonnegative_check" CHECK ("tax_total" >= 0),
    ADD CONSTRAINT "sales_total_nonnegative_check" CHECK ("total" >= 0),
    ADD CONSTRAINT "sales_total_check" CHECK ("total" = "subtotal" + "tax_total"),
    ADD CONSTRAINT "sales_amount_paid_check" CHECK ("amount_paid" = "total"),
    ADD CONSTRAINT "sales_change_due_nonnegative_check" CHECK ("change_due" >= 0),
    ADD CONSTRAINT "sales_idempotency_key_check" CHECK (length("idempotency_key") BETWEEN 8 AND 128),
    ADD CONSTRAINT "sales_request_hash_check" CHECK ("request_hash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "sale_items"
    ADD CONSTRAINT "sale_items_quantity_positive_check" CHECK ("quantity" > 0),
    ADD CONSTRAINT "sale_items_unit_price_nonnegative_check" CHECK ("unit_price" >= 0),
    ADD CONSTRAINT "sale_items_gross_nonnegative_check" CHECK ("gross_amount" >= 0),
    ADD CONSTRAINT "sale_items_discount_nonnegative_check" CHECK ("discount_amount" >= 0),
    ADD CONSTRAINT "sale_items_discount_cap_check" CHECK ("discount_amount" <= "gross_amount"),
    ADD CONSTRAINT "sale_items_net_nonnegative_check" CHECK ("net_amount" >= 0),
    ADD CONSTRAINT "sale_items_tax_rate_check" CHECK ("tax_rate_bps" BETWEEN 0 AND 10000),
    ADD CONSTRAINT "sale_items_tax_nonnegative_check" CHECK ("tax_amount" >= 0),
    ADD CONSTRAINT "sale_items_total_check" CHECK ("line_total" = "net_amount" + "tax_amount"),
    ADD CONSTRAINT "sale_items_total_nonnegative_check" CHECK ("line_total" >= 0),
    ADD CONSTRAINT "sale_items_cost_nonnegative_check" CHECK ("cost_price" >= 0);

ALTER TABLE "payments"
    ADD CONSTRAINT "payments_amount_positive_check" CHECK ("amount" > 0),
    ADD CONSTRAINT "payments_cash_tender_check" CHECK (
        ("method" = 'CASH'
            AND "tendered_amount" IS NOT NULL
            AND "change_amount" IS NOT NULL
            AND "tendered_amount" >= "amount"
            AND "change_amount" = "tendered_amount" - "amount")
        OR
        ("method" <> 'CASH'
            AND "tendered_amount" IS NULL
            AND "change_amount" IS NULL)
    );

ALTER TABLE "invoices"
    ADD CONSTRAINT "invoices_sequence_positive_check" CHECK ("sequence" > 0),
    ADD CONSTRAINT "invoices_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT "invoices_number_check" CHECK (length(btrim("invoice_number")) >= 3);

-- One GST configuration per organization. Existing tenants receive defaults;
-- new tenants are provisioned by the organization service.
INSERT INTO "tax_settings" ("organization_id", "legal_name", "invoice_prefix", "updated_at")
SELECT "id", "name", 'INV', CURRENT_TIMESTAMP
FROM "organizations"
ON CONFLICT ("organization_id") DO NOTHING;

-- Customer permissions for POS customer selection and quick creation.
INSERT INTO "permissions" ("id", "key", "description")
VALUES
    (gen_random_uuid(), 'customer:read', 'View and search customers'),
    (gen_random_uuid(), 'customer:manage', 'Create and update customers')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role."id", permission."id"
FROM "roles" AS role
JOIN "permissions" AS permission
  ON permission."key" IN ('customer:read', 'customer:manage')
WHERE role."key" IN ('owner', 'admin', 'manager', 'cashier')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

-- The sale row, its lines, its payments, and its invoice are written in one
-- transaction. A deferred trigger verifies the arithmetic at commit time when
-- every child row is visible.
CREATE FUNCTION "validate_sale_totals"() RETURNS trigger AS $$
DECLARE
    line_count INTEGER;
    line_subtotal NUMERIC(14,4);
    line_tax NUMERIC(14,4);
    payment_total NUMERIC(14,4);
    change_total NUMERIC(14,4);
BEGIN
    SELECT
        COUNT(*),
        COALESCE(SUM("net_amount"), 0),
        COALESCE(SUM("tax_amount"), 0)
    INTO line_count, line_subtotal, line_tax
    FROM "sale_items"
    WHERE "organization_id" = NEW."organization_id"
      AND "sale_id" = NEW."id";

    IF line_count = 0 THEN
        RAISE EXCEPTION 'completed sales require at least one line item'
            USING ERRCODE = '23514';
    END IF;

    IF line_subtotal <> NEW."subtotal"
        OR line_tax <> NEW."tax_total"
        OR NEW."total" <> NEW."subtotal" + NEW."tax_total" THEN
        RAISE EXCEPTION 'sale totals do not match their line items'
            USING ERRCODE = '23514';
    END IF;

    SELECT
        COALESCE(SUM("amount"), 0),
        COALESCE(SUM("change_amount"), 0)
    INTO payment_total, change_total
    FROM "payments"
    WHERE "organization_id" = NEW."organization_id"
      AND "sale_id" = NEW."id"
      AND "status" = 'CAPTURED';

    IF payment_total <> NEW."total" OR NEW."amount_paid" <> NEW."total" THEN
        RAISE EXCEPTION 'captured payments do not match the sale total'
            USING ERRCODE = '23514';
    END IF;

    IF change_total <> NEW."change_due" THEN
        RAISE EXCEPTION 'sale change does not match captured cash tenders'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "sales_totals_consistent"
    AFTER INSERT OR UPDATE ON "sales"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW
    EXECUTE FUNCTION "validate_sale_totals"();

-- Completed sale financial fields are fixed. Status transitions for future
-- returns and voids remain possible, but totals and payment amounts cannot be
-- rewritten in place.
CREATE FUNCTION "protect_sale_financials"() RETURNS trigger AS $$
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

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "sales_financials_immutable"
    BEFORE UPDATE ON "sales"
    FOR EACH ROW
    EXECUTE FUNCTION "protect_sale_financials"();

CREATE FUNCTION "prevent_sale_delete"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'sales are append-only; use a return, void, or credit note'
        USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "sales_append_only"
    BEFORE DELETE ON "sales"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_sale_delete"();

-- Lines, payments, and invoices are immutable source documents. Corrections
-- use compensating records in later phases.
CREATE FUNCTION "prevent_financial_child_mutation"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION '% are append-only', TG_TABLE_NAME
        USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "sale_items_append_only"
    BEFORE UPDATE OR DELETE ON "sale_items"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_financial_child_mutation"();

CREATE TRIGGER "payments_append_only"
    BEFORE UPDATE OR DELETE ON "payments"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_financial_child_mutation"();

CREATE TRIGGER "invoices_append_only"
    BEFORE UPDATE OR DELETE ON "invoices"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_financial_child_mutation"();
