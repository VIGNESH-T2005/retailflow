-- CreateEnum
CREATE TYPE "SupplierStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PurchaseReturnReason" AS ENUM ('DAMAGED', 'EXPIRED', 'WRONG_ITEM', 'EXCESS', 'QUALITY', 'OTHER');

-- AlterEnum
ALTER TYPE "StockAdjustmentReason" ADD VALUE 'PURCHASE_RETURN';

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "purchase_receipt_id" UUID,
ADD COLUMN     "purchase_return_id" UUID;

-- AlterTable
ALTER TABLE "tax_settings" ALTER COLUMN "updated_at" DROP DEFAULT;

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "name_key" VARCHAR(120) NOT NULL,
    "contact_name" VARCHAR(120),
    "phone" VARCHAR(32),
    "email" VARCHAR(254),
    "gstin" VARCHAR(32),
    "address" VARCHAR(500),
    "payment_terms_days" INTEGER NOT NULL DEFAULT 30,
    "notes" VARCHAR(500),
    "status" "SupplierStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_sequences" (
    "organization_id" UUID NOT NULL,
    "last_order_number" INTEGER NOT NULL DEFAULT 0,
    "last_receipt_number" INTEGER NOT NULL DEFAULT 0,
    "last_return_number" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchase_sequences_pkey" PRIMARY KEY ("organization_id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "order_number" VARCHAR(32) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "currency" CHAR(3) NOT NULL,
    "subtotal" DECIMAL(14,4) NOT NULL,
    "tax_total" DECIMAL(14,4) NOT NULL,
    "total" DECIMAL(14,4) NOT NULL,
    "expected_date" DATE,
    "notes" VARCHAR(500),
    "created_by_user_id" UUID NOT NULL,
    "ordered_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "purchase_order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "sku" VARCHAR(64) NOT NULL,
    "unit" "ProductUnit" NOT NULL,
    "quantity_ordered" DECIMAL(14,3) NOT NULL,
    "quantity_received" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "quantity_returned" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "unit_cost" DECIMAL(14,4) NOT NULL,
    "tax_category" "TaxCategory" NOT NULL,
    "tax_rate_bps" INTEGER NOT NULL,
    "tax_amount" DECIMAL(14,4) NOT NULL,
    "line_total" DECIMAL(14,4) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_receipts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "purchase_order_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "receipt_number" VARCHAR(32) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "note" VARCHAR(500),
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "received_by_user_id" UUID NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_receipt_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "purchase_receipt_id" UUID NOT NULL,
    "purchase_order_item_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit_cost" DECIMAL(14,4) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_receipt_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_invoices" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "purchase_order_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "supplier_invoice_number" VARCHAR(64) NOT NULL,
    "invoice_date" DATE NOT NULL,
    "due_date" DATE,
    "currency" CHAR(3) NOT NULL,
    "subtotal" DECIMAL(14,4) NOT NULL,
    "tax_total" DECIMAL(14,4) NOT NULL,
    "total" DECIMAL(14,4) NOT NULL,
    "notes" VARCHAR(500),
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_invoice_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "supplier_invoice_id" UUID NOT NULL,
    "purchase_order_item_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit_cost" DECIMAL(14,4) NOT NULL,
    "tax_rate_bps" INTEGER NOT NULL,
    "tax_amount" DECIMAL(14,4) NOT NULL,
    "line_total" DECIMAL(14,4) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_returns" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "purchase_order_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "return_number" VARCHAR(32) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "reason" "PurchaseReturnReason" NOT NULL,
    "note" VARCHAR(500),
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "returned_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_return_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "purchase_return_id" UUID NOT NULL,
    "purchase_order_item_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit_cost" DECIMAL(14,4) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_return_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "suppliers_organization_id_status_idx" ON "suppliers"("organization_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_organization_id_name_key_key" ON "suppliers"("organization_id", "name_key");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_organization_id_id_key" ON "suppliers"("organization_id", "id");

-- CreateIndex
CREATE INDEX "purchase_orders_organization_id_status_created_at_idx" ON "purchase_orders"("organization_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "purchase_orders_organization_id_supplier_id_created_at_idx" ON "purchase_orders"("organization_id", "supplier_id", "created_at");

-- CreateIndex
CREATE INDEX "purchase_orders_organization_id_branch_id_created_at_idx" ON "purchase_orders"("organization_id", "branch_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_organization_id_order_number_key" ON "purchase_orders"("organization_id", "order_number");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_organization_id_id_key" ON "purchase_orders"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_organization_id_id_supplier_id_key" ON "purchase_orders"("organization_id", "id", "supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_organization_id_id_supplier_id_branch_id_key" ON "purchase_orders"("organization_id", "id", "supplier_id", "branch_id");

-- CreateIndex
CREATE INDEX "purchase_order_items_organization_id_product_id_idx" ON "purchase_order_items"("organization_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_items_organization_id_id_key" ON "purchase_order_items"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_items_organization_id_purchase_order_id_id_key" ON "purchase_order_items"("organization_id", "purchase_order_id", "id");

-- CreateIndex
CREATE INDEX "purchase_receipts_organization_id_purchase_order_id_receive_idx" ON "purchase_receipts"("organization_id", "purchase_order_id", "received_at");

-- CreateIndex
CREATE INDEX "purchase_receipts_organization_id_received_at_idx" ON "purchase_receipts"("organization_id", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipts_organization_id_idempotency_key_key" ON "purchase_receipts"("organization_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipts_organization_id_id_key" ON "purchase_receipts"("organization_id", "id");

-- CreateIndex
CREATE INDEX "purchase_receipt_items_organization_id_purchase_order_item__idx" ON "purchase_receipt_items"("organization_id", "purchase_order_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipt_items_organization_id_purchase_receipt_id__key" ON "purchase_receipt_items"("organization_id", "purchase_receipt_id", "purchase_order_item_id");

-- CreateIndex
CREATE INDEX "supplier_invoices_organization_id_purchase_order_id_created_idx" ON "supplier_invoices"("organization_id", "purchase_order_id", "created_at");

-- CreateIndex
CREATE INDEX "supplier_invoices_organization_id_created_at_idx" ON "supplier_invoices"("organization_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_invoices_organization_id_supplier_id_supplier_invo_key" ON "supplier_invoices"("organization_id", "supplier_id", "supplier_invoice_number");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_invoices_organization_id_id_key" ON "supplier_invoices"("organization_id", "id");

-- CreateIndex
CREATE INDEX "supplier_invoice_items_organization_id_purchase_order_item__idx" ON "supplier_invoice_items"("organization_id", "purchase_order_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_invoice_items_organization_id_supplier_invoice_id__key" ON "supplier_invoice_items"("organization_id", "supplier_invoice_id", "purchase_order_item_id");

-- CreateIndex
CREATE INDEX "purchase_returns_organization_id_purchase_order_id_returned_idx" ON "purchase_returns"("organization_id", "purchase_order_id", "returned_at");

-- CreateIndex
CREATE INDEX "purchase_returns_organization_id_returned_at_idx" ON "purchase_returns"("organization_id", "returned_at");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_returns_organization_id_idempotency_key_key" ON "purchase_returns"("organization_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_returns_organization_id_id_key" ON "purchase_returns"("organization_id", "id");

-- CreateIndex
CREATE INDEX "purchase_return_items_organization_id_purchase_order_item_i_idx" ON "purchase_return_items"("organization_id", "purchase_order_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_return_items_organization_id_purchase_return_id_pu_key" ON "purchase_return_items"("organization_id", "purchase_return_id", "purchase_order_item_id");

-- CreateIndex
CREATE INDEX "stock_movements_organization_id_purchase_receipt_id_idx" ON "stock_movements"("organization_id", "purchase_receipt_id");

-- CreateIndex
CREATE INDEX "stock_movements_organization_id_purchase_return_id_idx" ON "stock_movements"("organization_id", "purchase_return_id");

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_purchase_receipt_id_fkey" FOREIGN KEY ("purchase_receipt_id") REFERENCES "purchase_receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_purchase_return_id_fkey" FOREIGN KEY ("purchase_return_id") REFERENCES "purchase_returns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_sequences" ADD CONSTRAINT "purchase_sequences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_organization_id_branch_id_fkey" FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_organization_id_supplier_id_fkey" FOREIGN KEY ("organization_id", "supplier_id") REFERENCES "suppliers"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_organization_id_purchase_order_id_fkey" FOREIGN KEY ("organization_id", "purchase_order_id") REFERENCES "purchase_orders"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_organization_id_purchase_order_id_suppli_fkey" FOREIGN KEY ("organization_id", "purchase_order_id", "supplier_id", "branch_id") REFERENCES "purchase_orders"("organization_id", "id", "supplier_id", "branch_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_organization_id_supplier_id_fkey" FOREIGN KEY ("organization_id", "supplier_id") REFERENCES "suppliers"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_organization_id_branch_id_fkey" FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_received_by_user_id_fkey" FOREIGN KEY ("received_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_items" ADD CONSTRAINT "purchase_receipt_items_organization_id_purchase_receipt_id_fkey" FOREIGN KEY ("organization_id", "purchase_receipt_id") REFERENCES "purchase_receipts"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_items" ADD CONSTRAINT "purchase_receipt_items_purchase_order_item_id_fkey" FOREIGN KEY ("purchase_order_item_id") REFERENCES "purchase_order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_items" ADD CONSTRAINT "purchase_receipt_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_organization_id_purchase_order_id_suppli_fkey" FOREIGN KEY ("organization_id", "purchase_order_id", "supplier_id") REFERENCES "purchase_orders"("organization_id", "id", "supplier_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_organization_id_supplier_id_fkey" FOREIGN KEY ("organization_id", "supplier_id") REFERENCES "suppliers"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoice_items" ADD CONSTRAINT "supplier_invoice_items_organization_id_supplier_invoice_id_fkey" FOREIGN KEY ("organization_id", "supplier_invoice_id") REFERENCES "supplier_invoices"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoice_items" ADD CONSTRAINT "supplier_invoice_items_purchase_order_item_id_fkey" FOREIGN KEY ("purchase_order_item_id") REFERENCES "purchase_order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoice_items" ADD CONSTRAINT "supplier_invoice_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_organization_id_purchase_order_id_supplie_fkey" FOREIGN KEY ("organization_id", "purchase_order_id", "supplier_id", "branch_id") REFERENCES "purchase_orders"("organization_id", "id", "supplier_id", "branch_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_organization_id_supplier_id_fkey" FOREIGN KEY ("organization_id", "supplier_id") REFERENCES "suppliers"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_organization_id_branch_id_fkey" FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_organization_id_purchase_return_id_fkey" FOREIGN KEY ("organization_id", "purchase_return_id") REFERENCES "purchase_returns"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_purchase_order_item_id_fkey" FOREIGN KEY ("purchase_order_item_id") REFERENCES "purchase_order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Purchase domain checks. Financial and stock-driving rows are protected even
-- when a future writer bypasses the service layer.
ALTER TABLE "suppliers"
    ADD CONSTRAINT "suppliers_name_check" CHECK (length(btrim("name")) >= 2),
    ADD CONSTRAINT "suppliers_name_key_check" CHECK ("name_key" = lower(btrim("name"))),
    ADD CONSTRAINT "suppliers_payment_terms_check" CHECK ("payment_terms_days" BETWEEN 0 AND 365),
    ADD CONSTRAINT "suppliers_email_check" CHECK ("email" IS NULL OR length(btrim("email")) >= 3);

ALTER TABLE "purchase_sequences"
    ADD CONSTRAINT "purchase_sequences_nonnegative_check" CHECK (
        "last_order_number" >= 0
        AND "last_receipt_number" >= 0
        AND "last_return_number" >= 0
    );

ALTER TABLE "purchase_orders"
    ADD CONSTRAINT "purchase_orders_order_number_check" CHECK (length(btrim("order_number")) BETWEEN 3 AND 32),
    ADD CONSTRAINT "purchase_orders_sequence_positive_check" CHECK ("sequence" > 0),
    ADD CONSTRAINT "purchase_orders_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT "purchase_orders_subtotal_nonnegative_check" CHECK ("subtotal" >= 0),
    ADD CONSTRAINT "purchase_orders_tax_nonnegative_check" CHECK ("tax_total" >= 0),
    ADD CONSTRAINT "purchase_orders_total_nonnegative_check" CHECK ("total" >= 0),
    ADD CONSTRAINT "purchase_orders_total_check" CHECK ("total" = "subtotal" + "tax_total");

ALTER TABLE "purchase_order_items"
    ADD CONSTRAINT "purchase_order_items_quantity_positive_check" CHECK ("quantity_ordered" > 0),
    ADD CONSTRAINT "purchase_order_items_received_range_check" CHECK (
        "quantity_received" >= 0 AND "quantity_received" <= "quantity_ordered"
    ),
    ADD CONSTRAINT "purchase_order_items_returned_range_check" CHECK (
        "quantity_returned" >= 0 AND "quantity_returned" <= "quantity_received"
    ),
    ADD CONSTRAINT "purchase_order_items_unit_cost_nonnegative_check" CHECK ("unit_cost" >= 0),
    ADD CONSTRAINT "purchase_order_items_tax_rate_check" CHECK ("tax_rate_bps" BETWEEN 0 AND 10000),
    ADD CONSTRAINT "purchase_order_items_tax_nonnegative_check" CHECK ("tax_amount" >= 0),
    ADD CONSTRAINT "purchase_order_items_total_nonnegative_check" CHECK ("line_total" >= 0);

ALTER TABLE "purchase_receipts"
    ADD CONSTRAINT "purchase_receipts_number_check" CHECK (length(btrim("receipt_number")) BETWEEN 3 AND 32),
    ADD CONSTRAINT "purchase_receipts_sequence_positive_check" CHECK ("sequence" > 0),
    ADD CONSTRAINT "purchase_receipts_idempotency_key_check" CHECK (length("idempotency_key") BETWEEN 8 AND 128),
    ADD CONSTRAINT "purchase_receipts_request_hash_check" CHECK ("request_hash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "purchase_receipt_items"
    ADD CONSTRAINT "purchase_receipt_items_quantity_positive_check" CHECK ("quantity" > 0),
    ADD CONSTRAINT "purchase_receipt_items_unit_cost_nonnegative_check" CHECK ("unit_cost" >= 0);

ALTER TABLE "supplier_invoices"
    ADD CONSTRAINT "supplier_invoices_number_check" CHECK (length(btrim("supplier_invoice_number")) BETWEEN 1 AND 64),
    ADD CONSTRAINT "supplier_invoices_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT "supplier_invoices_subtotal_nonnegative_check" CHECK ("subtotal" >= 0),
    ADD CONSTRAINT "supplier_invoices_tax_nonnegative_check" CHECK ("tax_total" >= 0),
    ADD CONSTRAINT "supplier_invoices_total_nonnegative_check" CHECK ("total" >= 0),
    ADD CONSTRAINT "supplier_invoices_total_check" CHECK ("total" = "subtotal" + "tax_total");

ALTER TABLE "supplier_invoice_items"
    ADD CONSTRAINT "supplier_invoice_items_quantity_positive_check" CHECK ("quantity" > 0),
    ADD CONSTRAINT "supplier_invoice_items_unit_cost_nonnegative_check" CHECK ("unit_cost" >= 0),
    ADD CONSTRAINT "supplier_invoice_items_tax_rate_check" CHECK ("tax_rate_bps" BETWEEN 0 AND 10000),
    ADD CONSTRAINT "supplier_invoice_items_tax_nonnegative_check" CHECK ("tax_amount" >= 0),
    ADD CONSTRAINT "supplier_invoice_items_total_nonnegative_check" CHECK ("line_total" >= 0);

ALTER TABLE "purchase_returns"
    ADD CONSTRAINT "purchase_returns_number_check" CHECK (length(btrim("return_number")) BETWEEN 3 AND 32),
    ADD CONSTRAINT "purchase_returns_sequence_positive_check" CHECK ("sequence" > 0),
    ADD CONSTRAINT "purchase_returns_idempotency_key_check" CHECK (length("idempotency_key") BETWEEN 8 AND 128),
    ADD CONSTRAINT "purchase_returns_request_hash_check" CHECK ("request_hash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "purchase_return_items"
    ADD CONSTRAINT "purchase_return_items_quantity_positive_check" CHECK ("quantity" > 0),
    ADD CONSTRAINT "purchase_return_items_unit_cost_nonnegative_check" CHECK ("unit_cost" >= 0);

ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_single_source_check" CHECK (
        num_nonnulls("sale_id", "purchase_receipt_id", "purchase_return_id") <= 1
    );

-- Supplier and purchase permissions. Managers can run the full procurement
-- flow; cashiers keep their existing sales-only boundary.
INSERT INTO "permissions" ("id", "key", "description")
VALUES
    (gen_random_uuid(), 'supplier:read', 'View suppliers'),
    (gen_random_uuid(), 'supplier:manage', 'Create and update suppliers'),
    (gen_random_uuid(), 'purchase:read', 'View purchase orders, receipts, invoices, and returns'),
    (gen_random_uuid(), 'purchase:manage', 'Create, order, receive, and invoice purchases'),
    (gen_random_uuid(), 'purchase:return', 'Return received stock to suppliers')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role."id", permission."id"
FROM "roles" AS role
JOIN "permissions" AS permission
  ON permission."key" IN (
      'supplier:read',
      'supplier:manage',
      'purchase:read',
      'purchase:manage',
      'purchase:return'
  )
WHERE role."key" IN ('owner', 'admin', 'manager')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

-- Purchase order headers are only mutable through explicit status transitions
-- while the order is still a draft. Financial fields are fixed at creation.
CREATE FUNCTION "protect_purchase_order"() RETURNS trigger AS $$
BEGIN
    IF NEW."organization_id" <> OLD."organization_id"
        OR NEW."branch_id" <> OLD."branch_id"
        OR NEW."supplier_id" <> OLD."supplier_id"
        OR NEW."order_number" <> OLD."order_number"
        OR NEW."sequence" <> OLD."sequence"
        OR NEW."currency" <> OLD."currency"
        OR NEW."subtotal" <> OLD."subtotal"
        OR NEW."tax_total" <> OLD."tax_total"
        OR NEW."total" <> OLD."total"
        OR NEW."created_by_user_id" <> OLD."created_by_user_id" THEN
        RAISE EXCEPTION 'purchase order financial details are immutable'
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

CREATE TRIGGER "purchase_orders_protect"
    BEFORE UPDATE ON "purchase_orders"
    FOR EACH ROW
    EXECUTE FUNCTION "protect_purchase_order"();

CREATE FUNCTION "prevent_purchase_order_delete"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'purchase orders are append-only; cancel the order instead'
        USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "purchase_orders_append_only"
    BEFORE DELETE ON "purchase_orders"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_purchase_order_delete"();

-- Order lines are editable only while their parent is a draft. Once ordered,
-- quantities and costs are fixed; receiving and returning may only increase
-- the received and returned counters within the ordered quantity.
CREATE FUNCTION "protect_purchase_order_item"() RETURNS trigger AS $$
DECLARE
    parent_status "PurchaseOrderStatus";
BEGIN
    IF TG_OP = 'INSERT' THEN
        SELECT "status" INTO parent_status
        FROM "purchase_orders"
        WHERE "organization_id" = NEW."organization_id"
          AND "id" = NEW."purchase_order_id";

        IF parent_status IS DISTINCT FROM 'DRAFT' THEN
            RAISE EXCEPTION 'purchase order items can only be added to a draft order'
                USING ERRCODE = '23514';
        END IF;

        RETURN NEW;
    END IF;

    IF TG_OP = 'DELETE' THEN
        SELECT "status" INTO parent_status
        FROM "purchase_orders"
        WHERE "organization_id" = OLD."organization_id"
          AND "id" = OLD."purchase_order_id";

        IF parent_status IS DISTINCT FROM 'DRAFT' THEN
            RAISE EXCEPTION 'ordered purchase order items are append-only'
                USING ERRCODE = '23514';
        END IF;

        RETURN OLD;
    END IF;

    SELECT "status" INTO parent_status
    FROM "purchase_orders"
    WHERE "organization_id" = NEW."organization_id"
      AND "id" = NEW."purchase_order_id";

    IF parent_status IS DISTINCT FROM 'DRAFT' AND (
        NEW."organization_id" <> OLD."organization_id"
        OR NEW."purchase_order_id" <> OLD."purchase_order_id"
        OR NEW."product_id" <> OLD."product_id"
        OR NEW."name" <> OLD."name"
        OR NEW."sku" <> OLD."sku"
        OR NEW."unit" <> OLD."unit"
        OR NEW."quantity_ordered" <> OLD."quantity_ordered"
        OR NEW."unit_cost" <> OLD."unit_cost"
        OR NEW."tax_category" <> OLD."tax_category"
        OR NEW."tax_rate_bps" <> OLD."tax_rate_bps"
        OR NEW."tax_amount" <> OLD."tax_amount"
        OR NEW."line_total" <> OLD."line_total"
    ) THEN
        RAISE EXCEPTION 'ordered purchase order item financial details are immutable'
            USING ERRCODE = '23514';
    END IF;

    IF NEW."quantity_received" < OLD."quantity_received"
        OR NEW."quantity_returned" < OLD."quantity_returned" THEN
        RAISE EXCEPTION 'received and returned quantities cannot decrease'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "purchase_order_items_protect"
    BEFORE INSERT OR UPDATE OR DELETE ON "purchase_order_items"
    FOR EACH ROW
    EXECUTE FUNCTION "protect_purchase_order_item"();

-- Receipts, supplier invoices, and returns are immutable source documents.
CREATE FUNCTION "prevent_purchase_document_mutation"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION '% are append-only', TG_TABLE_NAME
        USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "purchase_receipts_append_only"
    BEFORE UPDATE OR DELETE ON "purchase_receipts"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_purchase_document_mutation"();

CREATE TRIGGER "purchase_receipt_items_append_only"
    BEFORE UPDATE OR DELETE ON "purchase_receipt_items"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_purchase_document_mutation"();

CREATE TRIGGER "supplier_invoices_append_only"
    BEFORE UPDATE OR DELETE ON "supplier_invoices"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_purchase_document_mutation"();

CREATE TRIGGER "supplier_invoice_items_append_only"
    BEFORE UPDATE OR DELETE ON "supplier_invoice_items"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_purchase_document_mutation"();

CREATE TRIGGER "purchase_returns_append_only"
    BEFORE UPDATE OR DELETE ON "purchase_returns"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_purchase_document_mutation"();

CREATE TRIGGER "purchase_return_items_append_only"
    BEFORE UPDATE OR DELETE ON "purchase_return_items"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_purchase_document_mutation"();

-- Line documents must reference a line from the same purchase order, tenant,
-- and product. Composite foreign keys cover the header; these triggers cover
-- the purchase-order-item link.
CREATE FUNCTION "validate_purchase_receipt_item"() RETURNS trigger AS $$
DECLARE
    item_order_id UUID;
    item_organization_id UUID;
    item_product_id UUID;
    receipt_order_id UUID;
BEGIN
    SELECT "purchase_order_id", "organization_id", "product_id"
      INTO item_order_id, item_organization_id, item_product_id
      FROM "purchase_order_items"
     WHERE "id" = NEW."purchase_order_item_id";

    SELECT "purchase_order_id"
      INTO receipt_order_id
      FROM "purchase_receipts"
     WHERE "id" = NEW."purchase_receipt_id"
       AND "organization_id" = NEW."organization_id";

    IF item_order_id IS NULL
        OR item_order_id <> receipt_order_id
        OR item_organization_id <> NEW."organization_id"
        OR item_product_id <> NEW."product_id" THEN
        RAISE EXCEPTION 'purchase receipt item does not match its purchase order'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "purchase_receipt_items_match_order"
    BEFORE INSERT ON "purchase_receipt_items"
    FOR EACH ROW
    EXECUTE FUNCTION "validate_purchase_receipt_item"();

CREATE FUNCTION "validate_supplier_invoice_item"() RETURNS trigger AS $$
DECLARE
    item_order_id UUID;
    item_organization_id UUID;
    item_product_id UUID;
    invoice_order_id UUID;
BEGIN
    SELECT "purchase_order_id", "organization_id", "product_id"
      INTO item_order_id, item_organization_id, item_product_id
      FROM "purchase_order_items"
     WHERE "id" = NEW."purchase_order_item_id";

    SELECT "purchase_order_id"
      INTO invoice_order_id
      FROM "supplier_invoices"
     WHERE "id" = NEW."supplier_invoice_id"
       AND "organization_id" = NEW."organization_id";

    IF item_order_id IS NULL
        OR item_order_id <> invoice_order_id
        OR item_organization_id <> NEW."organization_id"
        OR item_product_id <> NEW."product_id" THEN
        RAISE EXCEPTION 'supplier invoice item does not match its purchase order'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "supplier_invoice_items_match_order"
    BEFORE INSERT ON "supplier_invoice_items"
    FOR EACH ROW
    EXECUTE FUNCTION "validate_supplier_invoice_item"();

CREATE FUNCTION "validate_purchase_return_item"() RETURNS trigger AS $$
DECLARE
    item_order_id UUID;
    item_organization_id UUID;
    item_product_id UUID;
    return_order_id UUID;
BEGIN
    SELECT "purchase_order_id", "organization_id", "product_id"
      INTO item_order_id, item_organization_id, item_product_id
      FROM "purchase_order_items"
     WHERE "id" = NEW."purchase_order_item_id";

    SELECT "purchase_order_id"
      INTO return_order_id
      FROM "purchase_returns"
     WHERE "id" = NEW."purchase_return_id"
       AND "organization_id" = NEW."organization_id";

    IF item_order_id IS NULL
        OR item_order_id <> return_order_id
        OR item_organization_id <> NEW."organization_id"
        OR item_product_id <> NEW."product_id" THEN
        RAISE EXCEPTION 'purchase return item does not match its purchase order'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "purchase_return_items_match_order"
    BEFORE INSERT ON "purchase_return_items"
    FOR EACH ROW
    EXECUTE FUNCTION "validate_purchase_return_item"();

-- Supplier invoices may never cover more than the quantity actually received.
CREATE FUNCTION "validate_supplier_invoice_quantities"() RETURNS trigger AS $$
DECLARE
    over_invoiced RECORD;
BEGIN
    SELECT
        item."id",
        item."quantity_received",
        COALESCE(SUM(invoice_item."quantity"), 0) AS "invoiced_quantity"
      INTO over_invoiced
      FROM "supplier_invoice_items" AS invoice_item
      JOIN "purchase_order_items" AS item
        ON item."organization_id" = invoice_item."organization_id"
       AND item."id" = invoice_item."purchase_order_item_id"
     WHERE invoice_item."organization_id" = NEW."organization_id"
       AND invoice_item."purchase_order_item_id" IN (
           SELECT "purchase_order_item_id"
           FROM "supplier_invoice_items"
           WHERE "supplier_invoice_id" = NEW."id"
             AND "organization_id" = NEW."organization_id"
       )
     GROUP BY item."id", item."quantity_received"
    HAVING COALESCE(SUM(invoice_item."quantity"), 0) > item."quantity_received"
     LIMIT 1;

    IF FOUND THEN
        RAISE EXCEPTION 'supplier invoice quantity exceeds the received quantity for item %',
            over_invoiced."id"
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "supplier_invoices_quantities_valid"
    AFTER INSERT ON "supplier_invoices"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW
    EXECUTE FUNCTION "validate_supplier_invoice_quantities"();
