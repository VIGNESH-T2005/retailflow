-- Supplier payments allocate money against one or more supplier invoices.
-- Payments, allocations, and voids are append-only financial history: a
-- correction is recorded as a void row rather than editing the original.
CREATE TYPE "SupplierPaymentMethod" AS ENUM ('CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD');

ALTER TABLE "purchase_sequences" ADD COLUMN "last_payment_number" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "supplier_payments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "payment_number" VARCHAR(32) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "payment_date" DATE NOT NULL,
    "method" "SupplierPaymentMethod" NOT NULL,
    "reference" VARCHAR(120),
    "notes" VARCHAR(500),
    "currency" CHAR(3) NOT NULL,
    "amount" DECIMAL(14,4) NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_payments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "supplier_payments_amount_positive" CHECK ("amount" > 0)
);

CREATE TABLE "supplier_payment_allocations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "supplier_payment_id" UUID NOT NULL,
    "supplier_invoice_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "amount" DECIMAL(14,4) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_payment_allocations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "supplier_payment_allocations_amount_positive" CHECK ("amount" > 0)
);

CREATE TABLE "supplier_payment_voids" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "supplier_payment_id" UUID NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "voided_by_user_id" UUID NOT NULL,
    "voided_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_payment_voids_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "supplier_payments_organization_id_created_at_idx" ON "supplier_payments"("organization_id", "created_at");
CREATE INDEX "supplier_payments_organization_id_supplier_id_payment_date_idx" ON "supplier_payments"("organization_id", "supplier_id", "payment_date");
CREATE UNIQUE INDEX "supplier_payments_organization_id_payment_number_key" ON "supplier_payments"("organization_id", "payment_number");
CREATE UNIQUE INDEX "supplier_payments_organization_id_idempotency_key_key" ON "supplier_payments"("organization_id", "idempotency_key");
CREATE UNIQUE INDEX "supplier_payments_organization_id_id_key" ON "supplier_payments"("organization_id", "id");
CREATE UNIQUE INDEX "supplier_payments_organization_id_id_supplier_id_key" ON "supplier_payments"("organization_id", "id", "supplier_id");

CREATE INDEX "supplier_payment_allocations_organization_id_supplier_invoi_idx" ON "supplier_payment_allocations"("organization_id", "supplier_invoice_id");
CREATE INDEX "supplier_payment_allocations_organization_id_supplier_id_idx" ON "supplier_payment_allocations"("organization_id", "supplier_id");
CREATE UNIQUE INDEX "supplier_payment_allocations_organization_id_supplier_payme_key" ON "supplier_payment_allocations"("organization_id", "supplier_payment_id", "supplier_invoice_id");

CREATE INDEX "supplier_payment_voids_organization_id_voided_at_idx" ON "supplier_payment_voids"("organization_id", "voided_at");
CREATE UNIQUE INDEX "supplier_payment_voids_organization_id_supplier_payment_id_key" ON "supplier_payment_voids"("organization_id", "supplier_payment_id");
CREATE UNIQUE INDEX "supplier_payment_voids_organization_id_idempotency_key_key" ON "supplier_payment_voids"("organization_id", "idempotency_key");
CREATE UNIQUE INDEX "supplier_payment_voids_organization_id_id_key" ON "supplier_payment_voids"("organization_id", "id");

CREATE INDEX "supplier_invoices_organization_id_supplier_id_due_date_idx" ON "supplier_invoices"("organization_id", "supplier_id", "due_date");
CREATE UNIQUE INDEX "supplier_invoices_organization_id_id_supplier_id_key" ON "supplier_invoices"("organization_id", "id", "supplier_id");

ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_organization_id_supplier_id_fkey" FOREIGN KEY ("organization_id", "supplier_id") REFERENCES "suppliers"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_organization_id_supplier_paym_fkey" FOREIGN KEY ("organization_id", "supplier_payment_id", "supplier_id") REFERENCES "supplier_payments"("organization_id", "id", "supplier_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_organization_id_supplier_invo_fkey" FOREIGN KEY ("organization_id", "supplier_invoice_id", "supplier_id") REFERENCES "supplier_invoices"("organization_id", "id", "supplier_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "supplier_payment_voids" ADD CONSTRAINT "supplier_payment_voids_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "supplier_payment_voids" ADD CONSTRAINT "supplier_payment_voids_organization_id_supplier_payment_id_fkey" FOREIGN KEY ("organization_id", "supplier_payment_id") REFERENCES "supplier_payments"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "supplier_payment_voids" ADD CONSTRAINT "supplier_payment_voids_voided_by_user_id_fkey" FOREIGN KEY ("voided_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Keep the existing store-credit index names aligned with Prisma's generated
-- names. PostgreSQL truncated the earlier names at 63 characters.
ALTER INDEX "customer_credit_entries_organization_id_branch_id_created_at_id" RENAME TO "customer_credit_entries_organization_id_branch_id_created_a_idx";
ALTER INDEX "customer_credit_entries_organization_id_customer_id_created_at_" RENAME TO "customer_credit_entries_organization_id_customer_id_created_idx";

CREATE FUNCTION "prevent_supplier_payment_mutation"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'supplier payments are append-only'
        USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "supplier_payments_append_only"
    BEFORE UPDATE OR DELETE ON "supplier_payments"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_supplier_payment_mutation"();

CREATE TRIGGER "supplier_payment_allocations_append_only"
    BEFORE UPDATE OR DELETE ON "supplier_payment_allocations"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_supplier_payment_mutation"();

CREATE TRIGGER "supplier_payment_voids_append_only"
    BEFORE UPDATE OR DELETE ON "supplier_payment_voids"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_supplier_payment_mutation"();
